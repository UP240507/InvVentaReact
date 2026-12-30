// 24 · Cada estación, lo suyo (0.3.21, diseño del 28-dic).
//
// Cuatro cosas que jsdom no ve porque pasan entre dos aparatos y la base:
//   1. "Regresar a la comanda" dentro del minuto: sale de la cocina, vuelve al
//      carrito sin mandar y el inventario queda donde empezó.
//   2. El Barista no marca lo de la cocina, y un "listo" antes de 3 minutos
//      pregunta, con el dedo y con la tecla.
//   3. "Lista" le avisa a quien mandó la ronda y a nadie más.
//   4. Al cerrar el turno, el Mostrador entregado se queda entregado y el que
//      nadie confirmó se cierra solo y deja rastro.
//   5. Un platillo que sale en otra estación que su categoría: se cambia en
//      Ajustes y el teléfono lo manda ahí al volver a abrir.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import {
  DUENO,
  PIN,
  abrirCajaDelDueno,
  abrirComo,
  abrirMesa,
  agregar,
  cerrarTurnos,
  esperarSubida,
  marcarLista,
  soltar,
  totalDelCarrito,
  turnoNuevo,
} from './ayudantes.js';
import { fingirTelefonoEmparejado, loginEmpleado } from '../helpers.js';

const MESA = 'Mesa 4';

test.describe.configure({ mode: 'serial' });
test.setTimeout(150_000);

let d;
const revisar = ({ error, data }) => {
  expect(error).toBeNull();
  return data;
};
const stock = async (codigo) =>
  Number(
    revisar(
      await d.from('productos').select('stock').eq('codigo', codigo).single(),
    ).stock,
  );

async function soltarLaMesa() {
  const m = revisar(
    await d
      .from('mesas')
      .select('id, orden_actual')
      .eq('nombre', MESA)
      .single(),
  );
  revisar(
    await d
      .from('comandas')
      .update({ estado: 'cancelada' })
      .eq('mesa_id', m.id)
      .in('estado', ['preparando', 'lista']),
  );
  revisar(
    await d
      .from('mesas')
      .update({
        estado: 'libre',
        orden_actual: null,
        comensales_reales: 0,
        cuenta_soltada: m.orden_actual?.cuenta_id ?? null,
      })
      .eq('id', m.id),
  );
}

async function mandar(page) {
  await page.getByRole('button', { name: /A Producción/ }).click();
  await page.waitForURL(/\/mesas/, { timeout: 10_000 });
}

test.beforeAll(async () => {
  d = createClient(
    globalThis.process.env.VITE_SUPABASE_URL,
    globalThis.process.env.VITE_SUPABASE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  revisar(await d.auth.signInWithPassword(DUENO));
  await turnoNuevo(d);
  // Los avisos de cancelación que dejaron los flujos de antes siguen en El
  // Comal hasta que alguien los vea.
  revisar(
    await d
      .from('comandas')
      .update({ cancelacion_por_ver: false })
      .eq('cancelacion_por_ver', true),
  );
});
test.afterEach(soltarLaMesa);

test('dentro del minuto la ronda regresa a la comanda y al inventario', async ({
  browser,
}) => {
  const mesero = await abrirComo(browser, 'mesero');
  const chef = await abrirComo(browser, 'chef');
  try {
    const antes = await stock('INS-03');
    await abrirMesa(mesero.page, MESA);
    await agregar(mesero.page, 'Quesadilla');
    await mandar(mesero.page);
    await chef.page.goto('/kds');
    await expect(chef.page.getByText('1xQuesadilla')).toBeVisible({
      timeout: 15_000,
    });
    // Si no hubiera bajado, "quedó donde empezó" no probaría nada.
    await expect
      .poll(() => stock('INS-03'), { timeout: 15_000 })
      .toBe(antes - 60);

    await abrirMesa(mesero.page, MESA);
    await mesero.page
      .getByRole('button', { name: /Regresar a la comanda/ })
      .click();
    await expect(chef.page.getByText('1xQuesadilla')).not.toBeVisible({
      timeout: 15_000,
    });
    await expect
      .poll(() => totalDelCarrito(mesero.page), { timeout: 10_000 })
      .toBe(55);
    await expect.poll(() => stock('INS-03'), { timeout: 15_000 }).toBe(antes);

    // Vuelve sin mandar: se puede mandar otra vez, y es una sola.
    await mandar(mesero.page);
    await expect(chef.page.getByText('1xQuesadilla')).toBeVisible({
      timeout: 15_000,
    });
    await expect
      .poll(() => stock('INS-03'), { timeout: 15_000 })
      .toBe(antes - 60);
  } finally {
    await soltar(mesero, chef);
  }
});

test('el Barista no marca Cocina, y un "listo" antes de tiempo pregunta', async ({
  browser,
}) => {
  const mesero = await abrirComo(browser, 'mesero');
  const chef = await abrirComo(browser, 'chef');
  const barista = await abrirComo(browser, 'barista');
  const enPantalla = chef.page.getByText('1xQuesadilla');
  const pregunta = chef.page.getByRole('heading', { name: '¿Ya está lista?' });
  try {
    await abrirMesa(mesero.page, MESA);
    await agregar(mesero.page, 'Quesadilla');
    await mandar(mesero.page);

    await barista.page.goto('/kds');
    await barista.page.getByRole('tab', { name: /^Cocina/ }).click();
    await expect(barista.page.getByText('1xQuesadilla')).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      barista.page.getByRole('button', { name: 'Marcar Cocina lista' }),
    ).toHaveCount(0);

    await chef.page.goto('/kds');
    await expect(enPantalla).toBeVisible({ timeout: 15_000 });
    // Con el dedo.
    await chef.page
      .getByRole('button', { name: 'Marcar Cocina lista' })
      .click();
    await expect(pregunta).toBeVisible();
    await chef.page.getByRole('button', { name: 'Todavía no' }).click();
    await expect(enPantalla).toBeVisible();
    // Con la tecla, y un Enter de más no lo confirma.
    await chef.page.keyboard.press('1');
    await expect(pregunta).toBeVisible();
    await chef.page.keyboard.press('Enter');
    await expect(pregunta).toHaveCount(0);
    await expect(enPantalla).toBeVisible();

    await chef.page.keyboard.press('1');
    await chef.page.getByRole('button', { name: 'Sí, ya está' }).click();
    const listas = chef.page.getByRole('region', { name: 'Listas en Cocina' });
    await expect(listas).toContainText('1x Quesadilla');
    // Al pie y a la vista, sin deslizar.
    await expect(listas).toBeInViewport({ ratio: 1 });
    // Un "listo" de más tiene vuelta.
    await listas
      .getByRole('listitem')
      .filter({ hasText: MESA })
      .getByRole('button', { name: 'Regresar' })
      .click();
    await expect(enPantalla).toBeVisible();
  } finally {
    await soltar(mesero, chef, barista);
  }
});

test('"lista" le avisa a quien la mandó y no a otro mesero', async ({
  browser,
}) => {
  const mesero = await abrirComo(browser, 'mesero');
  const barista = await abrirComo(browser, 'barista');
  const ctx = await browser.newContext();
  await fingirTelefonoEmparejado(ctx);
  const otro = { ctx, page: await ctx.newPage() };
  const aviso = (a) => a.page.getByText(`${MESA} · Barra: listo`);
  try {
    await loginEmpleado(otro.page, PIN.meseroDos);
    await otro.page.goto('/mesas');
    await abrirMesa(mesero.page, MESA);
    await agregar(mesero.page, 'Agua fresca');
    await mandar(mesero.page);
    await expect(
      otro.page.getByRole('button', { name: new RegExp(`${MESA} \\$30`) }),
    ).toBeVisible({ timeout: 15_000 });

    await barista.page.goto('/kds');
    await barista.page.getByRole('tab', { name: /^Barra/ }).click();
    await expect(barista.page.getByText('1xAgua fresca')).toBeVisible({
      timeout: 15_000,
    });
    await marcarLista(barista.page, 'Barra', '1xAgua fresca');

    await expect(aviso(mesero)).toBeVisible({ timeout: 15_000 });
    // Le da tiempo de llegar también al otro teléfono antes de decir que no.
    await otro.page.waitForTimeout(3_000);
    await expect(aviso(otro)).toHaveCount(0);
    await aviso(mesero).click();
    await expect(aviso(mesero)).toHaveCount(0);
  } finally {
    await soltar(mesero, barista, otro);
  }
});

test('al cerrar el turno, el Mostrador sin confirmar se cierra y deja rastro', async ({
  browser,
}) => {
  const barista = await abrirComo(browser, 'barista');
  const rid = revisar(
    await d.from('configuracion').select('restaurante_id').single(),
  ).restaurante_id;
  const sello = Date.now();
  const ronda = (nombre) => ({
    id: crypto.randomUUID(),
    folio: `MOS-${nombre}-${sello}`,
    mesa: 'Mostrador',
    mesa_id: null,
    mesero: 'E2E',
    items: [{ id: 'x', nombre, cantidad: 1, destino: 'Barra' }],
    estado: 'preparando',
    fecha_hora: new Date().toISOString(),
    restaurante_id: rid,
  });
  const [una, dos] = [ronda('Uno'), ronda('Dos')];
  const estado = async (c) =>
    revisar(await d.from('comandas').select('estado').eq('id', c.id).single())
      .estado;
  try {
    await barista.page.goto('/kds');
    await barista.page.getByRole('tab', { name: /^Barra/ }).click();
    revisar(await d.from('comandas').insert([una, dos]));
    await expect(barista.page.getByText('1xUno')).toBeVisible({
      timeout: 15_000,
    });
    await marcarLista(barista.page, 'Barra', '1xUno');
    await barista.page
      .getByRole('region', { name: 'Listas en Barra' })
      .getByRole('listitem')
      .filter({ hasText: '1x Uno' })
      .getByRole('button', { name: 'Entregar' })
      .click();
    await expect.poll(() => estado(una), { timeout: 15_000 }).toBe('entregada');
    expect(await estado(dos)).toBe('preparando');
    await esperarSubida(barista.page);

    await cerrarTurnos(d);
    await expect
      .poll(() => estado(dos), { timeout: 15_000 })
      .toBe('completada');
    const rastro = revisar(
      await d
        .from('auditoria')
        .select('detalles')
        .eq('accion', 'MOSTRADOR_SIN_CONFIRMAR')
        .like('detalles', `%${dos.folio}%`),
    );
    expect(await estado(una)).toBe('entregada');
    expect(rastro).toHaveLength(1);
    expect(rastro[0].detalles).not.toContain(una.folio);
  } finally {
    await barista.ctx.close();
  }
});

test('un platillo sale en la estación que se le puso, no en la de su categoría', async ({
  browser,
}) => {
  // La prueba de arriba cierra el turno.
  await turnoNuevo(d);
  const mesero = await abrirComo(browser, 'mesero');
  const dueno = await abrirCajaDelDueno(browser);
  const mesa = revisar(
    await d.from('mesas').select('id').eq('nombre', MESA).single(),
  );
  try {
    await dueno.page.goto('/zonas-produccion');
    await dueno.page
      .getByRole('button', { name: 'Platillos de Platos fuertes' })
      .click();
    await dueno.page.getByLabel('Quesadilla a Barra').click();
    await dueno.page
      .getByRole('button', { name: 'Guardar', exact: true })
      .click();
    await expect
      .poll(
        async () =>
          revisar(
            await d
              .from('configuracion')
              .select('enrutamiento_platillos')
              .single(),
          ).enrutamiento_platillos,
        { timeout: 15_000 },
      )
      .toEqual({ 2: 'Barra' });
    // Los Ajustes no viajan en vivo (H82): el teléfono los lee al abrir.
    await mesero.page.goto('/mesas');
    await abrirMesa(mesero.page, MESA);
    await agregar(mesero.page, 'Quesadilla');
    await agregar(mesero.page, 'Tacos de res');
    await mandar(mesero.page);
    const reparto = async () =>
      revisar(
        await d
          .from('comandas')
          .select('items')
          .eq('mesa_id', mesa.id)
          .eq('estado', 'preparando'),
      )
        .map((c) => c.items.map((i) => `${i.nombre}: ${i.destino}`).join())
        .sort();
    await expect
      .poll(reparto, { timeout: 15_000 })
      .toEqual(['Quesadilla: Barra', 'Tacos de res: Cocina']);
  } finally {
    revisar(
      await d
        .from('configuracion')
        .update({ enrutamiento_platillos: {} })
        .neq('enrutamiento_platillos', '{}')
        .select('id'),
    );
    await soltar(mesero, dueno);
  }
});
