// H70 (0.3.22): guardar un horario podía cerrar el turno en ese momento sin que
// nadie lo dijera. La cuenta se prueba en `hooks/useCierreAutomatico.test.js`;
// aquí, que la pantalla pregunte antes de guardar.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ app: {}, cierre: null, preguntas: [] }));
vi.mock('../../store/useAppStore', () => {
  const useAppStore = (sel) => (typeof sel === 'function' ? sel(h.app) : h.app);
  useAppStore.getState = () => h.app;
  return { useAppStore, parseUTC: (s) => (s ? new Date(s) : null) };
});
vi.mock('../auth/useAuthStore', () => {
  const s = { user: { nombre: 'Dueño', rol: 'Admin' }, restauranteId: 'r' };
  const useAuthStore = (sel) => (sel ? sel(s) : s);
  useAuthStore.getState = () => s;
  return { useAuthStore };
});
vi.mock('../../hooks/useCierreAutomatico', () => ({
  cierreConHorario: async (x) => (h.preguntas.push(x), h.cierre),
}));
vi.mock('./HorarioSemanal', () => ({
  default: ({ onCambiar }) => (
    <button
      type="button"
      onClick={() => onCambiar({ 1: [{ abre: '16:00', sale: '22:00' }] })}
    >
      cambiar horario
    </button>
  ),
}));

import ConfiguracionScreen from './ConfiguracionScreen';

const CIERRA = {
  que: 'cerrar',
  turno: { fecha_apertura: '2026-12-25T18:00:00Z' },
};
beforeEach(() => {
  h.cierre = null;
  h.preguntas = [];
  h.app = {
    configuracion: { id: 1, horario: null },
    roles_permisos: [],
    turnos: [],
    productos: [],
    recetas: [],
    showToast: vi.fn(),
    updateConfiguracion: vi.fn(),
    registrarAuditoria: vi.fn(),
  };
});
const abrir = async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <ConfiguracionScreen />
    </MemoryRouter>,
  );
  await user.click(screen.getByRole('button', { name: 'Turnos' }));
  return user;
};
const guardar = (user) =>
  user.click(screen.getByRole('button', { name: 'Guardar configuración' }));

describe('guardar un horario que cierra el turno', () => {
  it('lo dice antes; "Volver" no guarda nada', async () => {
    h.cierre = CIERRA;
    const user = await abrir();
    await user.click(screen.getByText('cambiar horario'));
    await guardar(user);
    expect(
      screen.getByText(/se cierra el turno que se abrió el viernes 25/),
    ).toBeTruthy();
    expect(h.app.updateConfiguracion).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    expect(h.app.updateConfiguracion).not.toHaveBeenCalled();

    await guardar(user);
    await user.click(
      screen.getByRole('button', { name: 'Guardar y cerrar el turno' }),
    );
    expect(h.app.updateConfiguracion).toHaveBeenCalledTimes(1);
    expect(h.app.registrarAuditoria).toHaveBeenCalledWith(
      expect.objectContaining({ accion: 'HORARIO_CAMBIADO' }),
    );
  });

  it('sin tocar el horario ni se pregunta', async () => {
    h.cierre = CIERRA;
    const user = await abrir();
    await guardar(user);
    expect(h.preguntas).toEqual([]);
    expect(h.app.updateConfiguracion).toHaveBeenCalledTimes(1);
  });

  it('dice "guardada" cuando ya quedó anotado, no antes (H53)', async () => {
    let anotado;
    h.app.updateConfiguracion = vi.fn(() => new Promise((r) => (anotado = r)));
    const user = await abrir();
    await guardar(user);
    expect(h.app.updateConfiguracion).toHaveBeenCalled();
    expect(h.app.showToast).not.toHaveBeenCalled();
    await act(async () => anotado());
    expect(h.app.showToast).toHaveBeenCalledWith(
      'Configuración guardada',
      'success',
    );
  });

  it('si no lo cierra, guarda derecho', async () => {
    const user = await abrir();
    await user.click(screen.getByText('cambiar horario'));
    await guardar(user);
    expect(h.preguntas).toHaveLength(1);
    expect(h.app.updateConfiguracion).toHaveBeenCalledTimes(1);
  });
});
