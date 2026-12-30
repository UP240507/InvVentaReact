// H52 (diseño del 08-dic): la hora de la base y la zona del local.
//
// Hasta la 0.3.11 todo se fechaba con el reloj del aparato. Chris adelantó un
// día la fecha de su teléfono en la barrida y el checador le dejó marcar
// mañana; desde ahí, ventas, turnos y auditoría también vivían en otro día.
//
// Este módulo es el ÚNICO del repo que lee el reloj del aparato (la prueba
// `src/test/reloj-unico.test.js` lo vigila). Todo lo demás pregunta aquí:
//
//   - `horaBase()` / `horaBaseMs()` / `horaBaseISO()`: la hora de la base. Se ancla al
//     sincronizar y desde ahí cuenta con `performance.now()`, que es
//     monotónico: no cambia aunque alguien mueva la fecha del teléfono. Así lo
//     que se hace sin red también lleva la hora buena.
//   - `horaVerificada()` / `estadoDeHora()`: si esa hora salió del ancla. Va
//     en cada fila que cuenta (`hora_estado`), para que la base y el gerente
//     sepan cuáles revisar (D4).
//   - `partesDelLocal()`, `diaDelLocal()`, `instanteDelLocal()` y
//     `formatoLocal()`: el calendario en la zona del local, no en la del
//     teléfono (D2).
//
// Sin imports a propósito (H48): lo importan los stores, y un ciclo de
// chunks deja la app compilada en blanco. La consulta a la base se inyecta.

const TOLERANCIA_MS = 2 * 60 * 1000;
// Un viaje más largo no sirve para anclar. El 30-dic la lap de la caja se durmió
// con la pregunta en el aire: el viaje midió 8 horas, la base quedó «a la mitad»
// y la app amaneció 4 horas adelantada (H79).
const VIAJE_MAX_MS = 20_000;
const LLAVE_DESFASE = 'invventa.reloj.desfase';
export const ZONA_POR_DEFECTO = 'America/Mexico_City';

// Las fuentes del aparato, en un solo sitio. Las pruebas las sustituyen.
const fuentesReales = {
  aparato: () => Date.now(),
  mono: () => globalThis.performance?.now?.() ?? Date.now(),
  guardar: (k, v) => {
    try {
      globalThis.localStorage?.setItem(k, v);
    } catch {
      // Sin almacenamiento (modo privado): sólo se pierde el respaldo.
    }
  },
  leer: (k) => {
    try {
      return globalThis.localStorage?.getItem(k) ?? null;
    } catch {
      return null;
    }
  },
};

let fuentes = fuentesReales;
let ancla = null; // { base, mono, aparato }
let zona = ZONA_POR_DEFECTO;
const oyentes = new Set();

function avisar() {
  for (const fn of oyentes) {
    try {
      fn(estadoDelReloj());
    } catch {
      // Un oyente roto no tumba el reloj.
    }
  }
}

function desfaseGuardado() {
  const n = Number(fuentes.leer(LLAVE_DESFASE));
  return Number.isFinite(n) ? n : 0;
}

/**
 * El teléfono pudo dormirse o alguien movió la fecha después de anclar.
 * Desde fuera no se distingue cuál de los dos pasó: si lo que avanzó el reloj
 * del aparato y lo que avanzó el monotónico difieren más de la tolerancia, lo
 * que se escriba queda sin verificar hasta la siguiente sincronización.
 */
function anclaSospechosa() {
  if (!ancla) return false;
  const avanzoAparato = fuentes.aparato() - ancla.aparato;
  const avanzoMono = fuentes.mono() - ancla.mono;
  return Math.abs(avanzoAparato - avanzoMono) > TOLERANCIA_MS;
}

/** La hora de la base, en milisegundos. */
export function horaBaseMs() {
  if (ancla) return Math.round(ancla.base + (fuentes.mono() - ancla.mono));
  return fuentes.aparato() + desfaseGuardado();
}

export function horaBase() {
  return new Date(horaBaseMs());
}

export function horaBaseISO() {
  return horaBase().toISOString();
}

/** ¿La hora que da `horaBase()` en este momento salió del ancla con la base? */
export function horaVerificada() {
  return Boolean(ancla) && !anclaSospechosa();
}

/** El valor de `hora_estado` para una fila que se escribe ahora. */
export function estadoDeHora() {
  return horaVerificada() ? 'ok' : 'sin_verificar';
}

/** Cuánto va adelantado (+) o atrasado (−) el reloj del aparato. */
export function desfaseDelAparato() {
  if (!ancla) return null;
  return fuentes.aparato() - horaBaseMs();
}

export function estadoDelReloj() {
  const desfase = desfaseDelAparato();
  return {
    anclado: Boolean(ancla),
    verificada: horaVerificada(),
    desfaseMs: desfase,
    relojDistinto: desfase !== null && Math.abs(desfase) > TOLERANCIA_MS,
  };
}

export function suscribirReloj(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

/**
 * Ancla el reloj a la base. `consultar` devuelve la hora de la base (ISO o
 * Date); en la app es la llamada a `hora_de_la_base()`. Se pregunta tres
 * veces y se queda la de viaje más corto: la hora de la base cae a la mitad
 * del viaje, y en un viaje corto el error es más chico.
 *
 * Devuelve true si ancló. Sin red, o si ningún viaje fue de fiar, no lanza: el
 * reloj sigue como estaba.
 */
export async function sincronizar(consultar, { intentos = 3 } = {}) {
  let mejor = null;
  for (let i = 0; i < intentos; i++) {
    const sale = fuentes.mono();
    const saleAparato = fuentes.aparato();
    let respuesta;
    try {
      respuesta = await consultar();
    } catch {
      continue;
    }
    const llega = fuentes.mono();
    const base = new Date(respuesta).getTime();
    if (!Number.isFinite(base)) continue;
    const viaje = llega - sale;
    // Los dos relojes: hay aparatos donde el monotónico se para al dormir.
    const pared = Math.abs(fuentes.aparato() - saleAparato);
    if (Math.max(viaje, pared) > VIAJE_MAX_MS) continue;
    if (!mejor || viaje < mejor.viaje) {
      mejor = {
        viaje,
        base: base + viaje / 2,
        mono: llega,
        aparato: fuentes.aparato(),
      };
    }
  }
  if (!mejor) return false;
  ancla = { base: mejor.base, mono: mejor.mono, aparato: mejor.aparato };
  fuentes.guardar(
    LLAVE_DESFASE,
    String(Math.round(ancla.base - ancla.aparato)),
  );
  avisar();
  return true;
}

// ── La zona del local ────────────────────────────────────────────────────────

function zonaValida(z) {
  try {
    new Intl.DateTimeFormat('es-MX', { timeZone: z });
    return true;
  } catch {
    return false;
  }
}

/** La fija la configuración del local. Una zona inválida se ignora. */
export function fijarZona(z) {
  const nueva = z && zonaValida(z) ? z : ZONA_POR_DEFECTO;
  if (nueva !== zona) {
    zona = nueva;
    cacheFormatos.clear();
    avisar();
  }
}

export function zonaDelLocal() {
  return zona;
}

const cacheFormatos = new Map();
function formateador(opciones, locale = 'es-MX') {
  const llave = `${locale}|${zona}|${JSON.stringify(opciones)}`;
  let f = cacheFormatos.get(llave);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { timeZone: zona, ...opciones });
    cacheFormatos.set(llave, f);
  }
  return f;
}

function aMs(fecha) {
  if (fecha === undefined) return horaBaseMs();
  if (fecha instanceof Date) return fecha.getTime();
  if (typeof fecha === 'number') return fecha;
  return new Date(fecha).getTime();
}

/**
 * Año, mes (1-12), día, hora, minuto, segundo y día de la semana (0 =
 * domingo) de un instante, en la zona del local. Sustituye a getFullYear,
 * getMonth, getDate, getDay, getHours y getMinutes, que dan la zona del
 * teléfono.
 */
export function partesDelLocal(fecha) {
  const ms = aMs(fecha);
  if (!Number.isFinite(ms)) return null;
  const p = {};
  for (const { type, value } of formateador(
    {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      weekday: 'short',
      hourCycle: 'h23',
    },
    'en-US',
  ).formatToParts(ms)) {
    p[type] = value;
  }
  const dias = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    anio: Number(p.year),
    mes: Number(p.month),
    dia: Number(p.day),
    hora: Number(p.hour) % 24,
    minuto: Number(p.minute),
    segundo: Number(p.second),
    diaSemana: dias[p.weekday],
  };
}

const dos = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' del día de calendario en el local. */
export function diaDelLocal(fecha) {
  const p = partesDelLocal(fecha);
  return p ? `${p.anio}-${dos(p.mes)}-${dos(p.dia)}` : null;
}

export function hoyDelLocal() {
  return diaDelLocal(horaBaseMs());
}

/**
 * El instante en que el reloj de pared del local marca esa fecha y hora. Es
 * lo contrario de `partesDelLocal`. Se ajusta dos veces para caer bien en un
 * cambio de horario (México ya no tiene, otras zonas sí).
 */
export function instanteDelLocal(
  anio,
  mes,
  dia,
  hora = 0,
  minuto = 0,
  segundo = 0,
  ms = 0,
) {
  const comoUtc = Date.UTC(anio, mes - 1, dia, hora, minuto, segundo, ms);
  const desfase = (t) => {
    const p = partesDelLocal(t);
    return (
      Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo, ms) - t
    );
  };
  let t = comoUtc - desfase(comoUtc);
  const segundo2 = desfase(t);
  if (comoUtc - segundo2 !== t) t = comoUtc - segundo2;
  return new Date(t);
}

/**
 * Formato para mostrar, en la zona del local. Sustituye a toLocaleString,
 * toLocaleDateString y toLocaleTimeString. `tipo` elige los campos por
 * omisión de cada uno cuando no se pasan opciones.
 */
export function formatoLocal(
  fecha,
  opciones,
  { tipo = 'fechaHora', locale = 'es-MX' } = {},
) {
  const ms = aMs(fecha);
  if (!Number.isFinite(ms)) return '';
  let o = opciones;
  if (!o || !Object.keys(o).some((k) => k !== 'hour12' && k !== 'hourCycle')) {
    const base =
      tipo === 'fecha'
        ? { year: 'numeric', month: 'numeric', day: 'numeric' }
        : tipo === 'hora'
          ? { hour: 'numeric', minute: '2-digit', second: '2-digit' }
          : {
              year: 'numeric',
              month: 'numeric',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
              second: '2-digit',
            };
    o = { ...base, ...(o || {}) };
  }
  return formateador(o, locale).format(ms);
}

// ── Sólo para pruebas ────────────────────────────────────────────────────────

export function __probarReloj(f = {}) {
  fuentes = { ...fuentesReales, ...f };
  ancla = null;
  zona = ZONA_POR_DEFECTO;
  cacheFormatos.clear();
}

export function __relojReal() {
  fuentes = fuentesReales;
  ancla = null;
  zona = ZONA_POR_DEFECTO;
  cacheFormatos.clear();
}
