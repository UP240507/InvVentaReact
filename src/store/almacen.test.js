// @vitest-environment jsdom
// jsdom a propósito: el store persiste en localStorage al crearse.
//
// El almacén (H77, H85): el aparato adelanta la cuenta en su pantalla y a la
// base sólo le manda qué pasó. Y releer no puede pisar lo que aún no sube.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ cola: [], base: {}, alLeer: null, lecturas: 0 }));

vi.mock('./localDB', () => {
  const tabla = {
    get: async () => null,
    put: async () => {},
    bulkPut: async () => {},
  };
  return {
    localDB: {
      productos: tabla,
      movimientos: tabla,
      ordenes_compra: tabla,
      sync_queue: {
        filter: (f) => ({ count: async () => h.cola.filter(f).length }),
      },
      transaction: async (_m, _t, f) => f(),
    },
  };
});
vi.mock('../api/supabase', () => ({
  supabase: {
    from: (t) => {
      const q = {
        select: () => q,
        eq: () => q,
        order: () => q,
        limit: () => q,
        then: (ok) => {
          h.lecturas += 1;
          h.alLeer?.();
          return Promise.resolve({ data: h.base[t] ?? [], error: null }).then(
            ok,
          );
        },
      };
      return q;
    },
  },
}));
vi.mock('../lib/Conexion', async (real) => ({
  ...(await real()),
  hayInternet: () => true,
}));

import { useAppStore } from './useAppStore';
import { useSyncStore } from './useSyncStore';
import { useAuthStore } from '../features/auth/useAuthStore';

const ORDEN = {
  id: 5,
  numero: 'OC-5',
  estado: 'pendiente',
  items: [{ id_producto: '7', cantidad: 30, precio_unitario: 20 }],
};
const encolado = [];

beforeEach(() => {
  encolado.length = 0;
  Object.assign(h, { cola: [], base: {}, alLeer: null, lecturas: 0 });
  useAuthStore.setState({ restauranteId: 'rid' });
  useSyncStore.setState({ enqueueRpc: async (...a) => encolado.push(a) });
  useAppStore.setState({
    productos: [
      { id: 7, stock: 10, precio: 14 },
      { id: 8, stock: 1, precio: 3 },
    ],
    movimientos: [],
    ordenesCompra: [ORDEN],
  });
});
afterEach(() => useAppStore.getState().detenerSuscripcionKDS());
const producto = (id) =>
  useAppStore.getState().productos.find((p) => p.id === id);

describe('recibir una orden', () => {
  it('adelanta existencia y costo, y a la base no le manda ninguno de los dos', async () => {
    await useSyncStore
      .getState()
      .recibirOrden({ orden: ORDEN, usuario: 'Laura', franja: 'matutino' });
    expect(producto(7)).toMatchObject({ stock: 40, precio: 18.5 });
    expect(producto(8)).toMatchObject({ stock: 1, precio: 3 });
    expect(useAppStore.getState().ordenesCompra[0].estado).toBe('completada');
    const [[fn, datos]] = encolado;
    expect(fn).toBe('recibir_orden');
    expect(datos).toMatchObject({
      p_orden: 5,
      p_usuario: 'Laura',
      p_franja: 'matutino',
    });
    expect(Object.keys(datos).sort()).toEqual([
      'p_fecha',
      'p_franja',
      'p_hora_estado',
      'p_id',
      'p_orden',
      'p_usuario',
    ]);
  });
});

describe('mermas y altas', () => {
  const ajuste = { productoId: 7, cantidad: 4, etiqueta: 'x', motivo: 'y' };
  it('la merma resta, el alta suma, y cada una lleva su propio origen', async () => {
    const { ajustarInsumo } = useSyncStore.getState();
    await ajustarInsumo({ ...ajuste, tipo: 'Merma' });
    expect(producto(7).stock).toBe(6);
    await ajustarInsumo({ ...ajuste, tipo: 'Ajuste' });
    expect(producto(7).stock).toBe(10);
    expect(encolado.map(([fn, d]) => [fn, d.p_cantidad, d.p_tipo])).toEqual([
      ['ajustar_insumo', 4, 'Merma'],
      ['ajustar_insumo', 4, 'Ajuste'],
    ]);
    expect(encolado[0][1].p_origen).not.toBe(encolado[1][1].p_origen);
  });
});

describe('releer el almacén', () => {
  const leida = [{ id: 7, stock: 3, precio: 14 }];
  it('pone lo de la base', async () => {
    h.base = { productos: leida };
    expect(await useAppStore.getState().refrescarAlmacen()).toBe(true);
    expect(useAppStore.getState().productos).toEqual(leida);
  });

  it('con una venta sin subir no lee: la regresaría a la pantalla', async () => {
    h.base = { productos: leida };
    h.cola = [{ metodo: 'rpc', rpc: 'decrementar_stock' }];
    expect(await useAppStore.getState().refrescarAlmacen()).toBe(false);
    expect(h.lecturas).toBe(0);
    expect(producto(7).stock).toBe(10);
  });

  it('si se vendió mientras leía, lo leído se tira', async () => {
    h.base = { productos: leida };
    h.alLeer = () =>
      useAppStore.setState({ productos: [{ id: 7, stock: 9, precio: 14 }] });
    expect(await useAppStore.getState().refrescarAlmacen()).toBe(false);
    expect(producto(7).stock).toBe(9);
  });

  it('una sesión caída contesta vacío, y eso no borra el almacén', async () => {
    expect(await useAppStore.getState().refrescarAlmacen()).toBe(false);
    expect(useAppStore.getState().productos).toHaveLength(2);
  });
});
