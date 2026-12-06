// H32 (0.3.10): lo que hacen la caja y el teléfono cuando la base corta.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';

const h = vi.hoisted(() => ({
  auth: {},
  app: {},
  tauri: false,
  encolado: [],
  pausas: [],
  sesiones: [],
  cortada: false,
  expulsiones: [],
  pendientes: 0,
  pasadas: 0,
}));

vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: Object.assign((sel) => sel(h.auth), {
    getState: () => ({
      ...h.auth,
      _expulsarSesionMuerta: (...a) => h.expulsiones.push(a),
    }),
  }),
}));
vi.mock('../store/useAppStore', () => ({
  useAppStore: Object.assign((sel) => sel(h.app), { getState: () => h.app }),
}));
vi.mock('../store/useSyncStore', () => ({
  useSyncStore: {
    getState: () => ({
      enqueueAction: async (...a) => h.encolado.push(a),
      processQueue: async () => {
        h.pasadas += 1;
        h.pendientes = Math.max(0, h.pendientes - 1);
      },
    }),
  },
  sesionCortada: async () => h.cortada,
  tareasPorSubir: async () => h.pendientes,
  MENSAJE_FUERA: 'fuera',
}));
vi.mock('../lib/Hub', () => ({
  enTauri: () => h.tauri,
  pausarImpresion: async (p) => h.pausas.push(p),
  decirSesionAlHub: async (s) => h.sesiones.push(s),
  nombreDeEsteDispositivo: () => 'Windows · Edge',
}));

import { useTelefonosFuera, VIGILANCIA_MS } from './useTelefonosFuera';

const b64url = (o) =>
  btoa(JSON.stringify(o))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const TOKEN = `h.${b64url({ session_id: 'ses-1' })}.f`;

function Prueba() {
  useTelefonosFuera();
  return null;
}

const ROLES = [
  { rol: 'Admin', capacidades: { gestion: true, rutas: ['*'] } },
  { rol: 'Mesero', capacidades: { gestion: false, rutas: ['mesas'] } },
];

beforeEach(() => {
  h.tauri = false;
  h.cortada = false;
  h.encolado.length = 0;
  h.pausas.length = 0;
  h.sesiones.length = 0;
  h.expulsiones.length = 0;
  h.pendientes = 0;
  h.pasadas = 0;
  h.auth = {
    session: { access_token: TOKEN },
    restauranteId: 'rest-1',
    user: { rol: 'Admin' },
  };
  h.app = {
    roles_permisos: ROLES,
    isLoading: false,
    turnos: [{ id: 'T1', estado: 'abierto' }],
  };
});
afterEach(() => {
  vi.useRealTimers();
});

describe('en la caja', () => {
  beforeEach(() => {
    h.tauri = true;
  });

  it('registra su sesión como caja, por la cola', () => {
    render(<Prueba />);
    expect(h.encolado).toEqual([
      [
        'cajas',
        'upsert',
        {
          session_id: 'ses-1',
          restaurante_id: 'rest-1',
          nombre: 'Windows · Edge',
        },
      ],
    ]);
  });

  it('sin `gestion` no se registra: la base la rechazaría', () => {
    h.auth.user = { rol: 'Mesero' };
    render(<Prueba />);
    expect(h.encolado).toEqual([]);
  });

  it('pausa sin turno abierto y reanuda al abrir', () => {
    h.app.turnos = [{ id: 'T1', estado: 'cerrado' }];
    const { rerender } = render(<Prueba />);
    expect(h.pausas).toEqual([true]);
    h.app = { ...h.app, turnos: [{ id: 'T2', estado: 'abierto' }] };
    rerender(<Prueba />);
    expect(h.pausas).toEqual([true, false]);
  });

  it('no pausa mientras carga: la lista de turnos todavía viene vacía', () => {
    h.app = { ...h.app, isLoading: true, turnos: [] };
    render(<Prueba />);
    expect(h.pausas).toEqual([]);
  });

  it('no le dice su sesión al hub ni se vigila: la caja no cae', () => {
    render(<Prueba />);
    expect(h.sesiones).toEqual([]);
  });
});

describe('en el teléfono', () => {
  it('le dice al hub con qué sesión entró, y no toca la pausa', () => {
    render(<Prueba />);
    expect(h.sesiones).toEqual(['ses-1']);
    expect(h.pausas).toEqual([]);
    expect(h.encolado).toEqual([]);
  });

  it('cada minuto pregunta; si la base lo cortó, sale al PIN', async () => {
    vi.useFakeTimers();
    render(<Prueba />);
    await act(async () => {
      vi.advanceTimersByTime(VIGILANCIA_MS);
    });
    expect(h.expulsiones).toEqual([]);

    h.cortada = true;
    await act(async () => {
      vi.advanceTimersByTime(VIGILANCIA_MS);
    });
    expect(h.expulsiones).toHaveLength(1);
    expect(h.expulsiones[0][1]).toBe('fuera');
  });
});

describe('el teléfono que cerró el turno', () => {
  const empleado = () => {
    h.auth = { ...h.auth, user: { rol: 'Mesero', esEmpleado: true } };
  };
  const cerrar = (r) => {
    h.app = { ...h.app, turnos: [{ id: 'T1', estado: 'cerrado' }] };
    r.rerender(<Prueba />);
  };

  it('no sale antes de que el cierre entre en la cola', async () => {
    // El turno se ve cerrado antes de encolarse: con la cola vacía en ese
    // instante salía sin subir nada.
    vi.useFakeTimers();
    empleado();
    const r = render(<Prueba />);
    cerrar(r);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(h.expulsiones).toHaveLength(0);
    expect(h.pasadas).toBe(0);
  });

  it('sube lo que dejó en la cola y luego sale', async () => {
    vi.useFakeTimers();
    empleado();
    h.pendientes = 2;
    const r = render(<Prueba />);
    cerrar(r);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(h.pasadas).toBe(2);
    expect(h.expulsiones).toHaveLength(1);
    expect(h.expulsiones[0][1]).toBe('fuera');
  });

  it('la cuenta del dueño no sale', async () => {
    const r = render(<Prueba />);
    cerrar(r);
    await act(async () => {});
    expect(h.expulsiones).toHaveLength(0);
  });

  it('entrar sin turno abierto no lo saca', async () => {
    empleado();
    h.app = { ...h.app, turnos: [{ id: 'T1', estado: 'cerrado' }] };
    render(<Prueba />);
    await act(async () => {});
    expect(h.expulsiones).toHaveLength(0);
  });

  it('la caja no sale', async () => {
    empleado();
    h.tauri = true;
    const r = render(<Prueba />);
    cerrar(r);
    await act(async () => {});
    expect(h.expulsiones).toHaveLength(0);
  });
});
