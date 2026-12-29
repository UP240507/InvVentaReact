// La única señal de conexión de la app (0.3.20).
//
// Hasta la 0.3.19 cada pantalla miraba `navigator.onLine`, que dice si hay
// enlace y no si hay internet: con el wifi arriba y el proveedor caído la app
// nunca se enteraba, y cada cobro esperaba tres segundos a una base que no iba a
// contestar. Aquí se le pregunta a la base. `src/test/conexion-unica.test.js`
// cuida que nadie más lea `navigator.onLine`.
//
// La pregunta se inyecta (H48): esto lo importan los almacenes.
import { horaBaseMs } from './Reloj';

export const TOPE_MS = 4_000;
const CADA_MS = 10_000;
const PRONTO_MS = 5_000;
const LLAVE_DESDE = 'invventa.conexion.desde';

const EN_LINEA = Object.freeze({
  estado: 'en_linea',
  desde: null,
  fallos: 0,
  aciertos: 0,
  primerFallo: null,
});

/**
 * Dos fallos seguidos la apagan y dos aciertos la encienden (D1): un parpadeo
 * no enciende nada. `volvio` sólo viene en el paso en que regresa.
 */
export function siguiente(s, ok, ahora) {
  if (ok) {
    if (s.estado === 'en_linea') return EN_LINEA;
    if (s.aciertos < 1) return { ...s, aciertos: 1, fallos: 0 };
    return { ...EN_LINEA, volvio: { desde: s.desde, hasta: ahora } };
  }
  const fallos = s.fallos + 1;
  const primerFallo = s.primerFallo ?? ahora;
  const base = { ...s, fallos, aciertos: 0, primerFallo };
  if (s.estado === 'sin_internet' || fallos < 2) return base;
  return { ...base, estado: 'sin_internet', desde: primerFallo };
}

/** Tras un cambio de racha se vuelve a preguntar pronto, para confirmarlo. */
export const cuantoEsperar = (s, ok) =>
  ok === (s.estado === 'en_linea') ? CADA_MS : PRONTO_MS;

const guardar = (desde) => {
  try {
    if (desde == null) globalThis.localStorage?.removeItem(LLAVE_DESDE);
    else globalThis.localStorage?.setItem(LLAVE_DESDE, String(desde));
  } catch {
    // Sin almacenamiento sólo se pierde la hora de inicio al reiniciar.
  }
};
const leerGuardado = () => {
  try {
    return Number(globalThis.localStorage?.getItem(LLAVE_DESDE)) || null;
  } catch {
    return null;
  }
};

const hayEnlace = () => globalThis.navigator?.onLine !== false;
const aLaVista = () => globalThis.document?.visibilityState !== 'hidden';

function alArrancar() {
  if (hayEnlace()) return EN_LINEA;
  const desde = leerGuardado() ?? horaBaseMs();
  return { ...EN_LINEA, estado: 'sin_internet', desde, primerFallo: desde };
}

let actual = alArrancar();
let preguntar = null;
let enCurso = null;
const oyentes = new Set();

// `volvio` va aparte y no en el estado: es un suceso, y sólo pasa una vez.
const avisar = (volvio) => {
  for (const fn of [...oyentes]) {
    try {
      fn(actual, volvio);
    } catch (e) {
      console.error('[conexión] un oyente falló:', e);
    }
  }
};

/** `{ estado: 'en_linea' | 'sin_internet', desde }`. La misma referencia si no cambió. */
export const estadoDeConexion = () => actual;

/** ¿Vale la pena preguntarle algo a la base ahora mismo? */
export const hayInternet = () => actual.estado === 'en_linea' && hayEnlace();

export function suscribirConexion(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

function anotar(ok) {
  const antes = actual;
  let { volvio, ...nuevo } = siguiente(antes, ok, horaBaseMs());
  // El corte empezó antes de que se reiniciara el aparato: manda aquella hora.
  const guardado = leerGuardado();
  if (guardado) {
    if (nuevo.estado === 'sin_internet' && antes.estado === 'en_linea')
      nuevo = { ...nuevo, desde: guardado };
    else if (ok && antes.estado === 'en_linea')
      volvio = { desde: guardado, hasta: horaBaseMs() };
  }
  actual = nuevo;
  if (nuevo.estado !== antes.estado || volvio) {
    guardar(nuevo.estado === 'sin_internet' ? nuevo.desde : null);
    avisar(volvio);
  }
}

/** Pregunta ya. Quien llame mientras hay una pregunta en curso recibe ésa. */
export function comprobar() {
  if (!preguntar) return Promise.resolve(hayInternet());
  if (enCurso) return enCurso;
  const pregunta = (async () => {
    let reloj;
    const vencida = new Promise((r) => {
      reloj = setTimeout(() => r(false), TOPE_MS);
    });
    try {
      const ok =
        hayEnlace() &&
        (await Promise.race([
          Promise.resolve()
            .then(preguntar)
            .catch(() => false),
          vencida,
        ])) === true;
      anotar(ok);
      return ok;
    } finally {
      clearTimeout(reloj);
    }
  })();
  // Fuera de la función a propósito: sin enlace termina sin esperar nada, y
  // soltarla desde dentro ocurriría antes de guardarla.
  enCurso = pregunta;
  const soltar = () => {
    if (enCurso === pregunta) enCurso = null;
  };
  pregunta.then(soltar, soltar);
  return enCurso;
}

/**
 * Empieza a vigilar. Un teléfono con la pantalla apagada no pregunta;
 * `siempre()` es para la caja, que sí.
 */
export function arrancarConexion({ pregunta, siempre = () => false }) {
  preguntar = pregunta;
  let vivo = true;
  let reloj;
  const vuelta = async () => {
    clearTimeout(reloj);
    const ok = await comprobar();
    clearTimeout(reloj);
    if (vivo && (siempre() || aLaVista()))
      reloj = setTimeout(vuelta, cuantoEsperar(actual, ok));
  };
  const alCambiarElEnlace = () => {
    avisar();
    void vuelta();
  };
  const alCambiarLaVista = () => {
    if (aLaVista()) void vuelta();
    else if (!siempre()) clearTimeout(reloj);
  };
  window.addEventListener('online', alCambiarElEnlace);
  window.addEventListener('offline', alCambiarElEnlace);
  document.addEventListener('visibilitychange', alCambiarLaVista);
  void vuelta();
  return () => {
    vivo = false;
    preguntar = null;
    clearTimeout(reloj);
    window.removeEventListener('online', alCambiarElEnlace);
    window.removeEventListener('offline', alCambiarElEnlace);
    document.removeEventListener('visibilitychange', alCambiarLaVista);
  };
}

/** Sólo para las pruebas: vuelve a empezar, como al abrir la app. */
export function _reiniciarConexion() {
  actual = alArrancar();
  preguntar = null;
  enCurso = null;
  oyentes.clear();
}
