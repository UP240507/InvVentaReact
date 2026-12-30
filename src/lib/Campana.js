/**
 * Campana.js — el pitido del KDS, sintetizado.
 *
 * ── POR QUÉ NO HAY UN .mp3 ──────────────────────────────────────────────────
 * Un archivo de audio son tres problemas: pesa en el bundle, hay que revisar su
 * licencia, y en Tauri se sirve por una ruta distinta que en el navegador —
 * justo el tipo de diferencia que sólo se descubre en la compu del restaurante.
 * Tres osciladores hacen el mismo trabajo, funcionan sin red y no se pueden
 * «perder» al empaquetar.
 *
 * ── EL CANDADO DE AUTOPLAY ──────────────────────────────────────────────────
 * Chromium (y por tanto WebView2) crea el AudioContext en estado `suspended`
 * hasta que hay un gesto del usuario. Si se ignora, el KDS parece funcionar y
 * no suena nunca: el fallo silencioso de siempre. Por eso este módulo expone
 * `desbloquear()` y `estaListo()`, y la pantalla ENSEÑA un botón mientras no lo
 * esté, en vez de dar por hecho que se oye.
 *
 * El contexto es único por pestaña a propósito: los navegadores limitan cuántos
 * se pueden abrir, y uno por comanda agotaría el cupo en una comida.
 */

// Sol – Do – Mi: ascendente, corto, sin tercera menor. Se distingue de un aviso
// de error y no se confunde con el timbre de un teléfono, que en una cocina
// suena cada dos minutos.
const NOTAS = [784, 1047, 1319];
const DURACION = 0.2; // segundos por nota
const VOLUMEN = 0.22; // por encima de esto satura la bocina de una tablet

let ctx = null;

function crearContexto() {
  if (ctx) return ctx;
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Audio) return null; // jsdom, o un WebView sin Web Audio
  try {
    ctx = new Audio();
  } catch {
    ctx = null;
  }
  return ctx;
}

/**
 * ¿El audio puede sonar YA? Falso mientras el navegador no vea un gesto.
 * La pantalla usa esto para decidir si enseña el botón de activar.
 */
export function estaListo() {
  return ctx != null && ctx.state === 'running';
}

/**
 * Llamar DESDE un manejador de click/tecla. Fuera de un gesto, `resume()` se
 * queda pendiente para siempre en Chromium.
 *
 * @returns {Promise<boolean>} si quedó listo. Se devuelve el resultado en vez
 *   de tragárselo para que quien llame pueda decirlo en pantalla.
 */
export async function desbloquear() {
  const c = crearContexto();
  if (!c) return false;
  try {
    if (c.state === 'suspended') await c.resume();
  } catch {
    return false;
  }
  return c.state === 'running';
}

// ── CUÁNTO DURA (0.3.8) ─────────────────────────────────────────────────────
// Hasta la 0.3.7 era una tanda de 0.42 s: con la extractora prendida se perdía
// (encargo de Chris, §11.5 del diseño 04-dic). Ahora cada nota dura más y la
// tanda se repite: una ronda, unos 2 s; varias a la vez, unos 3.5 s. La
// diferencia entre una y varias se sigue oyendo sin mirar la pantalla. No se
// alarga más porque en hora pico cae una ronda por minuto y un pitido que no
// acaba se vuelve ruido que la cocina aprende a ignorar.
export const TANDAS_UNA = 3;
export const TANDAS_VARIAS = 5;

/**
 * El pitido. No hace nada si el audio no está desbloqueado — y eso es correcto:
 * intentar sonar sin permiso deja un contexto colgado y no produce sonido.
 *
 * @param {number} nuevas cuántas rondas acaban de caer: una suena
 *   `TANDAS_UNA` veces, más de una `TANDAS_VARIAS`.
 */
export function sonar(nuevas = 1) {
  const veces = Number(nuevas) > 1 ? TANDAS_VARIAS : TANDAS_UNA;
  return tocar(NOTAS, { veces, duracion: DURACION, tipo: 'triangle' });
}

// ── EL RECADO (0.3.8) ───────────────────────────────────────────────────────
// Un sonido nuevo, el mismo para el recado y para el escalado, distinto de la
// campana del KDS (Chris, 04-dic, §11.5 del diseño). La del KDS sube en tres
// notas; ésta baja en dos, más larga y senoidal: «ding-dong», de timbre de
// puerta. Un mesero con la cocina sonando al lado la distingue sin mirar.
const NOTAS_RECADO = [1175, 880]; // Re – La, descendente
const DURACION_RECADO = 0.32;

/** El aviso del recado. Dos tandas: una se pierde en el ruido del salón. */
export function sonarRecado() {
  return tocar(NOTAS_RECADO, {
    veces: 2,
    duracion: DURACION_RECADO,
    tipo: 'sine',
  });
}

// ── LO CANCELADO (0.3.21) ───────────────────────────────────────────────────
// Dos notas graves iguales, cortadas: suena a «alto», no a llegada. La campana
// sube, el recado baja, y ésta no se mueve.
const NOTAS_CANCELACION = [392, 392];

export function sonarCancelacion() {
  return tocar(NOTAS_CANCELACION, {
    veces: 3,
    duracion: 0.26,
    tipo: 'triangle',
  });
}

// ── LA RONDA ESTÁ LISTA (0.3.21) ────────────────────────────────────────────
// Agudo y corto, dos toques: ni la campana de la cocina, que sube en tres, ni
// el recado, que baja en dos.
export function sonarRondaLista() {
  return tocar([1568, 2093, 1568, 2093], {
    veces: 1,
    duracion: 0.11,
    tipo: 'sine',
  });
}

function tocar(notas, { veces, duracion, tipo }) {
  const c = ctx;
  if (!c || c.state !== 'running') return false;

  const repeticiones = Math.max(1, Math.min(TANDAS_VARIAS, Number(veces) || 1));
  const largoTanda = notas.length * duracion + 0.12;

  for (let r = 0; r < repeticiones; r++) {
    notas.forEach((hz, i) => {
      const inicio = c.currentTime + r * largoTanda + i * duracion;
      const osc = c.createOscillator();
      const gan = c.createGain();

      // Triangular en la cocina: más armónicos que una senoidal, así que se
      // abre paso sobre una campana extractora, pero sin el filo de una
      // cuadrada.
      osc.type = tipo;
      osc.frequency.setValueAtTime(hz, inicio);

      // La envolvente no es adorno: un oscilador que arranca y para en seco
      // produce un chasquido audible en bocinas baratas.
      gan.gain.setValueAtTime(0, inicio);
      gan.gain.linearRampToValueAtTime(VOLUMEN, inicio + 0.012);
      gan.gain.exponentialRampToValueAtTime(0.0001, inicio + duracion);

      osc.connect(gan).connect(c.destination);
      osc.start(inicio);
      osc.stop(inicio + duracion + 0.02);
    });
  }
  return true;
}

/** Sólo para pruebas: olvida el contexto entre casos. */
export function _reiniciar() {
  try {
    ctx?.close?.();
  } catch {
    /* da igual: se va a descartar */
  }
  ctx = null;
}
