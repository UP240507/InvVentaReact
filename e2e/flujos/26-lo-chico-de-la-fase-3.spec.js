// 26 · Lo chico de la fase 3 (0.3.22, diseño del 28-dic).
//
// Lo que pasa entre dos aparatos y la base:
//   1. El pedido de Mostrador que arma el mesero se cobra en la caja: la mesa
//      temporal desaparece de los dos, y la cocina se entera hasta el cobro.
//   2. Separar mesas llega al otro aparato.
//   3. Corregir una recepción mueve existencia y costo en la base.
//   4. "Se terminó" sin internet sube una sola vez al volver, y se deshace.
//   5. "Configuración guardada" quiere decir guardada (H53).
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import {
  DUENO,
  PIN,
  abrirCajaDelDueno,
  abrirComo,
  abrirMesa,
  agregar,
  cobrarEnEfectivo,
  esperarSubida,
  soltar,
  turnoNuevo,
} from './ayudantes.js';

test.setTimeout(150_000);

let d;
let rid;
const revisar = ({ error, data }) => {
  expect(error).toBeNull();
  return data;
};
const insumo = async (codigo) =>
  revisar(
    await d
      .from('productos')
      .select('id, nombre, stock, precio')
      .eq('codigo', codigo)
      .single(),
  );
// Con `cuenta_soltada`: sin ella la base cree que la escribe un aparato
// atrasado y le regresa su cuenta a la mesa (0.3.17).
async function soltarMesas() {
  const mesas = revisar(
    await d
      .from('mesas')
      .select('id, orden_actual')
      .in('nombre', ['Mesa 1', 'Mesa 2']),
  );
  for (const m of mesas)
    revisar(
      await d
        .from('mesas')
        .update({
          estado: 'libre',
          orden_actual: null,
          mesa_principal_id: null,
          comensales_reales: 0,
          cuenta_soltada: m.orden_actual?.cuenta_id ?? null,
        })
        .eq('id', m.id),
    );
}

test.beforeAll(async () => {
  d = createClient(
    globalThis.process.env.VITE_SUPABASE_URL,
    globalThis.process.env.VITE_SUPABASE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  revisar(await d.auth.signInWithPassword(DUENO));
  rid = revisar(
    await d.from('configuracion').select('restaurante_id').single(),
  ).restaurante_id;
  await turnoNuevo(d);
  await soltarMesas();
});

test('el Mostrador del mesero se cobra en la caja', async ({ browser }) => {
  const mesero = await abrirComo(browser, 'mesero');
  const caja = await abrirCajaDelDueno(browser);
  const pedidos = async () =>
    revisar(
      await d
        .from('mesas')
        .select('id, nombre, capacidad, estado, orden_actual')
        .like('nombre', 'Mostrador%'),
    );
  try {
    await caja.page.goto('/mesas');
    await mesero.page.goto('/pos');
    await agregar(mesero.page, 'Quesadilla');
    await expect(
      mesero.page.getByRole('button', { name: /Cobrar Ticket/ }),
    ).toHaveCount(0);
    await mesero.page.getByRole('button', { name: /Mandar a la caja/ }).click();
    await expect.poll(pedidos, { timeout: 15_000 }).toHaveLength(1);
    const [pedido] = await pedidos();
    expect(pedido).toMatchObject({ capacidad: 0, estado: 'por_cobrar' });
    const cuenta = pedido.orden_actual.cuenta_id;
    const comandas = async () =>
      revisar(
        await d
          .from('comandas')
          .select('id, mesa, items')
          .eq('mesa', 'Mostrador')
          .gte('fecha_hora', pedido.orden_actual.abierta_en),
      );
    expect(await comandas()).toHaveLength(0);

    // ── En la caja sale arriba del mapa, sin recargar ──
    const franja = caja.page.getByRole('region', {
      name: 'Pedidos de Mostrador',
    });
    await franja
      .getByRole('button', { name: new RegExp(pedido.nombre) })
      .click({ timeout: 15_000 });
    await caja.page.waitForURL(/\/pos/);
    await caja.page.getByRole('button', { name: /Cobrar Ticket/ }).click();
    const folio = await cobrarEnEfectivo(caja.page);

    const venta = async () =>
      revisar(
        await d
          .from('ventas')
          .select('mesa, total, cuenta_id')
          .eq('folio', folio),
      );
    await expect
      .poll(venta, { timeout: 15_000 })
      .toEqual([{ mesa: null, total: 55, cuenta_id: cuenta }]);
    await expect.poll(pedidos, { timeout: 15_000 }).toHaveLength(0);
    await expect.poll(comandas, { timeout: 15_000 }).toHaveLength(1);
    await mesero.page.goto('/mesas');
    await expect(
      mesero.page.getByRole('region', { name: 'Pedidos de Mostrador' }),
    ).toHaveCount(0);
  } finally {
    await soltar(mesero, caja);
  }
});

test('separar mesas llega al otro aparato y la cuenta se queda', async ({
  browser,
}) => {
  const mesas = revisar(
    await d
      .from('mesas')
      .select('id, nombre')
      .in('nombre', ['Mesa 1', 'Mesa 2']),
  );
  const id = (n) => mesas.find((m) => m.nombre === n).id;
  const mesero = await abrirComo(browser, 'mesero');
  const caja = await abrirCajaDelDueno(browser);
  try {
    await abrirMesa(mesero.page, 'Mesa 1');
    await agregar(mesero.page, 'Agua fresca');
    await mesero.page.getByRole('button', { name: /A Producción/ }).click();
    await mesero.page.waitForURL(/\/mesas/);
    revisar(
      await d
        .from('mesas')
        .update({ estado: 'agrupada', mesa_principal_id: id('Mesa 1') })
        .eq('id', id('Mesa 2')),
    );
    const libre = mesero.page.getByRole('button', {
      name: '4 Mesa 2 Salón',
      exact: true,
    });
    await expect(libre).toHaveCount(0, { timeout: 15_000 });
    await caja.page.goto('/mesas');
    await caja.page
      .getByTitle('Separar mesas')
      .first()
      .click({ timeout: 15_000 });
    const fila = async (n) =>
      revisar(
        await d
          .from('mesas')
          .select('estado, mesa_principal_id, orden_actual')
          .eq('id', id(n))
          .single(),
      );
    await expect
      .poll(async () => (await fila('Mesa 2')).estado, { timeout: 15_000 })
      .toBe('libre');
    expect((await fila('Mesa 2')).mesa_principal_id).toBeNull();
    const una = await fila('Mesa 1');
    expect(una.estado).toBe('ocupada');
    expect(una.orden_actual.total).toBe(30);
    // El teléfono las ve separadas sin recargar.
    await expect(libre).toBeVisible({ timeout: 15_000 });
  } finally {
    await soltar(mesero, caja);
    await soltarMesas();
  }
});

test('corregir una recepción mueve existencia y costo en la base', async ({
  browser,
}) => {
  const antes = await insumo('INS-03');
  const orden = Date.now();
  // Entraron 1000 y eran 600: la existencia de hoy ya trae los 1000.
  revisar(
    await d.from('ordenes_compra').insert({
      id: orden,
      numero: `E2E-${orden}`,
      proveedor: 'Quesos',
      fecha: new Date().toISOString(),
      estado: 'completada',
      subtotal: 200,
      iva: 32,
      total: 232,
      items: [
        {
          id_producto: String(antes.id),
          cantidad: 1000,
          precio_unitario: 0.2,
          total: 200,
        },
      ],
      restaurante_id: rid,
    }),
  );
  const caja = await abrirCajaDelDueno(browser);
  const { page } = caja;
  try {
    await page.goto('/recepcion');
    await page
      .getByRole('tab', { name: 'Historial' })
      .or(page.getByRole('button', { name: 'Historial' }))
      .first()
      .click();
    await page
      .getByRole('row', { name: new RegExp(`E2E-${orden}`) })
      .getByRole('button', { name: 'Corregir' })
      .click();
    await page.getByLabel(`Cantidad de ${antes.nombre}`).fill('600');
    await expect(page.getByText(/^Total:/)).toHaveText(
      'Total: $232.00 → $139.20',
    );
    await page.getByLabel('Motivo').fill('Llegaron 600');
    // Con el PIN de un mesero no pasa.
    const clave = page.getByLabel('PIN de un gerente');
    const guardar = page
      .locator('form')
      .getByRole('button', { name: 'Corregir' });
    await clave.fill(PIN.mesero);
    await guardar.click();
    await expect(page.getByRole('alert')).toContainText('de un gerente');
    expect((await insumo('INS-03')).stock).toBe(antes.stock);
    await clave.fill(PIN.gerente);
    await guardar.click();
    await expect(page.getByText(/corregida por/)).toBeVisible({
      timeout: 15_000,
    });

    const despues = await insumo('INS-03');
    expect(despues.stock).toBe(antes.stock - 400);
    expect(Number(despues.precio)).toBeCloseTo(
      (antes.stock * antes.precio - 400 * 0.2) / (antes.stock - 400),
      5,
    );
    // El total que se enseña es el corregido.
    await expect(
      page.getByRole('row', { name: new RegExp(`E2E-${orden}`) }),
    ).toContainText('$139.20');
  } finally {
    await soltar(caja);
    revisar(
      await d
        .from('productos')
        .update({ stock: antes.stock, precio: antes.precio })
        .eq('id', antes.id),
    );
  }
});

test('"Se terminó" sin internet sube una vez al volver, y se deshace', async ({
  browser,
}) => {
  const antes = await insumo('INS-08');
  revisar(
    await d.from('productos').update({ baja_en: 'Barra' }).eq('id', antes.id),
  );
  const barista = await abrirComo(browser, 'barista');
  const { page, ctx } = barista;
  const stock = async () => (await insumo('INS-08')).stock;
  const dar = async () => {
    await page.getByRole('button', { name: 'Se terminó' }).click();
    await page
      .getByRole('button', { name: new RegExp(`^${antes.nombre}`) })
      .click();
  };
  try {
    await page.goto('/kds');
    await page.getByRole('tab', { name: /^Cocina/ }).click();
    await expect(page.getByRole('button', { name: 'Se terminó' })).toHaveCount(
      0,
    );
    await page.getByRole('tab', { name: /^Barra/ }).click();
    await page.waitForLoadState('networkidle').catch(() => {});

    await ctx.setOffline(true);
    await dar();
    await page.getByRole('button', { name: 'Uno más' }).click();
    await page.getByRole('button', { name: 'Dar de baja' }).click();
    await expect(page.getByText(/Se dio de baja 2 pz/)).toBeVisible();
    expect(await stock()).toBe(antes.stock);
    await ctx.setOffline(false);
    await expect.poll(stock, { timeout: 30_000 }).toBe(antes.stock - 2);

    await dar();
    await page.getByRole('button', { name: 'Dar de baja' }).click();
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await esperarSubida(page);
    expect(await stock()).toBe(antes.stock - 2);
    const rastro = revisar(
      await d
        .from('auditoria')
        .select('accion, usuario')
        .in('accion', ['INSUMO_TERMINADO', 'BAJA_DESHECHA'])
        .order('id', { ascending: false })
        .limit(3),
    );
    expect(rastro.map((r) => r.accion).sort()).toEqual([
      'BAJA_DESHECHA',
      'INSUMO_TERMINADO',
      'INSUMO_TERMINADO',
    ]);
    expect(rastro.every((r) => /^Barra/.test(r.usuario))).toBe(true);
  } finally {
    await soltar(barista);
    revisar(
      await d
        .from('productos')
        .update({ baja_en: null, stock: antes.stock })
        .eq('id', antes.id),
    );
  }
});

test('"Configuración guardada" quiere decir guardada', async ({ browser }) => {
  const leer = async () =>
    revisar(await d.from('configuracion').select('recado_escala_seg').single())
      .recado_escala_seg;
  const antes = await leer();
  const caja = await abrirCajaDelDueno(browser);
  const { page } = caja;
  try {
    await page.goto('/configuracion');
    await page.getByRole('button', { name: 'Personal' }).click();
    await page.getByLabel('Minutos antes de escalar un recado').fill('7');
    // La copia del aparato, ocupada un segundo y medio: es lo que pasa al
    // arrancar, mientras se guarda lo que se bajó de la base.
    await page.evaluate(async () => {
      const { name } = (await indexedDB.databases()).find((b) =>
        /inv/i.test(b.name),
      );
      const db = await new Promise((ok) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => ok(r.result);
      });
      const t = db.transaction(['sync_queue', 'configuracion'], 'readwrite');
      const fin = Date.now() + 1500;
      const seguir = () => {
        t.objectStore('sync_queue').count().onsuccess = () =>
          Date.now() < fin ? seguir() : db.close();
      };
      seguir();
    });
    await page.getByRole('button', { name: /Guardar configuración/ }).click();
    await expect(page.getByText('Configuración guardada')).toBeVisible();
    await page.goto('/mesas');
    await expect.poll(leer, { timeout: 15_000 }).toBe(420);
  } finally {
    await soltar(caja);
    revisar(
      await d
        .from('configuracion')
        .update({ recado_escala_seg: antes })
        .eq('restaurante_id', rid),
    );
  }
});
