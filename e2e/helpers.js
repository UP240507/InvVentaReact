// e2e/helpers.js — utilidades compartidas de la suite
//
// ── LAS CREDENCIALES SALEN DEL ENTORNO, Y SÓLO DEL ENTORNO (22-ago) ─────────
// Hasta hoy los PIN reales de AZUL venían escritos aquí como valores por
// defecto. No es un detalle de higiene: **ese PIN es el que autoriza reabrir
// una cuenta, aplicar un descuento y desbloquear el KDS**. Cualquiera con
// acceso al repositorio —hoy, o el día que entre alguien más, o si el repo
// deja de ser privado— tenía en cuatro líneas el permiso de encargado del
// local.
//
// Y el precedente ya existe: el 13-ago se coló la llave del updater en un
// commit. Se purgó, pero la lección fue que un secreto en el árbol se queda
// ahí hasta que alguien lo mira.
//
// **No hay valor por defecto a propósito.** Poner uno «de desarrollo» es cómo
// vuelve el problema: alguien lo actualiza al PIN bueno para que le funcione y
// nadie se entera. Sin defecto, la suite no arranca sin las variables y lo
// dice en una línea.
//
//   PowerShell:
//     $env:E2E_CODIGO='AZUL-C172'; $env:E2E_PIN_CAJERO='…'; $env:E2E_PIN_MESERO='…'
//     npm run e2e
//
// `e2e/humo.spec.js` NO usa nada de esto: no inicia sesión, y por eso es la
// que puede correr en cada publicación.
/**
 * Lee una variable obligatoria, o para la suite explicando qué falta.
 *
 * Se lanza al importar y no al usarse: mejor que falle antes de abrir el
 * navegador que a mitad de un login, donde el síntoma sería un PIN vacío y un
 * «Entrar» deshabilitado que no explica nada.
 */
const exigir = (nombre, ejemplo) => {
  // `globalThis.process` y no `process` a secas: el ESLint del repo no declara
  // los globales de Node para esta carpeta, y un error de lint por leer una
  // variable de entorno sería ruido permanente en la línea base.
  const v = (globalThis.process?.env?.[nombre] || '').trim();
  if (v) return v;
  throw new Error(
    `Falta ${nombre}. Las credenciales de las E2E ya no viven en el repositorio.\n` +
      `  Exporta ${nombre} antes de correr la suite (ej. ${ejemplo}).\n` +
      `  Ver la cabecera de e2e/helpers.js.`,
  );
};

export const CODIGO = exigir('E2E_CODIGO', 'AZUL-C172');
export const PIN_CAJERO = exigir('E2E_PIN_CAJERO', 'seis dígitos');
export const PIN_MESERO = exigir('E2E_PIN_MESERO', 'seis dígitos');

export const STATE_CAJERO = 'e2e/.auth/cajero.json';
export const STATE_MESERO = 'e2e/.auth/mesero.json';

// ── Login de empleado por PIN (/loginempleados) ──────────────────────────────
// Selectores tomados de LoginEmpleadoScreen.jsx:
//  - input del código: placeholder "Ej. AZUL-C172" (solo primera vez en el device)
//  - numpad: botones con texto exacto del dígito
//  - submit: botón "Entrar" (deshabilitado hasta PIN completo)
//  - éxito: window.location.assign('/') → flujo dirigido: /checador primero
export async function loginEmpleado(page, pin, { emparejado = true } = {}) {
  // Desde H32 el PIN sólo entra desde un teléfono emparejado con la caja: la
  // pantalla pregunta al hub (`/hub/dispositivos/yo`) antes de llamar a
  // login-pin. En las E2E no hay hub, así que se hace el papel del hub de un
  // teléfono ya emparejado. Con `emparejado: false` no se finge nada y la
  // prueba ve lo que ve un aparato sin QR.
  if (emparejado) await fingirTelefonoEmparejado(page.context());
  await page.goto('/loginempleados');

  // Código del restaurante: solo si el dispositivo/contexto no lo tiene guardado.
  //
  // Primero se espera a que la pantalla esté pintada (el teclado del PIN sale
  // en los dos casos, con código guardado o sin él) y sólo entonces se pregunta
  // por el campo. `isVisible()` no espera: contesta lo que hay en ese instante.
  // El 28-nov, contra la base local, la sesión del mesero preguntó antes de que
  // la pantalla terminara de pintarse, el código no se llenó y «Entrar» se
  // quedó deshabilitado hasta agotar el tiempo.
  await page.getByRole('button', { name: '1', exact: true }).waitFor();
  const inputCodigo = page.getByPlaceholder('Ej. AZUL-C172');
  if (await inputCodigo.isVisible()) {
    await inputCodigo.fill(CODIGO);
  }

  // PIN por numpad táctil (el teclado físico se ignora con foco en el input
  // del código, así que los botones son la ruta determinista).
  for (const d of pin) {
    await page.getByRole('button', { name: d, exact: true }).click();
  }

  await page.getByRole('button', { name: /entrar/i }).click();

  // login-pin (EF) + setSession + assign('/') + flujo dirigido: primero
  // aterriza en /checador (registrar Entrada) y de ahí a la ruta por rol.
  await page.waitForURL(/\/(checador|espera|mesas|kds|pos|dashboard)/, {
    timeout: 20_000,
  });

  // Checador: desde la 0.3.13 (H54) se registra la Entrada de verdad. Antes se
  // usaba el escape "Ya registré mi entrada" para no escribir checadas, pero
  // con la pared quien no está dentro no pasa del reloj, y el escape ya no le
  // sale. Quien ya estaba dentro (un flujo anterior) no deja otra marca: el
  // reloj le dice "Tu entrada sigue" y lo deja pasar igual.
  if (/\/checador/.test(page.url())) {
    await marcarEntrada(page, pin);
  }
}

/**
 * Marca la entrada en el reloj con el teclado y espera a salir de él.
 *
 * Se reintenta: recién entrado por login-pin la app todavía puede recargarse
 * (setSession + assign) y llevarse a medias los dígitos tecleados. Si el reloj
 * contesta otra cosa (PIN frenado, sin sesión), el mensaje va en el error.
 */
export async function marcarEntrada(page, pin) {
  const fuera = /\/(espera|mesas|kds|pos|dashboard)/;
  let aviso = '';
  for (let intento = 0; intento < 3; intento++) {
    await page.getByRole('button', { name: '1', exact: true }).waitFor();
    await page.waitForTimeout(500);
    for (const d of pin) {
      await page.getByRole('button', { name: d, exact: true }).click();
    }
    await page.getByRole('button', { name: /registrar\s*entrada/i }).click();
    // El aviso del reloj dura 2.5 s: se lee antes de que se vaya.
    await page.waitForTimeout(1_000);
    aviso = await page
      .locator('h2 ~ p')
      .allInnerTexts()
      .then((t) => t.join(' | '))
      .catch(() => '');
    try {
      await page.waitForURL(fuera, { timeout: 8_000 });
      return;
    } catch {
      if (fuera.test(page.url())) return;
    }
  }
  throw new Error(`El reloj no dejó pasar con el PIN. Decía: ${aviso}`);
}

// (04-dic, H33) Aquí vivían `abrirTurnoDesdeEspera`, `cerrarTurnoSiAbierto` y
// `capturarConsola`, de las pruebas que escriben. Se rehicieron con la caja de
// hoy (arqueo con desglose y PIN) en `e2e/flujos/ayudantes.js`.

/**
 * Hace de hub para un contexto: un token guardado y las dos rutas que el
 * teléfono toca al entrar (`yo` para saber si está emparejado y `sesion` para
 * decirle a la caja qué sesión trae). Lo demás del hub no se finge: imprimir
 * no es parte de estas pruebas.
 */
export async function fingirTelefonoEmparejado(ctx) {
  await ctx.route('**/hub/dispositivos/yo', (r) =>
    r.fulfill({ status: 200, json: { ok: true, id: 'e2e', nombre: 'E2E' } }),
  );
  await ctx.route('**/hub/dispositivos/sesion', (r) =>
    r.fulfill({ status: 200, json: { ok: true } }),
  );
  await ctx.addInitScript(() => {
    if (!window.localStorage.getItem('invventa.hub.token')) {
      window.localStorage.setItem('invventa.hub.token', 'e2e-telefono');
    }
  });
}
