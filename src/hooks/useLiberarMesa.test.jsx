// Soltar una mesa ocupada en $0 (H46). Lo que se defiende: que nunca se lleve
// una cuenta que sí tiene algo, aunque este aparato la vea vacía.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { puedeLiberar, mesasLiberadas } from '../lib/OrdenMesa';

const h = vi.hoisted(() => ({
  app: {},
  cola: [],
  auditoria: [],
  avisos: [],
  enLaBase: undefined,
}));
vi.mock('../store/useAppStore', () => ({
  useAppStore: {
    getState: () => h.app,
    setState: (fn) => Object.assign(h.app, fn(h.app)),
  },
}));
vi.mock('../store/useSyncStore', () => ({
  useSyncStore: () => ({ enqueueAction: (...a) => h.cola.push(a) }),
}));
vi.mock('../store/useSessionStore', () => ({
  useSessionStore: { getState: () => ({ empleadoActivo: { nombre: 'Ana' } }) },
}));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ user: null }) },
}));
vi.mock('../api/cuentaDeMesa', () => ({
  cuentaEnLaBase: async () => h.enLaBase,
}));

import { useLiberarMesa } from './useLiberarMesa';

const vacia = {
  id: 'm1',
  nombre: 'Mesa 1',
  estado: 'ocupada',
  comensales_reales: 4,
  orden_actual: { items: [], total: 0, folio: 'X-1' },
};
const jugo = { id: 'j', nombre: 'Jugo', precio: 40, cantidad: 1 };

beforeEach(() => {
  h.cola.length = h.auditoria.length = h.avisos.length = 0;
  h.enLaBase = { items: [] };
  h.app = {
    mesas: [vacia, { id: 'm2', nombre: 'Mesa 2', estado: 'ocupada' }],
    comandas_activas: [],
    showToast: (...a) => h.avisos.push(a),
    registrarAuditoria: (a) => h.auditoria.push(a),
  };
});
const liberar = (id = 'm1') =>
  renderHook(() => useLiberarMesa()).result.current(id);

describe('puedeLiberar', () => {
  it('ocupada en $0 sí; con consumo, cortesía, ronda viva o satélite no', () => {
    expect(puedeLiberar(vacia)).toBe(true);
    expect(puedeLiberar({ ...vacia, orden_actual: null })).toBe(true);
    expect(puedeLiberar({ ...vacia, estado: 'por_cobrar' })).toBe(true);
    expect(puedeLiberar({ ...vacia, estado: 'libre' })).toBe(false);
    expect(puedeLiberar({ ...vacia, estado: 'reservada' })).toBe(false);
    expect(puedeLiberar(vacia, [{ id: 1 }])).toBe(false);
    expect(puedeLiberar({ ...vacia, mesa_principal_id: 'm2' })).toBe(false);
    const cortesia = { ...jugo, descuento: { tipo: 'cortesia' } };
    expect(
      puedeLiberar({ ...vacia, orden_actual: { items: [cortesia], total: 0 } }),
    ).toBe(false);
    expect(puedeLiberar(undefined)).toBe(false);
  });

  it('las juntadas se sueltan con su principal, y las demás no', () => {
    const l = mesasLiberadas(
      [
        vacia,
        { id: 'm2', estado: 'ocupada', mesa_principal_id: 'm1' },
        { id: 'm3', estado: 'ocupada' },
      ],
      'm1',
    );
    expect(l.map((m) => [m.id, m.estado, m.mesa_principal_id])).toEqual([
      ['m1', 'libre', null],
      ['m2', 'libre', null],
    ]);
  });
});

describe('useLiberarMesa', () => {
  it('la deja libre, la sube y queda quién fue', async () => {
    expect(await liberar()).toBe(true);
    expect(h.app.mesas[0]).toMatchObject({
      estado: 'libre',
      comensales_reales: 0,
      orden_actual: null,
    });
    expect(h.app.mesas[1].estado).toBe('ocupada');
    expect(h.cola).toHaveLength(1);
    expect(h.cola[0]).toMatchObject(['mesas', 'upsert', { id: 'm1' }]);
    expect(h.auditoria).toEqual([
      expect.objectContaining({
        accion: 'MESA_LIBERADA',
        usuario: 'Ana',
        detalles: 'Mesa 1 se liberó sin consumo (folio X-1).',
      }),
    ]);
  });

  it('si la base trae algo que aquí no se ve, no la suelta', async () => {
    h.enLaBase = { items: [jugo] };
    expect(await liberar()).toBe(false);
    expect(h.cola).toEqual([]);
    expect(h.app.mesas[0].estado).toBe('ocupada');
    expect(h.avisos[0][0]).toMatch(/todavía tiene algo/);
  });

  it('sin poder preguntar, manda lo que ve el aparato', async () => {
    h.enLaBase = undefined;
    expect(await liberar()).toBe(true);
  });

  it('con una ronda en camino no se suelta', async () => {
    h.app.comandas_activas = [{ id: 1, mesa_id: 'm1', estado: 'pendiente' }];
    expect(await liberar()).toBe(false);
    expect(h.cola).toEqual([]);
  });
});
