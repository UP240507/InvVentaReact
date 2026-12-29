// El orden del recorrido y lo que enseña cuando falla (0.3.20).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  pasos: [],
  viva: true,
  cortada: false,
  releido: { distintas: 0 },
  hay: true,
  rid: 'r1',
}));
const paso = (n, r) => async () => {
  h.pasos.push(n);
  return typeof r === 'function' ? r() : r;
};
vi.mock('./useAppStore', () => ({
  useAppStore: {
    getState: () => ({
      asegurarCanal: paso('canal', true),
      releerServicio: paso('leer', () => h.releido),
    }),
  },
}));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: {
    getState: () => ({
      restauranteId: h.rid,
      verificarSesionViva: paso('sesion', () => h.viva),
      _expulsarSesionMuerta: paso('fuera', () => {
        h.rid = null;
      }),
    }),
  },
}));
vi.mock('./useSyncStore', () => ({
  MENSAJE_FUERA: 'fuera',
  sesionCortada: async () => h.cortada,
  useSyncStore: {
    getState: () => ({
      subirPendiente: paso('subir'),
      respaldarPendientes: async () => {},
    }),
  },
}));
vi.mock('../lib/Conexion', () => ({ hayInternet: () => h.hay }));

import { ponerseAlDia } from './ponerseAlDia';
import { useConexionStore } from './useConexionStore';

const puesta = () => useConexionStore.getState().puesta;

beforeEach(() => {
  Object.assign(h, {
    pasos: [],
    viva: true,
    cortada: false,
    releido: { distintas: 0 },
    hay: true,
    rid: 'r1',
  });
  useConexionStore.setState({ puesta: null });
});

describe('ponerse al día', () => {
  it('primero sube y después lee', async () => {
    expect(await ponerseAlDia()).toBe(true);
    expect(h.pasos).toEqual(['sesion', 'canal', 'subir', 'leer']);
    expect(puesta()).toBeNull();
  });

  it('si la base cerró la sesión, sale y no sube nada', async () => {
    h.cortada = true;
    expect(await ponerseAlDia()).toBe(false);
    expect(h.pasos).toEqual(['sesion', 'fuera']);
    expect(puesta()).toBeNull();
  });

  it('si no se pudo leer habiendo internet, lo dice', async () => {
    h.releido = null;
    expect(await ponerseAlDia()).toBe(false);
    expect(puesta()).toBe('fallo');
  });

  it('si el internet se volvió a ir, no: ya lo dice la otra franja', async () => {
    h.releido = null;
    h.hay = false;
    await ponerseAlDia();
    expect(puesta()).toBeNull();
  });
});
