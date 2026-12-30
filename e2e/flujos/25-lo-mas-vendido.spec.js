// 25 · En qué abre La Caja (0.3.21, G9 a G11).
//
// Sin ventas suficientes, en la categoría que eligió el dueño. Con 7 días y
// 100 unidades, al abrir turno la base calcula el orden y La Caja abre en "Lo
// más vendido". El selector ordena lo demás y se recuerda en el aparato.
//
// Corre una vez por base: una venta no se borra y la lista, ya encendida, no se
// apaga. Para repetirla, `npm run base:local`.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import {
  DUENO,
  abrirCajaDelDueno,
  cerrarTurnos,
  soltar,
  turnoNuevo,
} from './ayudantes.js';

test.setTimeout(150_000);

const pestana = (page, name) => page.getByRole('button', { name, exact: true });
/** Los nombres de las tarjetas, como se leen. Todas llevan su precio. */
const tarjetas = async (page) =>
  (
    await page
      .locator('button')
      .filter({ hasText: /^[^$]+\$\d+\.\d{2}$/ })
      .allInnerTexts()
  ).map((t) => t.split('\n')[0]);

test('abre en la categoría elegida y, con ventas, en lo más vendido', async ({
  browser,
}) => {
  const d = createClient(
    globalThis.process.env.VITE_SUPABASE_URL,
    globalThis.process.env.VITE_SUPABASE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const revisar = ({ error, data }) => {
    expect(error).toBeNull();
    return data;
  };
  revisar(await d.auth.signInWithPassword(DUENO));
  const caja = await abrirCajaDelDueno(browser);
  const { page } = caja;
  try {
    // ── El dueño elige ──
    await page.goto('/configuracion');
    await page
      .getByRole('button', { name: /Categorías/ })
      .first()
      .click();
    await page.getByLabel('La Caja abre en').selectOption('Postres');
    await page
      .getByRole('button', { name: /guardar/i })
      .first()
      .click();
    await expect
      .poll(
        async () =>
          revisar(
            await d
              .from('configuracion')
              .select('pos_categoria_inicial')
              .single(),
          ).pos_categoria_inicial,
        { timeout: 15_000 },
      )
      .toBe('Postres');

    const turno = await turnoNuevo(d);
    await page.goto('/pos');
    await expect(pestana(page, 'Postres')).toHaveAttribute(
      'aria-pressed',
      'true',
      { timeout: 15_000 },
    );
    await expect(pestana(page, 'Lo más vendido')).toHaveCount(0);
    expect(await tarjetas(page)).toEqual(['Arroz con leche']);

    // ── Ocho días de ventas ──
    const { restaurante_id: rid } = revisar(
      await d.from('configuracion').select('restaurante_id').single(),
    );
    const recetas = revisar(await d.from('recetas').select('id, nombre'));
    const id = (n) => recetas.find((r) => r.nombre === n).id;
    const dia = (n) => ({
      folio: `E2E-LMV-${n}`,
      restaurante_id: rid,
      turno_id: turno,
      fecha: new Date(Date.now() - n * 864e5).toISOString(),
      total: 0,
      items: [
        { id: `${id('Hot cakes')}::1`, cantidad: 30 },
        { id: String(id('Agua fresca')), cantidad: 20 },
        { id: String(id('Quesadilla')), cantidad: 10 },
      ],
    });
    revisar(await d.from('ventas').insert([1, 2, 3, 4, 5, 6, 7, 8].map(dia)));

    // ── Turno nuevo: la base ordena, y la pantalla abierta se entera sola ──
    await turnoNuevo(d);
    await expect(pestana(page, 'Lo más vendido')).toHaveAttribute(
      'aria-pressed',
      'true',
      { timeout: 20_000 },
    );
    // En el orden que dejó la base. Los tres están entre los 10 de arriba; su
    // lugar exacto depende de lo vendido en los flujos de antes, porque quien
    // sigue en su bloque no se mueve.
    const orden = revisar(
      await d
        .from('pos_orden')
        .select('productos, arranco')
        .eq('carta', 'todo')
        .single(),
    );
    expect(orden.arranco).toBe(true);
    const arriba = await tarjetas(page);
    expect(arriba).toEqual(
      orden.productos.map(
        (p) => recetas.find((r) => String(r.id) === p).nombre,
      ),
    );
    expect(arriba.slice(0, 10)).toEqual(
      expect.arrayContaining(['Agua fresca', 'Hot cakes', 'Quesadilla']),
    );

    // ── A-Z ordena lo demás y se queda ──
    await pestana(page, 'Todas').click();
    await pestana(page, 'A-Z').click();
    const az = await tarjetas(page);
    expect(az).toEqual([...az].sort((a, b) => a.localeCompare(b, 'es')));
    await page.reload();
    await expect(pestana(page, 'A-Z')).toHaveAttribute('aria-pressed', 'true', {
      timeout: 15_000,
    });
  } finally {
    await d
      .from('configuracion')
      .update({ pos_categoria_inicial: null })
      .not('id', 'is', null);
    await cerrarTurnos(d);
    await soltar(caja);
  }
});
