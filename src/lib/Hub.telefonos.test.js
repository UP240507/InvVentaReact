// @vitest-environment jsdom
// H32 (0.3.10): lo que la app le pide al hub para sacar a los teléfonos.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  soyEmparejado,
  decirSesionAlHub,
  revocarDispositivo,
  pausarImpresion,
  guardarToken,
} from './Hub';

const responde = (status, cuerpo = {}) =>
  vi.fn(() =>
    Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(cuerpo),
    }),
  );

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete window.__TAURI_INTERNALS__;
});

describe('soyEmparejado', () => {
  it('sin token ni pregunta: no está emparejado', async () => {
    const f = responde(200);
    vi.stubGlobal('fetch', f);
    expect(await soyEmparejado()).toEqual({
      emparejado: false,
      alcanzable: null,
    });
    expect(f).not.toHaveBeenCalled();
  });

  it('con un token que el hub reconoce: sí, y pregunta con ese token', async () => {
    guardarToken('t-propio');
    const f = responde(200, { ok: true, id: 'dev-1', nombre: 'Tel Ana' });
    vi.stubGlobal('fetch', f);
    expect((await soyEmparejado()).emparejado).toBe(true);
    const [url, op] = f.mock.calls[0];
    expect(url).toMatch(/\/hub\/dispositivos\/yo$/);
    expect(op.headers['x-invventa-token']).toBe('t-propio');
  });

  it('revocado: el hub contesta 401 y se distingue de «la caja no contesta»', async () => {
    guardarToken('t-revocado');
    vi.stubGlobal('fetch', responde(401, { ok: false }));
    expect(await soyEmparejado()).toEqual({
      emparejado: false,
      alcanzable: true,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('ECONNREFUSED'))),
    );
    expect(await soyEmparejado()).toEqual({
      emparejado: false,
      alcanzable: false,
    });
  });
});

describe('decirSesionAlHub', () => {
  it('manda la sesión con el token del teléfono', async () => {
    guardarToken('t-propio');
    const f = responde(200, { ok: true });
    vi.stubGlobal('fetch', f);
    await decirSesionAlHub('sesion-1');
    const [url, op] = f.mock.calls[0];
    expect(url).toMatch(/\/hub\/dispositivos\/sesion$/);
    expect(JSON.parse(op.body)).toEqual({ sesion: 'sesion-1' });
  });

  it('sin token no hay nada que decir', async () => {
    const f = responde(200);
    vi.stubGlobal('fetch', f);
    await decirSesionAlHub('sesion-1');
    expect(f).not.toHaveBeenCalled();
  });
});

describe('en la caja', () => {
  it('revocar devuelve la sesión que el hub tenía de ese teléfono', async () => {
    window.__TAURI_INTERNALS__ = {
      invoke: vi.fn(async () => ({ revocado: true, sesion: 's-ana' })),
    };
    expect(await revocarDispositivo('dev-1')).toEqual({
      ok: true,
      revocado: true,
      sesion: 's-ana',
    });
  });

  it('con un hub de antes (devuelve un booleano) revoca sin sesión', async () => {
    window.__TAURI_INTERNALS__ = { invoke: vi.fn(async () => true) };
    expect(await revocarDispositivo('dev-1')).toEqual({
      ok: true,
      revocado: true,
      sesion: null,
    });
  });

  it('la pausa se pide por comando de Tauri', async () => {
    const invoke = vi.fn(async () => true);
    window.__TAURI_INTERNALS__ = { invoke };
    await pausarImpresion(true);
    expect(invoke).toHaveBeenCalledWith('hub_pausar', { pausada: true });
  });

  it('un teléfono no puede pausar', async () => {
    expect((await pausarImpresion(true)).ok).toBe(false);
  });
});
