// src/features/inventario/MermasScreen.test.jsx
//
// ── LA AFIRMACIÓN ───────────────────────────────────────────────────────────
// **Un ajuste manda cuánto se movió, y no cuánto queda.**
//
// Hasta la 0.3.23 escribía la existencia ya calculada aquí, y borraba lo que
// otros aparatos habían vendido desde que se abrió la app (H85). La cuenta, el
// movimiento y Auditoría los hace la base (`ajustar_insumo`, flujo 29).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({
  ajustes: [],
  avisos: [],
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
    getState: () => ({ ajustarInsumo: async (a) => h.ajustes.push(a) }),
  },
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

  return h.ajustes.at(-1);
}

describe('MermasScreen · manda lo que se movió', () => {
  beforeEach(() => {
    h.ajustes.length = 0;
    h.avisos.length = 0;
  });

  it('LA AFIRMACIÓN: una merma de 8 manda 8, con motivo y quién', async () => {
    const ajuste = await ajustar('Merma', 8);
    expect(ajuste).toMatchObject({
      productoId: 10,
      cantidad: 8,
      tipo: 'Merma',
      etiqueta: 'Merma',
      motivo: 'prueba',
      // Quien puso su PIN, no la cuenta de la caja (0.3.22).
      usuario: 'Laura',
    });
    expect(JSON.stringify(ajuste)).not.toMatch(/stock/);
  });

  it('un alta va como Ajuste, que es lo que suma', async () => {
    const ajuste = await ajustar('Alta de Inventario', 8);
    expect(ajuste).toMatchObject({ cantidad: 8, tipo: 'Ajuste' });
  });

  it('no se puede dar de baja más de lo que hay: no encola nada y lo dice', async () => {
    await ajustar('Merma', 999);

    expect(h.ajustes).toEqual([]);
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

    expect(h.ajustes).toMatchObject([
      {
        cantidad: 1,
        tipo: 'Salida',
        etiqueta: 'Uso en barra',
        motivo: 'Se terminó',
      },
    ]);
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
