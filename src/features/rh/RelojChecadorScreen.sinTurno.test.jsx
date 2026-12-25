// src/features/rh/RelojChecadorScreen.sinTurno.test.jsx
//
// ── LA AFIRMACIÓN (H54, D1) ─────────────────────────────────────────────────
// **El reloj marca la llegada aunque no haya caja abierta.**
//
// Hasta la 0.3.12, sin turno abierto el reloj contestaba "Avisa al gerente" y
// no escribía nada, también al cajero, que es quien abre. La asistencia
// empezaba con la caja y no con la persona.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  app: {},
  encolado: [],
  sesiones: [],
  empleado: null,
  falta: false,
}));

vi.mock('../../store/useAppStore', () => {
  const useAppStore = (sel) => (typeof sel === 'function' ? sel(h.app) : h.app);
  useAppStore.setState = (fn) => Object.assign(h.app, fn(h.app));
  useAppStore.getState = () => h.app;
  return { useAppStore, parseUTC: (s) => (s ? new Date(s) : null) };
});
vi.mock('../../store/useSyncStore', () => {
  const enqueueAction = (tabla, op, fila) =>
    h.encolado.push({ tabla, op, fila });
  const useSyncStore = () => ({ enqueueAction });
  useSyncStore.getState = () => ({ enqueueAction });
  return { useSyncStore };
});
vi.mock('../../store/useSessionStore', () => {
  const estado = () => ({
    empleadoActivo: h.empleado,
    faltaMarca: () => h.falta,
    cajaBloqueada: false,
    abrirSesionEmpleado: (empleado) => h.sesiones.push(empleado),
    cerrarSesionEmpleado: () => {},
    sesionVigente: () => false,
    getRutaInicial: () => '/mesas',
  });
  const useSessionStore = (sel) =>
    typeof sel === 'function' ? sel(estado()) : estado();
  useSessionStore.getState = estado;
  return { useSessionStore };
});
vi.mock('../auth/useAuthStore', () => {
  const estado = () => ({
    user: { id: 'u1', nombre: 'Dueño', rol: 'Admin' },
    restauranteId: 'r',
    logout: async () => {},
  });
  const useAuthStore = () => estado();
  useAuthStore.getState = estado;
  return { useAuthStore };
});
vi.mock('../../api/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
    },
    rpc: async () => ({ data: null, error: null }),
  },
}));

import RelojChecadorScreen from './RelojChecadorScreen';
import { horaBase } from '../../lib/Reloj';

const pinta = () =>
  render(
    <MemoryRouter>
      <RelojChecadorScreen />
    </MemoryRouter>,
  );

beforeEach(() => {
  h.encolado = [];
  h.sesiones = [];
  h.empleado = null;
  h.falta = false;
  h.app = {
    staff: [
      { id: 3, nombre: 'Diego', rol: 'Mesero', pin: '1111', activo: true },
      { id: 5, nombre: 'Carlos', rol: 'Cajero', pin: '2222', activo: true },
    ],
    asistencias: [],
    // Sin turno abierto: la caja se cerró anoche.
    turnos: [{ id: 't1', estado: 'cerrado' }],
    configuracion: { restaurante_id: 'r' },
    roles_permisos: [],
    registrarAuditoria: () => {},
  };
});

const marcasDe = (id) =>
  h.encolado.filter(
    (e) =>
      e.tabla === 'asistencias' &&
      e.fila.tipo === 'entrada' &&
      e.fila.empleado_id === String(id),
  );

describe('el reloj sin caja abierta', () => {
  it('LA QUE IMPORTA: el cajero marca su entrada y entra a abrir', async () => {
    pinta();
    await userEvent.keyboard('2222{Enter}');
    await screen.findByText(/Entrada registrada/);
    expect(marcasDe(5)).toHaveLength(1);
    expect(h.sesiones.map((e) => e.id)).toEqual([5]);
  });

  it('el mesero también marca, aunque no pueda abrir la caja', async () => {
    pinta();
    await userEvent.keyboard('1111{Enter}');
    await screen.findByText(/Entrada registrada/);
    expect(marcasDe(3)).toHaveLength(1);
    expect(screen.queryByText(/Avisa al gerente/)).toBeNull();
  });

  it('quien ya está dentro vuelve con su PIN sin dejar otra entrada', async () => {
    const haceTres = new Date(horaBase().getTime() - 3 * 3600000).toISOString();
    h.app.asistencias = [
      { empleado_id: '5', tipo: 'entrada', fecha_hora: haceTres },
    ];
    pinta();
    await userEvent.keyboard('2222{Enter}');
    await screen.findByText(/Tu entrada sigue desde/);
    expect(marcasDe(5)).toHaveLength(0);
  });
});

describe('el escape "Ya registré mi entrada"', () => {
  it('no sale a quien llega rebotado por la pared sin entrada', () => {
    h.empleado = { id: 5, nombre: 'Carlos', rol: 'Cajero' };
    h.falta = true;
    pinta();
    expect(screen.queryByText(/Ya registré mi entrada/)).toBeNull();
  });

  it('sí sale a quien ya está dentro y volvió al reloj', () => {
    h.empleado = { id: 5, nombre: 'Carlos', rol: 'Cajero' };
    pinta();
    expect(screen.getByText(/Ya registré mi entrada/)).toBeInTheDocument();
  });
});
