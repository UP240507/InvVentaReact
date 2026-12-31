// La Libreta cuenta los días del local, no los de UTC (H36).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const pedido = vi.hoisted(() => ({ rango: {}, reservas: [] }));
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
    order: () => Promise.resolve({ data: pedido.reservas }),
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

describe('el papel que ya se cobró con otro folio (H72)', () => {
  it('sale aparte, dice con cuál, y no suma a lo pendiente', async () => {
    const venta = (id, folio, extra) => ({
      id,
      folio,
      total: 80,
      items: [],
      fecha: new Date().toISOString(),
      ...extra,
    });
    pedido.reservas = [
      { id: 'A-V-2', cuenta_id: 'c1', mesa_nombre: '11', total_impreso: 80 },
      { id: 'A-V-3', cuenta_id: 'c2', mesa_nombre: '12', total_impreso: 90 },
      { id: 'A-V-5', cuenta_id: 'c3', mesa_nombre: '13', total_impreso: 70 },
    ];
    useAppStore.setState({
      ventas: [venta(1, 'A-V-1', { cuenta_id: 'c1' })],
      // Un cobro anulado no cobró nada.
      ventas_anuladas: [venta(4, 'A-V-4', { cuenta_id: 'c3' })],
    });
    render(
      <MemoryRouter>
        <ReportesScreen />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByText('Corte de Caja (Z)'));
    expect(
      await screen.findByText('Cuentas impresas sin cobrar · 2'),
    ).toBeTruthy();
    expect(screen.getByText('Se cobró con otro folio: A-V-1')).toBeTruthy();
    expect(screen.getByText('A-V-3')).toBeTruthy();
    expect(screen.getByText('A-V-5')).toBeTruthy();
  });
});

describe('lo comprado y lo que cuesta cada platillo (H98)', () => {
  const montar = () => {
    const hoy = new Date().toISOString();
    const compra = (id, estado, total) => ({ id, estado, total, fecha: hoy });
    useAppStore.setState({
      ventas: [
        {
          id: 1,
          folio: 'A-V-1',
          total: 135,
          efectivo: 135,
          fecha: hoy,
          items: [
            { nombre: 'Americano', cantidad: 1 },
            { nombre: 'Agua fresca', cantidad: 1 },
          ],
        },
      ],
      ventas_anuladas: [],
      // Así las guarda Recepción; `Recibida` es como quedaron las de antes.
      ordenesCompra: [
        compra(1, 'completada', 20),
        compra(2, 'Recibida', 5),
        compra(3, 'cancelada', 900),
        compra(4, 'pendiente', 700),
      ],
      nominas: [],
      productos: [{ id: 12, nombre: 'Café', precio: 0.5, stock: 0 }],
      recetas: [
        {
          id: 1,
          nombre: 'Americano',
          precio_venta: 100,
          insumos: [{ productoId: 12, cantidad: 40, merma: 0 }],
        },
        { id: 2, nombre: 'Agua fresca', precio_venta: 35, insumos: [] },
      ],
    });
    render(
      <MemoryRouter>
        <ReportesScreen />
      </MemoryRouter>,
    );
  };

  it('suma las compras recibidas, y sólo ésas', () => {
    montar();
    expect(screen.getByText('$25.00')).toBeTruthy();
    expect(screen.getByText('$110.00')).toBeTruthy();
  });

  it('el margen sale de los ingredientes; sin ellos, no se inventa', async () => {
    montar();
    await userEvent.click(screen.getByText('Rentabilidad (ABC)'));
    const fila = (nombre) => screen.getByText(nombre).closest('tr').textContent;
    expect(fila('Americano')).toContain('$20.00');
    expect(fila('Americano')).toContain('80.0%');
    expect(fila('Agua fresca')).toContain('Sin costo');
    expect(fila('Agua fresca')).not.toContain('100.0%');
  });
});
