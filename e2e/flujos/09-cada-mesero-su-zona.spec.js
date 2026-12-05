// 09 · Cada mesero, su zona.
//
// Decidido el 03-dic (D5 a D7 y C) y diseñado el 04-dic (§5): un mesero por
// zona, la asignación vive en el turno, el mesero ve lo ajeno en gris y no lo
// abre. Una zona cuyo mesero no checó la toca cualquiera, para que nunca
// quede una mesa sin atender; y cuando uno se va a comer, el gerente le pasa
// sus zonas a otro con un toque y se las regresa con otro.
//
// Lo que se prueba aquí y no en `Zonas.test.js` es que el teléfono del mesero
// se ENTERA: de la asignación (realtime de `turnos`) y de que el otro checó
// (realtime de `asistencias`, nuevo en la 0.3.8). Sin eso la regla es
// correcta en la caja y falsa en la mano del mesero.
//
// Abre su propia caja, deja las zonas sin asignar y la cierra, para que el
// turno siguiente no herede la asignación de la prueba.
import { test, expect } from '@playwright/test';
import { loginEmpleado } from '../helpers.js';
import {
  PIN,
  soltar,
  abrirComo,
  hayCajaAbierta,
  abrirCaja,
  cerrarCaja,
  abrirCajaDelDueno,
  abrirMesa,
  checarEntrada,
  checarSalida,
} from './ayudantes.js';

test.setTimeout(120_000);

test('el mesero no abre la mesa de otra zona mientras su mesero trabaja', async ({
  browser,
}) => {
  const telefonoCaja = await abrirComo(browser, 'cajero');
  const caja = await abrirCajaDelDueno(browser);
  const mesero = await abrirComo(browser, 'mesero');
  const ctxDos = await browser.newContext();
  const dos = { ctx: ctxDos, page: await ctxDos.newPage() };

  const asignar = async (zona, nombre) => {
    await caja.page
      .getByLabel(`Mesero de ${zona}`)
      .selectOption({ label: nombre });
  };

  try {
    if (!(await hayCajaAbierta(telefonoCaja.page)))
      await abrirCaja(telefonoCaja.page);

    // ── El id de la Mesa 4, para teclear la dirección del POS más abajo ──
    await caja.page.goto('/mesas');
    await abrirMesa(caja.page, 'Mesa 4');
    const idMesa4 = new URL(caja.page.url()).searchParams.get('mesa');
    expect(idMesa4).toBeTruthy();

    // ── El dueño reparte: Salón a Mesero Prueba, Patio a Mesero Dos ──
    await caja.page.goto('/mesas');
    await caja.page
      .getByRole('button', { name: 'Asignar meseros por zona' })
      .click();
    await asignar('Salón', 'Mesero Prueba');
    await asignar('Patio', 'Mesero Dos');

    await mesero.page.goto('/mesas');
    const mesa4 = mesero.page.getByRole('button', { name: /Mesa 4\b/ }).first();
    await expect(mesa4).toBeVisible({ timeout: 15_000 });

    // ── Mesero Dos checa, y el teléfono de Mesero Prueba se entera solo ──
    await loginEmpleado(dos.page, PIN.meseroDos);
    await checarEntrada(dos.page, PIN.meseroDos);
    await dos.page.waitForURL(/\/mesas/, { timeout: 15_000 });
    await expect(mesa4).toHaveAttribute('aria-disabled', 'true', {
      timeout: 15_000,
    });

    // Tocarla no la abre: dice de quién es. `force` porque Playwright no
    // pulsa lo que tiene `aria-disabled`, y el mesero sí puede tocarlo.
    await mesa4.click({ force: true });
    await expect(
      mesero.page.getByText('Mesa 4 es de Mesero (Patio).'),
    ).toBeVisible();
    await expect(mesero.page).toHaveURL(/\/mesas/);

    // Ni tecleando la dirección del POS.
    await mesero.page.goto(`/pos?mesa=${idMesa4}`);
    await expect(mesero.page.getByText('Mesa 4 no es de tu zona')).toBeVisible({
      timeout: 15_000,
    });
    await mesero.page.getByRole('button', { name: 'Volver a mesas' }).click();
    await mesero.page.waitForURL(/\/mesas/, { timeout: 10_000 });

    // ── Mesero Dos se va a comer: sus zonas a Mesero Prueba ──
    await caja.page
      .getByRole('button', { name: 'Mesero Dos se va a comer' })
      .click();
    await caja.page
      .getByRole('button', { name: 'Mesero Prueba', exact: true })
      .click();
    await expect(mesa4).not.toHaveAttribute('aria-disabled', 'true', {
      timeout: 15_000,
    });

    // ── Vuelve: un toque y Patio es suyo otra vez ──
    await caja.page
      .getByRole('button', { name: 'Mesero Dos volvió: regresarle sus zonas' })
      .click();
    await expect(mesa4).toHaveAttribute('aria-disabled', 'true', {
      timeout: 15_000,
    });

    // ── Mesero Dos se va del todo: sin entrada abierta, Patio la toca
    //    cualquiera, para que no quede mesa sin atender ──
    await checarSalida(dos.page, PIN.meseroDos);
    await expect(dos.page.getByText(/Salida registrada/)).toBeVisible();
    await expect(mesa4).not.toHaveAttribute('aria-disabled', 'true', {
      timeout: 15_000,
    });

    // ── Se deja como estaba: zonas sin asignar ──
    await asignar('Salón', 'Sin asignar');
    await asignar('Patio', 'Sin asignar');
    await caja.page.getByRole('button', { name: 'Listo', exact: true }).click();

    await telefonoCaja.page.goto('/');
    await cerrarCaja(telefonoCaja.page);
  } finally {
    await soltar(caja, mesero, dos, telefonoCaja);
  }
});
