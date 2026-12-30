import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ respuesta: null, copia: [], rid: 'r1' }));
vi.mock('../api/supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: async () => h.respuesta }) }),
  },
}));
vi.mock('./localDB', () => ({
  localDB: {
    pos_orden: {
      where: () => ({ equals: () => ({ toArray: async () => h.copia }) }),
      bulkPut: async (filas) => {
        h.copia = filas;
      },
    },
  },
}));
vi.mock('./useAppStore', () => ({ useAppStore: () => null }));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ restauranteId: h.rid }) },
}));

import { traerPosOrden, usePosOrdenStore } from './posOrden';

const A = { restaurante_id: 'r1', carta: 'todo', productos: ['1'] };
const B = { ...A, productos: ['2'] };
const filas = () => usePosOrdenStore.getState().filas;

describe('traerPosOrden', () => {
  beforeEach(() => {
    h.copia = [A];
    h.rid = 'r1';
    usePosOrdenStore.setState({ filas: [] });
  });

  it('sin internet se queda la copia', async () => {
    h.respuesta = { data: null, error: { message: 'sin red' } };
    await traerPosOrden('r1');
    expect(filas()).toEqual([A]);
  });

  it('manda la base, y queda copia para la próxima', async () => {
    h.respuesta = { data: [B], error: null };
    await traerPosOrden('r1');
    expect(filas()).toEqual([B]);
    expect(h.copia).toEqual([B]);
  });

  it('una respuesta que llega con otra cuenta abierta no se pinta', async () => {
    h.respuesta = { data: [B], error: null };
    h.rid = 'r2';
    await traerPosOrden('r1');
    expect(filas()).toEqual([]);
  });
});
