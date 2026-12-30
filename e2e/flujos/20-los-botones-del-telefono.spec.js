// 20 · En el teléfono, las rondas no empujan los botones fuera de la pantalla.
//
// Hasta la 0.3.17 las rondas eran un bloque fijo encima del total. Con dos ya
// no se podía pedir la cuenta ni cobrar desde un teléfono, y la hoja no dejaba
// deslizar hasta los botones. Además, sin red, el aviso de "Modo Offline"
// flotaba encima de ellos y se comía el toque. Las demás pruebas usan una
// pantalla ancha y no lo veían.
import { test, expect } from '@playwright/test';
import {
  abrirCajaDelDueno,
  abrirComo,
  abrirMesa,
  agregar,
  soltar,
} from './ayudantes.js';

const MESA = 'Mesa 3';
const TELEFONO = { width: 360, height: 640 };
const ANCHA = { width: 1280, height: 720 };

test.setTimeout(150_000);

/** Los ayudantes leen el carrito como columna: se entra en ancho. */
const abrirEnElTelefono = async (page) => {
  await page.setViewportSize(ANCHA);
  await abrirMesa(page, MESA);
  await page.setViewportSize(TELEFONO);
};

const verComanda = (page) =>
  page.getByRole('button', { name: /Ver comanda/ }).click();

test('sin red y con cuatro rondas, se puede mandar, pedir la cuenta y cobrar', async ({
  browser,
}) => {
  const caja = await abrirCajaDelDueno(browser);
  const tel = await abrirComo(browser, 'cajero');
  const { page } = tel;
  const hoja = page.getByRole('dialog', { name: MESA });
  const boton = (name) => hoja.getByRole('button', { name });
  try {
    await abrirEnElTelefono(page);
    await tel.ctx.setOffline(true);
    for (let ronda = 1; ronda <= 4; ronda++) {
      await agregar(page, 'Quesadilla');
      await verComanda(page);
      await boton(/A Producción/).click();
      await page.waitForURL(/\/mesas/, { timeout: 10_000 });
      await abrirEnElTelefono(page);
    }

    await verComanda(page);
    await expect(hoja.getByText(/Rondas en producción \(4\)/)).toBeAttached();
    for (const nombre of [
      /A Producción/,
      /Pedir Cuenta/,
      /Cerrar Mesa y Cobrar/,
    ]) {
      await expect(boton(nombre)).toBeInViewport({ ratio: 1 });
      // Que el toque le llegue a él y no a algo encima.
      await boton(nombre).click({ trial: true });
    }
    await expect(page.locator('[data-franja-conexion]')).toBeInViewport({
      ratio: 1,
    });
    // Lo que se deslizó sigue al alcance: la última ronda y la comanda.
    const ultima = boton(/Regresar a la comanda/).last();
    await ultima.scrollIntoViewIfNeeded();
    await expect(ultima).toBeInViewport({ ratio: 1 });
    await expect(boton(/Pedir Cuenta/)).toBeInViewport({ ratio: 1 });
  } finally {
    // Se cierra sin red: las rondas no llegan a la base y la mesa queda libre
    // para los demás flujos.
    await tel.ctx.close();
    await soltar(caja);
  }
});
