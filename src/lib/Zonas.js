/**
 * Zonas.js — cada mesero, su área (0.3.8; decisiones D5 a D7 y C, diseño
 * 04-dic §5).
 *
 * ── LO DECIDIDO ─────────────────────────────────────────────────────────────
 * - Un mesero por zona; un mesero puede llevar varias (D5).
 * - La asignación se rehace cada día porque las zonas rotan (D6): vive en el
 *   TURNO, no en Configuración, para que quede quién llevaba qué cada día. Al
 *   abrir la caja se copia la del último turno; la de Configuración es sólo el
 *   valor de arranque de un local nuevo.
 * - La reasigna el gerente cuando lo necesita (C), y con un toque le pasa a
 *   otro las zonas de quien se va a comer, y con otro se las regresa (§11).
 * - Quien tiene `limita_a_su_zona` (el mesero) ve lo suyo arriba y lo ajeno
 *   en gris, sin abrirlo ni comandarlo (D7). Una zona sin mesero, o cuyo
 *   mesero no tiene entrada abierta en el reloj, la toca cualquiera: nunca
 *   queda una mesa sin atender. Cajero, Capitán, Gerente y dueño tocan todo.
 *
 * Puro: sin React, sin stores, sin red.
 */
import { estaDentro } from './Asistencias';
import { claveDeZona } from './ZonasDelTurno';

export const SIN_AREA = 'Sin Área';

export const zonaDe = (mesa) => mesa?.zona || SIN_AREA;

// Las dos de abajo viven aparte, sin importar nada: `useAppStore` las usa al
// abrir el turno, y si arrastrara `Asistencias` el empaquetador fundía el
// almacén con el chunk de entrada y la app arrancaba en blanco («create is not
// a function»: el ciclo useAppStore ↔ useSessionStore entre chunks). Medido
// el 05-dic con la compilación de las E2E.
export {
  asignacionesVigentes,
  asignacionesParaTurnoNuevo,
  alinearZonas,
  claveDeZona,
} from './ZonasDelTurno';

/**
 * Las otras maneras en que las mesas escriben esta misma zona (H73), con
 * cuántas mesas tiene cada una; primero la más usada. Vacío si no hay duda.
 *
 * @param {string} zona   como se quiere guardar
 * @param {Array}  mesas  las demás mesas, sin la que se está guardando
 * @returns {{ zona: string, mesas: number }[]}
 */
export function otrasEscrituras(zona, mesas = []) {
  const cuenta = new Map();
  for (const m of mesas || []) {
    const z = zonaDe(m);
    if (z === zona || claveDeZona(z) !== claveDeZona(zona)) continue;
    cuenta.set(z, (cuenta.get(z) || 0) + 1);
  }
  return [...cuenta]
    .map(([z, n]) => ({ zona: z, mesas: n }))
    .sort((a, b) => b.mesas - a.mesas);
}

/**
 * ¿Puede esta persona abrir y comandar esta mesa?
 *
 * @param {object} p
 * @param {object} p.mesa
 * @param {object} p.persona       quien opera (`usePermisos().persona`)
 * @param {object} p.cap           sus capacidades
 * @param {object} p.asignaciones  zona → id del mesero
 * @param {Array}  p.asistencias   para saber si el dueño de la zona está dentro
 */
export function puedeTocarMesa({
  mesa,
  persona,
  cap,
  asignaciones = {},
  asistencias = [],
  ahora,
} = {}) {
  if (cap?.limita_a_su_zona !== true) return true;
  const idZona = asignaciones[zonaDe(mesa)];
  if (!idZona) return true;
  if (persona && String(idZona) === String(persona.id)) return true;
  // Su mesero no está trabajando: la toca cualquiera. "Trabajando" es la regla
  // de la pared, no la entrada del día (H55): a la medianoche sus mesas
  // seguían siendo suyas.
  return !estaDentro(asistencias, idZona, ahora === undefined ? {} : { ahora });
}

/**
 * Le pasa a `aId` todas las zonas de `deId` y anota de quién eran, para
 * regresárselas con otro toque. Si `deId` ya tenía zonas prestadas por otro,
 * siguen siendo de su dueño original.
 *
 * @returns {{ asignaciones, prestadas, pasadas: string[] }}
 */
export function pasarZonas({ asignaciones = {}, prestadas = {}, deId, aId }) {
  const nuevas = { ...asignaciones };
  const nuevasPrestadas = { ...prestadas };
  const pasadas = [];
  if (!deId || !aId || String(deId) === String(aId)) {
    return { asignaciones: nuevas, prestadas: nuevasPrestadas, pasadas };
  }
  for (const [zona, id] of Object.entries(asignaciones)) {
    if (String(id) !== String(deId)) continue;
    nuevas[zona] = aId;
    if (!nuevasPrestadas[zona]) nuevasPrestadas[zona] = deId;
    pasadas.push(zona);
  }
  return { asignaciones: nuevas, prestadas: nuevasPrestadas, pasadas };
}

/** Le regresa a `duenoId` las zonas que se le prestaron a otro. */
export function regresarZonas({ asignaciones = {}, prestadas = {}, duenoId }) {
  const nuevas = { ...asignaciones };
  const nuevasPrestadas = { ...prestadas };
  const regresadas = [];
  for (const [zona, dueno] of Object.entries(prestadas)) {
    if (String(dueno) !== String(duenoId)) continue;
    nuevas[zona] = duenoId;
    delete nuevasPrestadas[zona];
    regresadas.push(zona);
  }
  return { asignaciones: nuevas, prestadas: nuevasPrestadas, regresadas };
}

/** Las mesas propias primero, luego las demás; dentro, el orden que traían. */
export function ordenarPorZonaPropia(mesas, esPropia) {
  const propias = [];
  const ajenas = [];
  for (const m of mesas || []) (esPropia(m) ? propias : ajenas).push(m);
  return [...propias, ...ajenas];
}
