// 22 · La misma zona escrita distinto (H73).
//
// En AZUL "Salon 1" y "Salón 1" contaban como dos zonas. Al guardar una mesa la
// pantalla pregunta cómo se queda y la deja igual en todas sus mesas.
//
// Lo que se prueba aquí y no en `MesasScreen.zonas.test.jsx` es que las demás
// mesas de verdad cambian en la base: se leen desde otro aparato, que no trae
// nada en su memoria. Deja las zonas como estaban.
import { test, expect } from '@playwright/test';
import { soltar, abrirCajaDelDueno } from './ayudantes.js';

test.setTimeout(120_000);

const escribirZona = async (page, nombre, zona) => {
  if (!/\/mesas/.test(page.url())) await page.goto('/mesas');
  // El lápiz sale al pasar el ratón por la tarjeta; tocarla abriría la mesa.
  const tarjeta = page
    .locator('.group')
    .filter({ has: page.getByTitle('Editar Mesa') })
    .filter({ hasText: nombre });
  await tarjeta.hover();
  await tarjeta.getByTitle('Editar Mesa').click();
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
