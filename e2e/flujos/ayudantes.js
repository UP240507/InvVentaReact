// e2e/flujos/ayudantes.js — lo que comparten los flujos del día.
//
// ── POR QUÉ UNA CARPETA APARTE (04-dic, H33) ────────────────────────────────
// Las pruebas que escriben eran dos archivos largos de agosto que nadie podía
// correr: la regla prohíbe hacerlo contra AZUL y la base local no existía. Se
// quedaron atrás del arqueo, el desglose, «Mostrador», «Entregado» y la purga,
// y cada una recorría medio día de servicio, así que un fallo no decía dónde.
// Aquí el día va por pasos, un archivo por paso (01-abrir-caja, 02-…), y cada
// uno deja la base como la necesita el siguiente. Sólo los declara
// `playwright.local.config.ts`, que se niega a correr si la URL no es local.
import { expect } from '@playwright/test';
import fs from 'node:fs';
import {
  fingirTelefonoEmparejado,
  loginEmpleado,
  marcarEntrada,
} from '../helpers.js';

// Las credenciales salen de `.env.e2e`, que escribe `npm run base:local` con
// los PIN inventados del local de prueba. No hay valor por defecto: ver la
// cabecera de `e2e/helpers.js`.
const exigir = (nombre) => {
  const v = (globalThis.process?.env?.[nombre] || '').trim();
  if (v) return v;
  throw new Error(`Falta ${nombre}. Corre \`npm run base:local\`.`);
};

export const PIN = {
  cajero: exigir('E2E_PIN_CAJERO'),
  mesero: exigir('E2E_PIN_MESERO'),
  // El segundo mesero, para «cada mesero, su área» (0.3.8).
  meseroDos: exigir('E2E_PIN_MESERO_DOS'),
  chef: exigir('E2E_PIN_CHEF'),
  barista: exigir('E2E_PIN_BARISTA'),
  // El Capitán autoriza descuentos y cancelaciones; el Gerente firma el
  // arqueo. Los dos sólo prestan su PIN: ninguno entra por PIN a un aparato.
  capitan: exigir('E2E_PIN_CAPITAN'),
  gerente: exigir('E2E_PIN_GERENTE'),
};

// La cuenta del dueño: la sesión con la que vive la caja (0.3.8, las guardas
// por quien opera). Entra con correo y contraseña, como en el local.
export const DUENO = {
  email: exigir('E2E_DUENO_EMAIL'),
  password: exigir('E2E_DUENO_PASSWORD'),
};

export const SESION = {
  cajero: 'e2e/.auth/flujo-cajero.json',
  mesero: 'e2e/.auth/flujo-mesero.json',
  chef: 'e2e/.auth/flujo-chef.json',
  barista: 'e2e/.auth/flujo-barista.json',
};

/**
 * Una página con la sesión guardada de ese rol, en su propio contexto.
 *
 * Desde H32 cerrar el turno saca a todos los teléfonos: la base borra sus
 * sesiones. Los flujos que cierran caja (06 en adelante) dejan muertas las
 * sesiones que guardó `sesiones.setup.js`, y el siguiente que las abra
 * aterrizaría en el login. Por eso aquí se pregunta a la base si la sesión
 * guardada sigue viva y, si no, se entra otra vez con el PIN y se guarda.
 */
export async function abrirComo(browser, rol) {
  if (!(await sesionGuardadaViva(SESION[rol]))) {
    const nuevo = await browser.newContext();
    const p = await nuevo.newPage();
    await loginEmpleado(p, PIN[rol]);
    await nuevo.storageState({ path: SESION[rol] });
    await nuevo.close();
  }
  const ctx = await browser.newContext({ storageState: SESION[rol] });
  await fingirTelefonoEmparejado(ctx);
  const page = await ctx.newPage();
  // La sesión del PIN caduca con el turno en que se abrió (0.3.6). Hasta la
  // 0.3.12 los flujos entraban por el escape del reloj sin marcar, y esa
  // sesión no caducaba nunca. Desde la 0.3.13 (H54) se marca de verdad: tras
  // un cierre el teléfono queda en el reloj, como en el local, y hay que
  // poner el PIN otra vez.
  // Se espera a lo que se VE y no a la URL: al entrar la app pasa un instante
  // por la ruta del rol (y pinta su pantalla) antes de que la guarda de la
  // sesión la mande al reloj. Cada rol aterriza en otra pantalla (el KDS no
  // tiene barra lateral), así que se deja asentar y se mira si quedó el reloj.
  await page.goto('/');
  const reloj = page.getByText(/ingresa tu pin personal/i);
  await page.waitForLoadState('load');
  await page.waitForTimeout(2_500);
  if (await reloj.isVisible()) await marcarEntrada(page, PIN[rol]);
  return { ctx, page };
}

async function sesionGuardadaViva(ruta) {
  let estado;
  try {
    estado = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  } catch {
    return false;
  }
  const entrada = (estado.origins || [])
    .flatMap((o) => o.localStorage || [])
    .find((e) => /^sb-.*-auth-token$/.test(e.name));
  if (!entrada) return false;
  let token;
  try {
    token = JSON.parse(entrada.value).access_token;
  } catch {
    return false;
  }
  const url = globalThis.process.env.VITE_SUPABASE_URL;
  const llave = globalThis.process.env.VITE_SUPABASE_KEY;
  const r = await fetch(`${url}/rest/v1/rpc/sesion_viva`, {
    method: 'POST',
    headers: {
      apikey: llave,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  // Un token vencido contesta 401: tampoco sirve.
  return r.ok && (await r.json()) === true;
}

// ── LA CAJA ─────────────────────────────────────────────────────────────────
// Lo que falló el 28-nov: esperar a que la URL fuera `/espera` o `/mesas`. Al
// entrar, la app pasa un instante por `/mesas` (la ruta inicial del cajero)
// antes de que la guarda del turno la mande a `/espera`, y la prueba creía
// que ya había caja. Aquí se espera a lo que se VE: el botón «Abrir caja» o
// el de «Cerrar Turno». Los dos no pueden estar a la vez.

/** Lleva al cajero a la raíz y dice si hay caja abierta, mirando la pantalla. */
export async function hayCajaAbierta(page) {
  await page.goto('/');
  const abrir = page.getByRole('button', { name: /abrir caja/i });
  const cerrar = page.getByRole('button', { name: /cerrar turno/i });
  await expect(abrir.or(cerrar).first()).toBeVisible({ timeout: 20_000 });
  return cerrar.isVisible();
}

export async function abrirCaja(page, fondo = '500') {
  await page.getByRole('button', { name: /abrir caja/i }).click();
  // Desde la 0.3.19 el fondo se cuenta también aquí. Si el turno anterior se
  // cerró solo, primero se cuenta lo suyo: eso lo prueba el flujo 21.
  const cuadro = page
    .locator('div.fixed')
    .filter({ has: page.getByRole('heading', { name: 'Abrir Turno' }) });
  await contarEfectivo(cuadro, Number(fondo));
  await cuadro.getByRole('button', { name: /iniciar turno/i }).click();
  await expect(page.getByRole('button', { name: /cerrar turno/i })).toBeVisible(
    { timeout: 15_000 },
  );
}

/**
 * Llena el desglose con las piezas que suman `monto`, de la denominación más
 * grande a la más chica. El total contado es un resultado en el cierre (no hay
 * dónde teclearlo, a propósito), así que la única forma de declarar una
 * cantidad es contarla en piezas.
 */
export async function contarEfectivo(modal, monto) {
  const campos = modal.getByLabel(/^Piezas de /);
  const n = await campos.count();
  const dens = [];
  for (let i = 0; i < n; i++) {
    const etiqueta = await campos.nth(i).getAttribute('aria-label');
    // «$500», «$1,000» o «50¢»: las monedas de centavos van en centavos.
    const numero = Number(etiqueta.replace(/[^0-9.]/g, ''));
    const valor = etiqueta.includes('¢') ? numero / 100 : numero;
    dens.push({ i, valor });
  }
  dens.sort((a, b) => b.valor - a.valor);
  // En centavos: con pesos y monedas de 50 centavos la resta en flotante deja
  // residuos que nunca llegan a cero.
  let resto = Math.round(monto * 100);
  for (const { i, valor } of dens) {
    const c = Math.round(valor * 100);
    const piezas = Math.floor(resto / c);
    if (piezas > 0) {
      await campos.nth(i).fill(String(piezas));
      resto -= piezas * c;
    }
  }
  expect(resto, `No se pudo contar ${monto} con las denominaciones`).toBe(0);
}

/**
 * Cierra la caja contando exactamente lo que el sistema espera y firmando con
 * el PIN del gerente. Devuelve lo que el sistema esperaba, para que quien
 * llama compruebe la aritmética.
 */
export async function cerrarCaja(
  page,
  { pin = PIN.gerente, boton = /cerrar turno/i } = {},
) {
  await page.getByRole('button', { name: boton }).click();
  const modal = page
    .locator('div.fixed')
    .filter({ has: page.getByRole('heading', { name: 'Corte de Caja' }) });
  await expect(modal).toBeVisible({ timeout: 10_000 });

  // «Sistema espera» y su monto son dos hermanos dentro del mismo renglón.
  const fila = modal.getByText('Sistema espera', { exact: true }).locator('..');
  const texto = await fila.locator('p').last().innerText();
  const espera = Number(texto.replace(/[^0-9.]/g, ''));

  await contarEfectivo(modal, espera);
  await expect(modal.getByText('Cuadre Perfecto')).toBeVisible();

  await modal.getByLabel('PIN de quien autoriza el arqueo').fill(pin);
  await modal.getByRole('button', { name: /confirmar cierre/i }).click();
  // La caja del dueño queda lista para abrir otra vez; el aparato de un
  // empleado sube lo suyo y sale solo al PIN (H32). Desde la 0.3.13 (H54) el
  // reloj de los flujos marca de verdad, y la sesión de quien cierra caduca
  // con su turno: cae en el reloj antes de salir. Cualquiera de las tres.
  await expect(
    page
      .getByRole('button', { name: /abrir (caja|turno)/i })
      .or(page.getByText(/se cerró el turno/i))
      .or(page.getByText(/ingresa tu pin personal/i))
      .first(),
  ).toBeVisible({ timeout: 15_000 });
  return espera;
}

// ── EL POS ──────────────────────────────────────────────────────────────────

/** Abre una mesa desde el mapa. Al mesero lo lleva directo al POS. */
export async function abrirMesa(page, nombre) {
  // Sólo se recarga si la página no está ya en el mapa. Recargar justo después
  // de escribir puede tirar lo que aún no sube y releer la mesa de la nube.
  if (!/\/mesas/.test(page.url())) await page.goto('/mesas');
  await page
    .getByRole('button', { name: new RegExp(`${nombre}\\b`) })
    .first()
    .click();
  // El mesero va directo al POS la primera vez; el cajero, y el mesero que ya
  // tenía la mesa elegida, ven primero el panel de la mesa con su botón.
  const alPos = page.getByRole('button', { name: /abrir en el pos|^cobrar/i });
  await expect
    .poll(async () => /\/pos/.test(page.url()) || (await alPos.isVisible()), {
      timeout: 10_000,
    })
    .toBe(true);
  if (!/\/pos/.test(page.url())) await alPos.click();
  await page.waitForURL(/\/pos/, { timeout: 10_000 });
  await expect(
    page.getByRole('heading', { level: 2, name: nombre }),
  ).toBeVisible();
  // El POS ya pintó la cuenta de esa mesa cuando sale su botón de mandar.
  await expect(
    page.getByRole('button', { name: /A Producción/ }),
  ).toBeVisible();
}

export async function agregar(page, producto, veces = 1) {
  // Desde la 0.3.21 La Caja abre en una categoría (o en lo más vendido), y el
  // producto que se busca puede estar en otra.
  await page.getByRole('button', { name: 'Todas', exact: true }).click();
  const boton = page.getByRole('button', {
    name: new RegExp(`^${producto} \\$`),
  });
  for (let i = 0; i < veces; i++) await boton.click();
}

/**
 * El total del carrito, leído del renglón «Total $…» del panel de la cuenta.
 * Se lee en un instante: quien lo compare tras mandar o cancelar lo envuelve
 * en `expect.poll`, porque la cuenta se repinta un momento después (el 05
 * falló así dos veces seguidas el 04-dic, leyendo $30 donde ya había $85).
 */
export async function totalDelCarrito(page) {
  const texto = await page.getByRole('complementary').last().innerText();
  const m = texto.match(/(?:^|\n)\s*Total\s*\$([\d,.]+)/);
  if (!m) throw new Error(`No encuentro el total en el carrito:\n${texto}`);
  return Number(m[1].replace(/,/g, ''));
}

/**
 * Cobra en efectivo por el saldo completo desde el cuadro de cobro ya
 * abierto, y devuelve el folio que imprime el ticket.
 */
export async function cobrarEnEfectivo(page) {
  const cuadro = page.getByRole('heading', { name: /opciones de cobro/i });
  const gate = page.getByRole('button', {
    name: /continuar al cobro|de todas formas/i,
  });
  await expect(cuadro.or(gate).first()).toBeVisible({ timeout: 10_000 });
  if (!(await cuadro.isVisible())) await gate.click();
  await expect(cuadro).toBeVisible();

  await page.getByRole('button', { name: 'Efectivo', exact: true }).click();
  await page.getByRole('button', { name: 'Pagar Restante' }).click();
  const confirmar = page.getByRole('button', {
    name: /confirmar y cerrar cuenta/i,
  });
  await expect(confirmar).toBeEnabled();
  await confirmar.click();

  // El ticket. No basta con buscar un folio en la pantalla: con la cuenta
  // impresa, el carrito ya enseña el suyo antes de cobrar.
  const cerrarVenta = page.getByRole('button', { name: 'Cerrar Venta' });
  await expect(cerrarVenta).toBeVisible({ timeout: 15_000 });
  const ticket = page.locator('div.fixed').filter({ has: cerrarVenta }).last();
  const folio = (await ticket.innerText()).match(/[A-Z0-9]{2,6}-V-\d{6}/);
  expect(
    folio,
    'El ticket no muestra el folio (formato de lib/Folio.js)',
  ).not.toBeNull();
  await cerrarVenta.click();
  await expect(cerrarVenta).toBeHidden({ timeout: 10_000 });
  return folio[0];
}

// ── EL KDS ──────────────────────────────────────────────────────────────────
/**
 * Marca lista la comanda que trae `texto` (p. ej. «1xAgua fresca»), y sólo
 * ésa. Las rondas de Mostrador se quedan en el KDS (H11): el café del 04 sigue
 * en la Barra cuando llega el agua del 05, y un «Marcar Barra lista» suelto
 * tendría dos candidatos.
 */
export async function marcarLista(page, estacion, texto) {
  const tarjeta = page
    .locator('div')
    .filter({ has: page.getByText(texto, { exact: true }) })
    .filter({
      has: page.getByRole('button', { name: `Marcar ${estacion} lista` }),
    })
    .last();
  await tarjeta
    .getByRole('button', { name: `Marcar ${estacion} lista` })
    .click();
  // La cocina pregunta si marcan antes de 3 minutos (G6, 0.3.21), y una prueba
  // siempre marca antes. La barra no pregunta.
  if (estacion === 'Cocina')
    await page.getByRole('button', { name: 'Sí, ya está' }).click();
}

/**
 * Cancela la ronda completa desde la mesa. Durante el primer minuto el botón
 * es «Regresar a la comanda»: se espera a que cambie solo, como en el local.
 * Quien la use necesita `test.setTimeout` de sobra.
 */
export async function cancelarRonda(page, { motivo, pin }) {
  const cancelar = page.getByRole('button', { name: 'Cancelar ronda' });
  await expect(cancelar).toBeVisible({ timeout: 75_000 });
  await cancelar.click();
  await page.getByRole('button', { name: 'Toda la ronda' }).click();
  await page.getByPlaceholder(/Cliente se retiró/).fill(motivo);
  await page.getByRole('button', { name: 'Se tira', exact: true }).click();
  await page.getByLabel(/PIN de quien autoriza/).fill(pin);
  await page.getByRole('button', { name: 'Confirmar cancelación' }).click();
}

// ── LA COLA DE SUBIDA ───────────────────────────────────────────────────────
// La app escribe primero en el aparato (Dexie) y sube por una cola. Cerrar el
// contexto o recargar con la cola llena tira lo que no subió, y la prueba
// siguiente ve la nube vieja: así parecía que cancelar una ronda no salía de
// la cuenta en los otros aparatos, y era la prueba la que cerraba antes de
// tiempo. Antes de soltar un aparato que escribió, se espera a que la cola
// quede vacía, y una tarea muerta es un fallo, no algo que esperar.
async function contarCola(page) {
  // Un aparato que nunca abrió la app no tiene cola (ni acceso a IndexedDB).
  if (!/^https?:/.test(page.url()))
    return { cola: 0, muertas: 0, detalle: [], enCola: [] };
  return page.evaluate(
    () =>
      new Promise((ok, mal) => {
        const pet = indexedDB.open('invVentaDB');
        pet.onerror = () => mal(pet.error);
        pet.onsuccess = () => {
          const db = pet.result;
          const tx = db.transaction(['sync_queue', 'sync_dead'], 'readonly');
          const cola = tx.objectStore('sync_queue').getAll();
          const muertas = tx.objectStore('sync_dead').getAll();
          tx.oncomplete = () => {
            db.close();
            ok({
              cola: cola.result.length,
              enCola: cola.result.map((m) =>
                JSON.stringify({
                  tabla: m.tabla,
                  metodo: m.metodo,
                  estado: m.estado,
                  error: m.error,
                }),
              ),
              muertas: muertas.result.length,
              // Qué murió y por qué: sin esto el fallo dice «3» y nada más.
              detalle: muertas.result.map((m) =>
                JSON.stringify({
                  tabla: m.tabla,
                  metodo: m.metodo,
                  accion: m.data?.accion,
                  motivo: m.motivo,
                  error: m.lastError,
                }),
              ),
            });
          };
        };
      }),
  );
}

export async function esperarSubida(page) {
  try {
    await expect
      .poll(async () => (await contarCola(page)).cola, { timeout: 15_000 })
      .toBe(0);
  } catch {
    const { enCola } = await contarCola(page);
    throw new Error(
      `La cola de subida no se vació en ${page.url()}:\n${enCola.join('\n')}`,
    );
  }
  const { muertas, detalle } = await contarCola(page);
  expect(muertas, `Hay tareas muertas en la cola:\n${detalle.join('\n')}`).toBe(
    0,
  );
}

/** Cierra los aparatos de una prueba, cada uno con su cola ya vacía. */
export async function soltar(...aparatos) {
  for (const { page } of aparatos) await esperarSubida(page);
  for (const { ctx } of aparatos) await ctx.close();
}

// ── LA CONSOLA ──────────────────────────────────────────────────────────────
export function capturarConsola(page) {
  const logs = [];
  page.on('console', (msg) => logs.push(msg.text()));
  return logs;
}

// ── LA CAJA DEL DUEÑO ───────────────────────────────────────────────────────

/** Un aparato con la sesión del dueño, como la caja del local. */
export async function abrirCajaDelDueno(browser, cuenta = DUENO) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByPlaceholder('admin@inventa.com').fill(cuenta.email);
  await page.getByPlaceholder('••••••••').fill(cuenta.password);
  await page.getByRole('button', { name: /entrar al panel/i }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 20_000 });
  return { ctx, page };
}

/** Teclea un PIN en el checador y registra la entrada o la salida. */
async function checar(page, pin, movimiento) {
  await page.goto('/checador');
  for (const d of pin) {
    await page.getByRole('button', { name: d, exact: true }).click();
  }
  await page
    .getByRole('button', {
      name: new RegExp(`registrar\\s*${movimiento}`, 'i'),
    })
    .click();
}

export const checarEntrada = (page, pin) => checar(page, pin, 'entrada');
export const checarSalida = (page, pin) => checar(page, pin, 'salida');

/**
 * Deja un turno recién abierto, puesto en la base por el dueño. Para los
 * flujos que necesitan la caja abierta y no prueban cómo se abre. Da su id.
 */
export async function turnoNuevo(d) {
  const { data, error } = await d
    .from('configuracion')
    .select('restaurante_id')
    .single();
  expect(error).toBeNull();
  await cerrarTurnos(d);
  const id = crypto.randomUUID();
  const turno = await d.from('turnos').insert({
    id,
    usuario: 'E2E',
    fondo_inicial: 500,
    estado: 'abierto',
    fecha_apertura: new Date().toISOString(),
    restaurante_id: data.restaurante_id,
  });
  expect(turno.error).toBeNull();
  return id;
}

export async function cerrarTurnos(d) {
  const { error } = await d
    .from('turnos')
    .update({ estado: 'cerrado', fecha_cierre: new Date().toISOString() })
    .eq('estado', 'abierto');
  expect(error).toBeNull();
}
