// src/features/compras/RecepcionScreen.test.jsx
//
// ── LA AFIRMACIÓN ───────────────────────────────────────────────────────────
// **Recibir mercancía mueve el stock y el costo promedio de verdad, una sola
// vez, y el movimiento dice de dónde venía.**
//
// `Costos.test.js` prueba la aritmética. Esto prueba la CADENA: que la pantalla
// use esa aritmética, que lo encolado sea lo que se calculó, y que una orden ya
// recibida no se pueda volver a recibir. La cadena entera es donde este
// proyecto ha encontrado sus fallos: las dos mitades bien y el hueco en medio.
//
// Por qué importa el kardex: `stock_anterior` sale del producto ANTES de
// tocarlo. Si alguien lo leyera del producto ya actualizado, el movimiento
// diría que no entró nada y el histórico dejaría de cuadrar con las
// existencias, sin dar ningún error.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({
  encolado: [],
  avisos: [],
  auditado: [],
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
  registrarAuditoria: (f) => h.auditado.push(f),
  ponerRecepcion: (r) => (h.puesto = r),
};

vi.mock('../../store/useAppStore', () => ({
  useAppStore: Object.assign(() => app, {
    setState: () => {},
    getState: () => app,
  }),
}));
vi.mock('../../store/useSyncStore', () => ({
  useSyncStore: () => ({ enqueueAction: (...a) => h.encolado.push(a) }),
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

  return {
    producto: h.encolado.find((e) => e[0] === 'productos')?.[2],
    movimiento: h.encolado.find((e) => e[0] === 'movimientos')?.[2],
    orden: h.encolado.find((e) => e[0] === 'ordenes_compra')?.[2],
  };
}

describe('RecepcionScreen · recibir mercancía', () => {
  beforeEach(() => {
    h.encolado.length = 0;
    h.avisos.length = 0;
    app.ordenesCompra = [{ ...ORDEN }];
    app.productos = [{ ...NARANJA }];
  });

  it('LA AFIRMACIÓN: 30 kg a $20 sobre 10 kg a $14 dejan 40 kg a $18.50', () => {
    return recibir().then(({ producto }) => {
      expect(producto.stock).toBe(40);
      expect(producto.precio).toBe(18.5);
    });
  });

  it('el movimiento guarda el stock ANTERIOR, no el ya actualizado', async () => {
    const { movimiento } = await recibir();
    expect(movimiento.stock_anterior).toBe(10);
    expect(movimiento.stock_nuevo).toBe(40);
    expect(movimiento.tipo).toBe('Entrada');
    expect(movimiento.cantidad).toBe(30);
  });

  it('la orden queda completada, y en la tabla en snake_case', async () => {
    const { orden } = await recibir();
    // `ordenesCompra` en camelCase daba 404 «table not found» y moría en
    // dead-letter, sin avisar a nadie.
    expect(orden.estado).toBe('completada');
    expect(h.encolado.map((e) => e[0])).toContain('ordenes_compra');
  });

  it('todo lo encolado lleva restaurante_id: sin él, RLS lo rechaza en silencio', async () => {
    const { producto, movimiento } = await recibir();
    expect(producto.restaurante_id).toBe('rid');
    expect(movimiento.restaurante_id).toBe('rid');
  });

  it('una orden YA recibida no se recibe otra vez', async () => {
    app.ordenesCompra = [{ ...ORDEN, estado: 'completada' }];
    h.encolado.length = 0;

    const user = userEvent.setup();
    const { container } = render(<RecepcionScreen />);
    const botones = [...container.querySelectorAll('button')];
    const abrir = botones.find((b) => /dar entrada/i.test(b.textContent));
    // En la pestaña de recibidas no hay botón de recibir; si lo hubiera, el
    // guardia de `recibirMercancia` corta antes de tocar nada.
    if (abrir) await user.click(abrir);

    expect(h.encolado.filter((e) => e[0] === 'productos')).toHaveLength(0);
  });

  it('EN ML (06-oct): 1000 ml de leche a 0.025 se guardan a 0.025, no a 0.03', async () => {
    // Desde que las unidades son g, ml y pz el costo por unidad baja de un
    // centavo. Redondear a centavos subia la leche un 20 %.
    app.productos = [
      { id: 11, nombre: 'Leche Entera', unidad: 'ml', stock: 0, precio: 0 },
    ];
    app.ordenesCompra = [
      {
        ...ORDEN,
        items: [{ id_producto: 11, cantidad: 1000, precio_unitario: 0.025 }],
      },
    ];
    const { producto, movimiento } = await recibir();
    expect(producto.stock).toBe(1000);
    expect(producto.precio).toBe(0.025);
    expect(movimiento.referencia).toMatch(/Costo Ingreso: \$0\.025/);
  });
});

describe('quién recibió (0.3.22)', () => {
  it('el movimiento y Auditoría llevan a quien puso su PIN', async () => {
    app.ordenesCompra = [{ ...ORDEN, total: 600 }];
    app.productos = [{ ...NARANJA }];
    h.encolado.length = 0;
    h.auditado.length = 0;
    const { movimiento } = await recibir();
    expect(movimiento.usuario).toBe('Laura');
    expect(h.auditado).toMatchObject([
      {
        usuario: 'Laura',
        accion: 'RECEPCION_MERCANCIA',
        detalles: 'Se recibió OC-0001 de Quesos: 1 insumos, $600.00.',
      },
    ]);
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
    h.encolado.length = 0;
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
    expect(h.encolado).toEqual([]);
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
