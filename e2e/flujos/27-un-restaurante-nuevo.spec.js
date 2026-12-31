// 27 · Un restaurante recién dado de alta, de la carta vacía al primer corte.
//
// Es el ensayo del 31-dic hecho prueba. Aquel día no se pudo cerrar la caja sin
// tocar la base a mano: la plantilla no traía el permiso (H43) y el PIN del
// dueño no firmaba (H93), así que hubo que darlo de alta como empleado de sí
// mismo. Aquí hay una sola persona, la dueña, y un local que sólo tiene la
// plantilla (paso 6b de `base-local.mjs`). Ningún paso toca la base.
//
// Corre una vez por base: al hacer el primer corte el local deja de ser nuevo.
import { test, expect } from '@playwright/test';
import {
  abrirCajaDelDueno,
  abrirMesa,
  agregar,
  cerrarCaja,
  cobrarEnEfectivo,
  contarEfectivo,
  esperarSubida,
  marcarLista,
  soltar,
} from './ayudantes.js';

const { E2E_NUEVO_EMAIL, E2E_NUEVO_PASSWORD } = globalThis.process.env;
const PIN_DUENA = '730518';

test.setTimeout(120_000);

test('la dueña sola llega de la carta vacía a su primer corte', async ({
  browser,
}) => {
  const caja = await abrirCajaDelDueno(browser, {
    email: E2E_NUEVO_EMAIL,
    password: E2E_NUEVO_PASSWORD,
  });
  const { page } = caja;
  const paso = (titulo) =>
    page.getByRole('listitem').filter({ hasText: titulo });
  // Ir por la dirección recarga la app, y recargar en el instante de guardar
  // tira lo que aún no llega a la cola (pasó con el segundo platillo).
  // El respiro es para que llegue a ella: una cola vacía puede ser eso mismo.
  const alInicio = async () => {
    await page.waitForTimeout(300);
    await esperarSubida(page);
    await page.goto('/dashboard');
  };

  try {
    // ── 1 · Lo básico: el nombre del local ──
    await expect(page.getByText('Tus primeros pasos')).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('button', { name: 'Poner el nombre' }).click();
    const nombre = page.getByPlaceholder('AZUL Restaurante');
    await expect(nombre).toHaveValue('Nombre del local');
    await nombre.fill('Fonda de prueba');
    await page.getByRole('button', { name: 'Guardar configuración' }).click();
    await expect(page.getByText('Configuración guardada')).toBeVisible();
    await alInicio();
    await expect(paso('Ponle nombre')).toContainText('(hecho)');

    // ── 2 · Su PIN ──
    await alInicio();
    await page.getByRole('button', { name: 'Ir a mi perfil' }).click();
    await page.getByRole('button', { name: 'Poner', exact: true }).click();
    await page.getByLabel('PIN operativo nuevo').fill(PIN_DUENA);
    await page.getByRole('button', { name: 'Guardar PIN' }).click();
    await expect(page.getByText(/Lo tienes activo/)).toBeVisible();
    await alInicio();
    await expect(paso('Pon tu PIN')).toContainText('(hecho)');

    // ── 3 · La carta: nombre, precio y categoría, sin almacén ──
    await page.getByRole('button', { name: 'Ir a la carta' }).click();
    for (const [nombre, precio, categoria] of [
      ['Chilaquiles', '95', 'Platos fuertes'],
      ['Café de olla', '35', 'Bebidas'],
    ]) {
      await page.getByRole('button', { name: 'Nuevo platillo' }).click();
      await page.getByPlaceholder(/^Ej: Hamburguesa/).fill(nombre);
      await page.getByLabel('Categoría del menú').selectOption(categoria);
      await page.getByLabel('Precio público').fill(precio);
      await page.locator('button[form="formReceta"]').click();
      await expect(page.getByRole('row', { name: nombre })).toContainText(
        /sin receta/i,
      );
    }

    // ── 4 · Una mesa ──
    await alInicio();
    await expect(paso('Arma tu carta')).toContainText('(hecho)');
    await page.getByRole('button', { name: 'Ir a las mesas' }).click();
    await page.getByRole('button', { name: 'Mesa', exact: true }).click();
    await page.getByPlaceholder('Ej: Mesa 1, VIP A...').fill('Mesa 1');
    await page.getByPlaceholder('Ej: Terraza').fill('Salón');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(
      page.getByRole('button', { name: /Mesa 1\b/ }).first(),
    ).toBeVisible();

    // ── 5 · Abre la caja y vende ──
    await alInicio();
    await page.getByRole('button', { name: 'Abrir la caja' }).click();
    const cuadro = page
      .locator('div.fixed')
      .filter({ has: page.getByRole('heading', { name: 'Abrir Turno' }) });
    await contarEfectivo(cuadro, 500);
    await cuadro.getByRole('button', { name: /iniciar turno/i }).click();
    await page.getByRole('button', { name: 'Ir a vender' }).click();
    await abrirMesa(page, 'Mesa 1');
    await agregar(page, 'Chilaquiles');
    await agregar(page, 'Café de olla');
    await page.getByRole('button', { name: /A Producción/ }).click();
    // Mandar regresa al mapa; irse antes tiraría la ronda a medio guardar.
    await page.waitForURL(/\/mesas/, { timeout: 10_000 });
    await esperarSubida(page);

    // Cada uno a su estación (H96), y la dueña desbloquea con su PIN (H97).
    await page.goto('/kds');
    await page.getByRole('tab', { name: /^Barra/ }).click();
    await expect(page.getByText('1xCafé de olla')).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('1xChilaquiles')).toHaveCount(0);
    await page.getByRole('button', { name: 'Desbloquear con PIN' }).click();
    await page.getByPlaceholder('••••').fill(PIN_DUENA);
    await page.getByRole('button', { name: 'Habilitar' }).click();
    await marcarLista(page, 'Barra', '1xCafé de olla');
    await page.getByRole('tab', { name: /^Cocina/ }).click();
    await marcarLista(page, 'Cocina', '1xChilaquiles');
    await expect(page.getByText('Cocina al día')).toBeVisible();
    await esperarSubida(page);

    await abrirMesa(page, 'Mesa 1');
    const entregar = page.getByRole('button', { name: 'Entregar' });
    await expect(entregar).toHaveCount(2, { timeout: 15_000 });
    await entregar.first().click();
    await expect(entregar).toHaveCount(1);
    await entregar.first().click();
    await expect(entregar).toHaveCount(0);
    await page.getByRole('button', { name: /Cerrar Mesa y Cobrar/ }).click();
    await cobrarEnEfectivo(page);

    // ── 6 · El primer corte, firmado con el PIN de la dueña ──
    await alInicio();
    await expect(paso('cobra tu primera cuenta')).toContainText('(hecho)');
    const espera = await cerrarCaja(page, {
      pin: PIN_DUENA,
      boton: 'Hacer el corte',
    });
    expect(espera).toBe(500 + 95 + 35);

    // Ya no es un local nuevo.
    await alInicio();
    await expect(
      page.getByText('Turno de caja', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Tus primeros pasos')).toHaveCount(0);
  } finally {
    await soltar(caja);
  }
});
