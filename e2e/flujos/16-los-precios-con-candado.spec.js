// 16 · Los precios los cambia quien puede, y queda escrito (0.3.14, H56).
//
// Hasta la 0.3.13 la RLS de `recetas` y `modificadores` sólo separaba por
// local: un mesero, con su sesión y la llave pública que va dentro de la app,
// podía bajar un precio, cobrar y regresarlo, sin rastro. La pantalla estaba
// cerrada; la base no.
//
// Casi todo va sin pantalla, como el 12: es lo que haría quien abre la consola
// del teléfono. Cada prueba deja la carta como la encontró.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { PIN, DUENO, abrirCajaDelDueno, soltar } from './ayudantes.js';

const URL_BASE = globalThis.process?.env?.VITE_SUPABASE_URL;
const LLAVE = globalThis.process?.env?.VITE_SUPABASE_KEY;
const CODIGO = globalThis.process?.env?.E2E_CODIGO;

const cliente = () =>
  createClient(URL_BASE, LLAVE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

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

async function dueno() {
  const c = cliente();
  const { error } = await c.auth.signInWithPassword(DUENO);
  expect(error).toBeNull();
  return c;
}

const receta = async (c, id) =>
  (await c.from('recetas').select('*').eq('id', id).maybeSingle()).data;

/** Lo que quedó en Auditoría de esa acción desde `desde` (id mayor). */
const rastro = async (c, desde) =>
  (
    await c
      .from('auditoria')
      .select('id, accion, usuario, detalles, modulo')
      .in('accion', ['CAMBIO_PRECIO', 'RECETA_ARCHIVADA', 'RECETA_BORRADA'])
      .gt('id', desde)
      .order('id')
  ).data;
const ultimo = async (c) => (await rastro(c, 0)).at(-1)?.id ?? 0;

test.setTimeout(60_000);

test('un mesero lee la carta, pero no la cambia ni la borra', async () => {
  const d = await dueno();
  const m = await mesero();
  const { data: leidas } = await m.from('recetas').select('*');
  expect(leidas.length).toBeGreaterThan(0);
  const r = leidas[0];
  const { data: grupo } = await d
    .from('modificadores')
    .insert({
      id: Date.now(),
      nombre: 'Candado E2E',
      restaurante_id: r.restaurante_id,
      opciones: [{ id_opcion: 1, nombre: 'Doble', precio_extra: 12 }],
    })
    .select()
    .single();

  try {
    await m.from('recetas').update({ precio_venta: 1 }).eq('id', r.id);
    await m.from('recetas').upsert({ ...r, precio_venta: 1 });
    await m.from('recetas').delete().eq('id', r.id);
    const { error: alta } = await m.from('recetas').insert({
      id: Date.now() + 1,
      nombre: 'Colada',
      precio_venta: 1,
      restaurante_id: r.restaurante_id,
    });
    expect(alta?.code).toBe('42501');
    await m.from('modificadores').update({ opciones: [] }).eq('id', grupo.id);
    await m.from('modificadores').delete().eq('id', grupo.id);

    const queda = await receta(d, r.id);
    if (Number(queda?.precio_venta) !== Number(r.precio_venta)) {
      // Contra la base de antes sí cambia: se devuelve para el resto del día.
      await d.from('recetas').upsert(r);
    }
    expect(queda).toEqual(r);
    const { data: g } = await m
      .from('modificadores')
      .select('opciones')
      .eq('id', grupo.id)
      .maybeSingle();
    expect(g?.opciones).toEqual(grupo.opciones);
  } finally {
    await d.from('modificadores').delete().eq('id', grupo.id);
  }
});

test('el dueño cambia precios y cada cambio dice de cuánto a cuánto', async () => {
  const d = await dueno();
  const { data: base } = await d
    .from('recetas')
    .select('restaurante_id')
    .limit(1)
    .single();
  const id = Date.now();
  const nueva = {
    id,
    nombre: 'Agua E2E',
    categoria: 'Bebidas',
    precio_venta: 34,
    activo: true,
    insumos: [],
    restaurante_id: base.restaurante_id,
  };
  const desde = await ultimo(d);
  const bien = async (p) => expect((await p).error).toBeNull();
  const de = () => d.from('recetas');

  await bien(de().insert(nueva));
  await bien(de().update({ precio_venta: 38.5 }).eq('id', id));
  await bien(
    de().update({ precio_venta: 40, precio_vespertino: 42 }).eq('id', id),
  );
  // Ni el nombre ni los ingredientes son un cambio de precio.
  await bien(
    de().update({ nombre: 'Agua E2E grande', insumos: [] }).eq('id', id),
  );
  await bien(de().update({ activo: false }).eq('id', id));
  await bien(de().delete().eq('id', id));

  const filas = await rastro(d, desde);
  expect(filas.map((f) => [f.accion, f.detalles])).toEqual([
    ['CAMBIO_PRECIO', 'Agua E2E: de $34 a $38.50.'],
    [
      'CAMBIO_PRECIO',
      'Agua E2E: de $38.50 a $40; en la tarde, de sin precio a $42.',
    ],
    ['RECETA_ARCHIVADA', 'Se archivó Agua E2E grande.'],
    ['RECETA_BORRADA', 'Se borró Agua E2E grande ($40).'],
  ]);
  const { data: yo } = await d
    .from('usuarios')
    .select('nombre')
    .limit(1)
    .single();
  expect(new Set(filas.map((f) => f.usuario))).toEqual(new Set([yo.nombre]));
});

test('el precio de un extra también queda, y un dato raro no estorba', async () => {
  const d = await dueno();
  const { data: base } = await d
    .from('recetas')
    .select('restaurante_id')
    .limit(1)
    .single();
  const id = Date.now();
  const desde = await ultimo(d);
  const op = (precio) => [
    { id_opcion: 1, nombre: 'Carga doble', precio_extra: precio },
    { id_opcion: 2, nombre: 'Sin azúcar', precio_extra: '' },
  ];
  try {
    const alta = await d.from('modificadores').insert({
      id,
      nombre: 'Café E2E',
      restaurante_id: base.restaurante_id,
      opciones: op(12),
    });
    expect(alta.error).toBeNull();
    const cambio = await d
      .from('modificadores')
      .update({
        opciones: [
          ...op(14),
          { id_opcion: 3, nombre: 'Nueva', precio_extra: 5 },
        ],
      })
      .eq('id', id);
    expect(cambio.error).toBeNull();
    const filas = await rastro(d, desde);
    expect(filas.map((f) => f.detalles)).toEqual([
      'Extras de Café E2E: Carga doble de $12 a $14.',
    ]);
  } finally {
    await d.from('modificadores').delete().eq('id', id);
  }
});

test('un extra que se quita y se vuelve a poner con otro precio deja rastro', async () => {
  // Así se cambia un extra en la pantalla: no hay editar, y la opción nace con
  // id nuevo. Comparar sólo por id no veía nada (H62, barrida de la 0.3.14).
  const d = await dueno();
  const { data: base } = await d
    .from('recetas')
    .select('restaurante_id')
    .limit(1)
    .single();
  const id = Date.now();
  try {
    const alta = await d.from('modificadores').insert({
      id,
      nombre: 'Grupo E2E extra',
      tipo: 'multiple',
      activo: true,
      restaurante_id: base.restaurante_id,
      opciones: [
        { id_opcion: 1, nombre: 'Carga doble', precio_extra: 12 },
        { id_opcion: 2, nombre: 'Carga doble', precio_extra: 20 },
        { id_opcion: 3, nombre: 'Se va', precio_extra: 9 },
      ],
    });
    expect(alta.error).toBeNull();
    const desde = await ultimo(d);
    const cambio = await d
      .from('modificadores')
      .update({
        opciones: [
          { id_opcion: 2, nombre: 'Carga doble', precio_extra: 20 },
          { id_opcion: 4, nombre: ' carga doble', precio_extra: 14 },
          { id_opcion: 5, nombre: 'Nueva', precio_extra: 5 },
        ],
      })
      .eq('id', id);
    expect(cambio.error).toBeNull();
    expect((await rastro(d, desde)).map((f) => f.detalles)).toEqual([
      'Extras de Grupo E2E extra: carga doble de $12 a $14.',
    ]);
  } finally {
    await d.from('modificadores').delete().eq('id', id);
  }
});

test('corregir una receta en un aparato atrasado no regresa el precio', async ({
  browser,
}) => {
  const d = await dueno();
  const caja = await abrirCajaDelDueno(browser);
  const { data: r } = await d
    .from('recetas')
    .select('*')
    .eq('codigo_pos', 'P-02')
    .single();
  try {
    const { page } = caja;
    await page.goto('/recetas');
    await page.getByText(r.nombre, { exact: true }).first().dblclick();
    const nombre = page.locator('#formReceta input').first();
    await expect(nombre).toHaveValue(r.nombre);
    // Otro aparato sube el precio mientras éste tiene la receta abierta.
    await d.from('recetas').update({ precio_venta: 61 }).eq('id', r.id);
    await nombre.fill(`${r.nombre} E2E`);
    await page.getByRole('button', { name: /Guardar|Actualizar/i }).click();

    await expect
      .poll(async () => (await receta(d, r.id)).nombre, { timeout: 15_000 })
      .toBe(`${r.nombre} E2E`);
    expect(Number((await receta(d, r.id)).precio_venta)).toBe(61);
  } finally {
    await d
      .from('recetas')
      .update({ nombre: r.nombre, precio_venta: r.precio_venta })
      .eq('id', r.id);
    await soltar(caja);
  }
});
