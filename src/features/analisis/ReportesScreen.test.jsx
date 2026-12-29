// La Libreta cuenta los días del local, no los de UTC (H36).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const pedido = vi.hoisted(() => ({ rango: {} }));
vi.mock('../../store/useAppStore', async () => {
  const { create } = await import('zustand');
  const { parseUTC } = await import('../../utils/parseUTC');
  return { useAppStore: create(() => ({})), parseUTC };
});
vi.mock('../../store/useSyncStore', () => ({
  useSyncStore: () => ({ enqueueAction: vi.fn() }),
}));
vi.mock('../auth/useAuthStore', () => ({ useAuthStore: () => ({ user: {} }) }));
vi.mock('../../hooks/usePermisos', () => ({
  usePermisos: () => ({ flag: () => true }),
}));
vi.mock('../dashboard/RevisarRepetido', () => ({ default: () => null }));
vi.mock('../../api/supabase', () => {
  const q = {
    select: () => q,
    gte: (_, v) => ((pedido.rango.desde = v), q),
    lt: (_, v) => ((pedido.rango.hasta = v), q),
    lte: (_, v) => ((pedido.rango.hasta = v), q),
    order: () => Promise.resolve({ data: [] }),
  };
  return { supabase: { from: () => q } };
});

import ReportesScreen from './ReportesScreen';
import { useAppStore } from '../../store/useAppStore';

describe('el día en La Libreta', () => {
  beforeEach(() => {
    // Las 20:00 del 28-dic en México.
    vi.useFakeTimers({
      now: new Date('2026-12-29T02:00:00Z'),
      toFake: ['Date'],
    });
    useAppStore.setState({
      ventas: [
        // Las 19:10 de hoy, y las 19:10 del 30-nov, que es del mes pasado.
        {
          id: 1,
          folio: 'A-V-1',
          total: 321,
          efectivo: 321,
          items: [],
          fecha: '2026-12-29T01:10:00+00:00',
        },
        {
          id: 2,
          folio: 'A-V-2',
          total: 1000,
          efectivo: 1000,
          items: [],
          fecha: '2026-12-01T01:10:00+00:00',
        },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  it('la venta de la noche cuenta hoy, y la del 30-nov no es de diciembre', () => {
    render(
      <MemoryRouter>
        <ReportesScreen />
      </MemoryRouter>,
    );
    expect(screen.getAllByText(/\$321\.00/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/\$1,(000|321)\.00/)).toBeNull();
  });

  it('los folios impresos se piden de medianoche a medianoche', async () => {
    render(
      <MemoryRouter>
        <ReportesScreen />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByText('Corte de Caja (Z)'));
    expect(pedido.rango).toEqual({
      desde: '2026-12-01T06:00:00.000Z',
      hasta: '2026-12-29T06:00:00.000Z',
    });
  });
});
