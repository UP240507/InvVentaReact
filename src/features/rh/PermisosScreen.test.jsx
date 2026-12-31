// Las casillas que faltaban en Permisos: el cajón y el corte (H43) y en qué
// estaciones purga cada puesto (H81). Sin ellas el dueño no tenía dónde
// encenderlos, y el interruptor de purga no cambiaba nada.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({ cola: [] }));
vi.mock('../../store/useAppStore', async () => {
  const { create } = await import('zustand');
  return { useAppStore: create(() => ({})) };
});
vi.mock('../../store/useSyncStore', () => ({
  useSyncStore: () => ({ enqueueAction: (...a) => h.cola.push(a) }),
}));
vi.mock('../auth/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ restauranteId: 'rid' }) },
}));

import PermisosScreen from './PermisosScreen';
import { useAppStore } from '../../store/useAppStore';
import { puedePurgar } from '../../lib/Estaciones';

const montar = (rol, capacidades) => {
  useAppStore.setState({
    roles_permisos: [
      { id: 1, rol, permisos: [], capacidades: { rutas: [], ...capacidades } },
    ],
    staff: [],
    configuracion: {},
    showToast: vi.fn(),
  });
  render(<PermisosScreen />);
};
const guardadas = () => h.cola.at(-1)[2].capacidades;
const purga = () => within(screen.getByRole('group', { name: 'Purga en' }));

describe('PermisosScreen', () => {
  beforeEach(() => {
    h.cola.length = 0;
  });

  it('enciende la firma del corte y el cajón', async () => {
    montar('Cajero', {});
    await userEvent.click(screen.getByText('Firma el corte'));
    expect(guardadas().autoriza_arqueo).toBe(true);
    await userEvent.click(screen.getByText('Abre el cajón'));
    expect(guardadas().abre_cajon).toBe(true);
  });

  it('la purga se da por estación, y es la que cuenta', async () => {
    montar('Chef', { purga_kds: true, purga_estaciones: ['Cocina'] });
    await userEvent.click(purga().getByLabelText('Barra'));
    expect(guardadas().purga_estaciones).toEqual(['Cocina', 'Barra']);
    const deBarra = { items: [{ nombre: 'Latte', destino: 'Barra' }] };
    expect(puedePurgar(guardadas(), [deBarra])).toBe(true);
  });

  it('sin ninguna estación deja de purgar del todo', async () => {
    montar('Chef', { purga_kds: true, purga_estaciones: ['Cocina'] });
    await userEvent.click(purga().getByLabelText('Cocina'));
    expect(guardadas()).toMatchObject({
      purga_estaciones: [],
      purga_kds: false,
    });
  });

  it('un rol viejo, sin su lista, sale purgando todas', () => {
    montar('Chef', { purga_kds: true });
    expect(purga().getByLabelText('Cocina').checked).toBe(true);
    expect(purga().getByLabelText('Barra').checked).toBe(true);
  });
});
