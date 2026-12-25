// A quién le pregunta el aparato de quién es un PIN (0.3.9, S2).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  tauri: false,
  token: '',
  hub: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock('../lib/Hub', () => ({
  enTauri: () => h.tauri,
  leerToken: () => h.token,
  verificarPinEnHub: (...a) => h.hub(...a),
}));
vi.mock('./supabase', () => ({ supabase: { rpc: (...a) => h.rpc(...a) } }));

import { verificarPin, PinFrenado } from './verificarPin';

const ANA = { tabla: 'staff', id: 1, tipo: 'acceso' };

beforeEach(() => {
  h.tauri = false;
  h.token = '';
  h.hub = vi.fn(async () => ({ ok: true, persona: ANA }));
  h.rpc = vi.fn(async () => ({ data: [ANA], error: null }));
});

describe('verificarPin', () => {
  it('un teléfono emparejado le pregunta a la caja, no a la base', async () => {
    h.token = 'tel-1';
    expect(await verificarPin('246802')).toEqual(ANA);
    expect(h.hub).toHaveBeenCalledWith({ pin: '246802', elevado: false });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('la caja pregunta a su hub', async () => {
    h.tauri = true;
    await verificarPin('246802', { elevado: true });
    expect(h.hub).toHaveBeenCalledWith({ pin: '246802', elevado: true });
  });

  it('la caja dice "nadie" y, con red, decide la base (H58)', async () => {
    // Un PIN nuevo que la plantilla del hub todavía no trae no se queda fuera.
    h.token = 'tel-1';
    h.hub = vi.fn(async () => ({ ok: true, persona: null }));
    expect(await verificarPin('246802')).toEqual(ANA);
    expect(h.rpc).toHaveBeenCalledWith('verificar_pin', { p_pin: '246802' });
  });

  it('la caja dice "nadie" sin red: nadie, sin intentar la base', async () => {
    h.token = 'tel-1';
    h.hub = vi.fn(async () => ({ ok: true, persona: null }));
    const antes = Object.getOwnPropertyDescriptor(navigator, 'onLine');
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    try {
      expect(await verificarPin('000000')).toBeNull();
      expect(h.rpc).not.toHaveBeenCalled();
    } finally {
      if (antes) Object.defineProperty(navigator, 'onLine', antes);
      else delete navigator.onLine;
    }
  });

  it('el freno de la caja se lanza con los segundos', async () => {
    h.token = 'tel-1';
    h.hub = vi.fn(async () => ({ ok: false, status: 429, frenado: true, segundos: 41 }));
    await expect(verificarPin('000000')).rejects.toMatchObject({
      name: 'PinFrenado',
      segundos: 41,
    });
  });

  it('si la caja no contesta, pregunta a la base', async () => {
    h.token = 'tel-1';
    h.hub = vi.fn(async () => ({ ok: false, error: 'el hub no respondió' }));
    expect(await verificarPin('246802')).toEqual(ANA);
    expect(h.rpc).toHaveBeenCalledWith('verificar_pin', { p_pin: '246802' });
  });

  it('sin hub, a la base; y su freno también se lanza', async () => {
    expect(await verificarPin('246802')).toEqual(ANA);
    expect(h.hub).not.toHaveBeenCalled();
    h.rpc = vi.fn(async () => ({
      data: null,
      error: { code: 'P0429', message: 'Demasiados intentos. Espera 60 segundos.' },
    }));
    const e = await verificarPin('246802').catch((x) => x);
    expect(e).toBeInstanceOf(PinFrenado);
    expect(e.segundos).toBe(60);
  });

  it('un PIN corto ni se pregunta: no gasta un intento del freno', async () => {
    h.token = 'tel-1';
    expect(await verificarPin('12')).toBeNull();
    expect(h.hub).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
