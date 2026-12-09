// @vitest-environment jsdom
// jsdom a propósito: arrastra lib/Hub, que lee localStorage y window.location.
// Mismo andamio que useSyncStore.avisoSubida.test.js.
//
// ── LO QUE DEFIENDE (H52, 0.3.12) ───────────────────────────────────────────
// Lo que cuenta dinero o tiempo lleva `hora_estado`: `ok` si la hora salió del
// reloj anclado a la base, `sin_verificar` si no (D4). Se estampa al encolar,
// que es el momento del hecho: lo hecho sin red sube tarde, y para entonces el
// reloj ya puede estar anclado y diría `ok` de una hora que no lo era.
import 'fake-indexeddb/auto';

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ subidas: [] }));

vi.mock('../api/supabase', () => ({
  supabase: {
    rpc: async () => ({ data: [], error: null }),
    from: (tabla) => ({
      insert: async (fila) => {
        h.subidas.push({ tabla, fila });
        return { data: [], error: null };
      },
      upsert: async (fila) => {
        h.subidas.push({ tabla, fila });
        return { data: [], error: null };
      },
      delete: () => ({ eq: async () => ({ data: [], error: null }) }),
    }),
  },
}));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ restauranteId: 'rest-1' }) },
}));
vi.mock('./useAppStore', () => ({
  useAppStore: {
    getState: () => ({ productos: [], showToast: () => {} }),
    setState: vi.fn(),
  },
}));
vi.mock('../lib/Inventario', () => ({ construirDeltasStock: () => [] }));

import { localDB } from './localDB';
import { useSyncStore } from './useSyncStore';
import { __probarReloj, __relojReal, sincronizar } from '../lib/Reloj';

const enCola = async () =>
  (await localDB.sync_queue.toArray()).map((t) => t.data);

beforeEach(async () => {
  h.subidas.length = 0;
  await localDB.sync_queue.clear();
  await localDB.asistencias.clear();
  await localDB.clientes?.clear?.();
  // Offline: que la cola no suba y se pueda leer lo encolado.
  useSyncStore.setState({
    isProcessingQueue: true,
    isOffline: true,
    pendingTasks: 0,
  });
});
afterEach(() => __relojReal());

describe('hora_estado al encolar', () => {
  it('sin ancla con la base, la marca va sin verificar', async () => {
    __probarReloj({ aparato: () => 1_000_000, mono: () => 1 });
    await useSyncStore
      .getState()
      .enqueueAction('asistencias', 'insert', { id: 1, tipo: 'entrada' });
    expect((await enCola())[0].hora_estado).toBe('sin_verificar');
  });

  it('con ancla, va ok', async () => {
    __probarReloj({ aparato: () => 1_000_000, mono: () => 1 });
    await sincronizar(async () => new Date(1_000_000).toISOString());
    await useSyncStore
      .getState()
      .enqueueAction('ventas', 'insert', { id: 2, total: 10 });
    expect((await enCola())[0].hora_estado).toBe('ok');
  });

  it('no toca lo que ya trae estado ni las tablas sin la columna', async () => {
    __probarReloj({ aparato: () => 1_000_000, mono: () => 1 });
    await useSyncStore
      .getState()
      .enqueueAction('turnos', 'upsert', { id: 't', hora_estado: 'ok' });
    await useSyncStore
      .getState()
      .enqueueAction('clientes', 'upsert', { id: 'c', nombre: 'Ana' });
    const [turno, cliente] = await enCola();
    expect(turno.hora_estado).toBe('ok');
    expect(cliente).not.toHaveProperty('hora_estado');
  });
});
