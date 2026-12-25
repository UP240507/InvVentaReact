// La contraseña del dueño abre una sesión aparte: la de la caja no se toca.
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => ({ clientes: [], entrar: null, rpc: null }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: (_u, _k, op) => {
    const c = {
      op,
      auth: {
        signInWithPassword: vi.fn((...a) => h.entrar(...a)),
        signOut: vi.fn(async () => ({})),
      },
      rpc: vi.fn((...a) => h.rpc(...a)),
    };
    h.clientes.push(c);
    return c;
  },
}));
vi.mock('./supabase', () => ({ supabase: {} }));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: {
    getState: () => ({ session: { user: { email: 'dueno@local.test' } } }),
  },
}));

import { subirPrecios } from './subirPrecios';

const pedir = () =>
  subirPrecios({
    id: 'u1',
    motivo: 'm',
    regla: '8%',
    cambios: [],
    contrasena: 'c',
  });

beforeEach(() => {
  h.clientes.length = 0;
  h.entrar = async () => ({ error: null });
  h.rpc = async () => ({ data: { ok: true, productos: 1 }, error: null });
});

describe('subirPrecios', () => {
  it('la sesión aparte no se guarda y se cierra sólo ella', async () => {
    expect(await pedir()).toEqual({ ok: true, productos: 1 });
    const [c] = h.clientes;
    expect(c.op.auth).toMatchObject({
      persistSession: false,
      autoRefreshToken: false,
    });
    expect(c.op.auth.storageKey).toBeTruthy();
    // Sin 'local' cerraría todas las del dueño, la de la caja incluida.
    expect(c.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('con la contraseña mal no se pide nada a la base', async () => {
    h.entrar = async () => ({ error: { message: 'Invalid login' } });
    expect((await pedir()).error).toMatch(/contraseña no es correcta/);
    expect(h.clientes[0].rpc).not.toHaveBeenCalled();
  });

  it('un corte de red no se confunde con una contraseña mala', async () => {
    h.entrar = async () => ({
      error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch' },
    });
    expect((await pedir()).error).toMatch(/no se aplica dos veces/);
    h.entrar = async () => ({ error: null });
    h.rpc = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect((await pedir()).error).toMatch(/no se aplica dos veces/);
    expect(h.clientes[1].auth.signOut).toHaveBeenCalled();
  });
});
