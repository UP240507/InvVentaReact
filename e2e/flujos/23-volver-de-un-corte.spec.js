// 23 · Se va el internet, sigue el wifi, y la app se pone al día sola (H49, 0.3.20).
//
// El corte se finge como en el local: el navegador sigue diciendo que hay red,
// pero nada de lo que va a la base contesta. Apagar la red del navegador
// (`setOffline`) sería otro caso, el del wifi caído.
//
// Cada caso falla contra la 0.3.19: no hay franja, la ronda entregada durante
// el corte se queda en la pantalla, el recado no llega, recargar pinta libre la
// mesa que no ha subido y un canal cerrado no se vuelve a abrir.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import {
  DUENO,
  abrirCajaDelDueno,
  abrirMesa,
  agregar,
  esperarSubida,
  soltar,
} from './ayudantes.js';

const MESA = 'Mesa 3';
const BASE = globalThis.process.env.VITE_SUPABASE_URL;

test.describe.configure({ mode: 'serial' });
test.setTimeout(150_000);

let d;
let rid;
let turno;
const rondas = [];

const revisar = ({ error }) => expect(error).toBeNull();

async function mandarRonda(nombre) {
  const id = crypto.randomUUID();
  rondas.push(id);
  revisar(
    await d.from('comandas').insert({
      id,
      folio: id.slice(0, 8),
      mesa: 'Mesa 1',
      mesero: 'E2E',
      items: [{ id: 'x', nombre, cantidad: 1, destino: 'Cocina' }],
      estado: 'preparando',
      restaurante_id: rid,
    }),
  );
  return id;
}
const entregar = async (id) =>
  revisar(
    await d.from('comandas').update({ estado: 'entregada' }).eq('id', id),
  );

/** La caja, con un interruptor para el internet y otro para el canal. */
async function cajaConInterruptor(browser) {
  const ap = await abrirCajaDelDueno(browser);
  const tuneles = new Set();
  let cortado = false;
  await ap.ctx.route(`${BASE}/**`, (r) =>
    cortado ? r.abort('connectionfailed') : r.fallback(),
  );
  await ap.ctx.routeWebSocket(/\/realtime\//, (ws) => {
    if (cortado) return void ws.close();
    const servidor = ws.connectToServer();
    const tunel = { ws, servidor, temas: new Set(), mudo: false };
    tuneles.add(tunel);
    ws.onMessage((m) => {
      const [, , tema, evento] = JSON.parse(m);
      if (evento === 'phx_join') tunel.temas.add(tema);
      servidor.send(m);
    });
  });
  ap.cortar = () => {
    cortado = true;
    for (const t of tuneles) {
      void t.ws.close();
      void t.servidor.close();
    }
    tuneles.clear();
  };
  ap.volver = () => {
    cortado = false;
  };
  ap.cerrarElCanal = () => {
    for (const t of tuneles)
      for (const tema of t.temas)
        t.ws.send(JSON.stringify([null, null, tema, 'phx_close', {}]));
  };
  return ap;
}

test.beforeAll(async () => {
  d = createClient(BASE, globalThis.process.env.VITE_SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  revisar(await d.auth.signInWithPassword(DUENO));
  rid = (await d.from('configuracion').select('restaurante_id').single()).data
    .restaurante_id;
  await d
    .from('turnos')
    .update({ estado: 'cerrado', fecha_cierre: new Date().toISOString() })
    .eq('estado', 'abierto');
  turno = crypto.randomUUID();
  revisar(
    await d.from('turnos').insert({
      id: turno,
      usuario: 'E2E',
      fondo_inicial: 500,
      estado: 'abierto',
      fecha_apertura: new Date().toISOString(),
      restaurante_id: rid,
    }),
  );
});

test.afterAll(async () => {
  await d.from('comandas').delete().in('id', rondas);
  await d
    .from('comandas')
    .update({ estado: 'cancelada' })
    .eq('mesa', MESA)
    .eq('estado', 'preparando');
  await d.from('recados').delete().eq('turno_id', turno);
  const { data: m } = await d
    .from('mesas')
    .select('id, orden_actual')
    .eq('nombre', MESA)
    .single();
  await d
    .from('mesas')
    .update({
      estado: 'libre',
      orden_actual: null,
      comensales_reales: 0,
      cuenta_soltada: m.orden_actual?.cuenta_id ?? null,
    })
    .eq('id', m.id);
  await d
    .from('turnos')
    .update({ estado: 'cerrado', fecha_cierre: new Date().toISOString() })
    .eq('estado', 'abierto');
});

test('un corte con el wifi arriba: lo dice, y al volver se pone al día sola', async ({
  browser,
}) => {
  const vieja = await mandarRonda('Ronda vieja');
  const caja = await cajaConInterruptor(browser);
  const { page } = caja;
  const franja = page.locator('[data-franja-conexion]');
  try {
    await page.goto('/kds');
    await expect(page.getByText('Ronda vieja')).toBeVisible({
      timeout: 20_000,
    });
    // Una que entra por el canal: así se sabe que estaba oyendo.
    const viva = await mandarRonda('Ronda viva');
    await expect(page.getByText('Ronda viva')).toBeVisible({ timeout: 15_000 });
    await expect(franja).toHaveCount(0);
    await page.evaluate(() => {
      window.__e2eTestigo = 'vivo';
    });

    caja.cortar();
    await expect(franja).toContainText('Sin internet desde las', {
      timeout: 25_000,
    });
    await expect(franja).toContainText('puedes seguir trabajando');
    expect(await page.evaluate(() => navigator.onLine)).toBe(true);

    // Lo que pasa en los demás aparatos mientras tanto.
    await entregar(vieja);
    await entregar(viva);
    await mandarRonda('Ronda del corte');
    revisar(
      await d.from('recados').insert({
        restaurante_id: rid,
        turno_id: turno,
        mesa_nombre: 'Mesa 1',
        zona: 'Salón',
        tipo: 'cuenta',
        de_nombre: 'E2E',
        created_at: new Date(Date.now() - 6 * 60_000).toISOString(),
      }),
    );

    // Sin internet el panel no ofrece recargar.
    await franja.click();
    await expect(
      page.getByRole('button', { name: 'Reconectar' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Recargar sistema' }),
    ).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Reconectar' })).toHaveCount(
      0,
    );

    caja.volver();
    await expect(franja).toHaveCount(0, { timeout: 45_000 });
    await expect(page.getByText('Ronda del corte')).toBeVisible();
    await expect(page.getByText('Ronda vieja')).toHaveCount(0);
    await expect(page.getByText('Ronda viva')).toHaveCount(0);
    const recado = page.getByRole('region', { name: 'Recados' });
    await expect(recado).toContainText('Mesa 1: Pide la cuenta');
    await expect(recado).toContainText('hace 6 min');
    expect(await page.evaluate(() => window.__e2eTestigo)).toBe('vivo');
  } finally {
    await soltar(caja);
  }
});

test('un canal que cerró el servidor se vuelve a abrir solo', async ({
  browser,
}) => {
  const caja = await cajaConInterruptor(browser);
  const { page } = caja;
  try {
    await page.goto('/kds');
    await mandarRonda('Antes del cierre');
    await expect(page.getByText('Antes del cierre')).toBeVisible({
      timeout: 20_000,
    });
    caja.cerrarElCanal();
    await page.waitForTimeout(1_000);
    await mandarRonda('Con el canal cerrado');
    // La revisión es cada minuto.
    await expect(page.getByText('Con el canal cerrado')).toBeVisible({
      timeout: 75_000,
    });
    // Y el canal nuevo oye: ésta llega sin esperar otra revisión.
    await mandarRonda('Con el canal nuevo');
    await expect(page.getByText('Con el canal nuevo')).toBeVisible({
      timeout: 10_000,
    });
  } finally {
    await soltar(caja);
  }
});

test('recargar con una mesa sin subir la deja ocupada', async ({ browser }) => {
  const caja = await cajaConInterruptor(browser);
  const { page } = caja;
  let bloqueada = true;
  await caja.ctx.route(/\/rest\/v1\/(mesas|rpc\/.*mesa)/, (r) =>
    bloqueada && r.request().method() !== 'GET'
      ? r.abort('connectionfailed')
      : r.fallback(),
  );
  const tarjeta = page.getByRole('button', { name: new RegExp(`${MESA}\\b`) });
  try {
    await abrirMesa(page, MESA);
    await agregar(page, 'Quesadilla');
    await page.getByRole('button', { name: /A Producción/ }).click();
    await page.waitForURL(/\/mesas/, { timeout: 10_000 });
    await expect(tarjeta.first()).toContainText('$');
    await page.waitForTimeout(1_000);
    await page.reload();
    await expect(tarjeta.first()).toBeVisible({ timeout: 20_000 });
    // Que la lectura de la base ya haya llegado: es la que la pintaba libre.
    await page.waitForTimeout(4_000);
    await expect(tarjeta.first()).toContainText('$');
    const { data } = await d
      .from('mesas')
      .select('estado')
      .eq('nombre', MESA)
      .single();
    expect(data.estado).toBe('libre');

    bloqueada = false;
    await page.reload();
    await esperarSubida(page);
  } finally {
    bloqueada = false;
    await soltar(caja);
  }
});
