// 18 · La mesa a la que se le canceló todo se puede soltar (H46, 0.3.16).
//
// Una mesa sólo volvía a "libre" al cobrarla. Si la gente se iba antes de que
// saliera nada y se cancelaba la ronda, quedaba ocupada en $0 y el corte decía
// "hay 1 mesa abierta" sin que hubiera forma de cerrarla.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { PIN, DUENO, abrirMesa, agregar, soltar } from './ayudantes.js';
import { fingirTelefonoEmparejado, loginEmpleado } from '../helpers.js';

const MESA = 'Mesa 3';

test.setTimeout(90_000);

test('cancelada la única ronda, la mesa se libera desde el POS', async ({
  browser,
}) => {
  const d = createClient(
    globalThis.process.env.VITE_SUPABASE_URL,
    globalThis.process.env.VITE_SUPABASE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  expect((await d.auth.signInWithPassword(DUENO)).error).toBeNull();
  const mesa = async () =>
    (
      await d
        .from('mesas')
        .select('estado, orden_actual')
        .eq('nombre', MESA)
        .single()
    ).data;

  // El segundo mesero: el 12 deja frenado el PIN del primero.
  const ctx = await browser.newContext();
  await fingirTelefonoEmparejado(ctx);
  const tel = { ctx, page: await ctx.newPage() };
  const { page } = tel;
  const liberar = page.getByRole('button', { name: /^Liberar mesa/ });
  try {
    await loginEmpleado(page, PIN.meseroDos);
    await abrirMesa(page, MESA);
    await agregar(page, 'Quesadilla');
    await page.getByRole('button', { name: /A Producción/ }).click();
    await page.waitForURL(/\/mesas/, { timeout: 10_000 });
    await abrirMesa(page, MESA);
    await expect(
      page.getByRole('heading', { level: 4, name: 'Quesadilla' }),
    ).toBeVisible();
    await expect(liberar).toHaveCount(0);

    await page.getByRole('button', { name: 'Cancelar ronda' }).click();
    await page.getByPlaceholder(/Cliente se retiró/).fill('Prueba E2E');
    await page.getByLabel(/PIN de quien autoriza/).fill(PIN.capitan);
    await page.getByRole('button', { name: 'Confirmar cancelación' }).click();
    await expect(page.getByText('Comanda Vacía')).toBeVisible();
    // Es el estado que bloqueaba el corte.
    await expect
      .poll(async () => (await mesa()).orden_actual?.items, { timeout: 15_000 })
      .toEqual([]);
    expect((await mesa()).estado).toBe('ocupada');

    await liberar.click();
    await page.waitForURL(/\/mesas/, { timeout: 10_000 });
    await expect
      .poll(async () => (await mesa()).estado, { timeout: 15_000 })
      .toBe('libre');
    expect((await mesa()).orden_actual).toBeNull();
    const { data: rastro } = await d
      .from('auditoria')
      .select('detalles')
      .eq('accion', 'MESA_LIBERADA');
    expect(rastro.map((r) => r.detalles)).toEqual([
      expect.stringContaining(`${MESA} se liberó sin consumo`),
    ]);
  } finally {
    await soltar(tel);
  }
});
