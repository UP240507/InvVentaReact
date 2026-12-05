// 02 · El mesero comanda, cocina y barra marcan listo, el mesero entrega.
//
// Una ronda con un plato (Cocina) y una bebida (Barra), en la Mesa 1. Cada
// estación ve sólo lo suyo, y «Entregado» se guarda en la línea (0.3.7):
// después de entregar, el carrito dice «Entregado: 1» en las dos.
//
// Desde la 0.3.8 la ronda se parte por estación al mandarla (la purga por
// estación, decisión A): el mesero ve dos rondas con el mismo folio y entrega
// cada una cuando sale.
import { test, expect } from '@playwright/test';
import {
  soltar,
  abrirComo,
  abrirMesa,
  agregar,
  marcarLista,
} from './ayudantes.js';

test('una ronda de mesa pasa por cocina y barra y se entrega', async ({
  browser,
}) => {
  const mesero = await abrirComo(browser, 'mesero');
  const chef = await abrirComo(browser, 'chef');
  const barista = await abrirComo(browser, 'barista');

  try {
    // ── Comandar ──
    await abrirMesa(mesero.page, 'Mesa 1');
    await agregar(mesero.page, 'Tacos de res');
    await agregar(mesero.page, 'Jugo de naranja');
    await mesero.page.getByRole('button', { name: /A Producción/ }).click();
    // Mandar devuelve al mesero al mapa, con la mesa ocupada por $135.
    await mesero.page.waitForURL(/\/mesas/, { timeout: 10_000 });
    await expect(
      mesero.page.getByRole('button', { name: /Mesa 1 \$135/ }),
    ).toBeVisible();

    // ── Cocina: sólo el plato ──
    await chef.page.goto('/kds');
    await chef.page.getByRole('tab', { name: /^Cocina/ }).click();
    const comandaCocina = chef.page
      .getByRole('heading', { name: /Mesa 1/ })
      .first();
    await expect(comandaCocina).toBeVisible({ timeout: 15_000 });
    await expect(chef.page.getByText('1xTacos de res')).toBeVisible();
    await expect(chef.page.getByText('1xJugo de naranja')).not.toBeVisible();
    await marcarLista(chef.page, 'Cocina', '1xTacos de res');

    // ── Barra: sólo la bebida ──
    await barista.page.goto('/kds');
    await barista.page.getByRole('tab', { name: /^Barra/ }).click();
    await expect(barista.page.getByText('1xJugo de naranja')).toBeVisible({
      timeout: 15_000,
    });
    await expect(barista.page.getByText('1xTacos de res')).not.toBeVisible();
    await marcarLista(barista.page, 'Barra', '1xJugo de naranja');

    // ── Entregar ──
    await abrirMesa(mesero.page, 'Mesa 1');
    await expect(mesero.page.getByText('Lista para entregar')).toHaveCount(2, {
      timeout: 15_000,
    });
    await expect(mesero.page.getByText('Listo: 1')).toHaveCount(2);
    const entregar = mesero.page.getByRole('button', { name: 'Entregar' });
    await entregar.first().click();
    await expect(entregar).toHaveCount(1);
    await entregar.first().click();
    await expect(mesero.page.getByText('Entregado: 1')).toHaveCount(2);
    await expect(
      mesero.page.getByText('Sin rondas en producción'),
    ).toBeVisible();
  } finally {
    await soltar(mesero, chef, barista);
  }
});
