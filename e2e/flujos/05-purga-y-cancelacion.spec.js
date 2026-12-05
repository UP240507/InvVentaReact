// 05 · La purga en el KDS y la cancelación desde el POS sacan de la cuenta.
//
// Decidido el 30-nov (H2, 0.3.7): todo lo que cancela algo de la cuenta saca
// las unidades, con su motivo; la purga se elige por ronda y la autoriza el
// PIN de un encargado de área (`purga_kds`); cancelar desde el POS pide el
// PIN de `autoriza_descuentos`. Lo entregado se queda y se cobra.
//
// Es el caso del bloque O de la barrida (03-dic), en la Mesa 2:
//   1. un Agua fresca ($30) que la barra prepara y el mesero entrega;
//   2. una Quesadilla ($55) que la cocina purga con el PIN del Chef;
//   3. unas Enfrijoladas ($85) que el mesero cancela con el PIN del Capitán;
// y la caja cobra sólo los $30 del agua.
//
// La mesa tiene que llevar algo entregado: una mesa vaciada por purga y
// cancelación se queda ocupada en $0, sin forma de cerrarla, y bloquea el
// corte (H46, anotado el 04-dic, sin arreglar).
import { test, expect } from '@playwright/test';
import {
  PIN,
  soltar,
  abrirComo,
  abrirMesa,
  agregar,
  cobrarEnEfectivo,
  marcarLista,
  totalDelCarrito,
} from './ayudantes.js';

/** Manda lo que haya en el carrito y vuelve a abrir la mesa. */
async function mandar(page, mesa) {
  await page.getByRole('button', { name: /A Producción/ }).click();
  await page.waitForURL(/\/mesas/, { timeout: 10_000 });
  await abrirMesa(page, mesa);
}

test('purgar y cancelar sacan de la cuenta lo no entregado', async ({
  browser,
}) => {
  const mesero = await abrirComo(browser, 'mesero');
  const barista = await abrirComo(browser, 'barista');
  const chef = await abrirComo(browser, 'chef');
  const caja = await abrirComo(browser, 'cajero');
  const sueltos = new Set();

  try {
    // ── 1 · El agua se entrega ──
    await abrirMesa(mesero.page, 'Mesa 2');
    await agregar(mesero.page, 'Agua fresca');
    await mandar(mesero.page, 'Mesa 2');
    await barista.page.goto('/kds');
    await barista.page.getByRole('tab', { name: /^Barra/ }).click();
    await expect(barista.page.getByText('1xAgua fresca')).toBeVisible({
      timeout: 15_000,
    });
    await marcarLista(barista.page, 'Barra', '1xAgua fresca');
    await expect(mesero.page.getByText('Lista para entregar')).toBeVisible({
      timeout: 15_000,
    });
    await mesero.page.getByRole('button', { name: 'Entregar' }).click();
    await expect(mesero.page.getByText('Entregado: 1')).toBeVisible();

    // ── 2 · La quesadilla la purga la cocina ──
    await agregar(mesero.page, 'Quesadilla');
    await mandar(mesero.page, 'Mesa 2');
    await expect
      .poll(() => totalDelCarrito(mesero.page), { timeout: 10_000 })
      .toBe(85);

    await chef.page.goto('/kds');
    await expect(chef.page.getByText('1xQuesadilla')).toBeVisible({
      timeout: 15_000,
    });
    await chef.page.getByRole('button', { name: 'Purgar' }).click();
    await chef.page
      .getByTestId('ronda-purga')
      .filter({ hasText: 'Quesadilla' })
      .getByRole('checkbox')
      .check();
    await chef.page
      .getByPlaceholder(/La mesa se fue/)
      .fill('Prueba E2E: se quemó');
    await chef.page.getByLabel('PIN del encargado de área').fill(PIN.chef);
    await chef.page.getByRole('button', { name: 'Purgar (1)' }).click();
    await expect(chef.page.getByText('1xQuesadilla')).not.toBeVisible({
      timeout: 10_000,
    });

    // En el teléfono del mesero la quesadilla sale de la cuenta.
    await expect(
      mesero.page.getByRole('heading', { level: 4, name: 'Quesadilla' }),
    ).not.toBeVisible({ timeout: 15_000 });
    await expect
      .poll(() => totalDelCarrito(mesero.page), { timeout: 10_000 })
      .toBe(30);

    // ── 3 · Las enfrijoladas las cancela el mesero, con el PIN del Capitán ──
    await agregar(mesero.page, 'Enfrijoladas');
    await mandar(mesero.page, 'Mesa 2');
    await expect
      .poll(() => totalDelCarrito(mesero.page), { timeout: 10_000 })
      .toBe(115);

    await mesero.page.getByRole('button', { name: 'Cancelar ronda' }).click();
    await mesero.page
      .getByPlaceholder(/Cliente se retiró/)
      .fill('Prueba E2E: el cliente se fue');
    await mesero.page.getByLabel(/PIN de quien autoriza/).fill(PIN.capitan);
    await mesero.page
      .getByRole('button', { name: 'Confirmar cancelación' })
      .click();
    await expect(
      mesero.page.getByRole('heading', { level: 4, name: 'Enfrijoladas' }),
    ).not.toBeVisible({ timeout: 10_000 });
    await expect
      .poll(() => totalDelCarrito(mesero.page), { timeout: 10_000 })
      .toBe(30);

    // ── La caja cobra sólo lo entregado ──
    // Se sueltan antes los otros aparatos: la cancelación del mesero tiene
    // que estar en la nube cuando la caja abra la mesa.
    await soltar(mesero, barista, chef);
    [mesero, barista, chef].forEach((a) => sueltos.add(a));

    await abrirMesa(caja.page, 'Mesa 2');
    await expect
      .poll(() => totalDelCarrito(caja.page), { timeout: 10_000 })
      .toBe(30);
    await caja.page
      .getByRole('button', { name: /Cerrar Mesa y Cobrar/ })
      .click();
    await expect(
      caja.page.getByRole('heading', { level: 2, name: '$30.00' }),
    ).toBeVisible();
    await cobrarEnEfectivo(caja.page);
  } finally {
    await soltar(
      ...[mesero, barista, chef, caja].filter((a) => !sueltos.has(a)),
    );
  }
});
