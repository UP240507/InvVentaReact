// 06 · El corte: contar el cajón, firmar el arqueo y cerrar.
//
// Lo que no sabía `cerrarTurnoSiAbierto` (agosto): el efectivo se cuenta por
// piezas y el total es un resultado, y el arqueo lo firma el PIN de alguien
// con `autoriza_arqueo`. La aritmética del día: fondo $500 (01) + Mesa 1 $135
// (03) + Mostrador $35 (04) + Mesa 2 $30 (05: sólo el agua entregada; la
// quesadilla purgada y las enfrijoladas canceladas no se cobran).
import { test, expect } from '@playwright/test';
import { soltar, abrirComo, cerrarCaja } from './ayudantes.js';

test('el corte cuadra con lo cobrado en el día y cierra la caja', async ({
  browser,
}) => {
  const caja = await abrirComo(browser, 'cajero');

  try {
    await caja.page.goto('/mesas');
    await expect(
      caja.page.getByRole('button', { name: /cerrar turno/i }),
    ).toBeVisible({ timeout: 15_000 });
    const espera = await cerrarCaja(caja.page);
    expect(espera).toBe(500 + 135 + 35 + 30);
  } finally {
    await soltar(caja);
  }
});
