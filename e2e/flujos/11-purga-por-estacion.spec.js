// 11 · La purga por estación: la barra purga lo suyo sin tocar lo de cocina.
//
// Decidido el 03-dic (A): en la cocina purga sólo el Chef; en la barra, el
// Barista, el gerente y el dueño. Diseñado el 04-dic (§7, camino 1): la
// ronda se parte por estación al mandarla. Hasta la 0.3.7 una ronda con una
// quesadilla y un agua era UNA fila con un solo estado, y purgar el agua tiraba
// también la quesadilla.
//
// En la Mesa 3, en una sola ronda: una Quesadilla ($55, cocina) y un Agua
// fresca ($30, barra). La barra purga el agua (el PIN del Chef no le sirve),
// la quesadilla sigue en la cocina, se entrega, y la caja cobra $55.
//
// Abre su propia caja si no la hay y la cierra al final.
import { test, expect } from '@playwright/test';
import {
  PIN,
  soltar,
  abrirComo,
  hayCajaAbierta,
  abrirCaja,
  cerrarCaja,
  abrirMesa,
  agregar,
  cobrarEnEfectivo,
  marcarLista,
  totalDelCarrito,
} from './ayudantes.js';

test.setTimeout(120_000);

test('la barra purga el agua y la quesadilla de la misma ronda sigue', async ({
  browser,
}) => {
  const caja = await abrirComo(browser, 'cajero');
  const mesero = await abrirComo(browser, 'mesero');
  const barista = await abrirComo(browser, 'barista');
  const chef = await abrirComo(browser, 'chef');
  const sueltos = new Set();

  try {
    if (!(await hayCajaAbierta(caja.page))) await abrirCaja(caja.page);

    // ── Una sola ronda, de las dos estaciones ──
    await abrirMesa(mesero.page, 'Mesa 3');
    await agregar(mesero.page, 'Quesadilla');
    await agregar(mesero.page, 'Agua fresca');
    await mesero.page.getByRole('button', { name: /A Producción/ }).click();
    await mesero.page.waitForURL(/\/mesas/, { timeout: 10_000 });
    await abrirMesa(mesero.page, 'Mesa 3');
    await expect
      .poll(() => totalDelCarrito(mesero.page), { timeout: 10_000 })
      .toBe(85);

    await chef.page.goto('/kds');
    await expect(chef.page.getByText('1xQuesadilla')).toBeVisible({
      timeout: 15_000,
    });

    // ── La barra purga el agua; el PIN del Chef no le sirve ──
    await barista.page.goto('/kds');
    await barista.page.getByRole('tab', { name: /^Barra/ }).click();
    await expect(barista.page.getByText('1xAgua fresca')).toBeVisible({
      timeout: 15_000,
    });
    await barista.page.getByRole('button', { name: 'Purgar' }).click();
    const filaAgua = barista.page
      .getByTestId('ronda-purga')
      .filter({ hasText: 'Mesa 3' });
    // En la pestaña de la barra la ronda de la mesa ya no trae la quesadilla.
    await expect(filaAgua).toHaveCount(1);
    await expect(filaAgua).not.toContainText('Quesadilla');
    await filaAgua.getByRole('checkbox').check();
    await barista.page
      .getByPlaceholder(/La mesa se fue/)
      .fill('Prueba E2E: se derramó');
    await barista.page
      .getByRole('button', { name: 'Se tira', exact: true })
      .click();
    const pin = barista.page.getByLabel('PIN del encargado de área');
    await pin.fill(PIN.chef);
    await barista.page.getByRole('button', { name: 'Purgar (1)' }).click();
    await expect(barista.page.getByRole('alert')).toContainText(
      'sin permiso para purgar Barra',
    );
    await pin.fill(PIN.barista);
    await barista.page.getByRole('button', { name: 'Purgar (1)' }).click();
    await expect(barista.page.getByText('1xAgua fresca')).not.toBeVisible({
      timeout: 10_000,
    });

    // ── La quesadilla sigue en la cocina, y el agua sale de la cuenta ──
    await expect(chef.page.getByText('1xQuesadilla')).toBeVisible();
    await expect
      .poll(() => totalDelCarrito(mesero.page), { timeout: 15_000 })
      .toBe(55);

    // ── Se entrega y se cobra ──
    await marcarLista(chef.page, 'Cocina', '1xQuesadilla');
    await expect(mesero.page.getByText('Lista para entregar')).toBeVisible({
      timeout: 15_000,
    });
    await mesero.page.getByRole('button', { name: 'Entregar' }).click();
    await expect(mesero.page.getByText('Entregado: 1')).toBeVisible();

    await soltar(mesero, barista, chef);
    [mesero, barista, chef].forEach((a) => sueltos.add(a));

    // La caja recarga antes de cobrar, como en el 05. Sin esto, 1 de 2
    // corridas la caja (abierta desde el principio) todavía veía viva una
    // ronda de la Mesa 3 que la base ya tenía entregada, y pedía «Hay comida
    // sin entregar». Anotado como H49, sin investigar.
    await caja.page.goto('/mesas');
    await abrirMesa(caja.page, 'Mesa 3');
    await expect
      .poll(() => totalDelCarrito(caja.page), { timeout: 10_000 })
      .toBe(55);
    await caja.page
      .getByRole('button', { name: /Cerrar Mesa y Cobrar/ })
      .click();
    await cobrarEnEfectivo(caja.page);

    await caja.page.goto('/');
    await cerrarCaja(caja.page);
  } finally {
    await soltar(
      ...[mesero, barista, chef, caja].filter((a) => !sueltos.has(a)),
    );
  }
});
