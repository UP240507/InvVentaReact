// src/features/inventario/MermasScreen.test.jsx
//
// ── LA AFIRMACIÓN ───────────────────────────────────────────────────────────
// **Un ajuste de inventario escribe un NÚMERO en el stock.**
//
// Suena a perogrullada hasta que se mira cómo se calcula: `nuevoStock` se
// declara arriba y lo asigna una de dos ramas —alta o baja—, y lo que se
// encola es lo que valga esa variable. Si una rama dejara de asignarlo, el
// stock del insumo se guardaría como `undefined` y el movimiento diría
// `stock_nuevo: undefined`. No hay excepción: Dexie y Supabase aceptan el
// campo, y el inventario queda roto sin que nada avise.
//
// Esta pantalla no tenía NINGUNA prueba, y es de las pocas que escriben
// directamente sobre el stock.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({
  encolado: [],
  avisos: [],
  auditado: [],
  consumo: null,
}));

const NARANJA = {
  id: 10,
  nombre: 'Naranja',
  unidad: 'kg',
  stock: 50,
  activo: true,
  restaurante_id: 'rid',
};

const app = {
  productos: [NARANJA],
  movimientos: [],
  configuracion: { nombre_empresa: 'AZUL' },
  showToast: (m, t) => h.avisos.push([m, t]),
  registrarAuditoria: (f) => h.auditado.push(f),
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
vi.mock('../../api/consumoDelPersonal', () => ({
  CONSUMO_DEL_PERSONAL: 'Consumo del personal',
  consumoDelMes: async () => h.consumo,
}));

// Quien puso su PIN, que no es la cuenta del aparato (0.3.22).
vi.mock('../../hooks/usePermisos', () => ({
  usePermisos: () => ({ persona: { nombre: 'Laura', rol: 'Gerente' } }),
}));

import MermasScreen from './MermasScreen';

/** Rellena el cuadro de ajuste y lo confirma. Devuelve lo que se encoló. */
async function ajustar(tipo, cantidad) {
  const user = userEvent.setup();
  const { container, unmount } = render(<MermasScreen />);

  const botones = [...container.querySelectorAll('button')];
  await user.click(botones.find((b) => /nuevo|ajuste/i.test(b.textContent)));

  const selects = container.querySelectorAll('select');
  await user.selectOptions(selects[0], String(NARANJA.id));
  await user.selectOptions(selects[1], tipo);
  await user.type(
    container.querySelector('input[type="number"]'),
    String(cantidad),
  );
  await user.type(container.querySelector('textarea'), 'prueba');

  const confirmar = [
    ...container.querySelectorAll('button[type="submit"]'),
  ].pop();
  await user.click(confirmar);
  unmount();

  return {
    producto: h.encolado.find((e) => e[0] === 'productos')?.[2],
    movimiento: h.encolado.find((e) => e[0] === 'movimientos')?.[2],
  };
}

describe('MermasScreen · el stock ajustado es un número', () => {
  beforeEach(() => {
    h.encolado.length = 0;
    h.avisos.length = 0;
  });

  it('LA AFIRMACIÓN: una merma de 8 sobre 50 deja 42, en el producto y en el movimiento', async () => {
    const { producto, movimiento } = await ajustar('Merma', 8);

    expect(producto.stock).toBe(42);
    expect(movimiento.stock_nuevo).toBe(42);
    expect(movimiento.stock_anterior).toBe(50);
    // Lo que de verdad se vigila: que no sea `undefined` ni `NaN`.
    expect(Number.isFinite(producto.stock)).toBe(true);
  });

  it('un alta de 8 sobre 50 deja 58', async () => {
    const { producto, movimiento } = await ajustar('Alta de Inventario', 8);

    expect(producto.stock).toBe(58);
    expect(movimiento.stock_nuevo).toBe(58);
    expect(Number.isFinite(producto.stock)).toBe(true);
  });

  it('el tipo de movimiento distingue la merma del ajuste', async () => {
    const { movimiento: merma } = await ajustar('Merma', 1);
    expect(merma.tipo).toBe('Merma');

    h.encolado.length = 0;
    const { movimiento: alta } = await ajustar('Alta de Inventario', 1);
    expect(alta.tipo).toBe('Ajuste');
  });

  it('no se puede dar de baja más de lo que hay: no encola nada y lo dice', async () => {
    const { producto } = await ajustar('Merma', 999);

    expect(producto).toBeUndefined();
    expect(h.encolado).toHaveLength(0);
    expect(h.avisos.some(([m]) => /no puedes dar de baja/i.test(m))).toBe(true);
  });

  it('el campo dice en qué unidad se captura, y el aviso también (06-oct)', async () => {
    // Con los insumos en ml y g, quien tira un litro de leche y escribe «1»
    // descuenta un mililitro. Antes el campo decía sólo «Cantidad» y el aviso
    // «RESTAR 8 unidades del inventario».
    const user = userEvent.setup();
    const { container, unmount } = render(<MermasScreen />);
    const botones = [...container.querySelectorAll('button')];
    await user.click(botones.find((b) => /nuevo|ajuste/i.test(b.textContent)));
    await user.selectOptions(
      container.querySelectorAll('select')[0],
      String(NARANJA.id),
    );
    await user.type(container.querySelector('input[type="number"]'), '8');

    expect(container.textContent).toMatch(/Cantidad \*\s*en kg/);
    expect(container.textContent).toMatch(/RESTAR 8 kg/);
    expect(container.textContent).toMatch(/Stock final estimado:\s*42 kg/);
    unmount();
  });

  it('«Se terminó (uso en barra)»: con sólo elegir insumo y guardar baja 1 y es Salida, no Merma (19-oct)', async () => {
    // Las salsas de la michelada se cuentan por botella. Darla de baja tiene
    // que ser un toque, y no debe sumar al total de mermas de Reportes.
    const user = userEvent.setup();
    const { container, unmount } = render(<MermasScreen />);
    const botones = [...container.querySelectorAll('button')];
    await user.click(botones.find((b) => /nuevo|ajuste/i.test(b.textContent)));
    const selects = container.querySelectorAll('select');
    await user.selectOptions(selects[0], String(NARANJA.id));
    await user.selectOptions(selects[1], 'Uso en barra');

    expect(container.querySelector('input[type="number"]').value).toBe('1');
    expect(container.querySelector('textarea').required).toBe(false);

    await user.click(
      [...container.querySelectorAll('button[type="submit"]')].pop(),
    );
    unmount();

    const producto = h.encolado.find((e) => e[0] === 'productos')?.[2];
    const movimiento = h.encolado.find((e) => e[0] === 'movimientos')?.[2];
    expect(producto.stock).toBe(49);
    expect(movimiento.tipo).toBe('Salida');
    expect(movimiento.referencia).toBe('[Uso en barra] Se terminó');
    // Quien puso su PIN, no la cuenta de la caja (0.3.22).
    expect(movimiento.usuario).toBe('Laura');
    expect(h.auditado.at(-1)).toMatchObject({
      usuario: 'Laura',
      accion: 'SE_TERMINO_EN_BARRA',
      detalles: 'Uso en barra: 1 kg de Naranja. Había 50, quedan 49.',
    });
    expect(h.avisos.some(([, t]) => t === 'error')).toBe(false);
  });
});

describe('el consumo del personal (0.3.21)', () => {
  it('sale aparte de la merma, a costo, y sin lectura no inventa un cero', async () => {
    app.productos = [{ ...NARANJA, precio: 20 }];
    h.consumo = [
      { producto_id: 10, cantidad: 1.5 },
      { producto_id: 10, cantidad: 0.5 },
    ];
    const vista = render(<MermasScreen />);
    expect(
      (await vista.findByText(/Consumo del personal este mes/)).textContent,
    ).toContain('$40.00');
    vista.unmount();
    h.consumo = null;
    const otra = render(<MermasScreen />);
    await Promise.resolve();
    expect(otra.queryByText(/Consumo del personal este mes/)).toBeNull();
  });
});

describe('una baja de El Comal que se deshizo (0.3.22)', () => {
  it('sale en el libro, y los regresos de La Caja no', () => {
    const mov = (id, referencia) => ({
      id,
      tipo: 'Regreso',
      producto_id: 10,
      cantidad: 1,
      referencia,
      fecha: '2026-12-30T20:00:00Z',
      usuario: id,
      stock_anterior: 1,
      stock_nuevo: 2,
    });
    app.movimientos = [
      mov('Barista', '[Uso en barra] Se deshizo'),
      mov('Cajero', 'Cancelado en La Caja'),
    ];
    const { container } = render(<MermasScreen />);
    expect(container.textContent).toMatch(/Se deshizo/);
    expect(container.textContent).not.toMatch(/Cancelado en La Caja/);
    app.movimientos = [];
  });
});
