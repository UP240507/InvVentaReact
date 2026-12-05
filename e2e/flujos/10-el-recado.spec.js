// 10 · El recado: un mesero le avisa al de otra zona que su mesa lo necesita.
//
// Decidido el 03-dic (D8 y D) y diseñado el 04-dic (§6 y §11.5): la mesa
// ajena no se abre, pero tocarla abre el cuadro del recado, con cuatro
// mensajes fijos y una nota. Le llega al mesero de esa zona en su teléfono,
// suena, y un toque lo atiende. Si no lo atiende en el tiempo de Ajustes, le
// llega también a quien recibe recados escalados (el dueño, aquí).
//
// La escala se prueba bajando el tiempo a medio minuto desde Ajustes y
// regresándolo al final: esperar los dos minutos de fábrica alargaría la
// prueba sin probar nada distinto.
//
// Abre su propia caja, deja las zonas sin asignar y la cierra.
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
  checarEntrada,
  checarSalida,
} from './ayudantes.js';

test.setTimeout(150_000);

/** Cambia en Ajustes los minutos antes de escalar un recado. */
async function minutosDeEscala(page, minutos) {
  await page.goto('/configuracion');
  await page.getByRole('button', { name: 'Personal' }).click();
  await page.getByLabel('Minutos antes de escalar un recado').fill(minutos);
  await page.getByRole('button', { name: /Guardar configuración/ }).click();
  await expect(page.getByText('Configuración guardada')).toBeVisible();
}

test('el recado llega al mesero de la zona y se escala si no lo atiende', async ({
  browser,
}) => {
  const telefonoCaja = await abrirComo(browser, 'cajero');
  const caja = await abrirCajaDelDueno(browser);
  const mesero = await abrirComo(browser, 'mesero');
  const ctxDos = await browser.newContext();
  const dos = { ctx: ctxDos, page: await ctxDos.newPage() };

  const asignar = (zona, nombre) =>
    caja.page.getByLabel(`Mesero de ${zona}`).selectOption({ label: nombre });

  try {
    if (!(await hayCajaAbierta(telefonoCaja.page)))
      await abrirCaja(telefonoCaja.page);
    await minutosDeEscala(caja.page, '0.5');

    // ── Patio es de Mesero Dos, que checa ──
    await caja.page.goto('/mesas');
    await caja.page
      .getByRole('button', { name: 'Asignar meseros por zona' })
      .click();
    await asignar('Salón', 'Mesero Prueba');
    await asignar('Patio', 'Mesero Dos');
    await caja.page.getByRole('button', { name: 'Listo', exact: true }).click();
    await loginEmpleado(dos.page, PIN.meseroDos);
    await checarEntrada(dos.page, PIN.meseroDos);
    await dos.page.waitForURL(/\/mesas/, { timeout: 15_000 });

    // ── Mesero Prueba toca la Mesa 4 y le pasa el recado ──
    await mesero.page.goto('/mesas');
    const mesa4 = mesero.page.getByRole('button', { name: /Mesa 4\b/ }).first();
    await expect(mesa4).toHaveAttribute('aria-disabled', 'true', {
      timeout: 15_000,
    });
    await mesa4.click({ force: true });
    const cuadro = mesero.page.getByRole('dialog', {
      name: 'Pasar recado de Mesa 4',
    });
    await expect(cuadro).toContainText('Mesa 4 es de Mesero (Patio).');
    await expect(cuadro).toContainText('Le llega a Mesero Dos.');
    await cuadro.getByRole('button', { name: 'Pide la cuenta' }).click();
    await expect(cuadro).toHaveCount(0);

    // ── Le llega a Mesero Dos, en vivo; al dueño todavía no ──
    const bandejaDos = dos.page.getByRole('region', { name: 'Recados' });
    await expect(bandejaDos).toContainText('Mesa 4: Pide la cuenta', {
      timeout: 15_000,
    });
    await expect(bandejaDos).toContainText('De Mesero Prueba');
    const bandejaDueno = caja.page.getByRole('region', { name: 'Recados' });
    await expect(bandejaDueno).toHaveCount(0);

    // ── Nadie lo atiende: a los 30 segundos le llega al dueño ──
    await expect(bandejaDueno).toContainText('Mesa 4: Pide la cuenta', {
      timeout: 45_000,
    });
    await expect(bandejaDueno).toContainText('escalado');
    // Y Mesero Dos lo sigue viendo.
    await expect(bandejaDos).toContainText('Mesa 4: Pide la cuenta');

    // ── Mesero Dos lo atiende: desaparece de las dos bandejas ──
    await bandejaDos.getByRole('button', { name: /Atendido/ }).click();
    await expect(bandejaDos).toHaveCount(0);
    await expect(bandejaDueno).toHaveCount(0, { timeout: 15_000 });

    // ── Se deja como estaba ──
    await caja.page
      .getByRole('button', { name: 'Asignar meseros por zona' })
      .click();
    await asignar('Salón', 'Sin asignar');
    await asignar('Patio', 'Sin asignar');
    await caja.page.getByRole('button', { name: 'Listo', exact: true }).click();
    await minutosDeEscala(caja.page, '2');
    await checarSalida(dos.page, PIN.meseroDos);
    await expect(dos.page.getByText(/Salida registrada/)).toBeVisible();

    await telefonoCaja.page.goto('/');
    await cerrarCaja(telefonoCaja.page);
  } finally {
    await soltar(caja, mesero, dos, telefonoCaja);
  }
});
