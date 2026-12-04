// e2e/flujos/sesiones.setup.js — un inicio de sesión real por rol, una vez.
//
// Cada flujo abre sus aparatos con estas sesiones ya vivas: sin logins
// repetidos y sin chocar con el límite de intentos de `login-pin`. Son cuatro
// porque el día los necesita: la caja, el mesero, la cocina y la barra.
import { test as setup } from '@playwright/test';
import { loginEmpleado } from '../helpers.js';
import { PIN, SESION } from './ayudantes.js';

for (const rol of ['cajero', 'mesero', 'chef', 'barista']) {
  setup(`sesión ${rol}`, async ({ page }) => {
    await loginEmpleado(page, PIN[rol]);
    await page.context().storageState({ path: SESION[rol] });
  });
}
