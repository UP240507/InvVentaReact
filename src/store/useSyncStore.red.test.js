// @vitest-environment jsdom
// jsdom a propósito: arrastra lib/Hub, que lee localStorage y window.location.
// Ver vitest.config.js.
/**
 * H37 (barrida del 01-dic): con el internet cortado en la caja, cuatro ventas
 * acabaron en la cola muerta como «reintentos_agotados» y nadie las volvió a
 * subir hasta que se pulsó «Reintentar» a mano. Tres causas, una prueba por
 * cada una:
 *
 *  1. Un fallo de red contaba como intento. Cinco «Failed to fetch» seguidos
 *     —un minuto sin internet— mataban la venta. La red caída no dice nada de
 *     la venta; sólo un rechazo del servidor la condena.
 *  2. Lo que ya estaba muerto por red no volvía solo al regresar la conexión.
 *  3. Tras un fallo nadie volvía a llamar a la cola: con la WAN cortada y el
 *     wifi arriba, el navegador no dispara 'online', y sólo una venta nueva o
 *     recargar la página la despertaban.
 */

import 'fake-indexeddb/auto';

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const supabaseRpc = vi.fn();
const supabaseInsert = vi.fn();
const supabaseUpsert = vi.fn();
const supabaseDeleteEq = vi.fn();

vi.mock('../api/supabase', () => ({
  supabase: {
    rpc: (...a) => supabaseRpc(...a),
    from: () => ({
      insert: (...a) => supabaseInsert(...a),
      upsert: (...a) => supabaseUpsert(...a),
      delete: () => ({ eq: (...a) => supabaseDeleteEq(...a) }),
    }),
  },
}));

const sesion = vi.hoisted(() => ({ restauranteId: 'rest-1' }));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => sesion },
}));

vi.mock('./useAppStore', () => ({
  useAppStore: {
    getState: () => ({ productos: [], showToast: vi.fn() }),
    setState: vi.fn(),
  },
}));

vi.mock('../lib/Inventario', () => ({
  construirDeltasStock: () => [],
}));

import { localDB } from './localDB';
import { useSyncStore, tareasSubidas } from './useSyncStore';

// Lo que devuelve supabase-js cuando no hay red: no lanza, entrega un error
// con el mensaje del fetch.
const SIN_RED = {
  data: null,
  error: { message: 'TypeError: Failed to fetch', details: '', code: '' },
};

// Encola sin disparar la cola: así cada pasada la controla la prueba.
async function encolarVenta(id) {
  await localDB.sync_queue.add({
    tabla: 'ventas',
    metodo: 'insert',
    data: { id, total: 100 },
    estado: 'pending',
    intentos: 0,
    nextAttemptAt: null,
    createdAt: Date.now(),
  });
}

// Simula que pasó el tiempo del backoff sin esperar de verdad.
const vencerEsperas = () =>
  localDB.sync_queue.toCollection().modify({ nextAttemptAt: 0 });

beforeEach(async () => {
  sesion.restauranteId = 'rest-1';
  await localDB.sync_queue.clear();
  await localDB.sync_dead.clear();
  useSyncStore.setState({
    isProcessingQueue: false,
    isOffline: false,
    pendingTasks: 0,
    deadTasks: 0,
  });
  supabaseRpc.mockResolvedValue({ data: [], error: null });
  supabaseInsert.mockResolvedValue({ data: [], error: null });
  supabaseUpsert.mockResolvedValue({ data: [], error: null });
  supabaseDeleteEq.mockResolvedValue({ data: [], error: null });
});

afterEach(() => {
  useSyncStore.getState().detenerReintentos?.();
  vi.clearAllMocks();
});

describe('H37 — la red caída no mata ventas', () => {
  it('diez fallos de red seguidos no la mandan a la cola muerta; sube cuando vuelve la red', async () => {
    const antes = tareasSubidas();
    await encolarVenta('v-red');
    supabaseInsert.mockResolvedValue(SIN_RED);

    for (let i = 0; i < 10; i++) {
      await vencerEsperas();
      await useSyncStore.getState().processQueue();
      expect(await localDB.sync_dead.count()).toBe(0);
    }

    const enCola = await localDB.sync_queue.toArray();
    expect(enCola).toHaveLength(1);
    // La espera entre intentos nunca pasa del minuto, por largo que sea el corte.
    expect(enCola[0].nextAttemptAt - Date.now()).toBeLessThanOrEqual(60_000);
    // Y los intentos que cuentan para condenarla siguen en cero.
    expect(enCola[0].intentos || 0).toBe(0);
    expect(tareasSubidas()).toBe(antes);

    supabaseInsert.mockResolvedValue({ data: [], error: null });
    await vencerEsperas();
    await useSyncStore.getState().processQueue();

    expect(await localDB.sync_queue.count()).toBe(0);
    expect(await localDB.sync_dead.count()).toBe(0);
    expect(supabaseInsert).toHaveBeenLastCalledWith({
      id: 'v-red',
      total: 100,
    });
    // De aquí sale la cuenta que Auditoría da del corte (H78).
    expect(tareasSubidas()).toBe(antes + 1);
  });

  it('un rechazo del servidor sí la manda a la cola muerta a la primera', async () => {
    await encolarVenta('v-rls');
    supabaseInsert.mockResolvedValue({
      data: null,
      status: 403,
      error: { message: 'new row violates row-level security', code: '42501' },
    });

    await useSyncStore.getState().processQueue();

    const muertas = await localDB.sync_dead.toArray();
    expect(muertas).toHaveLength(1);
    expect(muertas[0].motivo).toMatch(/^permanente/);
  });

  it('un 500 repetido sigue contando intentos y acaba en la cola muerta', async () => {
    await encolarVenta('v-500');
    supabaseInsert.mockResolvedValue({
      data: null,
      status: 500,
      error: { message: 'Internal Server Error', code: '' },
    });

    for (let i = 0; i < 5; i++) {
      await vencerEsperas();
      await useSyncStore.getState().processQueue();
    }

    const muertas = await localDB.sync_dead.toArray();
    expect(muertas).toHaveLength(1);
    expect(muertas[0].motivo).toBe('reintentos_agotados');
  });
});

describe('H37 — lo que ya murió por red se rescata solo', () => {
  it('la cola rescata lo muerto por red y deja lo que rechazó el servidor', async () => {
    const base = {
      tabla: 'ventas',
      metodo: 'insert',
      estado: 'dead',
      intentos: 5,
      createdAt: Date.now(),
      fecha_error: new Date().toISOString(),
    };
    await localDB.sync_dead.bulkAdd([
      {
        ...base,
        data: { id: 'v-red', total: 1 },
        motivo: 'reintentos_agotados',
        lastError: 'TypeError: Failed to fetch',
      },
      {
        ...base,
        data: { id: 'v-rls', total: 2 },
        motivo: 'permanente (42501)',
        lastError: 'new row violates row-level security',
      },
      {
        ...base,
        data: { id: 'v-500', total: 3 },
        motivo: 'reintentos_agotados',
        lastError: 'Internal Server Error',
      },
    ]);

    await useSyncStore.getState().processQueue();

    expect(supabaseInsert).toHaveBeenCalledTimes(1);
    expect(supabaseInsert).toHaveBeenCalledWith({ id: 'v-red', total: 1 });
    const quedan = (await localDB.sync_dead.toArray()).map((d) => d.data.id);
    expect(quedan.sort()).toEqual(['v-500', 'v-rls']);
    expect(await localDB.sync_queue.count()).toBe(0);
    expect(useSyncStore.getState().deadTasks).toBe(2);
  });
});

describe('H37 — la cola se despierta sola', () => {
  it('tras un fallo de red vuelve a intentar sin que nadie la llame', async () => {
    await encolarVenta('v-sola');
    supabaseInsert.mockResolvedValueOnce(SIN_RED);

    await useSyncStore.getState().processQueue();
    expect(await localDB.sync_queue.count()).toBe(1);

    // Nadie vuelve a llamar a processQueue: ni venta nueva, ni evento
    // 'online', ni recarga. El primer reintento es al segundo.
    await vi.waitFor(
      async () => {
        expect(await localDB.sync_queue.count()).toBe(0);
      },
      { timeout: 3000, interval: 100 },
    );
    expect(supabaseInsert).toHaveBeenCalledTimes(2);
  });

  it('sin sesión no se despierta: como anónimo el RLS la mataría', async () => {
    await encolarVenta('v-anon');
    supabaseInsert.mockResolvedValueOnce(SIN_RED);

    await useSyncStore.getState().processQueue();
    sesion.restauranteId = null; // cerró sesión con la venta en espera

    await new Promise((r) => setTimeout(r, 1500));
    expect(supabaseInsert).toHaveBeenCalledTimes(1);
    expect(await localDB.sync_queue.count()).toBe(1);
    expect(await localDB.sync_dead.count()).toBe(0);
  });

  it('mientras espera la red, el almacén dice cuántas siguen esperando', async () => {
    await encolarVenta('v-1');
    await encolarVenta('v-2');
    supabaseInsert.mockResolvedValue(SIN_RED);

    await useSyncStore.getState().processQueue();

    expect(useSyncStore.getState().esperandoRed).toBe(2);
    expect(useSyncStore.getState().deadTasks).toBe(0);
  });
});
