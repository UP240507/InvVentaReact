// 29 · El almacén no se pisa (H77 y H85).
//
// La caja abre la app en la mañana y desde entonces los teléfonos venden. Lo
// que se haga después en Recepción, Mermas o Ingredientes no puede borrar lo
// que ellos ya descontaron. En ningún caso se recarga la caja: esa es la falla.
//
// Cada prueba usa su propio insumo para no estorbarse, y lo deja como estaba.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { aplicarRecepcion } from '../../src/lib/Costos.js';
import {
  DUENO,
  abrirCajaDelDueno,
  abrirComo,
  abrirMesa,
  agregar,
  esperarSubida,
  soltar,
  turnoNuevo,
} from './ayudantes.js';

test.setTimeout(90_000);

let d;
let rid;
const revisar = ({ error, data }) => {
  expect(error).toBeNull();
  return data;
};
const insumo = async (codigo) =>
  revisar(await d.from('productos').select('*').eq('codigo', codigo).single());
const stock = async (codigo) => Number((await insumo(codigo)).stock);
const movimientos = async (p, tipo, desde) =>
  revisar(
    await d
      .from('movimientos')
      .select('tipo, cantidad, stock_anterior, stock_nuevo')
      .eq('producto_id', p.id)
      .eq('tipo', tipo)
      .gte('fecha', desde),
  );
// La misma función con que descuenta un teléfono al mandar a producción.
const venderEnOtroAparato = async (p, cantidad) =>
  revisar(
    await d.rpc('decrementar_stock', {
      p_items: [{ productoId: p.id, cantidad }],
      p_restaurante_id: rid,
      p_origen: `E2E-${crypto.randomUUID()}`,
    }),
  );
const regresar = async (p) =>
  revisar(
    await d
      .from('productos')
      .update({
        stock: p.stock,
        precio: p.precio,
        min: p.min,
        nombre: p.nombre,
        activo: p.activo,
      })
      .eq('id', p.id),
  );
async function ordenPendiente(p, cantidad, costo) {
  const id = Date.now() * 10 + Math.floor(Math.random() * 10);
  const numero = `E2E-${id}`;
  revisar(
    await d.from('ordenes_compra').insert({
      id,
      numero,
      proveedor: 'Pruebas',
      fecha: new Date().toISOString(),
      estado: 'pendiente',
      subtotal: cantidad * costo,
      iva: 0,
      total: cantidad * costo,
      items: [
        {
          id_producto: String(p.id),
          cantidad,
          precio_unitario: costo,
          total: cantidad * costo,
        },
      ],
      restaurante_id: rid,
    }),
  );
  return numero;
}
// El aviso sale antes de que la tarea entre a la cola: sin la pausa, la cola se
// ve vacía porque todavía no se escribe, no porque ya haya subido.
async function yaSubio(page) {
  await page.waitForTimeout(600);
  await esperarSubida(page);
}
async function recibir(page, numero, { sinRed = false } = {}) {
  await page
    .locator('div')
    .filter({ has: page.getByRole('heading', { name: numero }) })
    .filter({ has: page.getByRole('button', { name: 'Dar entrada' }) })
    .last()
    .getByRole('button', { name: 'Dar entrada' })
    .click();
  await page.getByRole('button', { name: 'Sí, Ingresar' }).click();
  await expect(page.getByText(/Mercancía ingresada/)).toBeVisible();
  if (!sinRed) await yaSubio(page);
}
async function mermar(page, p, cantidad) {
  await page.getByRole('button', { name: 'Registrar ajuste' }).click();
  const form = page.locator('#formAjuste');
  await form.locator('select').first().selectOption(String(p.id));
  await form.locator('input[type=number]').fill(String(cantidad));
  await form.locator('textarea').fill('Se cayó');
  await page.getByRole('button', { name: 'Confirmar Ajuste' }).click();
  await expect(page.getByText(/Inventario actualizado/)).toBeVisible();
}
async function editar(page, nombre) {
  await page.getByPlaceholder('Buscar por código o nombre…').fill(nombre);
  await page.getByRole('row', { name: new RegExp(nombre) }).dblclick();
  await expect(
    page.getByRole('heading', { name: 'Editar Insumo' }),
  ).toBeVisible();
}

test.beforeAll(async () => {
  d = createClient(
    globalThis.process.env.VITE_SUPABASE_URL,
    globalThis.process.env.VITE_SUPABASE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  revisar(await d.auth.signInWithPassword(DUENO));
  rid = revisar(
    await d.from('configuracion').select('restaurante_id').single(),
  ).restaurante_id;
});

test('recibir mercancía respeta lo que vendió el teléfono', async ({
  browser,
}) => {
  await turnoNuevo(d);
  const antes = await insumo('INS-03'); // Queso: 60 g por quesadilla
  const tortilla = await insumo('INS-01');
  const numero = await ordenPendiente(antes, 1000, 0.3);
  const caja = await abrirCajaDelDueno(browser);
  const mesero = await abrirComo(browser, 'mesero');
  try {
    await caja.page.goto('/recepcion');
    await expect(
      caja.page.getByRole('heading', { name: numero }),
    ).toBeVisible();
    await caja.page.waitForLoadState('networkidle').catch(() => {});

    await abrirMesa(mesero.page, 'Mesa 1');
    await agregar(mesero.page, 'Quesadilla', 5);
    await mesero.page.getByRole('button', { name: /A Producción/ }).click();
    await mesero.page.waitForURL(/\/mesas/);
    // Testigo: el descuento del teléfono sí llegó a la base.
    await expect
      .poll(() => stock('INS-03'), { timeout: 20_000 })
      .toBe(antes.stock - 300);

    await recibir(caja.page, numero);
    expect(await stock('INS-03')).toBe(antes.stock - 300 + 1000);
    // El promedio se pondera con lo que de verdad quedaba.
    expect(Number((await insumo('INS-03')).precio)).toBeCloseTo(
      ((antes.stock - 300) * antes.precio + 1000 * 0.3) /
        (antes.stock - 300 + 1000),
      5,
    );
  } finally {
    await soltar(mesero, caja);
    const m = revisar(
      await d
        .from('mesas')
        .select('id, orden_actual')
        .eq('nombre', 'Mesa 1')
        .single(),
    );
    revisar(
      await d
        .from('mesas')
        .update({
          estado: 'libre',
          orden_actual: null,
          comensales_reales: 0,
          cuenta_soltada: m.orden_actual?.cuenta_id ?? null,
        })
        .eq('id', m.id),
    );
    await regresar(tortilla);
    await regresar(antes);
  }
});

test('una merma respeta lo que se vendió', async ({ browser }) => {
  const antes = await insumo('INS-05');
  const caja = await abrirCajaDelDueno(browser);
  const { page } = caja;
  try {
    await page.goto('/mermas');
    await venderEnOtroAparato(antes, 200);
    await mermar(page, antes, 50);
    await yaSubio(page);
    expect(await stock('INS-05')).toBe(antes.stock - 250);
  } finally {
    await soltar(caja);
    await regresar(antes);
  }
});

test('cambiar el mínimo de un insumo no mueve su existencia', async ({
  browser,
}) => {
  const antes = await insumo('INS-07');
  const desde = new Date(Date.now() - 1000).toISOString();
  const caja = await abrirCajaDelDueno(browser);
  const { page } = caja;
  try {
    await page.goto('/ingredientes');
    await editar(page, antes.nombre);
    await venderEnOtroAparato(antes, 150);
    await page
      .locator('#formInsumo input[type=number]')
      .nth(1)
      .fill(String(antes.min + 1));
    await page.getByRole('button', { name: 'Guardar Cambios' }).click();
    await expect(page.getByText('Insumo actualizado.')).toBeVisible();
    await yaSubio(page);
    const despues = await insumo('INS-07');
    expect(despues.min).toBe(antes.min + 1);
    // Si la existencia cambió, al menos tendría que haber un movimiento.
    expect({
      stock: despues.stock,
      ajustes: (await movimientos(antes, 'Ajuste', desde)).length,
    }).toEqual({ stock: antes.stock - 150, ajustes: 0 });
  } finally {
    await soltar(caja);
    await regresar(antes);
  }
});

test('ocultar un insumo no mueve su existencia', async ({ browser }) => {
  const antes = await insumo('INS-06');
  const caja = await abrirCajaDelDueno(browser);
  const { page } = caja;
  try {
    await page.goto('/ingredientes');
    await page
      .getByPlaceholder('Buscar por código o nombre…')
      .fill(antes.nombre);
    await page.getByRole('row', { name: new RegExp(antes.nombre) }).click();
    await venderEnOtroAparato(antes, 90);
    await page.keyboard.press('Delete');
    await page.getByRole('button', { name: 'Sí, Ocultar' }).click();
    await expect(page.getByText(/ocultado del sistema/)).toBeVisible();
    await yaSubio(page);
    const despues = await insumo('INS-06');
    expect(despues.activo).toBe(false);
    expect(despues.stock).toBe(antes.stock - 90);
  } finally {
    await soltar(caja);
    await regresar(antes);
  }
});

test('recibir y mermar sin internet suben al volver y no borran lo vendido', async ({
  browser,
}) => {
  const antes = await insumo('INS-10');
  const numero = await ordenPendiente(antes, 500, 0.05);
  const caja = await abrirCajaDelDueno(browser);
  const { page, ctx } = caja;
  try {
    await page.goto('/recepcion');
    await expect(page.getByRole('heading', { name: numero })).toBeVisible();
    await page.waitForLoadState('networkidle').catch(() => {});
    await ctx.setOffline(true);
    await venderEnOtroAparato(antes, 70);
    await recibir(page, numero, { sinRed: true });
    // Mermas, por el menú: recargar sin internet no es lo que se prueba.
    await page
      .getByRole('link', { name: /Mermas/ })
      .first()
      .click();
    await mermar(page, antes, 30);
    expect(await stock('INS-10')).toBe(antes.stock - 70);
    await ctx.setOffline(false);
    await expect
      .poll(() => stock('INS-10'), { timeout: 40_000 })
      .toBe(antes.stock - 70 + 500 - 30);
  } finally {
    await ctx.setOffline(false);
    await soltar(caja);
    await regresar(antes);
  }
});

test('corregir la existencia a mano fija lo contado', async ({ browser }) => {
  const antes = await insumo('INS-08');
  const desde = new Date(Date.now() - 1000).toISOString();
  const caja = await abrirCajaDelDueno(browser);
  const { page } = caja;
  try {
    await page.goto('/ingredientes');
    await editar(page, antes.nombre);
    await venderEnOtroAparato(antes, 20);
    const campo = page.locator('#formInsumo input[type=number]').nth(2);
    await campo.fill(String(antes.stock - 25));
    await page.getByRole('button', { name: 'Guardar Cambios' }).click();
    await expect(page.getByText('Insumo actualizado.')).toBeVisible();
    await yaSubio(page);
    expect(await stock('INS-08')).toBe(antes.stock - 25);
    // El libro dice la diferencia de verdad: 5, no 25.
    expect(await movimientos(antes, 'Ajuste', desde)).toEqual([
      {
        tipo: 'Ajuste',
        cantidad: 5,
        stock_anterior: antes.stock - 20,
        stock_nuevo: antes.stock - 25,
      },
    ]);
  } finally {
    await soltar(caja);
    await regresar(antes);
  }
});

// Contra la base, sin pantalla: lo que un reintento de la cola puede hacer, y
// que el costo salga igual que el que enseña `lib/Costos.js`.
test('la base no aplica dos veces y promedia como la app', async () => {
  const antes = await insumo('INS-04');
  const orden = async (items) => {
    const id = Date.now() * 10 + Math.floor(Math.random() * 10);
    revisar(
      await d.from('ordenes_compra').insert({
        id,
        numero: `E2E-${id}`,
        proveedor: 'Pruebas',
        estado: 'pendiente',
        total: 1,
        items,
        restaurante_id: rid,
      }),
    );
    return id;
  };
  const poner = async (stock, precio) =>
    revisar(
      await d.from('productos').update({ stock, precio }).eq('id', antes.id),
    );
  const ver = async () => {
    const p = await insumo('INS-04');
    return { stock: Number(p.stock), precio: Number(p.precio) };
  };
  const linea = (cantidad, precio_unitario) => ({
    id_producto: String(antes.id),
    cantidad,
    precio_unitario,
  });
  const casos = [
    [10, 14, [linea(30, 20)]],
    [0, 0, [linea(1000, 0.025)]],
    [-500, 0.03, [linea(1000, 0.025)]],
    [-500, 0.03, [linea(100, 0.025)]],
    [10, 14, [linea(5, 0)]],
    [10, 14, [linea(3.333, 7.77), linea(2, 9)]],
  ];
  try {
    for (const [stock, precio, items] of casos) {
      await poner(stock, precio);
      const id = await orden(items);
      const args = { p_orden: id, p_id: crypto.randomUUID() };
      const esperado = aplicarRecepcion(
        [{ id: antes.id, stock, precio }],
        items,
      ).productos[0];
      for (let vez = 0; vez < 2; vez++) {
        const [r] = revisar(await d.rpc('recibir_orden', args));
        expect(r.ya_recibida).toBe(false);
        expect(await ver()).toEqual({
          stock: esperado.stock,
          precio: esperado.precio,
        });
      }
      // Un aparato atrasado la regresa a pendiente: tampoco entra otra vez.
      revisar(
        await d
          .from('ordenes_compra')
          .update({ estado: 'pendiente' })
          .eq('id', id),
      );
      const [otra] = revisar(
        await d.rpc('recibir_orden', { ...args, p_id: crypto.randomUUID() }),
      );
      expect(otra.ya_recibida).toBe(true);
      expect((await ver()).stock).toBe(esperado.stock);
    }

    await poner(10, 14);
    const merma = {
      p_producto: antes.id,
      p_cantidad: 12,
      p_tipo: 'Merma',
      p_etiqueta: 'Merma',
      p_motivo: 'Se cayó',
      p_origen: `E2E-${crypto.randomUUID()}`,
    };
    revisar(await d.rpc('ajustar_insumo', merma));
    revisar(await d.rpc('ajustar_insumo', merma));
    expect((await ver()).stock).toBe(-2);

    const conteo = {
      p_producto: antes.id,
      p_contado: 50,
      p_id: crypto.randomUUID(),
    };
    revisar(await d.rpc('contar_insumo', conteo));
    await venderEnOtroAparato(antes, 4);
    revisar(await d.rpc('contar_insumo', conteo));
    expect((await ver()).stock).toBe(46);
  } finally {
    await regresar(antes);
  }
});

test('la misma orden recibida en dos aparatos entra una sola vez', async ({
  browser,
}) => {
  const antes = await insumo('INS-09');
  const desde = new Date(Date.now() - 1000).toISOString();
  const numero = await ordenPendiente(antes, 400, 0.06);
  const una = await abrirCajaDelDueno(browser);
  const otra = await abrirCajaDelDueno(browser);
  try {
    for (const { page } of [una, otra]) {
      await page.goto('/recepcion');
      await expect(page.getByRole('heading', { name: numero })).toBeVisible();
    }
    await recibir(una.page, numero);
    await recibir(otra.page, numero);
    await expect(
      otra.page.getByText(/ya estaba recibida: la recibió/),
    ).toBeVisible();
    expect({
      stock: await stock('INS-09'),
      entradas: (await movimientos(antes, 'Entrada', desde)).length,
    }).toEqual({ stock: antes.stock + 400, entradas: 1 });
  } finally {
    await soltar(una, otra);
    await regresar(antes);
  }
});
