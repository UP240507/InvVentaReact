// 04 · Una venta de Mostrador en la caja.
//
// La cabecera dice «Mostrador» desde la 0.3.7 (antes, «Venta Rápida»: por eso
// fallaba `flujo-pos.spec.js:62`). Un café americano, $35, en efectivo.
import { test, expect } from '@playwright/test';
import { soltar, abrirComo, agregar, cobrarEnEfectivo } from './ayudantes.js';

test('la caja cobra una venta de Mostrador', async ({ browser }) => {
  const caja = await abrirComo(browser, 'cajero');

  try {
    await caja.page.goto('/pos');
    await expect(
      caja.page.getByRole('heading', { level: 2, name: 'Mostrador' }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(caja.page.getByText('Comanda Vacía')).toBeVisible();

    await agregar(caja.page, 'Café americano');
    await caja.page.getByRole('button', { name: /Cobrar Ticket/ }).click();
    await expect(
      caja.page.getByRole('heading', { level: 2, name: '$35.00' }),
    ).toBeVisible({ timeout: 10_000 });
    await cobrarEnEfectivo(caja.page);
    await expect(caja.page.getByText('Comanda Vacía')).toBeVisible({
      timeout: 10_000,
    });
  } finally {
    await soltar(caja);
  }
});
