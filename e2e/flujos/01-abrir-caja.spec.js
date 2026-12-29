// 01 · Abrir la caja, y que el mesero que espera entre solo.
//
// Recoge lo que probaba `realtime-turnos.spec.js` (agosto): dos sesiones de
// verdad distintas, el cajero abre y el mesero parado en la espera salta a
// Mesas por realtime, sin recargar y sin el aviso de "sin internet" falso. Se abre con
// fondo de $500; el 06 cuenta el cierre sobre ese fondo.
import { test, expect } from '@playwright/test';
import {
  soltar,
  abrirComo,
  abrirCaja,
  cerrarCaja,
  hayCajaAbierta,
  capturarConsola,
} from './ayudantes.js';

test('abrir caja propaga al mesero sin recargar y sin offline falso', async ({
  browser,
}) => {
  const caja = await abrirComo(browser, 'cajero');
  const mesero = await abrirComo(browser, 'mesero');
  const logs = capturarConsola(mesero.page);

  try {
    // Precondición: caja cerrada. Si una corrida anterior la dejó abierta, se
    // cierra con arqueo, como se cerraría de verdad.
    if (await hayCajaAbierta(caja.page)) await cerrarCaja(caja.page);

    await mesero.page.goto('/');
    await mesero.page.waitForURL(/\/espera/, { timeout: 20_000 });
    // El testigo vive en window: sobrevive a la navegación SPA y muere con
    // una recarga.
    await mesero.page.evaluate(() => {
      window.__e2eTestigo = 'vivo';
    });
    await expect
      .poll(() => logs.some((l) => l.includes('Túnel WebSocket abierto')), {
        timeout: 15_000,
        message: 'El canal realtime nunca se montó en la espera',
      })
      .toBe(true);

    await abrirCaja(caja.page, '500');

    await mesero.page.waitForURL(/\/mesas/, { timeout: 15_000 });
    expect(
      await mesero.page.evaluate(() => window.__e2eTestigo),
      'La redirección recargó la página (debe ser SPA)',
    ).toBe('vivo');
    await expect(
      mesero.page.locator('[data-franja-conexion]'),
    ).not.toBeVisible();
    expect(logs.filter((l) => l.includes('timeout-red'))).toHaveLength(0);
    expect(
      logs.filter((l) => l.includes('Túnel WebSocket abierto')),
      'El canal realtime se montó dos veces',
    ).toHaveLength(1);
  } finally {
    await soltar(caja, mesero);
  }
});
