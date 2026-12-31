// @vitest-environment jsdom
// jsdom a propósito: el store persiste en localStorage al crearse.
//
// "Se terminó" (C8, 0.3.22): el aparato adelanta la existencia y la base hace lo
// demás, con internet o al volver.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./localDB', () => ({
  localDB: {
    productos: { get: async () => null, put: async () => {} },
    transaction: async (_m, _t, f) => f(),
  },
}));

import { useAppStore } from './useAppStore';
import { useSyncStore } from './useSyncStore';

const baja = {
  productoId: 7,
  cantidad: 2,
  origen: 'BAJA-1',
  estacion: 'Barra',
  usuario: 'Ana',
};

describe('darDeBajaInsumo', () => {
  const encolado = [];
  beforeEach(() => {
    encolado.length = 0;
    useSyncStore.setState({ enqueueRpc: async (...a) => encolado.push(a) });
    useAppStore.setState({
      productos: [
        { id: 7, stock: 6 },
        { id: 8, stock: 1 },
      ],
    });
  });
  const stock = () => useAppStore.getState().productos.map((p) => p.stock);

  it('resta aquí y lo encola; deshacer lo regresa con el mismo origen', async () => {
    await useSyncStore.getState().darDeBajaInsumo(baja);
    expect(stock()).toEqual([4, 1]);
    await useSyncStore.getState().darDeBajaInsumo({ ...baja, deshacer: true });
    expect(stock()).toEqual([6, 1]);
    const datos = {
      p_producto: 7,
      p_cantidad: 2,
      p_origen: 'BAJA-1',
      p_estacion: 'Barra',
      p_usuario: 'Ana',
    };
    expect(encolado).toEqual([
      ['dar_de_baja_insumo', { ...datos, p_deshacer: false }],
      ['dar_de_baja_insumo', { ...datos, p_deshacer: true }],
    ]);
  });
});
