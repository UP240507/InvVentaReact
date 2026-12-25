// @vitest-environment jsdom
// jsdom a propósito: el store persiste en localStorage al crearse.
//
// El catálogo que cambió en otro aparato (H57). Hasta la 0.3.15 las recetas
// sólo se leían al arrancar.
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({
  tablas: {},
  lecturas: 0,
  escuchas: [],
  estado: null,
  alLeer: null,
}));

vi.mock('../api/supabase', () => ({
  supabase: {
    from: (t) => ({
      select: () => ({
        eq: async () => {
          h.lecturas += 1;
          await h.alLeer?.();
          return h.tablas[t];
        },
      }),
    }),
    channel: () => {
      const c = {
        on: (_e, filtro, fn) => {
          h.escuchas.push([filtro.table, fn]);
          return c;
        },
        subscribe: (fn) => {
          h.estado = fn;
          return c;
        },
      };
      return c;
    },
    removeChannel: () => {},
  },
}));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ restauranteId: 'rest-1' }) },
}));
vi.mock('./useSyncStore', () => ({
  useSyncStore: { getState: () => ({ enqueueAction: async () => {} }) },
}));

import { useAppStore } from './useAppStore';
import { localDB } from './localDB';

const vieja = { id: 1, nombre: 'Agua', precio_venta: 34 };
const nueva = { ...vieja, precio_venta: 38 };
const refrescar = () => useAppStore.getState().refrescarCatalogo();

beforeEach(async () => {
  h.tablas = {
    recetas: { data: [nueva], error: null },
    modificadores: { data: [], error: null },
  };
  h.lecturas = 0;
  h.alLeer = null;
  await localDB.sync_queue.clear();
  await localDB.recetas.clear();
  await localDB.recetas.bulkPut([vieja, { ...vieja, id: 2 }]);
  useAppStore.setState({ recetas: [vieja], modificadores: [] });
});
afterEach(() => useAppStore.getState().detenerSuscripcionKDS());

describe('refrescarCatalogo', () => {
  it('pone el precio nuevo en la pantalla y en el aparato', async () => {
    expect(await refrescar()).toBe(true);
    expect(useAppStore.getState().recetas).toEqual([nueva]);
    // Lo borrado en otro aparato también se va de éste.
    expect(await localDB.recetas.toArray()).toEqual([nueva]);
  });

  it('con un cambio propio sin subir no pisa nada', async () => {
    await localDB.sync_queue.add({ tabla: 'recetas', metodo: 'patch' });
    expect(await refrescar()).toBe(false);
    expect(h.lecturas).toBe(0);
    expect(useAppStore.getState().recetas).toEqual([vieja]);
  });

  it('si se guarda aquí mientras se lee, lo leído se descarta', async () => {
    h.alLeer = () =>
      localDB.sync_queue.add({ tabla: 'recetas', metodo: 'patch' });
    expect(await refrescar()).toBe(false);
    expect(useAppStore.getState().recetas).toEqual([vieja]);
  });

  it('una lista vacía (sesión caída) o un error no deja sin menú', async () => {
    h.tablas.recetas = { data: [], error: null };
    expect(await refrescar()).toBe(false);
    h.tablas.recetas = { data: null, error: { message: 'x' } };
    expect(await refrescar()).toBe(false);
    expect(useAppStore.getState().recetas).toEqual([vieja]);
  });
});

it('noventa avisos seguidos son una sola lectura, y reconectar relee', async () => {
  const pedidas = vi.fn();
  const original = useAppStore.getState().refrescarCatalogo;
  h.escuchas = [];
  useAppStore.setState({ refrescarCatalogo: pedidas });
  try {
    await useAppStore.getState().iniciarSuscripcionKDS();
    const escucha = h.escuchas.find(([t]) => t === 'recetas')?.[1];
    expect(escucha).toBeTypeOf('function');
    vi.useFakeTimers();
    for (let i = 0; i < 90; i++) escucha({});
    vi.advanceTimersByTime(1_000);
    expect(pedidas).toHaveBeenCalledTimes(1);

    // La primera vez que se une, la carga inicial acaba de leer.
    h.estado('SUBSCRIBED');
    vi.advanceTimersByTime(1_000);
    expect(pedidas).toHaveBeenCalledTimes(1);
    h.estado('SUBSCRIBED');
    vi.advanceTimersByTime(1_000);
    expect(pedidas).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
    useAppStore.setState({ refrescarCatalogo: original });
  }
});
