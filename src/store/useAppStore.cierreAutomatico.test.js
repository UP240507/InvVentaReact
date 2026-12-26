// @vitest-environment jsdom
// jsdom a propósito: el store persiste en localStorage al crearse.
//
// Lo que se escribe al cerrar solo, contar, reabrir y abrir encima (0.3.19). Se
// mira lo que entra a la cola, que es lo que llega a la base.
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ encolado: [], falla: false }));

vi.mock('../api/supabase', () => ({
  supabase: { from: () => ({}), channel: () => ({}) },
}));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ restauranteId: 'rest-1' }) },
}));
vi.mock('./useSyncStore', () => ({
  useSyncStore: {
    getState: () => ({
      enqueueAction: async (...a) => {
        if (h.falla) throw new Error('disco lleno');
        h.encolado.push(a);
      },
    }),
  },
}));

import { useAppStore } from './useAppStore';

const TURNO = {
  id: 'T1',
  estado: 'abierto',
  fondo_inicial: 500,
  fecha_apertura: '2026-12-22T21:50:00.000Z',
};
const app = () => useAppStore.getState();
const audito = () => app().registrarAuditoria.mock.calls.map(([f]) => f.accion);

beforeEach(() => {
  h.encolado.length = 0;
  h.falla = false;
  useAppStore.setState({
    turnos: [TURNO],
    mesas: [],
    configuracion: {},
    showToast: vi.fn(),
    registrarAuditoria: vi.fn(),
  });
});

describe('cerrarse solo', () => {
  it('no inventa dinero y guarda las dos horas', async () => {
    await app().cerrarTurnoSolo({
      turno: TURNO,
      hora: Date.parse('2026-12-23T05:00:00Z'),
    });
    const [tabla, metodo, { filtro, campos }] = h.encolado[0];
    expect([tabla, metodo, filtro.id]).toEqual(['turnos', 'patch', 'T1']);
    expect(campos).toMatchObject({
      estado: 'cerrado',
      cierre_automatico: true,
      fecha_cierre: '2026-12-23T05:00:00.000Z',
      efectivo_declarado: null,
      efectivo_esperado: null,
      contado_en: null,
    });
    expect(campos.cierre_ejecutado_en).not.toBe(campos.fecha_cierre);
    expect(audito()).toEqual(['CIERRE_AUTOMATICO']);
  });

  it('si no se pudo guardar, el turno sigue abierto y no se anota', async () => {
    h.falla = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await app().cerrarTurnoSolo({ turno: TURNO })).toBe(false);
    expect(app().turnos[0].estado).toBe('abierto');
    expect(audito()).toEqual([]);
  });
});

describe('abrir caja', () => {
  it('con otro turno abierto, lo cierra en la base y no sólo en memoria', async () => {
    await app().abrirTurno({ usuario: 'Carlos', fondoCaja: 500 });
    expect(h.encolado.map((e) => e[1])).toEqual(['patch', 'upsert']);
    expect(h.encolado[0][2].campos.estado).toBe('cerrado');
    expect(app().turnos.filter((t) => t.estado === 'abierto')).toHaveLength(1);
  });

  it('anota lo que se retiró entre el conteo de ayer y el fondo', async () => {
    useAppStore.setState({ turnos: [] });
    await app().abrirTurno({
      usuario: 'Carlos',
      fondoCaja: 500,
      contadoAntes: 1800,
    });
    const retiro = app().registrarAuditoria.mock.calls.find(
      ([f]) => f.accion === 'RETIRO_DE_CAJA',
    )[0];
    expect(retiro.detalles).toContain('se retiraron $1300.00');
  });

  it('con el mismo fondo no hay retiro que anotar', async () => {
    useAppStore.setState({ turnos: [] });
    await app().abrirTurno({
      usuario: 'Carlos',
      fondoCaja: 500,
      contadoAntes: 500,
    });
    expect(audito()).toEqual(['APERTURA_TURNO']);
  });
});

describe('las zonas del turno (H65)', () => {
  it('suben solas, sin el estado: no pueden reabrir un turno cerrado', async () => {
    await app().guardarZonasDelTurno({ asignaciones: { Terraza: 5 } });
    const [, metodo, { campos }] = h.encolado[0];
    expect(metodo).toBe('patch');
    expect(campos).not.toHaveProperty('estado');
    expect(campos.asignaciones_zona).toEqual({ Terraza: 5 });
  });
});
