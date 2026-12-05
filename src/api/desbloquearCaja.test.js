// El candado de la caja se abre con el PIN de alguien con `gestion` o con la
// contraseña de la cuenta del aparato (0.3.8).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  app: {},
  auth: {},
  signIn: vi.fn(),
}));
vi.mock('../store/useAppStore', () => ({
  useAppStore: { getState: () => h.app },
}));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => h.auth },
}));
vi.mock('./supabase', () => ({
  supabase: { auth: { signInWithPassword: h.signIn } },
}));
// Desde la 0.3.9 el aparato no tiene los PIN: la prueba hace de caja y dice
// de quién es cada uno (inventados).
const DUENOS = { 666666: 1, 111111: 2, 999999: 3 };
vi.mock('./verificarPin', async () => {
  const real = await vi.importActual('./verificarPin');
  return {
    ...real,
    verificarPin: async (pin) =>
      DUENOS[pin] ? { tabla: 'staff', id: DUENOS[pin], tipo: 'acceso' } : null,
  };
});

import { comprobarDesbloqueo } from './desbloquearCaja';

beforeEach(() => {
  h.app = {
    staff: [
      { id: 1, nombre: 'Sairi', rol: 'Gerente', activo: true },
      { id: 2, nombre: 'Lalo', rol: 'Cajero', activo: true },
      { id: 3, nombre: 'Ex', rol: 'Gerente', activo: false },
    ],
    roles_permisos: [
      { rol: 'Gerente', capacidades: { gestion: true } },
      { rol: 'Cajero', capacidades: { gestion: false } },
    ],
  };
  h.auth = {
    session: { user: { email: 'dueno@local' } },
    user: { nombre: 'Chris' },
  };
  h.signIn.mockReset();
});

describe('comprobarDesbloqueo', () => {
  it('el PIN de alguien con gestión abre', async () => {
    expect(await comprobarDesbloqueo('666666')).toBe('Sairi');
    expect(h.signIn).not.toHaveBeenCalled();
  });

  it('el PIN del cajero no abre, ni el de un gerente dado de baja', async () => {
    expect(await comprobarDesbloqueo('111111')).toBe(null);
    expect(await comprobarDesbloqueo('999999')).toBe(null);
  });

  it('la contraseña de la cuenta del aparato abre', async () => {
    h.signIn.mockResolvedValue({ error: null });
    expect(await comprobarDesbloqueo('Secreta-1')).toBe('Chris');
    expect(h.signIn).toHaveBeenCalledWith({
      email: 'dueno@local',
      password: 'Secreta-1',
    });
  });

  it('una contraseña equivocada no abre', async () => {
    h.signIn.mockResolvedValue({ error: { message: 'Invalid' } });
    expect(await comprobarDesbloqueo('mala-mala')).toBe(null);
  });

  it('vacío no abre ni pregunta', async () => {
    expect(await comprobarDesbloqueo('  ')).toBe(null);
    expect(h.signIn).not.toHaveBeenCalled();
  });
});
