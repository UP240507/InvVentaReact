// 03 · El mesero pide la cuenta y la caja cobra la mesa.
//
// Sigue a la Mesa 1 del 02 ($135, todo entregado). El mesero imprime la cuenta
// con las personas sentadas; la mesa queda «Pidió la cuenta»; el cajero la
// cobra en efectivo y la mesa queda libre.
import { test, expect } from '@playwright/test';
import { soltar, abrirComo, abrirMesa, cobrarEnEfectivo } from './ayudantes.js';

test('la cuenta de la mesa la pide el mesero y la cobra la caja', async ({
  browser,
}) => {
  const mesero = await abrirComo(browser, 'mesero');
  const caja = await abrirComo(browser, 'cajero');

  try {
    await abrirMesa(mesero.page, 'Mesa 1');
    await mesero.page.getByRole('button', { name: /Pedir Cuenta/ }).click();
    await mesero.page.getByRole('spinbutton').last().fill('2');
    await mesero.page.getByRole('button', { name: 'Imprimir cuenta' }).click();
    await mesero.page.waitForURL(/\/mesas/, { timeout: 10_000 });
    // En el mapa, la mesa ya lleva las 2 personas de la cuenta impresa. (Al
    // mesero, tocarla lo llevaría al POS: se lee del mapa sin tocarla.)
    await expect(
      mesero.page.getByRole('button', { name: /^2\/4 Mesa 1 \$135/ }),
    ).toBeVisible();

    // ── La caja cobra ──
    await abrirMesa(caja.page, 'Mesa 1');
    await expect(caja.page.getByText(/Cuenta impresa y entregada/)).toBeVisible(
      { timeout: 15_000 },
    );
    await caja.page
      .getByRole('button', { name: /Cerrar Mesa y Cobrar/ })
      .click();
    await expect(
      caja.page.getByRole('heading', { level: 2, name: '$135.00' }),
    ).toBeVisible();
    await cobrarEnEfectivo(caja.page);

    // La mesa vuelve a estar libre, y lo ve el teléfono del mesero por
    // realtime, sin recargar: es otro aparato.
    await expect(
      mesero.page.getByRole('button', { name: /^4 Mesa 1 Salón/ }),
    ).toBeVisible({ timeout: 15_000 });
  } finally {
    await soltar(mesero, caja);
  }
});
