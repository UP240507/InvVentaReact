// src/features/operacion/EsperaScreen.test.jsx
//
// ── LA AFIRMACIÓN (H54, D2 y D3) ────────────────────────────────────────────
// **Sin entrada no se espera ni se abre la caja; con entrada, la espera dice
// desde qué hora cuenta y ofrece marcar la salida.**
//
// El 12-dic el cajero cerró el turno, conservó su sesión (H32), cayó aquí y
// abrió el siguiente sin pasar por el reloj.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

const h = vi.hoisted(() => ({ app: {}, empleado: null, falta: false }));

vi.mock('../../store/useAppStore', () => {
  const useAppStore = (sel) => (typeof sel === 'function' ? sel(h.app) : h.app);
  useAppStore.getState = () => h.app;
  return { useAppStore };
});
vi.mock('../../store/useSessionStore', () => {
  const estado = () => ({
    empleadoActivo: h.empleado,
    cerrarSesionEmpleado: () => {},
    getRutaInicial: () => '/pos',
    faltaMarca: () => h.falta,
  });
  const useSessionStore = (sel) =>
    typeof sel === 'function' ? sel(estado()) : estado();
  useSessionStore.getState = estado;
  return { useSessionStore };
});

import EsperaScreen from './EsperaScreen';
import { horaBase } from '../../lib/Reloj';

function Donde() {
  const l = useLocation();
  return <p>en {l.pathname + l.search}</p>;
}

const pinta = () =>
  render(
    <MemoryRouter initialEntries={['/espera']}>
      <Routes>
        <Route path="/espera" element={<EsperaScreen />} />
        <Route path="/checador" element={<Donde />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  h.empleado = { id: 5, nombre: 'Carlos', rol: 'Cajero' };
  h.falta = false;
  h.app = {
    turnos: [{ id: 't1', estado: 'cerrado' }],
    abrirTurno: async () => {},
    roles_permisos: [],
    asistencias: [],
    asistenciasCargadas: true,
  };
});

describe('la espera', () => {
  it('LA QUE IMPORTA: sin entrada, al reloj en vez de "Abrir caja"', () => {
    h.falta = true;
    pinta();
    expect(screen.getByText('en /checador?falta=entrada')).toBeInTheDocument();
    expect(screen.queryByText('Abrir caja')).toBeNull();
  });

  it('con las marcas sin cargar no decide por ausencia', () => {
    h.falta = true;
    h.app.asistenciasCargadas = false;
    pinta();
    expect(screen.queryByText(/en \/checador/)).toBeNull();
  });

  it('con entrada, ofrece marcar la salida en el reloj', async () => {
    h.app.asistencias = [
      {
        empleado_id: '5',
        tipo: 'entrada',
        fecha_hora: new Date(horaBase().getTime() - 3600000).toISOString(),
      },
    ];
    pinta();
    expect(screen.getByText('Abrir caja')).toBeInTheDocument();
    await userEvent.click(screen.getByText('Marcar mi salida'));
    expect(screen.getByText('en /checador?marca=salida')).toBeInTheDocument();
  });

  it('quien no puede abrir ve desde qué hora cuenta su día', () => {
    h.empleado = { id: 3, nombre: 'Diego', rol: 'Mesero' };
    h.app.asistencias = [
      {
        empleado_id: '3',
        tipo: 'entrada',
        fecha_hora: new Date(horaBase().getTime() - 600000).toISOString(),
      },
    ];
    pinta();
    expect(screen.getByText(/Tu entrada quedó registrada a las/)).toBeInTheDocument();
  });
});
