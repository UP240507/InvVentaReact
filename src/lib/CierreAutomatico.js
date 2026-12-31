// ─── EL CIERRE AUTOMÁTICO DEL TURNO (H8, 0.3.19) ────────────────────────────
// La regla, sin pantalla ni red. Decisiones y diseño del 25-dic en
// DISENO_25-DIC_CIERRE_AUTOMATICO_DEL_TURNO.md.
//
// Le toca cerrar a la más tardía de tres horas: una hora después de la salida,
// media hora después de lo último que pasó, y hasta donde se pospuso. Nunca
// después de la apertura del siguiente día con servicio (el tope): ahí se
// cierra aunque quede una mesa, porque un turno que cruza al día siguiente
// revuelve el dinero de los dos.
//
// `horario` es `configuracion.horario`: `{ "0": [{ abre, sale }], ... }` con
// "0" = domingo, y una lista vacía en los días de descanso. Sin horario nada se
// cierra solo.
import {
  horaBase,
  partesDelLocal,
  instanteDelLocal,
  diaDelLocal,
  formatoLocal,
} from './Reloj';

const MIN = 60_000;
/** Cuánto se espera después de la hora de salida. */
export const GRACIA_MIN = 60;
/** Cuánto sin movimiento hace falta para cerrar, y lo que da cada "posponer". */
export const QUIETO_MIN = 30;
/** Con cuánta anticipación se avisa. */
export const AVISO_MIN = 10;
/**
 * Cuánto se espera cuando la caja vuelve a leer la base después de un corte de
 * internet. Un teléfono que también estaba sin red necesita ese rato para subir
 * lo suyo: el cierre lo saca, y lo que no subió se queda en él.
 */
export const VUELTA_MIN = 5;

const ms = (v) => {
  if (v == null || v === '') return 0;
  const n = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(n) ? n : 0;
};

const partesDeHora = (h) => String(h).split(':').map(Number);

/** ¿Hay algún día con servicio? */
export function hayHorario(horario) {
  return (
    !!horario &&
    typeof horario === 'object' &&
    Object.values(horario).some((b) => Array.isArray(b) && b.length > 0)
  );
}

/** Los turnos del día que está a `desplaza` días de `fecha`, en milisegundos. */
function bloquesDe(horario, fecha, desplaza) {
  const p = partesDelLocal(fecha);
  const dia = (((p.diaSemana + desplaza) % 7) + 7) % 7;
  const lista = Array.isArray(horario?.[dia]) ? horario[dia] : [];
  return lista.map(({ abre, sale }) => {
    const en = (hora, d) =>
      instanteDelLocal(
        p.anio,
        p.mes,
        p.dia + desplaza + d,
        ...partesDeHora(hora),
      ).getTime();
    // Una salida menor que la apertura es de la madrugada siguiente.
    return { abre: en(abre, 0), sale: en(sale, sale <= abre ? 1 : 0) };
  });
}

/**
 * La salida que le toca a un turno: la primera a la que le falte al menos media
 * hora cuando se abre. Quien abre a la 1:45 abre para la tarde, no para la
 * salida de las 2:00. `null` si ese día ya no queda ninguna.
 */
export function salidaDelTurno(horario, apertura) {
  const a = ms(apertura);
  return (
    [...bloquesDe(horario, a, -1), ...bloquesDe(horario, a, 0)].find(
      (b) => b.sale - a >= QUIETO_MIN * MIN,
    )?.sale ?? null
  );
}

/** La primera apertura del siguiente día con servicio. */
export function topeDelTurno(horario, apertura) {
  for (let d = 1; d <= 7; d++) {
    const [primero] = bloquesDe(horario, ms(apertura), d);
    if (primero) return primero.abre;
  }
  return null;
}

/**
 * Qué toca hacer ahora con el turno abierto.
 *
 * @param {object} p
 * @param {object} p.horario
 * @param {object} p.turno       el turno abierto
 * @param {*}      p.movimiento  lo último que tocó una cuenta o el cajón
 * @param {number} p.mesas       cuántas mesas siguen abiertas
 * @param {*}      p.volvioLaRed cuándo volvió a contestar la base tras fallar
 * @returns {{que: 'nada'|'avisar'|'avisar_mesas'|'cerrar', toca?: number,
 *            hora?: number, tope?: number}}
 *   `toca` es cuándo se va a cerrar; `hora`, la que se le pone al cierre. Son
 *   la misma salvo cuando se espera a los teléfonos al volver la red: eso
 *   retrasa el momento de cerrar, no la hora del corte (D5).
 */
export function decidirCierre({
  horario,
  turno,
  movimiento = null,
  mesas = 0,
  volvioLaRed = null,
  ahora = horaBase(),
}) {
  if (!turno || !hayHorario(horario)) return { que: 'nada' };
  const t = ms(ahora);
  const apertura = ms(turno.fecha_apertura);
  const ultimo = ms(movimiento);
  const tope = topeDelTurno(horario, apertura);
  const vuelta = ms(volvioLaRed) ? ms(volvioLaRed) + VUELTA_MIN * MIN : 0;
  if (t >= tope) {
    const hora = Math.max(tope, ultimo);
    return t >= vuelta
      ? { que: 'cerrar', hora, tope }
      : { que: 'avisar', toca: vuelta, hora, tope };
  }

  const salida = salidaDelTurno(horario, apertura);
  const toca = Math.min(
    tope,
    Math.max(
      salida === null ? 0 : salida + GRACIA_MIN * MIN,
      Math.max(apertura, ultimo, ms(turno.reabierto_en)) + QUIETO_MIN * MIN,
      ms(turno.pospuesto_hasta),
    ),
  );
  if (t < toca - AVISO_MIN * MIN) return { que: 'nada', toca, tope };
  if (mesas > 0) return { que: 'avisar_mesas', toca, tope };
  const cuando = Math.max(toca, vuelta);
  return t >= cuando
    ? { que: 'cerrar', hora: toca, tope }
    : { que: 'avisar', toca: cuando, hora: toca, tope };
}

/** Hasta cuándo queda el turno si se pospone ahora. */
export function posponerHasta(toca, ahora = horaBase()) {
  return new Date(Math.max(ms(toca), ms(ahora)) + QUIETO_MIN * MIN);
}

/** Lo que se le dice a quien va a guardar un horario que cierra el turno (H70). */
export function textoDelCierre({ que, toca, turno }) {
  const dia = formatoLocal(turno.fecha_apertura, {
    weekday: 'long',
    day: 'numeric',
  });
  const deCual = `turno que se abrió el ${dia}`;
  if (que === 'cerrar')
    return `Con este horario ya pasó la salida: se cierra el ${deCual}. El efectivo se cuenta después.`;
  if (que === 'avisar_mesas')
    return `Con este horario ya le toca cerrarse al ${deCual}: se cierra en cuanto se cobren las mesas abiertas.`;
  const hora = formatoLocal(toca, { hour: 'numeric', minute: '2-digit' });
  return `Con este horario, el ${deCual} se cierra a las ${hora}.`;
}

// ── LO QUE QUEDA POR REVISAR ────────────────────────────────────────────────

/** Lo cerró la caja sola y nadie ha firmado su corte. */
export function porRevisar(turno) {
  return (
    turno?.estado === 'cerrado' &&
    turno?.cierre_automatico === true &&
    !turno?.arqueo_autorizado_por
  );
}

const masNuevoPrimero = (a, b) => ms(b.fecha_apertura) - ms(a.fecha_apertura);

/** Los cierres sin firmar, del más nuevo al más viejo. */
export function turnosPorRevisar(turnos = []) {
  return (turnos || []).filter(porRevisar).sort(masNuevoPrimero);
}

/** ¿Se abrió otro turno después de éste? */
export function hayTurnoDespues(turno, turnos = []) {
  return (turnos || []).some(
    (t) =>
      String(t.id) !== String(turno?.id) &&
      ms(t.fecha_apertura) > ms(turno?.fecha_apertura),
  );
}

/**
 * ¿El dinero del cajón sigue siendo el de este turno? Con otro turno abierto
 * después, lo que hay en el cajón ya está revuelto y contarlo no dice nada.
 */
export function sePuedeContar(turno, turnos = []) {
  return (
    porRevisar(turno) && !turno.contado_en && !hayTurnoDespues(turno, turnos)
  );
}

/** El que hay que contar antes de abrir caja, o `null`. */
export function turnoPorContar(turnos = []) {
  return turnosPorRevisar(turnos).find((t) => sePuedeContar(t, turnos)) || null;
}

/**
 * ¿Se puede reabrir? (D7) Sólo lo que se cerró solo, sin contar, sin otro turno
 * después y antes del tope: pasado el tope se volvería a cerrar en el momento.
 */
export function sePuedeReabrir(turno, turnos, horario, ahora = horaBase()) {
  if (!sePuedeContar(turno, turnos)) return false;
  const tope = hayHorario(horario)
    ? topeDelTurno(horario, turno.fecha_apertura)
    : null;
  return tope === null || ms(ahora) < tope;
}

/** ¿Un corte que ya no se toca? Lo cerrado solo y sin firmar todavía no lo es. */
export function corteFirmado(turno) {
  return turno?.estado === 'cerrado' && !porRevisar(turno);
}

/**
 * La mesa que venía abierta de antes del turno actual (D1). En un corte normal
 * no queda ninguna: sólo pasa cuando el turno anterior se cerró en el tope.
 */
export function mesaDeAyer(mesa, turnoAbierto) {
  const abierta = ms(mesa?.orden_actual?.abierta_en);
  return (
    !!turnoAbierto && abierta > 0 && abierta < ms(turnoAbierto.fecha_apertura)
  );
}

/**
 * A qué hora empieza la tarde de ese día según el horario (D12): la apertura de
 * su segundo turno, "HH:MM". `null` si ese día no tiene dos.
 */
export function inicioDeLaTarde(horario, fecha = horaBase()) {
  const p = partesDelLocal(fecha);
  const lista = p && hayHorario(horario) ? horario[p.diaSemana] : null;
  return Array.isArray(lista) && lista.length > 1 ? lista[1].abre : null;
}

/** El día al que pertenece un turno: el de su apertura (D8). */
export function diaDelTurno(turno) {
  return turno?.fecha_apertura ? diaDelLocal(turno.fecha_apertura) : null;
}

// ── CAPTURARLO ──────────────────────────────────────────────────────────────

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Qué le falta al horario de un día, o `null` si está bien. Es la misma regla
 * que el `check` de la base (`horario_valido`): aquí se dice antes de guardar.
 */
export function errorDelDia(lista = []) {
  for (const { abre, sale } of lista) {
    if (!HORA.test(abre || '') || !HORA.test(sale || ''))
      return 'Faltan horas.';
    if (abre === sale) return 'La apertura y la salida son la misma hora.';
  }
  if (lista.length === 2) {
    const [uno, dos] = lista;
    if (uno.sale <= uno.abre)
      return 'Con dos turnos, el primero tiene que acabar el mismo día.';
    if (dos.abre < uno.sale)
      return 'El segundo turno abre antes de que acabe el primero.';
  }
  return null;
}

// En el orden en que se habla de la semana. La clave es la de la base: 0 es
// domingo.
export const DIAS = [
  [1, 'Lunes'],
  [2, 'Martes'],
  [3, 'Miércoles'],
  [4, 'Jueves'],
  [5, 'Viernes'],
  [6, 'Sábado'],
  [0, 'Domingo'],
];

/** El primer problema del horario, con el nombre del día, o `null`. */
export function problemaDelHorario(horario) {
  for (const [dia, nombre] of DIAS) {
    const error = errorDelDia(horario?.[dia] || []);
    if (error) return `${nombre}: ${error}`;
  }
  return null;
}

/** "jueves 24", para nombrar un turno en pantalla. */
export function nombreDelTurno(turno) {
  const pide = (o) => formatoLocal(turno?.fecha_apertura, o, { tipo: 'fecha' });
  return `${pide({ weekday: 'long' })} ${pide({ day: 'numeric' })}`;
}

/**
 * El turno que se cerró solo y cuyo conteo es lo que hay en el cajón: ya se
 * contó y no se ha abierto otro. El fondo del siguiente parte de ahí.
 */
export function turnoRecienContado(turnos = []) {
  return (
    (turnos || []).find(
      (t) =>
        t.estado === 'cerrado' &&
        t.cierre_automatico &&
        t.contado_en &&
        !hayTurnoDespues(t, turnos),
    ) || null
  );
}
