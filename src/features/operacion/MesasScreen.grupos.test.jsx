// Lo de Mesas que trae la 0.3.22: separar (H9), preguntar antes de traspasar a
// una mesa ocupada, y los pedidos de Mostrador, que no son mesas. Y juntar mesas
// de áreas distintas, que desde la 0.3.23 pregunta en vez de impedirlo.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  app: {},
  auditado: [],
  cola: [],
  rol: 'Mesero',
}));

vi.mock('../../store/useAppStore', () => {
  const useAppStore = (sel) => (typeof sel === 'function' ? sel(h.app) : h.app);
  useAppStore.setState = (fn) => Object.assign(h.app, fn(h.app));
  useAppStore.getState = () => h.app;
  return { useAppStore, parseUTC: (s) => (s ? new Date(s) : null) };
});
vi.mock('../../store/useSyncStore', () => {
  const estado = () => ({ enqueueAction: (...a) => h.cola.push(a) });
  const useSyncStore = () => estado();
  useSyncStore.getState = estado;
  return { useSyncStore };
});
vi.mock('../auth/useAuthStore', () => {
  const estado = () => ({
    user: { nombre: 'Ana', rol: h.rol },
    restauranteId: 'r',
  });
  const useAuthStore = (sel) => (sel ? sel(estado()) : estado());
  useAuthStore.getState = estado;
  return { useAuthStore };
});

import MesasScreen from './MesasScreen';

const mesa = (id, zona, extra = {}) => ({
  id,
  nombre: id,
  zona,
  capacidad: 4,
  estado: 'libre',
  comensales_reales: 0,
  mesa_principal_id: null,
  orden_actual: null,
  ...extra,
});
const cuenta = (total) => ({
  cuenta_id: `c${total}`,
  items: [{ id: `l${total}`, nombre: 'Jugo', precio: total, cantidad: 1 }],
  total,
});
const pedido = {
  ...mesa('p1', null, { nombre: 'Mostrador · Diego', capacidad: 0 }),
  estado: 'por_cobrar',
  orden_actual: {
    ...cuenta(75),
    mostrador: true,
    abierta_en: '2026-12-30T20:00:00Z',
  },
};

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  h.auditado = [];
  h.cola = [];
  h.rol = 'Gerente';
  h.app = {
    mesas: [],
    staff: [],
    clientes: [],
    comandas_activas: [],
    configuracion: {},
    showToast: vi.fn(),
    registrarAuditoria: (f) => h.auditado.push(f),
  };
});
const monta = (mesas) => {
  h.app.mesas = mesas;
  return render(
    <MemoryRouter>
      <MesasScreen />
    </MemoryRouter>,
  );
};
const deLaCola = (id) => h.cola.filter((a) => a[2].id === id).at(-1)?.[2];

describe('Juntar', () => {
  const boton = (n) =>
    screen
      .getAllByRole('button', { name: /Cap 4/ })
      .find((b) => within(b).queryByText(n));
  const elegir = async (user, mesas, nombres) => {
    monta(mesas);
    await user.click(screen.getByTitle('Juntar mesas'));
    for (const n of nombres) await user.click(boton(n));
    await user.click(
      screen.getByRole('button', { name: `Juntar (${nombres.length})` }),
    );
  };
  const mesas = () => [
    mesa('11', 'Salón 1'),
    mesa('12', 'Salon 1'),
    mesa('T1', 'Terraza'),
  ];

  it('de áreas distintas pregunta antes, y dice cuál es la otra', async () => {
    const user = userEvent.setup();
    await elegir(user, mesas(), ['11', '12', 'T1']);
    expect(screen.getByText('Son de áreas distintas')).toBeTruthy();
    expect(screen.getByText(/De otra área: T1 \(Terraza\)\./)).toBeTruthy();
    expect(h.cola).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Juntarlas' }));
    expect(deLaCola('T1')).toMatchObject({
      estado: 'agrupada',
      mesa_principal_id: '11',
    });
    expect(h.auditado[0].detalles).toBe('11 junto con 12, T1 (Terraza).');
    expect(screen.queryByText('Son de áreas distintas')).toBeNull();
  });

  it('"Volver" no junta nada y deja la selección como estaba', async () => {
    const user = userEvent.setup();
    await elegir(user, mesas(), ['11', 'T1']);
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    expect(h.cola).toEqual([]);
    expect(screen.getByRole('button', { name: 'Juntar (2)' })).toBeTruthy();
  });

  it('de la misma área no pregunta; "Salon" es "Salón"', async () => {
    const user = userEvent.setup();
    await elegir(user, mesas(), ['11', '12']);
    expect(screen.queryByText('Son de áreas distintas')).toBeNull();
    expect(deLaCola('12').mesa_principal_id).toBe('11');
    expect(h.auditado[0].detalles).toBe('11 junto con 12.');
  });

  it('en el mapa, la unida de otra área dice de dónde es', () => {
    monta([
      mesa('11', 'Salón 1', { estado: 'ocupada' }),
      mesa('12', 'Salón 1', { estado: 'agrupada', mesa_principal_id: '11' }),
      mesa('T1', 'Terraza', { estado: 'agrupada', mesa_principal_id: '11' }),
    ]);
    expect(screen.getByText('Unida con: 12, T1 (Terraza)')).toBeTruthy();
  });
});

describe('Separar', () => {
  const grupo = (principal) => [
    mesa('11', 'S', { estado: 'ocupada', ...principal }),
    mesa('12', 'S', { estado: 'agrupada', mesa_principal_id: '11' }),
    mesa('13', 'S', { estado: 'agrupada', mesa_principal_id: '11' }),
  ];
  const inspector = () =>
    screen.queryByRole('button', { name: /^Separar mesas S/ });

  it('las otras vuelven a libres y la cuenta no se toca', () => {
    monta(grupo({ orden_actual: cuenta(80) }));
    fireEvent.click(inspector());
    expect(h.cola).toEqual([
      [
        'mesas',
        'patch',
        {
          filtro: { ids: ['12', '13'] },
          campos: { estado: 'libre', mesa_principal_id: null },
        },
      ],
    ]);
    expect(h.app.mesas[0]).toMatchObject({
      estado: 'ocupada',
      orden_actual: cuenta(80),
    });
    expect(h.app.mesas[1]).toMatchObject({
      estado: 'libre',
      mesa_principal_id: null,
    });
    expect(h.auditado[0]).toMatchObject({
      accion: 'MESAS_SEPARADAS',
      usuario: 'Ana',
      detalles: '11 se separó de 12, 13. La cuenta se queda en 11.',
    });
  });

  it('sin nada pedido, la principal también queda libre; y sirve la tecla S', () => {
    monta(grupo());
    fireEvent.keyDown(window, { key: 's' });
    expect(deLaCola('11')).toMatchObject({ estado: 'libre' });
  });

  it('con una ronda en camino, la principal sigue ocupada', () => {
    h.app.comandas_activas = [
      {
        id: 'r',
        mesa_id: '11',
        estado: 'preparando',
        items: [{ id: 'a', nombre: 'Jugo', cantidad: 1 }],
      },
    ];
    monta(grupo());
    fireEvent.keyDown(window, { key: 's' });
    expect(deLaCola('11')).toBeUndefined();
    expect(h.app.mesas[1].estado).toBe('libre');
  });

  it('una mesa sola no lo ofrece', () => {
    monta([mesa('11', 'S')]);
    expect(inspector()).toBeNull();
  });
});

describe('Traspasar', () => {
  const abrir = async (user, destino) => {
    await user.click(screen.getAllByTitle('Traspasar Artículos')[0]);
    await user.selectOptions(screen.getByRole('combobox'), destino);
    await user.click(screen.getByText('Seleccionar Todo'));
    await user.click(screen.getByText('Ejecutar Traspaso'));
  };
  const mesas = () => [
    mesa('11', 'S', { estado: 'ocupada', orden_actual: cuenta(80) }),
    mesa('12', 'S', { estado: 'ocupada', orden_actual: cuenta(340) }),
    mesa('13', 'S'),
  ];

  it('a una ocupada pregunta, con lo que lleva; "Volver" no mueve nada', async () => {
    const user = userEvent.setup();
    monta(mesas());
    await abrir(user, '12');
    expect(screen.getByText('12 ya está ocupada')).toBeTruthy();
    expect(screen.getByText(/Ya tiene gente y \$340\.00/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    expect(h.cola).toHaveLength(0);
    await user.click(screen.getByText('Ejecutar Traspaso'));
    await user.click(screen.getByRole('button', { name: 'Traspasar ahí' }));
    expect(deLaCola('12').orden_actual).toMatchObject({
      cuenta_id: 'c340',
      total: 420,
    });
  });

  it('a una libre no pregunta', async () => {
    const user = userEvent.setup();
    monta(mesas());
    await abrir(user, '13');
    expect(screen.queryByText(/ya está ocupada/)).toBeNull();
    expect(deLaCola('13').orden_actual.total).toBe(80);
  });
});

describe('El pedido de Mostrador en el mapa', () => {
  it('sale aparte: ni tarjeta, ni área, ni destino de un traspaso', async () => {
    const user = userEvent.setup();
    monta([
      mesa('11', 'S', { estado: 'ocupada', orden_actual: cuenta(80) }),
      pedido,
    ]);
    const franja = screen.getByRole('region', { name: 'Pedidos de Mostrador' });
    expect(within(franja).getByText('Mostrador · Diego')).toBeTruthy();
    expect(document.querySelectorAll('[data-mesa-id]')).toHaveLength(1);
    expect(screen.queryByText('Sin Área')).toBeNull();
    await user.click(screen.getByTitle('Traspasar Artículos'));
    expect(screen.queryByRole('option', { name: /Mostrador/ })).toBeNull();
  });

  it('el mesero lo ve en la caja, pero no lo abre', () => {
    h.rol = 'Mesero';
    monta([pedido]);
    const boton = screen.getByRole('button', { name: /Mostrador · Diego/ });
    expect(boton.disabled).toBe(true);
    expect(boton.textContent).toMatch(/En la caja/);
  });
});
