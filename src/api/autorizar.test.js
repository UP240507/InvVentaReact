import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ app: {}, auth: {}, verificar: null, toast: null }));
vi.mock('../store/useAppStore', () => ({
  useAppStore: { getState: () => h.app },
}));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => h.auth },
}));
vi.mock('./verificarPin', async () => {
  const real = await vi.importActual('./verificarPin');
  return { ...real, verificarPin: (...a) => h.verificar(...a) };
});

import { autorizar } from './autorizar';
import { PinFrenado } from './verificarPin';

const ROLES = [
  { rol: 'Gerente', capacidades: { autoriza_descuentos: true, elevado: true } },
  { rol: 'Mesero', capacidades: { autoriza_descuentos: false } },
];

// Los PIN son INVENTADOS. Desde la 0.3.9 el aparato no los tiene: la prueba
// hace de caja y dice de quién es cada uno.
const DUENOS = { 246802: 1, 135791: 2 };

describe('autorizar', () => {
  beforeEach(() => {
    h.toast = vi.fn();
    h.app = {
      staff: [
        { id: 1, nombre: 'Ana', rol: 'Gerente', activo: true },
        { id: 2, nombre: 'Beto', rol: 'Mesero', activo: true },
      ],
      roles_permisos: ROLES,
      showToast: h.toast,
    };
    h.auth = { user: { rol: 'Mesero' } };
    h.verificar = vi.fn(async (pin) =>
      DUENOS[pin] ? { tabla: 'staff', id: DUENOS[pin], tipo: 'acceso' } : null,
    );
  });

  it('pregunta de quién es el PIN y decide con las capacidades', async () => {
    const quien = await autorizar({ pin: '246802', flag: 'autoriza_descuentos' });
    expect(quien?.nombre).toBe('Ana');
    expect(h.verificar).toHaveBeenCalledWith('246802', { elevado: false });
  });

  it('un PIN sin la capacidad no autoriza', async () => {
    expect(await autorizar({ pin: '135791', flag: 'autoriza_descuentos' })).toBe(null);
  });

  it('lee el store en cada llamada, no una copia vieja', async () => {
    // Si alguien se da de baja con la pantalla abierta, su PIN deja de servir.
    h.app.staff[0].activo = false;
    expect(await autorizar({ pin: '246802', flag: 'autoriza_descuentos' })).toBe(null);
  });

  it('un puesto alto pide el freno corto', async () => {
    h.auth = { user: { rol: 'Gerente' } };
    await autorizar({ pin: '246802', flag: 'autoriza_descuentos' });
    expect(h.verificar).toHaveBeenCalledWith('246802', { elevado: true });
  });

  it('el freno avisa cuánto falta y no revienta la pantalla', async () => {
    h.verificar = vi.fn(async () => {
      throw new PinFrenado(42);
    });
    expect(await autorizar({ pin: '246802', flag: 'autoriza_descuentos' })).toBe(null);
    expect(h.toast).toHaveBeenCalledWith(expect.stringContaining('42'), 'error');
  });
});
