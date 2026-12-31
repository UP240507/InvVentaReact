// 28 · La ayuda, seguida al pie de la letra en un teléfono (31-dic).
//
// Que los botones nombrados existan lo cuida `Ayuda.test.js`. Lo que esa prueba
// no ve es si se ALCANZAN con la ayuda abierta: la hoja tapa la parte de abajo
// del teléfono, y ahí vive la barra para ver la comanda. Aquí se hacen los
// pasos en el orden en que están escritos, sin cerrar la ayuda.
import { createClient } from '@supabase/supabase-js';
import { test, expect } from '@playwright/test';
import {
  DUENO,
  abrirCajaDelDueno,
  cerrarTurnos,
  soltar,
  turnoNuevo,
} from './ayudantes.js';

test('del pedido al cobro, leyendo los pasos en el teléfono', async ({
  browser,
}) => {
  const { VITE_SUPABASE_URL, VITE_SUPABASE_KEY } = globalThis.process.env;
  const d = createClient(VITE_SUPABASE_URL, VITE_SUPABASE_KEY);
  expect((await d.auth.signInWithPassword(DUENO)).error).toBeNull();
  await turnoNuevo(d);
  const aparato = await abrirCajaDelDueno(browser);
  const { page } = aparato;
  await page.setViewportSize({ width: 390, height: 844 });
  const ayuda = page.getByRole('complementary', { name: 'Ayuda' });
  const tarea = (nombre) => ayuda.getByRole('button', { name: nombre });

  try {
    await page.goto('/mesas');
    await page.getByRole('button', { name: 'Más' }).click();
    await page.getByRole('button', { name: /^Ayuda/ }).click();
    await tarea('Abrir una mesa y pedir').click();

    // 1 · Toca una mesa libre y luego "Abrir en el POS".
    await page.getByText('Mesa 4', { exact: true }).first().click();
    await page.getByRole('button', { name: /Abrir en el POS/ }).click();
    await page.waitForURL(/\/pos/);
    await expect(ayuda.getByText('Abrir una mesa y pedir')).toBeVisible();

    // 2 · Toca los platillos. 3 · La barra de abajo y "A Producción".
    await page.getByRole('button', { name: /Quesadilla/ }).click();
    await page.getByRole('button', { name: /Ver comanda/ }).click();
    await page.getByRole('button', { name: /A Producción/ }).click();

    await page.waitForURL(/\/mesas/);

    // Al mandar se regresa a las mesas, con la ayuda todavía abierta. Cobrar es
    // de otra pantalla y se busca desde aquí.
    await tarea('Toda la ayuda').click();
    await ayuda.getByRole('searchbox').fill('cobrar mesa');
    await tarea(/^Cobrar una mesa/).click();
    await page.getByText('Mesa 4', { exact: true }).first().click();
    await page.getByRole('button', { name: /Abrir en el POS/ }).click();
    await page.waitForURL(/\/pos/);
    await page.getByRole('button', { name: /Ver comanda/ }).click();
    await page.getByRole('button', { name: /Cerrar Mesa y Cobrar/ }).click();
    // La nota lo advierte: la quesadilla sigue en cocina.
    await page.getByRole('button', { name: 'Cobrar igual' }).click();
    // Uno por uno y no con el ayudante de los demás flujos: en el teléfono el
    // cuadro se titula distinto y "Transferencia" sale abreviada.
    await expect(page.getByRole('button', { name: 'Transfer.' })).toBeVisible();
    await page.getByRole('button', { name: 'Efectivo', exact: true }).click();
    await page.getByRole('button', { name: 'Pagar Restante' }).click();
    await page
      .getByRole('button', { name: 'Confirmar y Cerrar Cuenta' })
      .click();
    await page.getByRole('button', { name: 'Cerrar Venta' }).click();
    await expect(ayuda.getByText('Cobrar una mesa')).toBeVisible();
  } finally {
    await soltar(aparato);
    await cerrarTurnos(d);
  }
});
