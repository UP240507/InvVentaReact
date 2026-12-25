// 12 · La base por rol: lo que un teléfono puede hacer con la llave pública.
//
// Decidido el 05-dic (S1 a S6) para la 0.3.9. Hasta la 0.3.8 la RLS sólo
// separaba por local: un mesero, con su sesión y la llave pública que va
// dentro de la app, podía subirse de rol, darle `gestion` a su rol, leer la
// nómina y borrar ventas. Y la contraseña de Auth de cada operativo era
// `pin.<PIN>.<id>`: se podía probar PIN directo contra Auth.
//
// Aquí no hay pantallas: es lo que haría quien abre la consola del teléfono.
// Cada caso se corrió primero contra la base sin la migración A y falló
// (control negativo), y pasa con ella.
//
// Va al final del día: no cambia nada que necesite otro flujo. Lo que toca
// (el teléfono del mesero, el PIN operativo del gerente) lo deja como estaba.
import { test, expect } from '@playwright/test';
import { Buffer } from 'node:buffer';
import { createHmac } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { PIN, DUENO } from './ayudantes.js';

// `globalThis.process`: el ESLint del repo no declara los globales de node
// (igual que en `ayudantes.js`).
const URL_BASE = globalThis.process?.env?.VITE_SUPABASE_URL;
const LLAVE = globalThis.process?.env?.VITE_SUPABASE_KEY;
const CODIGO = globalThis.process?.env?.E2E_CODIGO;

// El PIN operativo que el dueño le pone al gerente para tener su sesión: un
// gerente es elevado y no entra por PIN de acceso.
const PIN_OPERATIVO_GERENTE = '868686';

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

test.setTimeout(60_000);

test('la contraseña ya no sale del PIN', async () => {
  const { empleado } = await entrarConPin(PIN.mesero);
  const c = cliente();
  const { data, error } = await c.auth.signInWithPassword({
    email: `emp.${empleado.id}@staff.invventa.app`,
    password: `pin.${PIN.mesero}.${empleado.id}`,
  });
  expect(data.session).toBeNull();
  expect(error).toBeTruthy();
});

test('un mesero no puede subirse de rol ni tocar los permisos', async () => {
  const { c, empleado } = await entrarConPin(PIN.mesero);

  await c.from('staff').update({ rol: 'Gerente' }).eq('id', empleado.id);
  const { data: yo } = await c
    .from('staff')
    .select('rol')
    .eq('id', empleado.id)
    .single();
  if (yo.rol !== 'Mesero') {
    // Contra la base de antes sí se subía: se le devuelve el rol para que el
    // resto de las pruebas no herede un «gerente» que no puede entrar por PIN.
    const dueno = await entrarComoDueno();
    await dueno.from('staff').update({ rol: 'Mesero' }).eq('id', empleado.id);
  }
  expect(yo.rol).toBe('Mesero');

  const { data: fila } = await c
    .from('roles_permisos')
    .select('id, capacidades')
    .eq('rol', 'Mesero')
    .single();
  const { error } = await c
    .from('roles_permisos')
    .upsert({ ...fila, capacidades: { ...fila.capacidades, gestion: true } });
  expect(error).toBeTruthy();
  const { data: despues } = await c
    .from('roles_permisos')
    .select('capacidades')
    .eq('id', fila.id)
    .single();
  expect(despues.capacidades.gestion).not.toBe(true);
});

test('un mesero no lee nómina, auditoría ni los PIN de nadie', async () => {
  const { c } = await entrarConPin(PIN.mesero);
  for (const tabla of ['nominas', 'auditoria', 'pines', 'pin_llaves']) {
    const { data } = await c.from(tabla).select('*').limit(5);
    expect(data ?? [], tabla).toEqual([]);
  }
  // Sólo su propia fila de `usuarios` (no tiene): la del dueño no la ve.
  const { data: usuarios } = await c.from('usuarios').select('id');
  expect(usuarios ?? []).toEqual([]);
});

test('una venta no se borra ni cambia su total; la reimpresión sí cuenta', async () => {
  const dueno = await entrarComoDueno();
  const { data: ventas } = await dueno
    .from('ventas')
    .select('id, total, copias_impresas')
    .limit(1);
  test.skip(!ventas?.length, 'No hay ventas: corre el día completo.');
  const v = ventas[0];

  const { c } = await entrarConPin(PIN.mesero);
  await c.from('ventas').delete().eq('id', v.id);
  await c
    .from('ventas')
    .update({ total: Number(v.total) + 1000, copias_impresas: (v.copias_impresas ?? 0) + 1 })
    .eq('id', v.id);

  const { data: despues } = await dueno
    .from('ventas')
    .select('id, total, copias_impresas')
    .eq('id', v.id)
    .single();
  expect(despues).toBeTruthy();
  expect(Number(despues.total)).toBe(Number(v.total));
  expect(despues.copias_impresas).toBe((v.copias_impresas ?? 0) + 1);

  // Se devuelve el contador como estaba.
  await dueno.from('ventas').update({ copias_impresas: v.copias_impresas }).eq('id', v.id);
});

test('un mesero cambia su teléfono, pero no la configuración', async () => {
  const { c, empleado } = await entrarConPin(PIN.mesero);
  const { error } = await c.rpc('mi_telefono', { p_telefono: '5550001111' });
  expect(error).toBeNull();
  const { data: yo } = await c
    .from('staff')
    .select('telefono')
    .eq('id', empleado.id)
    .single();
  expect(yo.telefono).toBe('5550001111');

  const { data: conf } = await c.from('configuracion').select('id, horas_jornada').single();
  await c
    .from('configuracion')
    .update({ horas_jornada: Number(conf.horas_jornada ?? 0) + 3 })
    .eq('id', conf.id);
  const { data: conf2 } = await c.from('configuracion').select('horas_jornada').single();
  expect(Number(conf2.horas_jornada ?? 0)).toBe(Number(conf.horas_jornada ?? 0));
});

test('verificar un PIN dice quién es, y se frena a los cinco fallos', async () => {
  const { c } = await entrarConPin(PIN.mesero);
  const { data: ok, error } = await c.rpc('verificar_pin', { p_pin: PIN.cajero });
  expect(error).toBeNull();
  expect(ok?.[0]?.tabla).toBe('staff');

  for (let i = 0; i < 5; i++) {
    const { data } = await c.rpc('verificar_pin', { p_pin: '000001' });
    expect(data ?? []).toEqual([]);
  }
  const { error: frenado } = await c.rpc('verificar_pin', { p_pin: PIN.cajero });
  expect(frenado?.code).toBe('P0429');

  // Un mesero no le cambia el PIN a nadie más.
  const { error: ajeno } = await c.rpc('poner_pin', {
    p_tabla: 'staff',
    p_id: ok[0].id,
    p_tipo: 'acceso',
    p_pin: '123123',
  });
  expect(ajeno?.code).toBe('42501');
});

test('el dueño ve quién tiene PIN, no los hashes; pone PIN y la base no deja repetirlos', async () => {
  const dueno = await entrarComoDueno();
  // Desde C2 (17-dic) ni el dueño lee el hash ni la llave HMAC: con los dos se
  // pueden probar PINs sin pasar por ningún freno. Ve quién tiene PIN.
  const { data: pines, error: errPines } = await dueno
    .from('pines')
    .select('tipo, staff_id, usuario_id');
  expect(errPines).toBeNull();
  expect(pines.length).toBeGreaterThan(0);
  const { error: errHash } = await dueno.from('pines').select('hash');
  expect(errHash?.code).toBe('42501');
  const { error: errLlave } = await dueno.from('pin_llaves').select('llave');
  expect(errLlave?.code).toBe('42501');

  const { data: gerente } = await dueno
    .from('staff')
    .select('id')
    .eq('rol', 'Gerente')
    .single();
  const repetido = await dueno.rpc('poner_pin', {
    p_tabla: 'staff',
    p_id: gerente.id,
    p_tipo: 'operativo',
    p_pin: PIN.cajero,
  });
  expect(repetido.error?.code).toBe('23505');

  const { error } = await dueno.rpc('poner_pin', {
    p_tabla: 'staff',
    p_id: gerente.id,
    p_tipo: 'operativo',
    p_pin: PIN_OPERATIVO_GERENTE,
  });
  expect(error).toBeNull();
});

// El claim `session_id` del token: es lo que la base mira como "este aparato".
function sesionDe(token) {
  const cuerpo = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(Buffer.from(cuerpo, 'base64').toString('utf8')).session_id;
}

test('la plantilla de PIN sólo va a la caja registrada del dueño (H58)', async () => {
  // C2 cerró el hash y la llave para todos, también para la caja que los
  // mandaba al hub. `plantilla_de_pines_para_caja` se la devuelve sólo a la
  // cuenta del dueño en una sesión registrada como caja.
  const dueno = await entrarComoDueno();
  const sinCaja = await dueno.rpc('plantilla_de_pines_para_caja');
  expect(sinCaja.error?.code).toBe('42501');

  const { data: s } = await dueno.auth.getSession();
  const { error: errCaja } = await dueno.from('cajas').upsert({
    session_id: sesionDe(s.session.access_token),
    restaurante_id: (await dueno.rpc('get_restaurante_id')).data,
    nombre: 'Caja del flujo 12',
  });
  expect(errCaja).toBeNull();

  const { data: plantilla, error } = await dueno.rpc('plantilla_de_pines_para_caja');
  expect(error).toBeNull();
  expect(plantilla.llave).toMatch(/^\\x[0-9a-f]{64}$/);
  // La cadena entera: con esa llave, el PIN del cajero da un hash de la lista,
  // como lo calcula el hub (HMAC-SHA256 en hexadecimal).
  const llave = Buffer.from(plantilla.llave.slice(2), 'hex');
  const hash = createHmac('sha256', llave).update(PIN.cajero).digest('hex');
  const delCajero = plantilla.pines.find((p) => p.hash === hash);
  expect(delCajero).toMatchObject({ tabla: 'staff', tipo: 'acceso' });

  // Un empleado por PIN, ni el gerente con su PIN operativo: son `staff`, no
  // la cuenta del dueño. (La sesión operativa del dueño la prueba la base:
  // el login-pin del repo todavía no la apunta en `sesiones_operativas`.)
  const { c: cajero } = await entrarConPin(PIN.cajero);
  const deCajero = await cajero.rpc('plantilla_de_pines_para_caja');
  expect(deCajero.error?.code).toBe('42501');
  const { c: gerente } = await entrarConPin(PIN_OPERATIVO_GERENTE);
  const deGerente = await gerente.rpc('plantilla_de_pines_para_caja');
  expect(deGerente.error?.code).toBe('42501');
  await cajero.auth.signOut();
  await gerente.auth.signOut();
  // Esta caja de prueba no debe seguir viva: el flujo 13 cuenta las cajas que
  // quedan dentro al cerrar el turno.
  await dueno.auth.signOut();
});

test('el gerente con su PIN operativo opera como mesero (C1)', async () => {
  // Desde C1 (17-dic, en el repo con la login-pin v16) una sesión abierta con
  // PIN operativo queda en `sesiones_operativas` y la base le da permisos de
  // Mesero, aunque la cuenta sea de un Gerente o del dueño. Hasta la 0.3.14
  // este caso decía lo contrario: el gerente por PIN leía la nómina y editaba
  // staff.
  const { c, empleado } = await entrarConPin(PIN_OPERATIVO_GERENTE);
  expect(empleado.rol).toBe('Gerente');

  const { data: nominas } = await c.from('nominas').select('id').limit(1);
  expect(nominas ?? []).toEqual([]);

  const { data: mesero } = await c
    .from('staff')
    .select('id, telefono')
    .eq('rol', 'Mesero')
    .limit(1)
    .single();
  const { data: cambiado } = await c
    .from('staff')
    .update({ telefono: null })
    .eq('id', mesero.id)
    .select('id');
  expect(cambiado ?? []).toHaveLength(0);

  const { data: fila } = await c
    .from('roles_permisos')
    .select('id, capacidades')
    .eq('rol', 'Mesero')
    .single();
  const { error } = await c
    .from('roles_permisos')
    .upsert({ ...fila, capacidades: { ...fila.capacidades, cobra: true } });
  expect(error).toBeTruthy();

  // Se le quita el PIN operativo: el día sigue como estaba.
  const dueno = await entrarComoDueno();
  const { error: errQuitar } = await dueno.rpc('poner_pin', {
    p_tabla: 'staff',
    p_id: empleado.id,
    p_tipo: 'operativo',
    p_pin: '',
  });
  expect(errQuitar).toBeNull();
});
