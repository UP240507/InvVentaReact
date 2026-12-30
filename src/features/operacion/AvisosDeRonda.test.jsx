// AvisosDeRonda.test.jsx — a quién le avisa, cuándo suena y cuándo se quita
// (0.3.21, G7).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({ persona: null, sonidos: 0 }));
vi.mock('../../store/useAppStore', async () => {
  const { create } = await import('zustand');
  return { useAppStore: create(() => ({ comandas_activas: [] })) };
});
vi.mock('../../store/rondas', () => ({ contestarCancelacion: vi.fn() }));
vi.mock('../../hooks/usePermisos', () => ({
  usePermisos: () => ({ persona: h.persona }),
}));
vi.mock('../../lib/Campana', () => ({ sonarRondaLista: () => h.sonidos++ }));

import AvisosDeRonda from './AvisosDeRonda';
import { useAppStore } from '../../store/useAppStore';
import { contestarCancelacion } from '../../store/rondas';

const ronda = (id, mesa, estado, extra = {}) => ({
  id,
  mesa,
  mesa_id: mesa,
  mandada_por: 'e:2',
  estado: 'preparando',
  fecha_hora: new Date().toISOString(),
  items: [{ id: 'x', nombre: 'Café', cantidad: 1, destino: 'Barra', estado }],
  ...extra,
});
const poner = (...rondas) =>
  act(() => useAppStore.setState({ comandas_activas: rondas }));

beforeEach(() => {
  h.persona = { id: 2, esEmpleado: true, nombre: 'Ana' };
  h.sonidos = 0;
  useAppStore.setState({ comandas_activas: [ronda('a', '4')] });
});

describe('AvisosDeRonda', () => {
  it('suena y dice cuál cuando queda lista; al tocarlo se quita', async () => {
    render(<AvisosDeRonda />);
    expect(screen.queryByRole('region')).toBeNull();
    poner(ronda('a', '4', 'listo'));
    expect(h.sonidos).toBe(1);
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: /Mesa 4 · Barra: listo/ }));
    expect(screen.queryByRole('region')).toBeNull();
    // La regresan y la vuelven a marcar: avisa otra vez.
    poner(ronda('a', '4'));
    poner(ronda('a', '4', 'listo'));
    expect(h.sonidos).toBe(2);
    expect(screen.getByText(/Mesa 4 · Barra: listo/)).toBeTruthy();
  });

  it('se quita cuando la ronda se entrega', () => {
    render(<AvisosDeRonda />);
    poner(ronda('a', '4', 'listo'));
    poner(ronda('a', '4', 'listo', { estado: 'entregada' }));
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('a otra persona no, ni al dueño con el mismo id', () => {
    h.persona = { id: 2, nombre: 'Ana' }; // u:2, no e:2
    render(<AvisosDeRonda />);
    poner(ronda('a', '4', 'listo'));
    expect(h.sonidos).toBe(0);
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('varias de golpe son un solo aviso y un solo sonido', () => {
    render(<AvisosDeRonda />);
    poner(ronda('a', '4', 'listo'), ronda('b', '7', 'listo'));
    expect(h.sonidos).toBe(1);
    expect(
      screen.getByText('2 listas: Mesa 4 · Barra, Mesa 7 · Barra'),
    ).toBeTruthy();
  });

  it('recuerda confirmar en la estación hasta tocar «Ya confirmé»', async () => {
    const c = ronda('a', '4', undefined, {
      estado: 'cancelada',
      cancelacion_por_confirmar: true,
    });
    useAppStore.setState({ comandas_activas: [c] });
    render(<AvisosDeRonda />);
    expect(screen.getByText(/Ve a confirmar a Barra/)).toBeTruthy();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Ya confirmé' }));
    expect(contestarCancelacion).toHaveBeenCalledWith(
      c,
      'cancelacion_por_confirmar',
    );
  });
});
