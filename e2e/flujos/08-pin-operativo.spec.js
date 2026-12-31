// 08 · El salvavidas: el dueño entra a tomar mesas con su PIN operativo.
//
// Decidido el 03-dic (D9 a D11, E y F) y diseñado el 04-dic (§4): el dueño, el
// gerente y cualquier cargo administrativo que pueda operar tienen un segundo
// PIN, que pone cada quien en Mi perfil. Con él entran a las pantallas de
// mesero, sin la administración y con las capacidades de su puesto.
//
// Es el caso difícil: el dueño vive en `usuarios` y no en `staff`, no tiene
// contraseña derivada del PIN, y no checa (D12), así que va directo a Mesas.
//
// Abre su propia caja y la cierra al final, como el 07.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { loginEmpleado } from '../helpers.js';
import {
  PIN,
  DUENO,
  soltar,
  abrirComo,
  hayCajaAbierta,
  abrirCaja,
  cerrarCaja,
  abrirCajaDelDueno,
} from './ayudantes.js';

const PIN_OPERATIVO = '919191';

test.setTimeout(90_000);

test('el dueño pone su PIN operativo y entra con él a tomar mesas', async ({
  browser,
}) => {
  const telefonoCaja = await abrirComo(browser, 'cajero');
  const caja = await abrirCajaDelDueno(browser);
  const ctx = await browser.newContext();
  const telefono = { ctx, page: await ctx.newPage() };

  try {
    if (!(await hayCajaAbierta(telefonoCaja.page)))
      await abrirCaja(telefonoCaja.page);

    // ── Mi perfil: lo pone el dueño ──
    await caja.page.goto('/perfil');
    await caja.page.getByRole('button', { name: /^(Poner|Cambiar)$/ }).click();
    const campo = caja.page.getByLabel('PIN operativo nuevo');

    // El PIN de otra persona no se puede: la base lo rechaza.
    await campo.fill(PIN.cajero);
    await caja.page.getByRole('button', { name: 'Guardar PIN' }).click();
    await expect(caja.page.getByRole('alert')).toContainText(
      'ya lo usa alguien',
    );

    await campo.fill(PIN_OPERATIVO);
    await caja.page.getByRole('button', { name: 'Guardar PIN' }).click();
    await expect(caja.page.getByText('Lo tienes activo.')).toBeVisible({
      timeout: 10_000,
    });

    // ── Su teléfono: entra con él, a las pantallas de mesero ──
    await loginEmpleado(telefono.page, PIN_OPERATIVO);
    await telefono.page.waitForURL(/\/mesas/, { timeout: 15_000 });
    const menu = telefono.page.locator('aside nav');
    await expect(
      menu.getByRole('link', { name: /Mapa de Mesas/ }),
    ).toBeVisible();
    await expect(menu.getByRole('link', { name: /Staff/ })).toHaveCount(0);
    await expect(menu.getByRole('link', { name: /Dashboard/ })).toHaveCount(0);

    // La administración no se abre por la dirección, ni al recargar.
    await telefono.page.goto('/dashboard');
    await telefono.page.waitForURL(/\/mesas/, { timeout: 15_000 });
    await telefono.page.reload();
    await expect(menu.getByRole('link', { name: /Mapa de Mesas/ })).toBeVisible(
      { timeout: 15_000 },
    );
    await expect(menu.getByRole('link', { name: /Staff/ })).toHaveCount(0);

    // ── Y ese PIN firma el corte en el aparato del cajero (H93) ──
    // Ahí la base no enseña la ficha del dueño: firma como «Dueño».
    await telefonoCaja.page.goto('/');
    await cerrarCaja(telefonoCaja.page, { pin: PIN_OPERATIVO });
    const d = createClient(
      globalThis.process.env.VITE_SUPABASE_URL,
      globalThis.process.env.VITE_SUPABASE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    expect((await d.auth.signInWithPassword(DUENO)).error).toBeNull();
    await expect
      .poll(async () => {
        const { data } = await d
          .from('turnos')
          .select('arqueo_autorizado_por')
          .eq('estado', 'cerrado')
          .order('fecha_cierre', { ascending: false })
          .limit(1);
        return data?.[0]?.arqueo_autorizado_por;
      })
      .toBe('Dueño');

    // ── Se quita, para dejar la base como estaba ──
    await caja.page
      .getByRole('button', { name: 'Cambiar', exact: true })
      .click();
    await caja.page
      .getByRole('button', { name: 'Quitar', exact: true })
      .click();
    await expect(caja.page.getByText('No tienes uno.')).toBeVisible({
      timeout: 10_000,
    });
  } finally {
    await soltar(telefono, caja, telefonoCaja);
  }
});
