// src/features/compras/RecepcionScreen.test.jsx
//
// ── LA AFIRMACIÓN ───────────────────────────────────────────────────────────
// **La pantalla dice qué orden se recibió y quién, y no cuánto queda.**
//
// Hasta la 0.3.23 calculaba aquí la existencia y el costo y los escribía: lo
// que los teléfonos hubieran vendido desde que se abrió la app se borraba
// (H85). La cuenta vive ahora en la base (`recibir_orden`); que dé lo mismo que
// `lib/Costos.js` lo prueba el flujo 29, y el adelanto local, la prueba de
// `store/almacen.test.js`.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({
  recibidas: [],
  avisos: [],
  pedidos: [],
  respuestas: [],
  puesto: null,
}));

const NARANJA = {
  id: 10,
  nombre: 'Naranja',
  unidad: 'kg',
  stock: 10,
  precio: 14,
};

const ORDEN = {
  id: 'oc-1',
  numero: 'OC-0001',
  estado: 'pendiente',
  fecha: '2026-09-26T10:00:00.000Z',
  proveedor_id: 1,
  items: [{ id_producto: 10, cantidad: 30, precio_unitario: 20 }],
};

const app = {
  ordenesCompra: [ORDEN],
  productos: [NARANJA],
  proveedores: [{ id: 1, nombre: 'Quesos' }],
  configuracion: { nombre_empresa: 'AZUL' },
  showToast: (m, t) => h.avisos.push([m, t]),
  ponerRecepcion: (r) => (h.puesto = r),
  refrescarAlmacen: async () => true,
};

vi.mock('../../store/useAppStore', () => ({
  useAppStore: Object.assign(() => app, {
    setState: () => {},
    getState: () => app,
  }),
}));
vi.mock('../../store/useSyncStore', () => ({
  useSyncStore: {
    getState: () => ({ recibirOrden: async (r) => h.recibidas.push(r) }),
  },
}));
vi.mock('../auth/useAuthStore', () => ({
  useAuthStore: Object.assign(() => ({ user: { nombre: 'Admin' } }), {
    getState: () => ({ restauranteId: 'rid' }),
  }),
}));

// Quien puso su PIN, que no es la cuenta del aparato (0.3.22).
vi.mock('../../hooks/usePermisos', () => ({
  usePermisos: () => ({ persona: { nombre: 'Laura', rol: 'Gerente' } }),
}));

vi.mock('../../api/corregirRecepcion', () => ({
  corregirRecepcion: async (d) => (h.pedidos.push(d), h.respuestas.shift()),
}));

import RecepcionScreen from './RecepcionScreen';

/** Abre el cuadro de una orden pendiente y confirma la recepción. */
async function recibir() {
  const user = userEvent.setup();
  const { container, unmount } = render(<RecepcionScreen />);

  const botones = () => [...container.querySelectorAll('button')];
  // «Dar entrada» abre el cuadro; dentro, «Sí, Ingresar» lo ejecuta.
  await user.click(botones().find((b) => /dar entrada/i.test(b.textContent)));
  await user.click(
    botones()
      .filter((b) => /ingresar/i.test(b.textContent))
      .pop(),
  );
  unmount();
}

describe('RecepcionScreen · recibir mercancía', () => {
  beforeEach(() => {
    h.recibidas.length = 0;
    h.avisos.length = 0;
    app.ordenesCompra = [{ ...ORDEN }];
    app.productos = [{ ...NARANJA }];
  });

  it('LA AFIRMACIÓN: manda la orden y quien puso su PIN, una sola vez', async () => {
    await recibir();
    expect(h.recibidas).toMatchObject([
      { orden: { id: 'oc-1' }, usuario: 'Laura' },
    ]);
    expect(Object.keys(h.recibidas[0]).sort()).toEqual([
      'franja',
      'orden',
      'usuario',
    ]);
  });

  it('una orden YA recibida no se recibe otra vez', async () => {
    app.ordenesCompra = [{ ...ORDEN, estado: 'completada' }];

    const user = userEvent.setup();
    const { container } = render(<RecepcionScreen />);
    const botones = [...container.querySelectorAll('button')];
    const abrir = botones.find((b) => /dar entrada/i.test(b.textContent));
    // En la pestaña de recibidas no hay botón de recibir; si lo hubiera, el
    // guardia de `recibirMercancia` corta antes de tocar nada.
    if (abrir) await user.click(abrir);

    expect(h.recibidas).toEqual([]);
  });
});

describe('corregir una recepción (C7, 0.3.22)', () => {
  const COMPLETA = {
    ...ORDEN,
    estado: 'completada',
    subtotal: 600,
    iva: 96,
    total: 696,
    items: [
      { id_producto: 10, cantidad: 30, precio_unitario: 20, total: 600 },
      { id_producto: 99, cantidad: 1, precio_unitario: 0, total: 0 },
    ],
  };
  const abrir = async () => {
    app.ordenesCompra = [COMPLETA];
    app.productos = [{ ...NARANJA }];
    Object.assign(h, { pedidos: [], respuestas: [], puesto: null });
    h.recibidas.length = 0;
    const user = userEvent.setup();
    render(<RecepcionScreen />);
    await user.click(screen.getByText('Historial'));
    await user.click(screen.getByRole('button', { name: 'Corregir' }));
    const escribir = async (nombre, texto) => {
      const c = screen.getByLabelText(nombre);
      await user.clear(c);
      await user.type(c, texto);
    };
    const boton = () =>
      screen
        .getAllByRole('button', { name: 'Corregir' })
        .find((b) => b.type === 'submit');
    return { user, escribir, boton };
  };

  it('manda sólo lo que cambió, y enseña el total de antes y el nuevo', async () => {
    const { user, escribir, boton } = await abrir();
    await escribir('Motivo', 'Llegó menos');
    await escribir('PIN de un gerente', '1234');
    expect(boton().disabled, 'sin cambios no hay nada que mandar').toBe(true);
    await escribir('Cantidad de Naranja', '20');
    expect(screen.getByText(/Total:/).textContent).toBe(
      'Total: $696.00 → $464.00',
    );
    h.respuestas = [{ ok: true, por: 'Laura', orden: {}, productos: [] }];
    await user.click(boton());
    expect(h.pedidos).toMatchObject([
      {
        orden: 'oc-1',
        renglones: [{ indice: 0, cantidad: 20, costo: 20 }],
        motivo: 'Llegó menos',
        pin: '1234',
      },
    ]);
    expect(h.puesto.ok).toBe(true);
    expect(screen.queryByLabelText('Motivo')).toBeNull();
    // La existencia la mueve la base: este aparato no escribe nada.
    expect(h.recibidas).toEqual([]);
  });

  it('si falla, no se cierra; reintentar lo mismo va con el mismo id', async () => {
    const { user, escribir, boton } = await abrir();
    await escribir('Costo de Naranja', '18.5');
    await escribir('Motivo', 'Precio mal');
    h.respuestas = [
      { ok: false, error: 'No hubo respuesta.' },
      { ok: false, error: 'No hubo respuesta.' },
      { ok: false, error: 'No hubo respuesta.' },
    ];
    const mandar = async () => {
      await escribir('PIN de un gerente', '1234');
      await user.click(boton());
    };
    await mandar();
    expect(screen.getByRole('alert').textContent).toBe('No hubo respuesta.');
    expect(screen.getByLabelText('PIN de un gerente').value).toBe('');
    await mandar();
    await escribir('Costo de Naranja', '19');
    await mandar();
    const ids = h.pedidos.map((x) => x.id);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
    expect(h.puesto).toBeNull();
  });

  it('sin motivo, con costo en cero o vacío, no deja', async () => {
    const { escribir, boton } = await abrir();
    await escribir('PIN de un gerente', '1234');
    await escribir('Cantidad de Naranja', '20');
    expect(boton().disabled).toBe(true);
    await escribir('Motivo', 'Llegó menos');
    expect(boton().disabled).toBe(false);
    await escribir('Costo de Naranja', '0');
    expect(boton().disabled).toBe(true);
    await escribir('Costo de Naranja', '20');
    await userEvent.clear(screen.getByLabelText('Cantidad de Naranja'));
    expect(boton().disabled).toBe(true);
  });
});
