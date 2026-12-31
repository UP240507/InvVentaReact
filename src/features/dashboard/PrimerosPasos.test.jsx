import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ flags: {}, user: {}, pin: null }));
vi.mock('../../store/useAppStore', async () => {
  const { create } = await import('zustand');
  return { useAppStore: create(() => ({})) };
});
vi.mock('../auth/useAuthStore', () => ({
  useAuthStore: (sel) => sel({ user: h.user }),
}));
vi.mock('../../hooks/usePermisos', () => ({
  usePermisos: () => ({ flag: (f) => !!h.flags[f], puedeVerRuta: () => true }),
}));
vi.mock('../../api/pinOperativo', () => ({
  tienePinOperativo: async () => h.pin,
}));

import PrimerosPasos from './PrimerosPasos';
import { useAppStore } from '../../store/useAppStore';

const montar = (props = {}) =>
  render(
    <MemoryRouter>
      <PrimerosPasos turnoActivo={null} {...props} />
    </MemoryRouter>,
  );

describe('la tarjeta de primeros pasos', () => {
  beforeEach(() => {
    h.flags = { gestion: true, abre_caja: true };
    h.user = { id: 9 };
    h.pin = true;
    useAppStore.setState({ staffCargado: true, turnos: [], recetas: [] });
  });

  it('palomea el PIN del dueño cuando la base dice que lo tiene', async () => {
    montar();
    expect(screen.getByText('Tus primeros pasos')).toBeTruthy();
    expect(await screen.findByText('(hecho)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ir a mi perfil' })).toBeNull();
  });

  it('primero lo básico: el botón fuerte es el del nombre', () => {
    montar();
    expect(
      screen.getAllByRole('heading', { level: 3 }).map((t) => t.textContent),
    ).toEqual(['Configuración básica', 'Tu local']);
    const [primero, segundo] = screen.getAllByRole('button');
    expect(primero.textContent).toBe('Poner el nombre');
    // Los opcionales no llevan el botón fuerte.
    expect(primero.className).not.toBe(segundo.className);
  });

  it('la caja se abre y se cierra desde aquí, según el turno', async () => {
    const onAbrirCaja = vi.fn();
    const onHacerCorte = vi.fn();
    const { unmount } = montar({ onAbrirCaja });
    expect(screen.queryByRole('button', { name: 'Hacer el corte' })).toBeNull();
    await userEvent.click(
      screen.getByRole('button', { name: 'Abrir la caja' }),
    );
    expect(onAbrirCaja).toHaveBeenCalled();
    unmount();
    montar({ turnoActivo: { id: 1 }, onHacerCorte });
    await userEvent.click(
      screen.getByRole('button', { name: 'Hacer el corte' }),
    );
    expect(onHacerCorte).toHaveBeenCalled();
  });

  it('no sale sin gestión, ni después del primer corte', () => {
    h.flags = { abre_caja: true };
    const { container, unmount } = montar();
    expect(container.textContent).toBe('');
    unmount();
    h.flags = { gestion: true };
    useAppStore.setState({ turnos: [{ id: 1, estado: 'cerrado' }] });
    expect(montar().container.textContent).toBe('');
  });
});
