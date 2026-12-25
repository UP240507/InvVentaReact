// 07 · En la caja manda quien puso el PIN, no la cuenta del aparato.
//
// La caja vive con la sesión del dueño. Hasta la 0.3.7 las guardas de ruta y
// el menú preguntaban por esa cuenta: el cajero que checaba ahí veía el menú
// entero de la administración y podía abrir Empleados (censo §0.3; diseño de
// la 0.3.8, §3). Ahora manda quien opera: el cajero ve lo suyo.
//
// Al irse el cajero, la caja no vuelve sola a la administración: se queda en
// el PIN, y «Administración» pide el PIN de alguien con gestión o la
// contraseña del dueño (Chris, 04-dic).
//
// Abre su propia caja y la cierra al final, para dejar la base como la dejó
// el 06.
import { test, expect } from '@playwright/test';
import {
  PIN,
  soltar,
  abrirComo,
  hayCajaAbierta,
  abrirCaja,
  cerrarCaja,
  abrirCajaDelDueno,
  checarEntrada,
  checarSalida,
} from './ayudantes.js';

test.setTimeout(90_000);

test('el cajero que checa en la caja del dueño ve sólo lo suyo', async ({
  browser,
}) => {
  const telefono = await abrirComo(browser, 'cajero');
  const caja = await abrirCajaDelDueno(browser);

  try {
    // El cajero no entra sin turno: se abre desde su sesión de siempre.
    if (!(await hayCajaAbierta(telefono.page))) await abrirCaja(telefono.page);

    // Sin PIN, la caja es del dueño: ve la administración (Staff es Empleados).
    const menu = caja.page.locator('aside nav');
    await expect(menu.getByRole('link', { name: /Staff/ })).toBeVisible();

    // El cajero checa en la caja.
    await checarEntrada(caja.page, PIN.cajero);
    await caja.page.waitForURL(/\/mesas/, { timeout: 15_000 });
    await expect(
      menu.getByRole('link', { name: /Mapa de Mesas/ }),
    ).toBeVisible();
    await expect(menu.getByRole('link', { name: /Staff/ })).toHaveCount(0);

    // Y escribir la dirección no lo deja pasar: vuelve a su pantalla.
    await caja.page.goto('/empleados');
    await caja.page.waitForURL(/\/mesas/, { timeout: 10_000 });

    // Recargar la caja no se lo lleva: sigue el cajero.
    await caja.page.reload();
    await expect(menu.getByRole('link', { name: /Mapa de Mesas/ })).toBeVisible(
      { timeout: 15_000 },
    );
    await expect(menu.getByRole('link', { name: /Staff/ })).toHaveCount(0);

    // «Cambiar de persona» deja la caja en el PIN, con candado: escribir la
    // dirección de la administración no entra.
    await caja.page.getByRole('button', { name: 'Cambiar de persona' }).click();
    await caja.page.waitForURL(/\/checador/, { timeout: 10_000 });
    await caja.page.goto('/dashboard');
    await caja.page.waitForURL(/\/checador/, { timeout: 10_000 });

    // El cajero vuelve con su PIN a media jornada: no es otra entrada, y
    // entra. Hasta la 0.3.7 el checador decía «Ya tienes entrada registrada»
    // y no lo dejaba pasar.
    await checarEntrada(caja.page, PIN.cajero);
    await caja.page.waitForURL(/\/mesas/, { timeout: 15_000 });
    await caja.page.getByRole('button', { name: 'Cambiar de persona' }).click();
    await caja.page.waitForURL(/\/checador/, { timeout: 10_000 });

    // «Administración» no se abre con el PIN del cajero, sí con el del
    // gerente.
    const campo = caja.page.getByLabel('PIN o contraseña');
    await caja.page.getByRole('button', { name: 'Administración' }).click();
    await campo.fill(PIN.cajero);
    await caja.page
      .getByRole('button', { name: 'Entrar', exact: true })
      .click();
    await expect(caja.page.getByRole('alert')).toContainText('PIN inválido');
    await campo.fill(PIN.gerente);
    await caja.page
      .getByRole('button', { name: 'Entrar', exact: true })
      .click();
    await caja.page.waitForURL(/\/dashboard/, { timeout: 10_000 });
    await expect(menu.getByRole('link', { name: /Staff/ })).toBeVisible();

    // El cajero cierra la caja y se va de verdad: su salida, para que el día
    // quede cerrado y la prueba se pueda repetir sobre la misma base. En ese
    // orden: desde la 0.3.13 (H54) quien ya marcó su salida no opera, y la
    // caja no se cierra sin operar.
    await telefono.page.goto('/');
    await cerrarCaja(telefono.page);

    await checarSalida(caja.page, PIN.cajero);
    await expect(caja.page.getByText(/Salida registrada/)).toBeVisible();
  } finally {
    await soltar(caja, telefono);
  }
});
