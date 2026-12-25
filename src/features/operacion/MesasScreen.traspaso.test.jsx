// src/features/operacion/MesasScreen.traspaso.test.jsx
//
// ── H1, LA SALIDA RÁPIDA (0.3.4, Chris 25-nov) ──────────────────────────────
// Al imprimir la cuenta la mesa queda `por_cobrar` y el POS sólo deja tocarla
// reabriéndola con PIN. Pero «Traspasar» seguía en Mesas para cualquier mesa
// que no estuviera libre: se podían sacar líneas de una cuenta ya impresa sin
// PIN (confirmado en campo el 17-nov). El arreglo de fondo va con la fase 3,
// que rehace Mesas; esto sólo cierra la puerta: con la cuenta impresa no se
// traspasa, ni desde la tarjeta, ni desde el inspector, ni con la tecla T.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { puedeTraspasar } from '../../lib/OrdenMesa';

const linea = { id: 7, nombre: 'Jugo', precio: 40, cantidad: 1 };

const h = vi.hoisted(() => ({ toasts: [], encolado: [] }));

const app = {
  mesas: [
    {
      id: 1,
      nombre: '11',
      estado: 'ocupada',
      capacidad: 4,
      mesa_principal_id: null,
      orden_actual: { total: 40, items: [linea] },
    },
    {
      id: 2,
      nombre: '12',
      estado: 'por_cobrar',
      capacidad: 4,
      mesa_principal_id: null,
      orden_actual: { total: 40, items: [linea], folio: 'X-1' },
    },
  ],
  productos: [],
  recetas: [],
  comandas: [],
  ventas: [],
  configuracion: { nombre_empresa: 'AZUL' },
  showToast: (...a) => h.toasts.push(a),
};

vi.mock('../../store/useAppStore', () => ({
  useAppStore: Object.assign(() => app, {
    setState: () => {},
    getState: () => app,
  }),
  parseUTC: (s) => new Date(s),
}));
vi.mock('../../store/useSyncStore', () => {
  const enqueueAction = (tabla, op, payload) =>
    h.encolado.push({ tabla, op, payload });
  return {
    useSyncStore: Object.assign(() => ({ enqueueAction }), {
      getState: () => ({ enqueueAction }),
    }),
  };
});
vi.mock('../auth/useAuthStore', () => ({
  useAuthStore: Object.assign(() => ({ user: null }), {
    getState: () => ({ user: null, restauranteId: 'r' }),
  }),
}));

import MesasScreen from './MesasScreen';

beforeEach(() => {
  h.toasts.length = 0;
  h.encolado.length = 0;
  // jsdom no implementa scrollIntoView; las flechas lo llaman al mover.
  Element.prototype.scrollIntoView = () => {};
});

describe('puedeTraspasar', () => {
  it('sólo una mesa ocupada con algo en la cuenta', () => {
    expect(puedeTraspasar(app.mesas[0])).toBe(true);
    expect(puedeTraspasar(app.mesas[1])).toBe(false); // cuenta impresa
    expect(
      puedeTraspasar({ estado: 'ocupada', orden_actual: { items: [] } }),
    ).toBe(false);
    expect(puedeTraspasar({ estado: 'libre' })).toBe(false);
    expect(puedeTraspasar({ estado: 'reservada' })).toBe(false);
    expect(puedeTraspasar(null)).toBe(false);
  });
});

describe('Mesas: con la cuenta impresa no se traspasa', () => {
  const monta = () =>
    render(
      <MemoryRouter>
        <MesasScreen />
      </MemoryRouter>,
    );

  it('la tarjeta de la mesa que pidió la cuenta no ofrece «Traspasar»', () => {
    monta();
    // ── LA AFIRMACIÓN, Y SU CONTROL NEGATIVO ───────────────────────────────
    // Con `21684a4` salían dos: la 11 (ocupada) y la 12 (cuenta impresa).
    expect(screen.getAllByTitle('Traspasar Artículos')).toHaveLength(1);
  });

  // La 11 va primero y la selección arranca en ella; la flecha pasa a la 12.
  const aLaDoce = () => fireEvent.keyDown(window, { key: 'ArrowRight' });
  const botonInspector = () =>
    screen.getByRole('button', { name: /Traspasar cuenta/ });

  it('el inspector deja traspasar la ocupada y no la que pidió la cuenta', () => {
    monta();
    expect(botonInspector()).not.toBeDisabled();
    aLaDoce();
    expect(botonInspector()).toBeDisabled();
  });

  it('la tecla T sobre la mesa que pidió la cuenta avisa y no abre el cuadro', () => {
    monta();
    aLaDoce();
    fireEvent.keyDown(window, { key: 't' });
    expect(screen.queryByText(/^Traspaso/)).toBeNull();
    expect(h.toasts.at(-1)?.[0]).toMatch(/reábrela con PIN/);
  });

  it('la tecla T sobre la ocupada sí abre el cuadro', () => {
    monta();
    fireEvent.keyDown(window, { key: 't' });
    expect(screen.getByText(/^Traspaso/)).toBeInTheDocument();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Lo enviado y sin entregar no se traspasa (Chris, 30-nov; 0.3.7). Con la
// 0.3.6 se podía mover cualquier línea, y si alguna tenía algo enviado se
// mudaban a la mesa destino TODAS las rondas vivas del origen, también las de
// las líneas que se quedaban.
// ─────────────────────────────────────────────────────────────────────────────
describe('Traspaso: lo enviado y sin entregar se queda en su mesa', () => {
  const jugo = {
    id: 'j',
    nombre: 'Jugo',
    precio: 40,
    cantidad: 1,
    cantidad_enviada: 1,
    cantidad_entregada: 1,
  };
  const pizza = {
    id: 'p',
    nombre: 'Pizza',
    precio: 120,
    cantidad: 1,
    cantidad_enviada: 1,
  };
  const agua = { id: 'a', nombre: 'Agua', precio: 20, cantidad: 1 };
  const libre = {
    id: 3,
    nombre: '13',
    estado: 'libre',
    capacidad: 4,
    mesa_principal_id: null,
    orden_actual: null,
  };
  const ronda = {
    id: 'CMD-1',
    mesa_id: 1,
    estado: 'preparando',
    items: [{ id: 'p', linea_id: 'p', cantidad: 1, estado: 'pendiente' }],
  };
  let antes;

  beforeEach(() => {
    antes = { mesas: app.mesas, comandas_activas: app.comandas_activas };
    app.mesas = [
      {
        ...app.mesas[0],
        orden_actual: { total: 180, items: [jugo, pizza, agua] },
      },
      app.mesas[1],
      libre,
    ];
    app.comandas_activas = [ronda];
  });
  afterEach(() => {
    app.mesas = antes.mesas;
    app.comandas_activas = antes.comandas_activas;
  });

  const abrir = () => {
    render(
      <MemoryRouter>
        <MesasScreen />
      </MemoryRouter>,
    );
    fireEvent.keyDown(window, { key: 't' });
  };
  const fila = (nombre) =>
    screen
      .getAllByTestId('linea-traspaso')
      .find((f) => f.textContent.includes(nombre));

  it('cada línea dice lo mismo que el carrito, y la de cocina no se elige', () => {
    abrir();
    expect(fila('Jugo').textContent).toContain('Entregado: 1');
    expect(fila('Pizza').textContent).toContain('En cocina: 1');
    expect(fila('Pizza').getAttribute('aria-disabled')).toBe('true');
    expect(fila('Pizza').textContent).toMatch(/sigue en cocina/);
    expect(fila('Agua').getAttribute('aria-disabled')).toBeNull();
  });

  it('«Seleccionar todo» no mueve nada y dice qué línea falta', () => {
    abrir();
    fireEvent.click(screen.getByText('Seleccionar Todo'));
    expect(h.toasts.at(-1)?.[0]).toMatch(
      /mesa entera.*Pizza \(sigue en cocina\)/,
    );
    // Nada quedó elegido: ejecutar pide al menos un producto.
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '3' } });
    fireEvent.click(screen.getByText('Ejecutar Traspaso'));
    expect(h.toasts.at(-1)?.[0]).toMatch(/al menos un producto/);
    expect(h.encolado).toHaveLength(0);
  });

  it('lo entregado y lo no mandado sí se mueven, y la ronda se queda', () => {
    abrir();
    fireEvent.click(fila('Pizza')); // no hace nada
    fireEvent.click(fila('Jugo'));
    fireEvent.click(fila('Agua'));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '3' } });
    fireEvent.click(screen.getByText('Ejecutar Traspaso'));

    const mesa = (id) =>
      h.encolado.find((e) => e.tabla === 'mesas' && e.payload.id === id)
        ?.payload;
    const nombres = (m) => (m?.orden_actual?.items || []).map((i) => i.nombre);
    expect(nombres(mesa(3))).toEqual(['Jugo', 'Agua']);
    expect(nombres(mesa(1))).toEqual(['Pizza']);
    // ── LA AFIRMACIÓN, Y SU CONTROL NEGATIVO ─────────────────────────────
    // Con la 0.3.6 la ronda de la pizza se mudaba a la 13 por llevarse el
    // jugo, que tenía algo enviado.
    expect(h.encolado.filter((e) => e.tabla === 'comandas')).toHaveLength(0);
  });

  it('la cortesía no vuelve a sumar en el total de ninguna mesa (H44)', () => {
    const regalo = {
      ...jugo,
      id: 'r',
      nombre: 'Flan',
      precio: 50,
      descuento: { tipo: 'cortesia', valor: 100 },
    };
    app.mesas[0] = {
      ...app.mesas[0],
      orden_actual: { total: 60, items: [jugo, regalo, agua] },
    };
    app.comandas_activas = [];
    abrir();
    fireEvent.click(fila('Flan'));
    fireEvent.click(fila('Agua'));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '3' } });
    fireEvent.click(screen.getByText('Ejecutar Traspaso'));
    const total = (id) =>
      h.encolado.find((e) => e.payload.id === id).payload.orden_actual.total;
    // Hasta la 0.3.15 la 13 quedaba en $70, con el flan regalado adentro.
    expect(total(3)).toBe(20);
    expect(total(1)).toBe(40);
  });
});

describe('Liberar la mesa que quedó en $0 (H46)', () => {
  const monta = (orden, comandas = []) => {
    const antes = { mesas: app.mesas, comandas_activas: app.comandas_activas };
    app.mesas = [{ ...app.mesas[0], orden_actual: orden }];
    app.comandas_activas = comandas;
    render(
      <MemoryRouter>
        <MesasScreen />
      </MemoryRouter>,
    );
    Object.assign(app, antes);
  };
  const boton = () => screen.queryByRole('button', { name: /Liberar mesa/ });

  it('el inspector lo ofrece sólo vacía y sin nada en cocina', () => {
    monta({ total: 0, items: [] });
    expect(boton()).toBeInTheDocument();
  });

  it('con consumo no sale', () => {
    monta({ total: 40, items: [linea] });
    expect(boton()).toBeNull();
  });

  it('con una ronda viva no sale', () => {
    monta({ total: 0, items: [] }, [
      { id: 'C', mesa_id: 1, estado: 'preparando', items: [] },
    ]);
    expect(boton()).toBeNull();
  });
});
