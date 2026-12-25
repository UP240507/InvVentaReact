// 15 · El reloj como pared (H54, 0.3.13).
//
// En la barrida de la 0.3.11 (12-dic) el cajero cerró el turno, conservó su
// sesión (H32) y abrió el siguiente desde la espera sin pasar por el reloj: su
// última marca era una salida de cinco días antes. Y al revés, sin caja
// abierta el reloj no le dejaba marcar a nadie, ni a quien abre. Decidido y
// diseñado el 12-dic: el reloj marca siempre, y quien checa no espera, ni abre
// caja, ni opera sin una entrada vigente.
//
// Se corrió primero contra la 0.3.12 y falló (control negativo).
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import {
  PIN,
  DUENO,
  abrirComo,
  hayCajaAbierta,
  cerrarCaja,
  abrirCaja,
  checarEntrada,
  checarSalida,
  soltar,
} from './ayudantes.js';
import { loginEmpleado, marcarEntrada as checarEntradaAqui } from '../helpers.js';

const URL_BASE = globalThis.process?.env?.VITE_SUPABASE_URL;
const LLAVE = globalThis.process?.env?.VITE_SUPABASE_KEY;

async function comoDueno() {
  const c = createClient(URL_BASE, LLAVE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await c.auth.signInWithPassword(DUENO);
  expect(error).toBeNull();
  return c;
}

async function idDelRol(c, rol) {
  const { data, error } = await c
    .from('staff')
    .select('id, nombre, restaurante_id')
    .eq('rol', rol)
    .limit(1)
    .single();
  expect(error, JSON.stringify(error)).toBeNull();
  return data;
}

async function ultimaMarca(c, empleadoId) {
  const { data } = await c
    .from('asistencias')
    .select('tipo, fecha_hora')
    .eq('empleado_id', String(empleadoId))
    .order('fecha_hora', { ascending: false })
    .limit(1);
  return data?.[0] ?? null;
}

test.setTimeout(120_000);

test('el cajero cierra, sale desde la espera, marca sin caja abierta y abre', async ({
  browser,
}) => {
  const dueno = await comoDueno();
  const cajero = await idDelRol(dueno, 'Cajero');

  // Cierra desde su teléfono. Su sesión caduca con el turno y el teléfono
  // sale solo al subir su cola (H32). Cerrar caja no marca su salida (D3).
  const tel = await abrirComo(browser, 'cajero');
  try {
    if (await hayCajaAbierta(tel.page)) {
      const fuera = tel.page.waitForEvent('console', {
        predicate: (m) => /Expulsando/.test(m.text()),
        timeout: 30_000,
      });
      await cerrarCaja(tel.page);
      await fuera;
    }
  } finally {
    await tel.ctx.close();
  }
  expect((await ultimaMarca(dueno, cajero.id))?.tipo).toBe('entrada');

  // Vuelve a entrar sin caja abierta: sigue dentro, y la espera le ofrece
  // abrir y también marcar su salida.
  const caja = await abrirComo(browser, 'cajero');
  try {
    await caja.page.goto('/');
    await expect(
      caja.page.getByRole('button', { name: /abrir caja/i }),
    ).toBeVisible({ timeout: 15_000 });
    await caja.page.getByRole('button', { name: /marcar mi salida/i }).click();
    await caja.page.waitForURL(/\/checador\?marca=salida/);
    await expect(caja.page.getByText(/Marca tu/)).toBeVisible();
    await checarSalida(caja.page, PIN.cajero);
    await expect(caja.page.getByText(/Salida registrada/)).toBeVisible();
    await expect
      .poll(async () => (await ultimaMarca(dueno, cajero.id))?.tipo, {
        timeout: 15_000,
      })
      .toBe('salida');

    // D1: sin caja abierta el reloj marca su entrada y lo manda a abrir.
    // Hasta la 0.3.12 aquí salía "Avisa al gerente" y no se marcaba nada.
    await checarEntrada(caja.page, PIN.cajero);
    await expect(caja.page.getByText(/Entrada registrada/)).toBeVisible();
    await expect(
      caja.page.getByRole('button', { name: /abrir caja/i }),
    ).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () => (await ultimaMarca(dueno, cajero.id))?.tipo, {
        timeout: 15_000,
      })
      .toBe('entrada');
    await abrirCaja(caja.page);
  } finally {
    await soltar(caja);
  }
});

test('con la sesión viva y sin entrada, el mesero rebota al reloj', async ({
  browser,
}) => {
  // El segundo mesero: el primero arrastra la marca "de mañana" del flujo 14,
  // que a propósito no se puede borrar.
  const dueno = await comoDueno();
  const { data: mesero } = await dueno
    .from('staff')
    .select('id, nombre, restaurante_id')
    .eq('nombre', 'Mesero Dos')
    .single();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const tel = { ctx, page };

  try {
    await loginEmpleado(page, PIN.meseroDos);
    await page.goto('/mesas');
    await expect(page).toHaveURL(/\/mesas/, { timeout: 15_000 });

    // Su salida la escribe otro aparato (el encargado cierra su jornada en la
    // plantilla). La sesión del teléfono sigue viva, pero ya no está dentro.
    const { error } = await dueno.from('asistencias').insert({
      id: 9_100_000_000_000 + Math.floor(Math.random() * 1e9),
      empleado_id: String(mesero.id),
      empleado_nombre: mesero.nombre,
      tipo: 'salida',
      fecha_hora: new Date().toISOString(),
      restaurante_id: mesero.restaurante_id,
    });
    expect(error, JSON.stringify(error)).toBeNull();

    await page.reload();
    await page.waitForURL(/\/checador\?falta=entrada/, { timeout: 20_000 });
    await expect(page.getByText(/Primero marca tu/)).toBeVisible();
    await expect(page.getByText(/Ya registré mi entrada/)).toHaveCount(0);

    // Con su PIN marca ahí mismo y vuelve a sus mesas.
    await checarEntradaAqui(page, PIN.meseroDos);
    await page.waitForURL(/\/mesas/, { timeout: 20_000 });
  } finally {
    await soltar(tel);
  }
});
