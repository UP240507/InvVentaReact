// 19 · Dos aparatos, una cuenta (H42) y el corte con todas las ventas (H64).
//
// Hasta la 0.3.16 un aparato sin red podía cobrar una mesa que otro ya había
// cobrado: quedaban dos ventas y nada lo decía. Y el corte sumaba sólo lo que
// la caja tenía en memoria. Aquí se corta la red de verdad y se mira la base.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import {
  PIN,
  DUENO,
  abrirCajaDelDueno,
  abrirComo,
  abrirMesa,
  agregar,
  cobrarEnEfectivo,
  esperarSubida,
  soltar,
} from './ayudantes.js';

const MESA = 'Mesa 4';
const PLATILLO = 'Quesadilla';

test.describe.configure({ mode: 'serial' });
test.setTimeout(150_000);

let d;
test.beforeAll(async () => {
  d = createClient(
    globalThis.process.env.VITE_SUPABASE_URL,
    globalThis.process.env.VITE_SUPABASE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  expect((await d.auth.signInWithPassword(DUENO)).error).toBeNull();
});

const mesa = async () =>
  (await d.from('mesas').select('*').eq('nombre', MESA).single()).data;
const ventasDe = async (cuenta) =>
  (await d.from('ventas').select('*').eq('cuenta_id', cuenta).order('id')).data;

const mandar = async (page, producto) => {
  await agregar(page, producto);
  await page.getByRole('button', { name: /A Producción/ }).click();
  // Primero se le pregunta a la base; al terminar regresa al mapa.
  await page.waitForURL(/\/mesas/, { timeout: 10_000 });
};

const irACobrar = async (page) => {
  await page.getByRole('button', { name: /Cerrar Mesa y Cobrar/ }).click();
  // La ronda no se entregó: el POS avisa y deja seguir.
  await page.getByRole('button', { name: 'Cobrar igual' }).click();
};

/** Sin red de verdad: ni peticiones ni realtime. */
const cortarRed = (ap) => ap.ctx.setOffline(true);
const volverRed = (ap) => ap.ctx.setOffline(false);

test('el que cobró sin red queda marcado, y se decide con PIN', async ({
  browser,
}) => {
  const caja = await abrirCajaDelDueno(browser);
  const otro = await abrirComo(browser, 'cajero');
  try {
    await abrirMesa(caja.page, MESA);
    await mandar(caja.page, PLATILLO);
    await expect
      .poll(async () => (await mesa()).orden_actual?.cuenta_id)
      .toBeTruthy();
    const cuenta = (await mesa()).orden_actual.cuenta_id;
    await esperarSubida(caja.page);

    // Los dos aparatos la tienen abierta; uno se queda sin red.
    await abrirMesa(otro.page, MESA);
    await expect(
      otro.page.getByRole('heading', { level: 4, name: PLATILLO }),
    ).toBeVisible({ timeout: 15_000 });
    await cortarRed(otro);

    await abrirMesa(caja.page, MESA);
    await irACobrar(caja.page);
    const primero = await cobrarEnEfectivo(caja.page);
    await expect.poll(async () => (await ventasDe(cuenta)).length).toBe(1);

    await irACobrar(otro.page);
    const segundo = await cobrarEnEfectivo(otro.page);
    await volverRed(otro);
    await esperarSubida(otro.page);

    // Las dos llegaron, y la segunda sabe a cuál repite.
    await expect.poll(async () => (await ventasDe(cuenta)).length).toBe(2);
    const marcada = (await ventasDe(cuenta)).find((v) => v.repetida_de != null);
    expect(marcada.folio).toBe(segundo);
    expect(marcada.repetida_estado).toBe('pendiente');
    const queda = await mesa();
    expect(queda.estado).toBe('libre');
    expect(queda.orden_actual).toBeNull();

    // La caja se entera sola y no deja firmar el corte.
    const { page } = caja;
    if (!/\/mesas/.test(page.url())) await page.goto('/mesas');
    const revisar = page.getByRole('button', { name: 'Revisar' });
    await expect(revisar).toBeVisible({ timeout: 15_000 });
    // El aviso sale en cualquier pantalla y también dentro del corte.
    await page.getByRole('button', { name: /cerrar turno/i }).click();
    await expect(revisar).toHaveCount(2);
    await revisar.last().click();
    await page.getByRole('radio', { name: /Sólo entró el primero/ }).check();
    await page.getByLabel('Motivo').fill('Un solo billete');

    // Un PIN sin permiso contesta, y cuenta para el freno.
    await page.getByLabel('PIN de un gerente').fill(PIN.barista);
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText(/Ese PIN no puede resolverlo/)).toBeVisible();
    expect(
      (await ventasDe(cuenta)).find((v) => v.id === marcada.id).repetida_estado,
    ).toBe('pendiente');

    await page.getByLabel('PIN de un gerente').fill(PIN.gerente);
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(revisar).toHaveCount(0);
    const fin = await ventasDe(cuenta);
    expect(fin.find((v) => v.folio === segundo).repetida_estado).toBe(
      'anulada',
    );
    expect(fin.find((v) => v.folio === primero).repetida_estado).toBeNull();
    const { data: rastro } = await d
      .from('auditoria')
      .select('accion, detalles')
      .like('accion', 'COBRO_REPETIDO%')
      .order('id');
    expect(rastro.map((r) => r.accion)).toEqual([
      'COBRO_REPETIDO',
      'COBRO_REPETIDO_RESUELTO',
    ]);
    expect(rastro[1].detalles).toContain('Un solo billete');
  } finally {
    await volverRed(otro);
    await soltar(caja, otro);
  }
});

test('con red, el segundo se entera de quién la cobró y no cobra', async ({
  browser,
}) => {
  const caja = await abrirCajaDelDueno(browser);
  const otro = await abrirComo(browser, 'cajero');
  try {
    await abrirMesa(caja.page, MESA);
    await mandar(caja.page, PLATILLO);
    await esperarSubida(caja.page);
    const cuenta = (await mesa()).orden_actual.cuenta_id;

    // Los dos con el cuadro de cobro abierto.
    await abrirMesa(otro.page, MESA);
    await irACobrar(otro.page);
    await otro.page.getByRole('button', { name: 'Efectivo' }).click();
    await otro.page.getByRole('button', { name: 'Pagar Restante' }).click();
    await abrirMesa(caja.page, MESA);
    await irACobrar(caja.page);
    await cobrarEnEfectivo(caja.page);
    await esperarSubida(caja.page);

    await otro.page
      .getByRole('button', { name: /confirmar y cerrar cuenta/i })
      .click();
    await expect(
      otro.page.getByText(/Mesa 4 ya la cobró .* \(\$55\.00\)/),
    ).toBeVisible();
    expect(await ventasDe(cuenta)).toHaveLength(1);
  } finally {
    await soltar(caja, otro);
  }
});

test('la ronda de un aparato atrasado no se cobra callada a los de después', async ({
  browser,
}) => {
  const caja = await abrirCajaDelDueno(browser);
  const otro = await abrirComo(browser, 'cajero');
  try {
    await abrirMesa(caja.page, MESA);
    await mandar(caja.page, PLATILLO);
    await esperarSubida(caja.page);
    await abrirMesa(otro.page, MESA);
    await expect(
      otro.page.getByRole('heading', { level: 4, name: PLATILLO }),
    ).toBeVisible({ timeout: 15_000 });
    await cortarRed(otro);

    // Se cobra, y se sienta otra gente.
    await abrirMesa(caja.page, MESA);
    await irACobrar(caja.page);
    await cobrarEnEfectivo(caja.page);
    await esperarSubida(caja.page);
    await abrirMesa(caja.page, MESA);
    await mandar(caja.page, PLATILLO);
    await esperarSubida(caja.page);
    const viva = (await mesa()).orden_actual.cuenta_id;

    // El atrasado manda una más a la cuenta que ya no existe.
    await mandar(otro.page, PLATILLO);
    await volverRed(otro);
    await esperarSubida(otro.page);
    const queda = (await mesa()).orden_actual;
    expect(queda.cuenta_id).toBe(viva);
    expect(queda.items.map((i) => !!i.por_confirmar).sort()).toEqual([
      false,
      true,
    ]);
    expect(queda.items.find((i) => i.por_confirmar).cantidad).toBe(1);

    // La caja lo ve, no puede cobrar hasta decidir, y al confirmarlo cobra.
    await abrirMesa(caja.page, MESA);
    const si = caja.page.getByRole('button', { name: 'Sí es de esta mesa' });
    await expect(si).toBeVisible({ timeout: 15_000 });
    await caja.page
      .getByRole('button', { name: /Cerrar Mesa y Cobrar/ })
      .click();
    await expect(
      caja.page.getByText(/Hay productos por confirmar/),
    ).toBeVisible();
    await si.click();
    await expect(si).toBeHidden();
    await esperarSubida(caja.page);
    await irACobrar(caja.page);
    await cobrarEnEfectivo(caja.page);
    await esperarSubida(caja.page);
    const [venta] = await ventasDe(viva);
    expect(venta.items.reduce((n, i) => n + i.cantidad, 0)).toBe(2);
    expect(venta.repetida_de).toBeNull();
    expect((await mesa()).estado).toBe('libre');
  } finally {
    await volverRed(otro);
    await soltar(caja, otro);
  }
});

// H66, barrida de la 0.3.17: los dos abrieron la mesa por su lado. Si lo del
// segundo subía con la mesa ya cobrada, la reabría sin decir nada.
test('la mesa que otro abrió sin red no se reabre callada al cobrarla', async ({
  browser,
}) => {
  const caja = await abrirCajaDelDueno(browser);
  const otro = await abrirComo(browser, 'cajero');
  try {
    // El otro ve la mesa libre y ahí se queda sin red.
    await abrirMesa(otro.page, MESA);
    await cortarRed(otro);
    await mandar(otro.page, PLATILLO);

    await abrirMesa(caja.page, MESA);
    await mandar(caja.page, PLATILLO);
    await esperarSubida(caja.page);
    await abrirMesa(caja.page, MESA);
    await irACobrar(caja.page);
    await cobrarEnEfectivo(caja.page);
    await esperarSubida(caja.page);
    await expect.poll(async () => (await mesa()).estado).toBe('libre');
    const cobrada = (await mesa()).cuenta_soltada;

    await volverRed(otro);
    await esperarSubida(otro.page);
    await expect.poll(async () => (await mesa()).estado).toBe('ocupada');
    const queda = (await mesa()).orden_actual;
    expect(queda.cuenta_id).not.toBe(cobrada);
    expect(queda.items).toHaveLength(1);
    expect(queda.items[0].por_confirmar).toBe(true);

    // Se contesta, y sigue como cualquier mesa.
    await abrirMesa(caja.page, MESA);
    const si = caja.page.getByRole('button', { name: 'Sí es de esta mesa' });
    await expect(si).toBeVisible({ timeout: 15_000 });
    await si.click();
    await expect(si).toBeHidden();
    await esperarSubida(caja.page);
    await irACobrar(caja.page);
    await cobrarEnEfectivo(caja.page);
    await esperarSubida(caja.page);
    const [venta] = await ventasDe(queda.cuenta_id);
    expect(venta.repetida_de).toBeNull();
    expect((await mesa()).estado).toBe('libre');
  } finally {
    await volverRed(otro);
    await soltar(caja, otro);
  }
});

test('el corte de la caja suma lo que se cobró en otro aparato', async ({
  browser,
}) => {
  const caja = await abrirCajaDelDueno(browser);
  const otro = await abrirComo(browser, 'cajero');
  const { page } = caja;
  const espera = async () => {
    await page.getByRole('button', { name: /cerrar turno/i }).click();
    const modal = page
      .locator('div.fixed')
      .filter({ has: page.getByRole('heading', { name: 'Corte de Caja' }) });
    const fila = modal
      .getByText('Sistema espera', { exact: true })
      .locator('..');
    // Al abrir se le pregunta a la base.
    await page.waitForTimeout(2_000);
    const texto = await fila.locator('p').last().innerText();
    await modal.getByRole('button', { name: 'Cancelar' }).click();
    return Number(texto.replace(/[^0-9.]/g, ''));
  };
  try {
    await page.goto('/mesas');
    const antes = await espera();
    await abrirMesa(otro.page, MESA);
    await mandar(otro.page, PLATILLO);
    await abrirMesa(otro.page, MESA);
    await irACobrar(otro.page);
    const folio = await cobrarEnEfectivo(otro.page);
    await esperarSubida(otro.page);
    const { data: venta } = await d
      .from('ventas')
      .select('total')
      .eq('folio', folio)
      // Un contexto nuevo empieza su contador de folios otra vez.
      .order('id', { ascending: false })
      .limit(1)
      .single();
    // Sin recargar la caja. Con la 0.3.16 seguía diciendo lo de antes.
    expect(await espera()).toBeCloseTo(antes + Number(venta.total), 2);
  } finally {
    await soltar(caja, otro);
  }
});
