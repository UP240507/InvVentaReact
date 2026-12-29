// 21 · El turno que nadie cerró se cierra solo (H8, 0.3.19).
//
// La caja es la única que lo hace, así que aquí se finge que la página corre en
// la app instalada. La espera real es de media hora: en vez de mover los datos
// se le adelanta la hora de la base a esa página, que es de donde la app saca
// la suya (0.3.12). La base sigue en su hora, y todo lo demás es de verdad: la
// lectura, el disparador que saca a los teléfonos y la cola.
//
// Cada caso falla contra la 0.3.18: nada se cierra solo, no hay franja y el
// aparato atrasado reabre el turno.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import {
  PIN,
  DUENO,
  abrirCajaDelDueno,
  abrirComo,
  contarEfectivo,
  soltar,
} from './ayudantes.js';

const MIN = 60_000;
const DIA = 24 * 60 * MIN;
const MESA = 'Mesa 1';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

let d;
let rid;
let horarioAntes;
const mios = [];

const turno = async (id) =>
  (await d.from('turnos').select('*').eq('id', id).single()).data;
const auditoria = async (accion, id) =>
  (
    await d
      .from('auditoria')
      .select('detalles')
      .eq('accion', accion)
      .ilike('detalles', `%${id}%`)
  ).data;

// El día de la semana del local dentro de `n` días.
const diaSemana = (n) =>
  ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Mexico_City',
      weekday: 'short',
    }).format(Date.now() + n * DIA),
  );

const ponerHorario = async (horario) => {
  const { error } = await d
    .from('configuracion')
    .update({ horario })
    .eq('restaurante_id', rid);
  expect(error).toBeNull();
};

/** Un turno abierto y ningún otro. */
async function abrirTurno() {
  await d
    .from('turnos')
    .update({ estado: 'cerrado', fecha_cierre: new Date().toISOString() })
    .eq('estado', 'abierto');
  const id = crypto.randomUUID();
  const { error } = await d.from('turnos').insert({
    id,
    usuario: 'E2E',
    fondo_inicial: 500,
    estado: 'abierto',
    fecha_apertura: new Date().toISOString(),
    restaurante_id: rid,
  });
  expect(error).toBeNull();
  mios.push(id);
  return id;
}

async function soltarMesas() {
  const { data } = await d.from('mesas').select('*').neq('estado', 'libre');
  for (const m of data) {
    const { error } = await d
      .from('mesas')
      .update({
        estado: 'libre',
        orden_actual: null,
        mesa_principal_id: null,
        comensales_reales: 0,
        cuenta_soltada: m.orden_actual?.cuenta_id ?? null,
      })
      .eq('id', m.id);
    expect(error).toBeNull();
  }
}

/** La caja instalada, con la hora de la base adelantada `minutos`. */
async function cajaInstalada(browser) {
  const ap = await abrirCajaDelDueno(browser);
  ap.adelanto = 0;
  await ap.ctx.route('**/rpc/hora_de_la_base', (r) =>
    r.fulfill({
      status: 200,
      json: new Date(Date.now() + ap.adelanto * MIN).toISOString(),
    }),
  );
  await ap.ctx.addInitScript(() => {
    window.__TAURI_INTERNALS__ = { invoke: async () => null };
  });
  ap.alMinuto = async (n, ruta = '/mesas') => {
    ap.adelanto = n;
    await ap.page.goto(ruta);
  };
  return ap;
}

const franja = (page, texto) =>
  page.getByRole('alert').filter({ hasText: texto });

test.beforeAll(async () => {
  d = createClient(
    globalThis.process.env.VITE_SUPABASE_URL,
    globalThis.process.env.VITE_SUPABASE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  expect((await d.auth.signInWithPassword(DUENO)).error).toBeNull();
  const { data: conf } = await d.from('configuracion').select('*').single();
  rid = conf.restaurante_id;
  horarioAntes = conf.horario ?? null;
  await soltarMesas();
});

test.afterAll(async () => {
  await soltarMesas();
  await d
    .from('configuracion')
    .update({ horario: horarioAntes })
    .eq('restaurante_id', rid);
  // Estos turnos llevan horas adelantadas: el flujo siguiente no los espera.
  await d.from('turnos').delete().in('id', mios);
  await d
    .from('turnos')
    .update({ estado: 'cerrado', fecha_cierre: new Date().toISOString() })
    .eq('estado', 'abierto');
});

test('avisa, se pospone con PIN, se cierra solo y saca al teléfono', async ({
  browser,
}) => {
  // Hoy es descanso: le toca media hora después del último movimiento.
  await ponerHorario({ [diaSemana(2)]: [{ abre: '09:00', sale: '15:00' }] });
  const id = await abrirTurno();
  const caja = await cajaInstalada(browser);
  const mesero = await abrirComo(browser, 'mesero');
  try {
    // En la pantalla del PIN nadie está identificado, aunque la sesión de la
    // caja sea la del dueño.
    await caja.alMinuto(22, '/checador');
    const { page } = caja;
    await expect(franja(page, 'El turno se cierra solo en')).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole('button', { name: 'Posponer 30 minutos' }).click();
    const pin = page.getByLabel('PIN de quien autoriza');
    await pin.fill(PIN.mesero);
    await page.getByRole('button', { name: 'Posponer', exact: true }).click();
    await expect(page.getByText('Ese PIN no puede hacerlo.')).toBeVisible();
    expect((await turno(id)).pospuesto_hasta).toBeNull();
    await pin.fill(PIN.cajero);
    await page.getByRole('button', { name: 'Posponer', exact: true }).click();
    await expect
      .poll(async () => (await turno(id)).pospuesto_hasta)
      .toBeTruthy();
    await expect(franja(page, 'El turno se cierra solo en')).toHaveCount(0);

    // A la hora en que le tocaba sin posponer, sigue abierto.
    await caja.alMinuto(40);
    await expect(
      page.getByRole('button', { name: /cerrar turno/i }),
    ).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(3_000);
    expect((await turno(id)).estado).toBe('abierto');

    await caja.alMinuto(65);
    await expect
      .poll(async () => (await turno(id)).estado, { timeout: 30_000 })
      .toBe('cerrado');
    const t = await turno(id);
    expect(t.cierre_automatico).toBe(true);
    expect(t.efectivo_declarado).toBeNull();
    // La hora es la que tocaba, no la de cuando se cerró.
    expect(Date.parse(t.fecha_cierre)).toBe(Date.parse(t.pospuesto_hasta));
    await expect(franja(page, 'cerrado sin arqueo')).toBeVisible();

    await expect(
      mesero.page
        .getByText(/se cerró el turno/i)
        .or(mesero.page.getByText(/ingresa tu pin personal/i))
        .first(),
    ).toBeVisible({ timeout: 90_000 });
  } finally {
    await soltar(caja, mesero);
  }
});

test('un aparato atrasado no lo reabre (H65)', async () => {
  const id = mios.at(-1);
  const antes = await turno(id);
  // Lo que subía la 0.3.18 al cambiar una zona: la fila entera, como la tenía.
  const { error } = await d.from('turnos').upsert({
    ...antes,
    estado: 'abierto',
    fecha_cierre: null,
    cierre_automatico: false,
    asignaciones_zona: { Terraza: 1 },
  });
  // Sin error: uno trabaría la cola de ese aparato, con sus ventas detrás.
  expect(error).toBeNull();
  const t = await turno(id);
  expect(t.estado).toBe('cerrado');
  expect(t.fecha_cierre).toBe(antes.fecha_cierre);
  expect((await auditoria('TURNO_PROTEGIDO', id)).length).toBe(1);
});

test('se reabre con motivo y vuelve a esperar media hora', async ({
  browser,
}) => {
  const id = mios.at(-1);
  const caja = await cajaInstalada(browser);
  try {
    await caja.alMinuto(70);
    const { page } = caja;
    await franja(page, 'cerrado sin arqueo')
      .getByRole('button', { name: 'Reabrir' })
      .click();
    await page.getByLabel('Motivo').fill('Llegó más gente');
    await page
      .locator('form')
      .getByRole('button', { name: 'Reabrir', exact: true })
      .click();
    await expect.poll(async () => (await turno(id)).estado).toBe('abierto');
    const t = await turno(id);
    expect(t.fecha_cierre).toBeNull();
    expect(t.reabierto_por).toBeTruthy();
    await expect(franja(page, 'cerrado sin arqueo')).toHaveCount(0);
    await page.waitForTimeout(3_000);
    expect((await turno(id)).estado).toBe('abierto');
  } finally {
    await soltar(caja);
  }
});

test('la mesa olvidada: cierra, se cuenta lo de ayer y se firma después', async ({
  browser,
}) => {
  // El turno es de hoy y la caja amanece mañana, ya con el local abierto.
  await ponerHorario({
    [diaSemana(1)]: [{ abre: '00:00', sale: '00:30' }],
  });
  const id = await abrirTurno();
  const { data: mesa } = await d
    .from('mesas')
    .select('*')
    .eq('nombre', MESA)
    .single();
  const cuenta = crypto.randomUUID();
  await d
    .from('mesas')
    .update({
      estado: 'ocupada',
      comensales_reales: 2,
      orden_actual: {
        cuenta_id: cuenta,
        abierta_en: new Date().toISOString(),
        items: [],
        total: 0,
      },
    })
    .eq('id', mesa.id);

  const caja = await cajaInstalada(browser);
  try {
    const { page } = caja;
    await caja.alMinuto(DIA / MIN, '/dashboard');
    await expect
      .poll(async () => (await turno(id)).estado, { timeout: 30_000 })
      .toBe('cerrado');
    // El renglón de Auditoría sube aparte, después del turno.
    await expect
      .poll(async () => (await auditoria('CIERRE_AUTOMATICO', id))[0]?.detalles)
      .toContain(MESA);

    // Abrir caja: primero todo el cajón, sin decir cuánto debía haber.
    await page.getByRole('button', { name: 'Abrir turno' }).click();
    const cuadro = page.locator('div.fixed').filter({
      has: page.getByText('Iniciar Turno').or(page.getByText('Guardar conteo')),
    });
    await expect(cuadro.getByText('Contar lo que hay')).toBeVisible();
    await expect(cuadro.getByText(/esperad/i)).toHaveCount(0);
    await contarEfectivo(cuadro, 470);
    await cuadro.getByRole('button', { name: 'Guardar conteo' }).click();
    // El fondo arranca en lo contado; se bajan $200.
    await expect(cuadro.getByText('Se contaron $470.00')).toBeVisible();
    await cuadro.getByLabel('Piezas de $200').fill('1');
    await cuadro.getByRole('button', { name: 'Iniciar Turno' }).click();
    await expect
      .poll(async () => {
        const { data } = await d
          .from('turnos')
          .select('*')
          .eq('estado', 'abierto');
        return data.map((t) => Number(t.fondo_inicial));
      })
      .toEqual([270]);
    const { data: nuevo } = await d
      .from('turnos')
      .select('id')
      .eq('estado', 'abierto')
      .single();
    mios.push(nuevo.id);
    const contado = await turno(id);
    expect(Number(contado.efectivo_declarado)).toBe(470);
    expect(contado.arqueo_autorizado_por).toBeNull();

    // La mesa sigue ahí, señalada.
    await page.goto('/mesas');
    await expect(
      page.locator(`[data-mesa-id="${mesa.id}"]`).getByText('De ayer'),
    ).toBeVisible({ timeout: 15_000 });

    // El gerente firma con otro turno ya abierto.
    await franja(page, 'contado y sin firmar')
      .getByRole('button', { name: 'Firmar' })
      .click();
    await page.getByLabel('PIN de quien firma').fill(PIN.gerente);
    await page.getByRole('button', { name: 'Ver el corte' }).click();
    await expect(page.getByText('Efectivo esperado')).toBeVisible();
    await page.getByRole('button', { name: 'Firmar corte' }).click();
    await expect
      .poll(async () => (await turno(id)).arqueo_autorizado_por)
      .toBeTruthy();
    const f = await turno(id);
    expect(Number(f.efectivo_esperado)).toBe(500);
    expect(Number(f.diferencia)).toBe(-30);
    await expect(page.getByText('contado y sin firmar')).toHaveCount(0);
  } finally {
    await soltar(caja);
  }
});
