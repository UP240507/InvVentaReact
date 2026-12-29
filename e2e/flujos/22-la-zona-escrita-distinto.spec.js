// 22 · La misma zona escrita distinto (H73).
//
// En AZUL "Salon 1" y "Salón 1" contaban como dos zonas. Al guardar una mesa la
// pantalla pregunta cómo se queda y la deja igual en todas sus mesas.
//
// Lo que se prueba aquí y no en `MesasScreen.zonas.test.jsx` es que las demás
// mesas de verdad cambian en la base: se leen desde otro aparato, que no trae
// nada en su memoria. Deja las zonas como estaban.
import { test, expect } from '@playwright/test';
import {
  soltar,
  abrirComo,
  abrirCajaDelDueno,
  hayCajaAbierta,
  abrirCaja,
  cerrarCaja,
  cobrarEnEfectivo,
  abrirMesa,
  agregar,
  esperarSubida,
} from './ayudantes.js';

test.setTimeout(120_000);

const abrirEdicion = async (page, nombre) => {
  // El lápiz sale al pasar el ratón por la tarjeta; tocarla abriría la mesa.
  const tarjeta = page
    .locator('.group')
    .filter({ has: page.getByTitle('Editar Mesa') })
    .filter({ hasText: nombre });
  await tarjeta.hover();
  await tarjeta.getByTitle('Editar Mesa').click();
};

const escribirZona = async (page, nombre, zona) => {
  if (!/\/mesas/.test(page.url())) await page.goto('/mesas');
  await abrirEdicion(page, nombre);
  await page.getByPlaceholder('Ej: Terraza').fill(zona);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
};

test('una zona que sólo cambia en el acento se pregunta y queda igual en todas', async ({
  browser,
}) => {
  const caja = await abrirCajaDelDueno(browser);
  const otra = await abrirCajaDelDueno(browser);
  const pregunta = caja.page.getByRole('alert').filter({
    hasText: 'Es la misma zona escrita distinto',
  });

  try {
    // Mesa 1 y Mesa 2 están en "Salón".
    await escribirZona(caja.page, 'Mesa 1', 'salon');
    await expect(pregunta).toContainText('Ya existe "Salón" (1 mesa)');
    await pregunta.getByRole('button', { name: 'salon', exact: true }).click();
    await expect(pregunta).toBeHidden();

    await otra.page.goto('/mesas');
    await expect(
      otra.page.getByRole('tab', { name: 'salon', exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      otra.page.getByRole('tab', { name: 'Salón', exact: true }),
    ).toHaveCount(0);

    // De regreso, y otra vez en las dos.
    await escribirZona(caja.page, 'Mesa 1', 'Salón');
    await pregunta.getByRole('button', { name: 'Salón', exact: true }).click();
    await expect(
      otra.page.getByRole('tab', { name: 'Salón', exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      otra.page.getByRole('tab', { name: 'salon', exact: true }),
    ).toHaveCount(0);
  } finally {
    await soltar(caja, otra);
  }
});

// Editar una mesa mandaba la fila entera como estaba al abrir el cuadro: lo que
// el mesero comandó mientras tanto desaparecía de la cuenta (H74).
test('editar una mesa no toca la cuenta que otro está tomando', async ({
  browser,
}) => {
  const telefonoCaja = await abrirComo(browser, 'cajero');
  const caja = await abrirCajaDelDueno(browser);
  const mesero = await abrirComo(browser, 'mesero');
  const conCuenta = (total) =>
    mesero.page.getByRole('button', { name: new RegExp(`Mesa 3 \\$${total}`) });

  try {
    if (!(await hayCajaAbierta(telefonoCaja.page)))
      await abrirCaja(telefonoCaja.page);

    await abrirMesa(mesero.page, 'Mesa 3');
    await agregar(mesero.page, 'Tacos de res');
    await mesero.page.getByRole('button', { name: /A Producción/ }).click();
    await mesero.page.waitForURL(/\/mesas/, { timeout: 10_000 });

    // La caja abre el cuadro con la cuenta en $95...
    await caja.page.goto('/mesas');
    await expect(
      caja.page.getByRole('button', { name: /Mesa 3 \$95/ }),
    ).toBeVisible({ timeout: 15_000 });
    await abrirEdicion(caja.page, 'Mesa 3');

    // ...el mesero manda un jugo más...
    await abrirMesa(mesero.page, 'Mesa 3');
    await agregar(mesero.page, 'Jugo de naranja');
    await mesero.page.getByRole('button', { name: /A Producción/ }).click();
    await mesero.page.waitForURL(/\/mesas/, { timeout: 10_000 });
    await expect(conCuenta(135)).toBeVisible();
    await esperarSubida(mesero.page);

    // ...y la caja guarda. La cuenta sigue en $135, leída de la base.
    await caja.page
      .getByRole('button', { name: 'Guardar', exact: true })
      .click();
    await esperarSubida(caja.page);
    await mesero.page.reload();
    await expect(conCuenta(135)).toBeVisible({ timeout: 15_000 });

    // Se deja como estaba: cobrada y con la caja cerrada.
    await abrirMesa(telefonoCaja.page, 'Mesa 3');
    await telefonoCaja.page
      .getByRole('button', { name: /Cerrar Mesa y Cobrar/ })
      .click();
    await telefonoCaja.page
      .getByRole('button', { name: 'Cobrar igual' })
      .click();
    await cobrarEnEfectivo(telefonoCaja.page);
    await telefonoCaja.page.goto('/');
    await cerrarCaja(telefonoCaja.page);
  } finally {
    await soltar(caja, mesero, telefonoCaja);
  }
});
