// @vitest-environment jsdom
// jsdom a propósito: arrastra lib/Hub, que lee localStorage y window.location.
/**
 * H32 y D7 (0.3.10): la cola con la sesión cortada, y el método `patch`.
 *
 *  1. Al cerrar el turno la base corta la sesión del teléfono, y la RLS
 *     rechaza todo con 42501. La cola lo tomaba por permanente y lo mandaba a
 *     la muerta: las ventas que el teléfono no alcanzó a subir se perdían de
 *     vista. Con la sesión cortada la tarea se queda en la cola.
 *  2. `patch` sube sólo los campos que cambiaron con `update`, no la fila
 *     entera con `upsert` (que es lo que hace `update` en esta cola).
 */

import 'fake-indexeddb/auto';

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const supabaseRpc = vi.fn();
const supabaseInsert = vi.fn();
const supabaseUpsert = vi.fn();
const supabaseUpdate = vi.fn();
const filtroEq = vi.fn();
const filtroIn = vi.fn();

vi.mock('../api/supabase', () => ({
  supabase: {
    rpc: (...a) => supabaseRpc(...a),
    from: (tabla) => ({
      insert: (...a) => supabaseInsert(tabla, ...a),
      upsert: (...a) => supabaseUpsert(tabla, ...a),
      update: (campos) => {
        supabaseUpdate(tabla, campos);
        return {
          eq: (...a) => filtroEq(...a),
          in: (...a) => filtroIn(...a),
        };
      },
      delete: () => ({ eq: vi.fn() }),
    }),
  },
}));

const expulsar = vi.fn();
const sesion = vi.hoisted(() => ({ restauranteId: 'rest-1' }));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: {
    getState: () => ({ ...sesion, _expulsarSesionMuerta: expulsar }),
  },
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
import { useSyncStore, sesionCortada } from './useSyncStore';

const RLS = {
  data: null,
  error: {
    message: 'new row violates row-level security policy',
    code: '42501',
    details: '',
  },
  status: 403,
};

async function encolar(tabla, metodo, data) {
  await localDB.sync_queue.add({
    tabla,
    metodo,
    data,
    estado: 'pending',
    intentos: 0,
    nextAttemptAt: null,
    createdAt: Date.now(),
  });
}

// `sesion_viva` contesta según la prueba; lo demás que pase por rpc, vacío.
function sesionViva(valor) {
  supabaseRpc.mockImplementation(async (nombre) =>
    nombre === 'sesion_viva'
      ? { data: valor, error: null }
      : { data: [], error: null },
  );
}

beforeEach(async () => {
  await localDB.sync_queue.clear();
  await localDB.sync_dead.clear();
  await localDB.ventas.clear();
  useSyncStore.setState({
    isProcessingQueue: false,
    isOffline: false,
    pendingTasks: 0,
    deadTasks: 0,
  });
  sesionViva(true);
  supabaseInsert.mockResolvedValue({ data: [], error: null });
  supabaseUpsert.mockResolvedValue({ data: [], error: null });
  filtroEq.mockResolvedValue({ data: [], error: null });
  filtroIn.mockResolvedValue({ data: [], error: null });
});

afterEach(() => {
  useSyncStore.getState().detenerReintentos?.();
  vi.clearAllMocks();
});

describe('H32 — con la sesión cortada, la cola no pierde nada', () => {
  it('no sube, no manda a la muerta y saca al aparato al PIN', async () => {
    await encolar('ventas', 'insert', { id: 'v-1', total: 100 });
    sesionViva(false);
    supabaseInsert.mockResolvedValue(RLS);

    await useSyncStore.getState().processQueue();

    expect(await localDB.sync_dead.count()).toBe(0);
    expect(await localDB.sync_queue.count()).toBe(1);
    expect(supabaseInsert).not.toHaveBeenCalled();
    expect(expulsar).toHaveBeenCalled();
  });

  it('si la sesión muere a media pasada, el 42501 deja la tarea en la cola', async () => {
    await encolar('ventas', 'insert', { id: 'v-2', total: 100 });
    // Viva al empezar, muerta al preguntar otra vez tras el rechazo.
    supabaseRpc
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValue({ data: false, error: null });
    supabaseInsert.mockResolvedValue(RLS);

    await useSyncStore.getState().processQueue();

    expect(await localDB.sync_dead.count()).toBe(0);
    const [t] = await localDB.sync_queue.toArray();
    expect(t.estado).toBe('pending');
    expect(t.intentos || 0).toBe(0);
  });

  it('con la sesión viva, un 42501 sigue siendo permanente', async () => {
    await encolar('ventas', 'insert', { id: 'v-3', total: 100 });
    supabaseInsert.mockResolvedValue(RLS);

    await useSyncStore.getState().processQueue();

    expect(await localDB.sync_dead.count()).toBe(1);
    expect(expulsar).not.toHaveBeenCalled();
  });

  it('tras la expulsión el cliente queda sin sesión: lo pendiente espera, no muere', async () => {
    // Lo que vio la E2E 06: la auditoría del cierre se quedó en la cola, la
    // expulsión dejó al cliente anónimo y la siguiente pasada la mató con
    // 42501 porque `sesion_viva` ya no contesta a un anónimo.
    await encolar('auditoria', 'insert', { id: 1, accion: 'CIERRE_TURNO' });
    supabaseRpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'permission denied for function' },
    });
    supabaseInsert.mockResolvedValue(RLS);

    await useSyncStore.getState().processQueue();

    expect(await localDB.sync_dead.count()).toBe(0);
    expect(await localDB.sync_queue.count()).toBe(1);
    expect(supabaseInsert).not.toHaveBeenCalled();
    expect(expulsar).not.toHaveBeenCalled();
  });

  it('si el cliente pierde la sesión a media pasada, el 42501 no mata la tarea', async () => {
    await encolar('auditoria', 'insert', { id: 2, accion: 'ARQUEO_DECLARADO' });
    supabaseRpc
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValue({
        data: null,
        error: { code: '42501', message: 'permission denied for function' },
      });
    supabaseInsert.mockResolvedValue(RLS);

    await useSyncStore.getState().processQueue();

    expect(await localDB.sync_dead.count()).toBe(0);
    const [t] = await localDB.sync_queue.toArray();
    expect(t.estado).toBe('pending');
  });

  it('sin red, o contra una base sin la función, no da la sesión por cortada', async () => {
    supabaseRpc.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect(await sesionCortada()).toBe(false);
    supabaseRpc.mockRejectedValue(new Error('Failed to fetch'));
    expect(await sesionCortada()).toBe(false);
  });
});

describe('D7 — patch sube sólo lo que cambió', () => {
  it('por id, con update y no con upsert', async () => {
    await encolar('configuracion', 'patch', {
      filtro: { id: 7 },
      campos: { recado_escala_seg: 90 },
    });

    await useSyncStore.getState().processQueue();

    expect(supabaseUpsert).not.toHaveBeenCalled();
    expect(supabaseUpdate).toHaveBeenCalledWith('configuracion', {
      recado_escala_seg: 90,
    });
    expect(filtroEq).toHaveBeenCalledWith('id', 7);
    expect(await localDB.sync_queue.count()).toBe(0);
  });

  it('por lista de ids (el sello del Propinero)', async () => {
    await encolar('ventas', 'patch', {
      filtro: { ids: ['a', 'b'] },
      campos: { reparto_id: 'r-1' },
    });

    await useSyncStore.getState().processQueue();

    expect(supabaseUpdate).toHaveBeenCalledWith('ventas', {
      reparto_id: 'r-1',
    });
    expect(filtroIn).toHaveBeenCalledWith('id', ['a', 'b']);
  });

  it('enqueueAction aplica el patch a la copia local sin tocar lo demás', async () => {
    await localDB.ventas.put({ id: 'a', total: 50, reparto_id: null });
    await useSyncStore.getState().enqueueAction('ventas', 'patch', {
      filtro: { ids: ['a'] },
      campos: { reparto_id: 'r-9' },
    });
    const v = await localDB.ventas.get('a');
    expect(v).toEqual({ id: 'a', total: 50, reparto_id: 'r-9' });
  });

  it('una tabla que sólo vive en la base se encola sin romper', async () => {
    await useSyncStore.getState().enqueueAction('revocaciones', 'insert', {
      id: 'x',
      session_id: 's',
    });
    const [t] = await localDB.sync_queue.toArray();
    expect(t.tabla).toBe('revocaciones');
  });
});
