// 17 · El dueño sube todos los precios, y se puede deshacer (fase 3).
//
// Lo que cuida, de lo más caro a lo menos: que nadie más pueda, que la subida
// entre completa o no entre, que repetirla no suba dos veces y que deshacer no
// pise lo que alguien corrigió después. Y en el piso: la mesa abierta conserva
// el precio de lo ya pedido, sin recargar nada (H57).
//
// Cada prueba deja la carta como la encontró.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import {
  PIN,
  DUENO,
  abrirCajaDelDueno,
  abrirMesa,
  agregar,
  soltar,
  totalDelCarrito,
} from './ayudantes.js';
import { fingirTelefonoEmparejado, loginEmpleado } from '../helpers.js';

const URL_BASE = globalThis.process?.env?.VITE_SUPABASE_URL;
const LLAVE = globalThis.process?.env?.VITE_SUPABASE_KEY;
const CODIGO = globalThis.process?.env?.E2E_CODIGO;

const cliente = () =>
  createClient(URL_BASE, LLAVE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

async function dueno() {
  const c = cliente();
  const { error } = await c.auth.signInWithPassword(DUENO);
  expect(error).toBeNull();
  return c;
}

async function mesero() {
  const r = await fetch(`${URL_BASE}/functions/v1/login-pin`, {
    method: 'POST',
    headers: {
      apikey: LLAVE,
      Authorization: `Bearer ${LLAVE}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ codigo: CODIGO, pin: PIN.mesero }),
  });
  const cuerpo = await r.json();
  expect(cuerpo.session, JSON.stringify(cuerpo)).toBeTruthy();
  const c = cliente();
  await c.auth.setSession(cuerpo.session);
  return c;
}

const carta = async (c) =>
  (
    await c
      .from('recetas')
      .select('id, nombre, codigo_pos, precio_venta, precio_vespertino')
      .order('id')
  ).data;

const cambio = (r, despues, campo = 'precio_venta') => ({
  tipo: 'receta',
  id: r.id,
  opcion: null,
  nombre: r.nombre,
  campo,
  antes: r[campo],
  despues,
});

const subir = (c, cambios, id = crypto.randomUUID()) =>
  c.rpc('subir_precios', {
    p_id: id,
    p_motivo: 'Prueba E2E',
    p_regla: '10%',
    p_cambios: cambios,
  });
const deshacer = (c, id) =>
  c.rpc('deshacer_subida_precios', { p_id: id, p_motivo: 'Prueba E2E' });

const auditoria = async (c, desde) =>
  (
    await c
      .from('auditoria')
      .select('id, accion, detalles')
      .in('accion', [
        'CAMBIO_PRECIO',
        'SUBIDA_PRECIOS',
        'SUBIDA_PRECIOS_DESHECHA',
      ])
      .gt('id', desde)
      .order('id')
  ).data;
const ultimoId = async (c) => (await auditoria(c, 0)).at(-1)?.id ?? 0;

/** Regresa la carta y da por deshechas las subidas vivas de la prueba. */
async function restaurar(d, antes) {
  const { data: vivas } = await d
    .from('subidas_precios')
    .select('id')
    .is('deshecha_en', null)
    .order('orden', { ascending: false });
  for (const s of vivas) {
    expect((await deshacer(d, s.id)).error).toBeNull();
  }
  for (const r of await carta(d)) {
    const a = antes.find((x) => x.id === r.id);
    if (a && JSON.stringify(a) !== JSON.stringify(r)) {
      await d
        .from('recetas')
        .update({
          precio_venta: a.precio_venta,
          precio_vespertino: a.precio_vespertino,
        })
        .eq('id', a.id);
    }
  }
  expect(await carta(d)).toEqual(antes);
}

test.setTimeout(90_000);

test('sólo la cuenta del dueño, ni con el rol Admin prestado', async () => {
  const d = await dueno();
  const antes = await carta(d);
  const uno = [cambio(antes[0], Number(antes[0].precio_venta) + 5)];

  const anonimo = await subir(cliente(), uno);
  expect(anonimo.error?.code).toBe('42501');

  const m = await mesero();
  expect((await subir(m, uno)).error?.code).toBe('42501');
  expect((await deshacer(m, crypto.randomUUID())).error?.code).toBe('42501');

  // El mismo empleado, ahora con rol Admin: manda la fila, no el rol.
  const { data: yo } = await m.auth.getUser();
  const { data: fila } = await d
    .from('staff')
    .select('id, rol')
    .eq('auth_id', yo.user.id)
    .single();
  await d.from('staff').update({ rol: 'Admin' }).eq('id', fila.id);
  try {
    const { data: queda } = await d
      .from('staff')
      .select('rol')
      .eq('id', fila.id)
      .single();
    expect(queda.rol).toBe('Admin');
    expect((await subir(m, uno)).error?.code).toBe('42501');
  } finally {
    await d.from('staff').update({ rol: fila.rol }).eq('id', fila.id);
  }

  // Y las funciones de adentro no las llama nadie, ni el dueño.
  const directo = await d.rpc('poner_precios', {
    p_rid: crypto.randomUUID(),
    p_cambios: uno,
    p_lado: 'despues',
  });
  expect(directo.error).toBeTruthy();
  const escrito = await d
    .from('subidas_precios')
    .update({ motivo: 'x' })
    .eq('regla', '10%');
  expect(escrito.error?.code).toBe('42501');
  const { data: leidas } = await m.from('subidas_precios').select('id');
  expect(leidas ?? []).toEqual([]);
  expect(await carta(d)).toEqual(antes);
});

test('la lista no se acepta si baja, se repite o no es un precio', async () => {
  const d = await dueno();
  const antes = await carta(d);
  const r = antes[0];
  const p = Number(r.precio_venta);
  const malas = [
    [],
    [cambio(r, p - 1)],
    [cambio(r, p)],
    [cambio(r, p + 1), cambio(r, p + 2)],
    [cambio(r, `${p + 1}.123`)],
    [{ ...cambio(r, p + 1), campo: 'nombre' }],
    [{ ...cambio(r, p + 1), id: '1; drop' }],
  ];
  for (const lista of malas) {
    const { error } = await subir(d, lista);
    expect(error?.code, JSON.stringify(lista)).toBe('22023');
  }
  expect(await carta(d)).toEqual(antes);
});

test('todo o nada, sin subir dos veces, y deshacer respeta lo corregido', async () => {
  const d = await dueno();
  const antes = await carta(d);
  const desde = await ultimoId(d);
  const { data: base } = await d
    .from('recetas')
    .select('restaurante_id')
    .limit(1)
    .single();
  const grupo = {
    id: Date.now(),
    nombre: 'Subida E2E',
    tipo: 'multiple',
    activo: true,
    restaurante_id: base.restaurante_id,
    opciones: [
      { id_opcion: 1, nombre: 'Doble', precio_extra: 14, insumos: [{ a: 1 }] },
      { id_opcion: 2, nombre: 'Otra', precio_extra: 5 },
    ],
  };
  expect((await d.from('modificadores').insert(grupo)).error).toBeNull();
  try {
    const lista = antes.map((r) => cambio(r, Number(r.precio_venta) + 5));
    lista.push({
      tipo: 'extra',
      id: grupo.id,
      opcion: '1',
      nombre: 'Doble',
      campo: 'precio_extra',
      antes: 14,
      despues: 16,
    });

    // Uno cambió mientras el dueño revisaba: no entra ninguno.
    const vieja = lista.map((c, i) => (i === 1 ? { ...c, antes: 1 } : c));
    const no = await subir(d, vieja);
    expect(no.error).toBeNull();
    expect(no.data.ok).toBe(false);
    expect(no.data.cambiaron.map((c) => c.id)).toEqual([antes[1].id]);
    expect(await carta(d)).toEqual(antes);

    // Dos toques a la vez con el mismo id: una sola subida.
    const id = crypto.randomUUID();
    const dos = await Promise.all([subir(d, lista, id), subir(d, lista, id)]);
    expect(dos.map((x) => x.data?.ok)).toEqual([true, true]);
    expect(dos.map((x) => x.data.repetida).sort()).toEqual([false, true]);
    const arriba = await carta(d);
    expect(arriba.map((r) => Number(r.precio_venta))).toEqual(
      antes.map((r) => Number(r.precio_venta) + 5),
    );
    const opciones = async () =>
      (
        await d
          .from('modificadores')
          .select('opciones')
          .eq('id', grupo.id)
          .single()
      ).data.opciones;
    expect(await opciones()).toEqual([
      { ...grupo.opciones[0], precio_extra: 16 },
      grupo.opciones[1],
    ]);

    // Una segunda encima: hay que deshacer en orden.
    const id2 = crypto.randomUUID();
    const otra = await subir(
      d,
      [cambio(arriba[2], Number(arriba[2].precio_venta) + 1)],
      id2,
    );
    expect(otra.data?.ok).toBe(true);
    expect((await deshacer(d, id)).error?.code).toBe('22023');
    expect((await deshacer(d, id2)).data.sin_regresar).toEqual([]);

    // Alguien corrigió uno después: ése se queda, y se dice cuál.
    await d.from('recetas').update({ precio_venta: 77 }).eq('id', antes[0].id);
    const fin = await deshacer(d, id);
    expect(fin.data.sin_regresar.map((c) => c.id)).toEqual([antes[0].id]);
    expect((await deshacer(d, id)).data.repetida).toBe(true);
    const queda = await carta(d);
    expect(Number(queda[0].precio_venta)).toBe(77);
    expect(queda.slice(1)).toEqual(antes.slice(1));
    expect(await opciones()).toEqual(grupo.opciones);

    // Un renglón por acción, no uno por platillo. El único CAMBIO_PRECIO es el
    // que se hizo a mano.
    const filas = await auditoria(d, desde);
    expect(filas.map((f) => f.accion)).toEqual([
      'SUBIDA_PRECIOS',
      'SUBIDA_PRECIOS',
      'SUBIDA_PRECIOS_DESHECHA',
      'CAMBIO_PRECIO',
      'SUBIDA_PRECIOS_DESHECHA',
    ]);
    expect(filas[0].detalles).toBe(
      `Subió 10% a ${lista.length} productos. Motivo: Prueba E2E`,
    );
  } finally {
    await d.from('modificadores').delete().eq('id', grupo.id);
    await restaurar(d, antes);
  }
});

test('renovar el token no rejuvenece la contraseña', async () => {
  // La base cuenta cinco minutos desde la hora que trae el token (`amr`). Si
  // renovarlo la moviera, una caja abierta desde la mañana pasaría siempre.
  const d = await dueno();
  const amr = async (c) => {
    const { data } = await c.auth.getSession();
    const [, cuerpo] = data.session.access_token.split('.');
    return JSON.parse(atob(cuerpo.replace(/-/g, '+').replace(/_/g, '/'))).amr;
  };
  const original = (await amr(d)).find((a) => a.method === 'password');
  expect(original).toBeTruthy();
  await new Promise((ok) => setTimeout(ok, 2_100));
  expect((await d.auth.refreshSession()).error).toBeNull();
  const renovado = (await amr(d)).find((a) => a.method === 'password');
  expect(renovado.timestamp).toBe(original.timestamp);
});

test('del botón a la mesa abierta: lo pedido conserva su precio', async ({
  browser,
}) => {
  const d = await dueno();
  const antes = await carta(d);
  const agua = antes.find((r) => r.codigo_pos === 'B-04');
  const viejo = Number(agua.precio_venta);
  const nuevo = viejo + 4;
  const caja = await abrirCajaDelDueno(browser);
  // El segundo mesero: el 12 deja frenado el PIN del primero.
  const ctx = await browser.newContext();
  await fingirTelefonoEmparejado(ctx);
  const mes = { ctx, page: await ctx.newPage() };
  try {
    await loginEmpleado(mes.page, PIN.meseroDos);
    // Una mesa abierta, con un agua al precio de hoy.
    await abrirMesa(mes.page, 'Mesa 4');
    const inicial = await totalDelCarrito(mes.page).catch(() => 0);
    await agregar(mes.page, agua.nombre);
    await expect
      .poll(() => totalDelCarrito(mes.page))
      .toBeCloseTo(inicial + viejo, 2);

    // El dueño sube $4 desde su pantalla.
    const { page } = caja;
    await page.goto('/recetas');
    await page.getByRole('button', { name: 'Subir precios' }).click();
    await page.getByRole('tab', { name: '$' }).click();
    await page.getByLabel('¿Cuánto suben?').fill('4');
    await page.getByRole('button', { name: /^Subir \d+ precios$/ }).click();
    await page.getByRole('button', { name: 'Subieron los insumos' }).click();
    // Primero mal: no se sube nada y se puede corregir ahí mismo.
    await page.getByLabel('Tu contraseña').fill('no-es-esta');
    const aplicar = page.getByRole('button', {
      name: 'Subir precios',
      exact: true,
    });
    await aplicar.click();
    await expect(page.getByText('La contraseña no es correcta.')).toBeVisible();
    expect(await carta(d)).toEqual(antes);
    await page.getByLabel('Tu contraseña').fill(DUENO.password);
    await aplicar.click();
    await expect(page.getByText(/^Última subida:/)).toBeVisible();
    await expect(page.getByText(/\$4 a \d+ productos/)).toBeVisible();

    // El teléfono del mesero se entera solo, sin recargar.
    await expect(
      mes.page.getByRole('button', {
        name: new RegExp(`^${agua.nombre} \\$${nuevo}\\b`),
      }),
    ).toBeVisible({ timeout: 15_000 });
    expect(await totalDelCarrito(mes.page)).toBeCloseTo(inicial + viejo, 2);
    // Lo que se pide ahora entra aparte, al nuevo.
    await agregar(mes.page, agua.nombre);
    await expect
      .poll(() => totalDelCarrito(mes.page))
      .toBeCloseTo(inicial + viejo + nuevo, 2);
    await expect(
      mes.page.getByRole('complementary').last().getByText(agua.nombre),
    ).toHaveCount(2);

    // Y se deshace desde la misma pantalla. La sesión de la caja sigue viva:
    // la de la contraseña era otra.
    await page.getByRole('button', { name: 'Deshacer', exact: true }).click();
    await page
      .getByRole('button', { name: 'Me equivoqué de porcentaje' })
      .click();
    await page.getByLabel('Tu contraseña').fill(DUENO.password);
    await page
      .getByRole('button', { name: 'Deshacer', exact: true })
      .last()
      .click();
    await expect(page.getByText(/^Última subida:/)).toBeHidden();
    expect(await carta(d)).toEqual(antes);
    await page.reload();
    await expect(
      page.getByRole('button', { name: 'Subir precios' }),
    ).toBeVisible({ timeout: 20_000 });
  } finally {
    await restaurar(d, antes);
    await soltar(caja);
    await mes.ctx.close();
  }
});
