// 14 · La hora de la base (H52, 0.3.12).
//
// En la barrida de la 0.3.10 Chris adelantó un día la fecha de su teléfono y
// el checador le dejó marcar mañana. Decidido el 07-dic, diseño del 08-dic:
// la app fecha con la hora de la base, la base sella cuándo llegó cada fila y
// marca lo imposible, y una marca del reloj sólo la cambia quien lleva la
// nómina, con motivo, por `ajustar_asistencia`.
//
// Como el 12, casi todo es lo que haría quien abre la consola del teléfono.
// Cada caso se corrió primero contra la base sin la migración
// `hora_de_la_base` y falló (control negativo).
//
// Va al final del día: deja marcas del reloj que ya no se pueden borrar, y al
// terminar las deja revisadas para que no salgan "por revisar" en otro lado.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { PIN, DUENO } from './ayudantes.js';

const URL_BASE = globalThis.process?.env?.VITE_SUPABASE_URL;
const LLAVE = globalThis.process?.env?.VITE_SUPABASE_KEY;
const CODIGO = globalThis.process?.env?.E2E_CODIGO;
const UN_DIA = 24 * 3600 * 1000;

const cliente = () =>
  createClient(URL_BASE, LLAVE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

async function entrarConPin(pin) {
  const r = await fetch(`${URL_BASE}/functions/v1/login-pin`, {
    method: 'POST',
    headers: {
      apikey: LLAVE,
      Authorization: `Bearer ${LLAVE}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ codigo: CODIGO, pin }),
  });
  const cuerpo = await r.json();
  expect(cuerpo.session, JSON.stringify(cuerpo)).toBeTruthy();
  const c = cliente();
  await c.auth.setSession(cuerpo.session);
  return { c, empleado: cuerpo.empleado };
}

async function entrarComoDueno() {
  const c = cliente();
  const { error } = await c.auth.signInWithPassword(DUENO);
  expect(error).toBeNull();
  return c;
}

// Un id de la serie del reloj que no choque con los de la app.
const idDePrueba = () => 9_000_000_000_000 + Math.floor(Math.random() * 1e9);

async function marcar(c, empleado, fecha, extra = {}) {
  const { data: yo } = await c
    .from('staff')
    .select('restaurante_id, nombre')
    .eq('id', empleado.id)
    .single();
  const fila = {
    id: idDePrueba(),
    empleado_id: String(empleado.id),
    empleado_nombre: yo.nombre,
    tipo: 'entrada',
    fecha_hora: new Date(fecha).toISOString(),
    restaurante_id: yo.restaurante_id,
    ...extra,
  };
  const { error } = await c.from('asistencias').insert(fila);
  expect(error, JSON.stringify(error)).toBeNull();
  return fila;
}

test.setTimeout(60_000);

test('la hora de la base se puede preguntar sin sesión', async () => {
  const { data, error } = await cliente().rpc('hora_de_la_base');
  expect(error).toBeNull();
  expect(Math.abs(new Date(data).getTime() - Date.now())).toBeLessThan(60_000);
});

test('una marca con la fecha de mañana llega marcada como dudosa, con su rastro', async () => {
  const { c, empleado } = await entrarConPin(PIN.mesero);
  const fila = await marcar(c, empleado, Date.now() + UN_DIA);

  const dueno = await entrarComoDueno();
  const { data: guardada } = await dueno
    .from('asistencias')
    .select('hora_estado, recibido_en')
    .eq('id', fila.id)
    .single();
  expect(guardada.hora_estado).toBe('dudosa');
  expect(
    Math.abs(new Date(guardada.recibido_en).getTime() - Date.now()),
  ).toBeLessThan(60_000);

  const { data: rastro } = await dueno
    .from('auditoria')
    .select('accion, detalles')
    .eq('accion', 'HORA_IMPOSIBLE')
    .like('detalles', `%id ${fila.id}%`);
  expect(rastro).toHaveLength(1);
});

test('la app no puede quitarle la marca ni inventar cuándo llegó', async () => {
  const { c, empleado } = await entrarConPin(PIN.mesero);
  const fila = await marcar(c, empleado, Date.now() - 3600_000, {
    hora_estado: 'ajustada',
    recibido_en: '2000-01-01T00:00:00Z',
  });
  const dueno = await entrarComoDueno();
  const { data: guardada } = await dueno
    .from('asistencias')
    .select('hora_estado, recibido_en')
    .eq('id', fila.id)
    .single();
  // Una hora en el pasado es normal (lo que sube tarde de la cola).
  expect(guardada.hora_estado).toBe('ok');
  expect(guardada.recibido_en.startsWith('2000')).toBe(false);
});

test('un mesero no cambia ni borra marcas, ni las ajusta', async () => {
  const { c, empleado } = await entrarConPin(PIN.mesero);
  const fila = await marcar(c, empleado, Date.now() - 2 * 3600_000);

  await c
    .from('asistencias')
    .update({ fecha_hora: new Date(Date.now() - 9 * 3600_000).toISOString() })
    .eq('id', fila.id);
  await c.from('asistencias').delete().eq('id', fila.id);
  const { error } = await c.rpc('ajustar_asistencia', {
    p_id: fila.id,
    p_fecha_hora: null,
    p_motivo: 'quiero salir antes',
  });
  expect(error?.code).toBe('42501');

  const dueno = await entrarComoDueno();
  const { data: sigue } = await dueno
    .from('asistencias')
    .select('fecha_hora, hora_estado')
    .eq('id', fila.id)
    .single();
  expect(new Date(sigue.fecha_hora).toISOString()).toBe(fila.fecha_hora);
  expect(sigue.hora_estado).toBe('ok');
});

test('el dueño ajusta con motivo y queda la hora de antes y la nueva', async () => {
  const { c, empleado } = await entrarConPin(PIN.mesero);
  const fila = await marcar(c, empleado, Date.now() + UN_DIA);
  const dueno = await entrarComoDueno();

  const sinMotivo = await dueno.rpc('ajustar_asistencia', {
    p_id: fila.id,
    p_fecha_hora: null,
    p_motivo: 'ok',
  });
  expect(sinMotivo.error).toBeTruthy();

  const buena = new Date(Date.now() - 5 * 60_000).toISOString();
  const { data, error } = await dueno.rpc('ajustar_asistencia', {
    p_id: fila.id,
    p_fecha_hora: buena,
    p_motivo: 'El teléfono tenía la fecha de mañana',
  });
  expect(error).toBeNull();
  const ajustada = Array.isArray(data) ? data[0] : data;
  expect(ajustada.hora_estado).toBe('ajustada');
  expect(new Date(ajustada.fecha_hora).toISOString()).toBe(buena);

  const { data: rastro } = await dueno
    .from('auditoria')
    .select('detalles')
    .eq('accion', 'AJUSTE_HORA_ASISTENCIA')
    .like('detalles', `Marca ${fila.id} %`);
  expect(rastro).toHaveLength(1);
  expect(rastro[0].detalles).toContain('la hora cambio de');
  expect(rastro[0].detalles).toContain('El teléfono tenía la fecha de mañana');
});

test('un teléfono con la fecha de mañana ve el aviso y no cambia la hora del local', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(Date.now() + UN_DIA) });
  await page.goto('/loginempleados');
  await expect(
    page.getByText(
      'La hora de este teléfono no coincide; se usa la de la base.',
    ),
  ).toBeVisible({ timeout: 15_000 });
});

test.afterAll(async () => {
  // Lo que este flujo dejó "por revisar" se deja revisado.
  const dueno = await entrarComoDueno();
  const { data } = await dueno
    .from('asistencias')
    .select('id')
    .in('hora_estado', ['dudosa', 'sin_verificar']);
  for (const { id } of data || []) {
    await dueno.rpc('ajustar_asistencia', {
      p_id: id,
      p_fecha_hora: null,
      p_motivo: 'Limpieza del flujo E2E 14',
    });
  }
});
