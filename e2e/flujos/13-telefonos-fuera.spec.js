// 13 · Al cerrar el turno, los teléfonos quedan fuera (H32, 0.3.10).
//
// Decidido por Chris el 28-nov y el 06-dic (D1 a D5): al cerrar el turno la
// base corta la sesión de todas las cuentas de staff del local, menos la del
// dueño y las registradas como caja; «Revocar» en La Antena corta la sesión
// de ese teléfono. Y como borrar una sesión no invalida el token que ya se
// emitió, la RLS pregunta si la sesión sigue viva: el corte es inmediato.
//
// Aquí no hay pantallas: es la base. Cada caso falla contra la base sin la
// migración `telefonos_fuera` (control negativo) y pasa con ella.
//
// Va después del 12 y al final del día: cierra turnos y corta sesiones, y lo
// que corta ya no lo usa ningún otro flujo.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { PIN, DUENO } from './ayudantes.js';

const URL_BASE = globalThis.process?.env?.VITE_SUPABASE_URL;
const LLAVE = globalThis.process?.env?.VITE_SUPABASE_KEY;
const CODIGO = globalThis.process?.env?.E2E_CODIGO;

// El gerente hace de caja: tiene `gestion` y es staff, así que sin el registro
// caería como cualquiera. Entra con su PIN operativo (un elevado no entra con
// el de acceso); el PIN se lo pone aquí el dueño.
const PIN_OPERATIVO_GERENTE = '838383';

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
  return { c, sesion: sesionDe(cuerpo.session.access_token) };
}

async function entrarComoDueno() {
  const c = cliente();
  const { data, error } = await c.auth.signInWithPassword(DUENO);
  expect(error).toBeNull();
  return { c, sesion: sesionDe(data.session.access_token) };
}

function sesionDe(token) {
  const cuerpo = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(cuerpo)).session_id;
}

async function viva(c) {
  const { data, error } = await c.rpc('sesion_viva');
  // Contra la base de antes la función no existe: eso también es «no».
  if (error) return null;
  return data;
}

async function restauranteDe(dueno) {
  const { data } = await dueno
    .from('usuarios')
    .select('restaurante_id')
    .single();
  return data.restaurante_id;
}

// Un turno propio para cerrarlo: el corte no depende de cuál turno sea.
async function cerrarUnTurno(dueno, rid, { yaCerrado = false } = {}) {
  const id = crypto.randomUUID();
  const fila = {
    id,
    usuario: 'E2E telefonos fuera',
    fondo_inicial: 0,
    estado: yaCerrado ? 'cerrado' : 'abierto',
    fecha_cierre: yaCerrado ? new Date().toISOString() : null,
    restaurante_id: rid,
  };
  const { error } = await dueno.from('turnos').insert(fila);
  expect(error).toBeNull();
  if (!yaCerrado) {
    const { error: e2 } = await dueno
      .from('turnos')
      .update({ estado: 'cerrado', fecha_cierre: new Date().toISOString() })
      .eq('id', id);
    expect(e2).toBeNull();
  }
  return id;
}

test.setTimeout(90_000);

test('cerrar el turno saca a los teléfonos; el dueño y la caja siguen', async () => {
  const dueno = await entrarComoDueno();
  const rid = await restauranteDe(dueno.c);

  const { data: gerente } = await dueno.c
    .from('staff')
    .select('id')
    .eq('rol', 'Gerente')
    .single();
  const { error: errPin } = await dueno.c.rpc('poner_pin', {
    p_tabla: 'staff',
    p_id: gerente.id,
    p_tipo: 'operativo',
    p_pin: PIN_OPERATIVO_GERENTE,
  });
  expect(errPin).toBeNull();

  // La caja: una sesión de la cuenta del dueño registrada como caja, como en
  // AZUL. Hasta la 0.3.14 la registraba el gerente con su PIN operativo; desde
  // C1 esa sesión opera como mesero y la base ya no le deja registrar cajas.
  // El segundo teléfono del gerente sigue siendo un teléfono más.
  const caja = await entrarComoDueno();
  const { error: errCaja } = await caja.c
    .from('cajas')
    .upsert({
      session_id: caja.sesion,
      restaurante_id: rid,
      nombre: 'Caja E2E',
    });
  expect(errCaja).toBeNull();
  const telefonoGerente = await entrarConPin(PIN_OPERATIVO_GERENTE);

  const mesero = await entrarConPin(PIN.mesero);
  const { data: mesasAntes } = await mesero.c
    .from('mesas')
    .select('id')
    .limit(1);
  expect(mesasAntes?.length).toBe(1);

  await cerrarUnTurno(dueno.c, rid);

  // El mesero: sesión muerta, la RLS ya no le enseña nada y no puede
  // renovar el token.
  expect(await viva(mesero.c)).toBe(false);
  const { data: mesasDespues } = await mesero.c
    .from('mesas')
    .select('id')
    .limit(1);
  expect(mesasDespues ?? []).toEqual([]);
  const { error: errRefresco } = await mesero.c.auth.refreshSession();
  expect(errRefresco).toBeTruthy();

  // El segundo teléfono del gerente también cae; su caja no.
  expect(await viva(telefonoGerente.c)).toBe(false);
  expect(await viva(caja.c)).toBe(true);
  expect(await viva(dueno.c)).toBe(true);

  const { data: rastro } = await dueno.c
    .from('auditoria')
    .select('accion, detalles')
    .eq('accion', 'CIERRE_SESIONES')
    .order('fecha', { ascending: false })
    .limit(1);
  expect(rastro?.[0]?.detalles).toMatch(/Siguen dentro: 1 cajas/);

  // Al día siguiente basta el PIN.
  const otraVez = await entrarConPin(PIN.mesero);
  expect(await viva(otraVez.c)).toBe(true);
});

test('quien cierra el turno no cae: sube su auditoría y sale él', async () => {
  // Lo encontró la E2E 06 el 06-dic: el cajero cerraba desde su aparato, la
  // base le borraba la sesión en ese instante y el arqueo y la auditoría del
  // corte, que van detrás del cierre en su cola, morían por RLS.
  const dueno = await entrarComoDueno();
  const rid = await restauranteDe(dueno.c);
  const cajero = await entrarConPin(PIN.cajero);
  const mesero = await entrarConPin(PIN.mesero);

  await cerrarUnTurno(cajero.c, rid);

  expect(await viva(cajero.c)).toBe(true);
  expect(await viva(mesero.c)).toBe(false);
  const { error } = await cajero.c.from('auditoria').insert({
    usuario: 'E2E cajero',
    accion: 'CIERRE_TURNO',
    modulo: 'CAJA',
    nivel: 'info',
    detalles: 'Detrás del cierre',
    restaurante_id: rid,
  });
  expect(error).toBeNull();
});

test('un turno que llega ya cerrado también corta, y cerrarlo otra vez no', async () => {
  const dueno = await entrarComoDueno();
  const rid = await restauranteDe(dueno.c);

  const mesero = await entrarConPin(PIN.mesero);
  const id = await cerrarUnTurno(dueno.c, rid, { yaCerrado: true });
  expect(await viva(mesero.c)).toBe(false);

  // Volver a subir el mismo turno cerrado (la cola reintenta) no corta.
  const otro = await entrarConPin(PIN.mesero);
  const { error } = await dueno.c
    .from('turnos')
    .update({ estado: 'cerrado', ventas_totales: 0 })
    .eq('id', id);
  expect(error).toBeNull();
  expect(await viva(otro.c)).toBe(true);
});

test('revocar cierra sólo la sesión de ese teléfono', async () => {
  const dueno = await entrarComoDueno();
  const rid = await restauranteDe(dueno.c);

  const perdido = await entrarConPin(PIN.mesero);
  const suyo = await entrarConPin(PIN.mesero);

  const { data: fila, error } = await dueno.c
    .from('revocaciones')
    .insert({
      restaurante_id: rid,
      session_id: perdido.sesion,
      dispositivo: 'Teléfono E2E',
      revocado_por: 'Dueño',
    })
    .select('cerradas')
    .single();
  expect(error).toBeNull();
  expect(fila.cerradas).toBe(1);
  expect(await viva(perdido.c)).toBe(false);
  expect(await viva(suyo.c)).toBe(true);

  // Un id de sesión que no es de nadie del local no cierra nada.
  const { data: nada } = await dueno.c
    .from('revocaciones')
    .insert({ restaurante_id: rid, session_id: crypto.randomUUID() })
    .select('cerradas')
    .single();
  expect(nada.cerradas).toBe(0);
});

test('un mesero no se declara caja ni revoca a nadie', async () => {
  const dueno = await entrarComoDueno();
  const rid = await restauranteDe(dueno.c);
  const mesero = await entrarConPin(PIN.mesero);
  const otro = await entrarConPin(PIN.meseroDos);

  const { error: errCaja } = await mesero.c
    .from('cajas')
    .insert({ session_id: mesero.sesion, restaurante_id: rid });
  expect(errCaja).toBeTruthy();

  const { error: errRevoca } = await mesero.c
    .from('revocaciones')
    .insert({ restaurante_id: rid, session_id: otro.sesion });
  expect(errRevoca).toBeTruthy();
  expect(await viva(otro.c)).toBe(true);
});
