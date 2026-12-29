// @vitest-environment jsdom
// Volver de un corte, con el almacén y supabase-js de verdad contra un servidor
// de mentira (0.3.20, H49). Con el cliente simulado no se vería lo que importa:
// que quitar el único canal tumba al que se abra detrás.
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import WS, { WebSocketServer } from 'ws';
import { createClient } from '@supabase/supabase-js';
import { server } from '../test/Mswserver';

const h = vi.hoisted(() => ({
  cliente: null,
  auth: {
    restauranteId: 'r1',
    user: { id: 'u1' },
    verificarSesionViva: async () => true,
    _expulsarSesionMuerta: () => {},
  },
}));
vi.mock('../api/supabase', () => ({
  get supabase() {
    return h.cliente;
  },
}));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => h.auth },
}));
const s = {
  red: true,
  noSube: null,
  tablas: {},
  alLeer: null,
  leidas: [],
  sockets: new Set(),
};
let srv, wss, app, sync, base, ponerseAlDia, conexion, revisarElServicio;

const avisar = (table, type, record) => {
  for (const c of s.sockets)
    for (const [topic, filtros] of c.canales)
      c.manda(null, null, topic, 'postgres_changes', {
        ids: filtros.filter((x) => x.table === table).map((x) => x.id),
        data: {
          schema: 'public',
          table,
          type,
          commit_timestamp: 'x',
          columns: Object.keys(record).map((name) => ({ name, type: 'text' })),
          record,
          old_record: {},
          errors: null,
        },
      });
};
const estadoDelCanal = () => app.getState()._kdsChannel?.state;
const ids = (clave) => app.getState()[clave].map((f) => f.id);
const tirarLaRed = () => {
  s.red = false;
  for (const c of s.sockets) c.terminate();
};
const cerrarElCanal = async () => {
  for (const c of s.sockets)
    for (const topic of c.canales.keys())
      c.manda(null, null, topic, 'phx_close', {});
  await vi.waitFor(() => expect(estadoDelCanal()).toBe('closed'));
};
const M = (id, estado) => ({ id, estado, restaurante_id: 'r1' });

beforeAll(async () => {
  server.close(); // este archivo trae su propio servidor
  srv = http.createServer((q, r) => {
    if (!s.red) return q.socket.destroy();
    r.setHeader('access-control-allow-origin', '*');
    r.setHeader('access-control-allow-headers', '*');
    r.setHeader('access-control-allow-methods', '*');
    if (q.method === 'OPTIONS') return r.end();
    const t = q.url.split('?')[0].replace('/rest/v1/', '');
    r.setHeader('content-type', 'application/json');
    if (q.method === 'GET') {
      s.leidas.push(t);
      const filas = s.tablas[t] || [];
      const unaSola = /pgrst\.object/.test(q.headers.accept);
      const cuerpo = JSON.stringify(unaSola ? (filas[0] ?? null) : filas);
      return void Promise.resolve(s.alLeer?.(t)).then(() => r.end(cuerpo));
    }
    if (t === s.noSube) return q.socket.destroy();
    r.end(t === 'rpc/sesion_viva' ? 'true' : '[]');
  });
  wss = new WebSocketServer({ server: srv });
  wss.on('connection', (c) => {
    if (!s.red) return c.terminate();
    s.sockets.add(c);
    c.canales = new Map();
    c.on('close', () => s.sockets.delete(c));
    c.manda = (...m) => c.send(JSON.stringify(m));
    c.on('message', (m) => {
      const [jr, ref, topic, evento, datos] = JSON.parse(m);
      let response = {};
      if (evento === 'phx_join') {
        const filtros = (datos.config?.postgres_changes || []).map((x, i) => ({
          ...x,
          id: i + 1,
        }));
        c.canales.set(topic, filtros);
        response = { postgres_changes: filtros };
      }
      if (evento === 'phx_leave') c.canales.delete(topic);
      c.manda(jr, ref, topic, 'phx_reply', { status: 'ok', response });
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  h.cliente = createClient(`http://127.0.0.1:${srv.address().port}`, 'k', {
    realtime: { transport: WS },
    auth: { persistSession: false },
  });
  app = (await import('./useAppStore')).useAppStore;
  sync = (await import('./useSyncStore')).useSyncStore;
  base = (await import('./localDB')).localDB;
  conexion = (await import('./useConexionStore')).useConexionStore;
  ({ ponerseAlDia } = await import('./ponerseAlDia'));
  ({ revisarElServicio } = await import('../hooks/useConexion'));
  s.tablas = { mesas: [M('M1', 'libre'), M('M2', 'libre')] };
  app.setState({ mesas: s.tablas.mesas, isLoading: false });
  await app.getState().iniciarSuscripcionKDS();
  await vi.waitFor(() => expect(estadoDelCanal()).toBe('joined'));
});
afterAll(() => {
  void h.cliente.removeAllChannels();
  for (const c of s.sockets) c.terminate();
  wss.close();
  srv.close();
});

describe('volver de un corte', () => {
  it('se va la ronda entregada, llega lo nuevo y no se pisa lo que no ha subido', async () => {
    avisar('comandas', 'INSERT', M('C1', 'pendiente'));
    await vi.waitFor(() => expect(ids('comandas_activas')).toEqual(['C1']));

    tirarLaRed();
    app.setState({ mesas: [M('M1', 'ocupada'), M('M2', 'libre')] });
    await sync.getState().enqueueAction('mesas', 'upsert', M('M1', 'ocupada'));
    s.tablas.comandas = [M('C2', 'pendiente')];
    s.tablas.mesas = [M('M1', 'libre'), M('M2', 'por_cobrar')];
    s.tablas.recados = [{ id: 'R1', restaurante_id: 'r1' }];
    // La mesa sigue sin poder subir: es el caso en que se pisaba.
    s.noSube = 'mesas';
    s.red = true;

    expect(await ponerseAlDia()).toBe(true);
    expect(conexion.getState().puesta).toBeNull();
    expect(estadoDelCanal()).toBe('joined');
    expect(ids('comandas_activas')).toEqual(['C2']);
    expect(ids('recados')).toEqual(['R1']);
    expect(app.getState().mesas.map((m) => m.estado)).toEqual([
      'ocupada',
      'por_cobrar',
    ]);
    // La copia del aparato quedó igual que la pantalla.
    expect((await base.comandas.toArray()).map((c) => c.id)).toEqual(['C2']);
    expect((await base.mesas.get('M1')).estado).toBe('ocupada');
  }, 40_000);

  it('una ronda que entra mientras se lee no se pierde', async () => {
    s.alLeer = async (t) => {
      if (t !== 'comandas') return;
      avisar('comandas', 'INSERT', M('C3', 'pendiente'));
      await vi.waitFor(() => expect(ids('comandas_activas')).toContain('C3'));
    };
    await app.getState().releerServicio();
    s.alLeer = null;
    expect(ids('comandas_activas')).toContain('C3');
    s.tablas.comandas = [M('C2', 'pendiente'), M('C3', 'pendiente')];
  });

  it('una sesión caída contesta listas vacías: no vacía la pantalla', async () => {
    const antes = s.tablas;
    s.tablas = {};
    expect(await app.getState().releerServicio()).toBeNull();
    expect(ids('mesas')).toEqual(['M1', 'M2']);
    s.tablas = antes;
  });
});

describe('el canal', () => {
  it('uno que cerró el servidor se cambia por otro que sí oye', async () => {
    await cerrarElCanal();
    expect(await revisarElServicio(0)).toBe(0);
    expect(estadoDelCanal()).toBe('joined');
    // El viejo se quita después: que no se lleve al nuevo.
    await new Promise((r) => setTimeout(r, 400));
    avisar('comandas', 'INSERT', M('C4', 'pendiente'));
    await vi.waitFor(() => expect(ids('comandas_activas')).toContain('C4'));
    s.tablas.comandas = [...s.tablas.comandas, M('C4', 'pendiente')];
  });

  it('uno que dice estar vivo y no avisa se cambia a la segunda revisión', async () => {
    const viejo = app.getState()._kdsChannel;
    expect(await revisarElServicio(0)).toBe(0);
    s.tablas.comandas = [...s.tablas.comandas, M('C5', 'pendiente')];
    expect(await revisarElServicio(0)).toBe(1);
    expect(ids('comandas_activas')).toContain('C5');
    expect(app.getState()._kdsChannel).toBe(viejo);
    s.tablas.comandas = [...s.tablas.comandas, M('C6', 'pendiente')];
    expect(await revisarElServicio(1)).toBe(0);
    expect(app.getState()._kdsChannel).not.toBe(viejo);
    await new Promise((r) => setTimeout(r, 400));
    avisar('comandas', 'INSERT', M('C7', 'pendiente'));
    await vi.waitFor(() => expect(ids('comandas_activas')).toContain('C7'));
    s.tablas.comandas = [...s.tablas.comandas, M('C7', 'pendiente')];
  });

  it('si nada cambió, la pantalla no se repinta', async () => {
    await revisarElServicio(0);
    const { comandas_activas, mesas, recados, turnos } = app.getState();
    await revisarElServicio(0);
    expect(app.getState().comandas_activas).toBe(comandas_activas);
    expect(app.getState().mesas).toBe(mesas);
    expect(app.getState().recados).toBe(recados);
    expect(app.getState().turnos).toBe(turnos);
  });
});

it('al abrir la app sube lo que quedó en la cola', async () => {
  s.noSube = null;
  await base.sync_queue.clear();
  await base.sync_queue.add({
    tabla: 'auditoria',
    metodo: 'insert',
    data: { id: 'A1', restaurante_id: 'r1' },
    estado: 'pending',
    createdAt: 1,
    attempts: 0,
  });
  s.tablas.configuracion = [{ id: 'cfg', restaurante_id: 'r1' }];
  app.setState({ _ultimoFetchOk: 0 });
  await app.getState().fetchInitialData();
  await vi.waitFor(async () => expect(await base.sync_queue.count()).toBe(0));
});

it('recargar con una mesa sin subir la deja como está aquí', async () => {
  s.noSube = 'mesas';
  await sync.getState().enqueueAction('mesas', 'upsert', M('M1', 'ocupada'));
  await base.mesas.where('id').equals('M2').delete();
  app.setState({ mesas: [], _ultimoFetchOk: 0 });
  await app.getState().fetchInitialData();
  expect(app.getState().mesas.find((m) => m.id === 'M1').estado).toBe(
    'ocupada',
  );
  // Y la copia se guarda ya combinada.
  expect((await base.mesas.toArray()).map((m) => m.estado)).toEqual([
    'ocupada',
    'por_cobrar',
  ]);
});
