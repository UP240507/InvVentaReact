// src/store/rondas.test.js — sacar unidades de una ronda: qué se guarda, qué
// sale en papel y qué se hace con los insumos (0.3.21).
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => ({
  app: {},
  cola: [],
  insumos: [],
  papeles: [],
}));
vi.mock('./useAppStore', () => ({
  useAppStore: {
    getState: () => h.app,
    setState: (f) =>
      Object.assign(h.app, typeof f === 'function' ? f(h.app) : f),
  },
}));
vi.mock('./useSyncStore', () => ({
  useSyncStore: {
    getState: () => ({
      enqueueAction: (tabla, op, fila) => h.cola.push({ tabla, op, fila }),
      moverInsumos: (m) => h.insumos.push(m),
    }),
  },
}));
vi.mock('../lib/Hub', () => ({
  enviarCancelacion: async (ronda, hora) => {
    h.papeles.push({ ronda, hora });
    return { ok: true };
  },
}));

import { sacarDeRondas, contestarCancelacion, seRegreso } from './rondas';
import { construirCancelacion } from '../lib/Comanda';

const hace = (seg) => new Date(Date.now() - seg * 1000).toISOString();
const ronda = (extra = {}) => ({
  id: 'R1',
  folio: 'C-1',
  mesa: '4',
  mesa_id: 'm4',
  estado: 'preparando',
  fecha_hora: hace(300),
  recibido_en: hace(299),
  items: [
    {
      id: 'taco',
      linea_id: 'taco',
      nombre: 'Tacos',
      cantidad: 3,
      destino: 'Cocina',
      insumos: [{ productoId: 1, cantidad: 0.2 }],
    },
  ],
  ...extra,
});
const poner = (modo, rondas) => {
  h.app = {
    comandas_activas: rondas,
    configuracion: { imprimir_comandas: modo },
    mesas: [
      {
        id: 'm4',
        nombre: 'Mesa 4',
        orden_actual: {
          items: [
            {
              id: 'taco',
              nombre: 'Tacos',
              precio: 30,
              cantidad: 3,
              cantidad_enviada: 3,
            },
          ],
        },
      },
    ],
    showToast: vi.fn(),
  };
};
const datos = { motivo: 'Se cayó', destino: 'Merma', quien: 'Sairi' };
const papel = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  h.cola = [];
  h.insumos = [];
  h.papeles = [];
});

describe('sacarDeRondas', () => {
  it('con pantalla: la cocina lo ve, no hay papel ni recordatorio', async () => {
    const r = ronda();
    poner('sin_nube', [r]);
    const res = sacarDeRondas([r], { ...datos, pedido: { taco: 1 } });
    await papel();
    expect(res.texto).toBe('1x Tacos');
    expect(h.app.comandas_activas[0]).toMatchObject({
      estado: 'preparando',
      cancelacion_por_ver: true,
      cancelacion_por_confirmar: false,
    });
    expect(h.papeles).toEqual([]);
    expect(h.app.mesas[0].orden_actual.items[0].cantidad).toBe(2);
  });

  it('en papel: sale otro con sólo lo quitado, y queda por confirmar', async () => {
    const r = ronda();
    poner('siempre', [r]);
    sacarDeRondas([r], { ...datos, pedido: { taco: 2 } });
    await papel();
    expect(h.app.comandas_activas[0].cancelacion_por_confirmar).toBe(true);
    const [{ ronda: cambiada, hora }] = h.papeles;
    const [doc] = construirCancelacion(cambiada, hora);
    expect(doc.titulo).toBe('CANCELADO');
    expect(doc.zona).toBe('Cocina');
    expect(doc.cuerpo).toEqual([
      expect.objectContaining({ cantidad: '2', nombre: 'Tacos', importe: '' }),
    ]);
  });

  it('regresada sin que nadie la tuviera: desaparece y su papel no sale', async () => {
    const r = ronda({ fecha_hora: hace(1), recibido_en: null });
    poner('sin_nube', [r]);
    sacarDeRondas([r], { motivo: 'x', quien: 'Ana', regreso: true });
    await papel();
    expect(h.app.comandas_activas).toEqual([]);
    expect(h.papeles).toEqual([]);
    expect(seRegreso('R1')).toBe(true);
    expect(h.insumos[0]).toMatchObject({
      destino: null,
      insumos: [{ productoId: 1, cantidad: 0.6 }],
    });
  });

  it('si lo hace la propia estación, a ella no se le avisa', async () => {
    const r = ronda();
    poner('siempre', [r]);
    sacarDeRondas([r], { ...datos, enEstacion: true });
    await papel();
    expect(h.app.comandas_activas).toEqual([]);
    expect(h.papeles).toEqual([]);
  });

  it('una ronda que otro aparato ya terminó no se toca', () => {
    const r = ronda();
    poner('siempre', [{ ...r, estado: 'entregada' }]);
    expect(sacarDeRondas([r], datos).texto).toBe('');
    expect(h.cola).toEqual([]);
    expect(h.insumos).toEqual([]);
  });

  it('al contestar el aviso, la cancelada se va de la pantalla', () => {
    const r = ronda();
    poner('sin_nube', [r]);
    sacarDeRondas([r], datos);
    const [cancelada] = h.app.comandas_activas;
    expect(cancelada).toMatchObject({
      estado: 'cancelada',
      cancelacion_por_ver: true,
    });
    contestarCancelacion(cancelada, 'cancelacion_por_ver');
    expect(h.app.comandas_activas).toEqual([]);
  });
});
