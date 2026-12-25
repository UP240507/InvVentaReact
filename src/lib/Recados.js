/**
 * Recados.js — el aviso de un mesero al de otra zona (0.3.8; D8 y D,
 * diseño 04-dic §6 y §11.5).
 *
 * ── LO DECIDIDO ─────────────────────────────────────────────────────────────
 * - Un mini chat de mensajes fijos, más un texto libre opcional.
 * - Le llega al mesero de la zona de la mesa. Si la zona no tiene mesero, o
 *   su mesero no tiene entrada abierta en el reloj, le llega directo a quien
 *   tenga `recibe_recados_escalados` (a quién se escala es configurable: es un
 *   flag del rol).
 * - Si su mesero no lo atiende en `recado_escala_seg` (120 s), se escala: lo
 *   ven también los que reciben escalados. El mesero lo sigue viendo.
 * - Atender es un toque, y el recado queda en el historial del turno.
 *
 * ── POR QUÉ LA ESCALA SE DECIDE AQUÍ Y NO EN UN SERVIDOR ────────────────────
 * Nadie vigila el reloj del lado de la base: cada aparato mira la hora del
 * recado y decide si ya le toca verlo. Funciona sin red, y la tabla sólo
 * guarda lo que pasó.
 *
 * Puro: sin React, sin stores, sin red.
 */
import { estaDentro } from './Asistencias';
import { zonaDe } from './Zonas';

export const TIPOS_RECADO = [
  { id: 'ordenar', texto: 'Quiere ordenar' },
  { id: 'cuenta', texto: 'Pide la cuenta' },
  { id: 'falta', texto: 'Le falta algo' },
  { id: 'llama', texto: 'Le llama' },
];

export const ESCALA_SEG_POR_OMISION = 120;

/** El texto que se lee del recado: el fijo, o el libre si es «otro». */
export function textoDeRecado(recado) {
  const fijo = TIPOS_RECADO.find((t) => t.id === recado?.tipo)?.texto;
  const libre = String(recado?.texto || '').trim();
  if (fijo && libre) return `${fijo}: ${libre}`;
  return fijo || libre || 'Recado';
}

/**
 * ¿A quién va? Al mesero de la zona si está trabajando; si no, `null`, que es
 * «directo a los que reciben escalados».
 *
 * "Trabajando" es la regla de la pared (0.3.13): su última marca es entrada y
 * no tiene más de 18 h. Hasta la 0.3.14 se contaba sólo la entrada del día, y
 * a la medianoche el mesero que seguía en el piso dejaba de recibir sus
 * recados (H55, decidido el 25-dic).
 */
export function paraQuien({
  mesa,
  asignaciones = {},
  asistencias = [],
  ahora,
} = {}) {
  const id = asignaciones[zonaDe(mesa)];
  if (!id) return null;
  return estaDentro(asistencias, id, ahora === undefined ? {} : { ahora })
    ? id
    : null;
}

/** Los segundos de espera antes de escalar, con un piso por si viene basura. */
export function escalaSeg(configuracion) {
  const n = Number(configuracion?.recado_escala_seg);
  return Number.isFinite(n) && n >= 30 ? n : ESCALA_SEG_POR_OMISION;
}

/** ¿Ya pasó su tiempo sin que nadie lo atendiera, o nunca tuvo mesero? */
export function estaEscalado(recado, ahora, segundos) {
  if (!recado || recado.atendido_en) return false;
  if (recado.para_id == null) return true;
  const creado = Date.parse(recado.created_at);
  if (!Number.isFinite(creado)) return false;
  return ahora - creado >= segundos * 1000;
}

/**
 * Los recados sin atender que esta persona tiene que ver ahora, el más viejo
 * primero.
 *
 * @param {object} p
 * @param {Array}  p.recados
 * @param {object} p.persona   quien opera (`usePermisos().persona`)
 * @param {object} p.cap       sus capacidades
 * @param {number} p.ahora     ms; se pasa para poder probarlo
 * @param {number} p.segundos  `escalaSeg(configuracion)`
 * @param {string} [p.turnoId] sólo los del turno abierto
 */
export function recadosParaMi({
  recados = [],
  persona,
  cap,
  ahora,
  segundos,
  turnoId,
} = {}) {
  if (!persona) return [];
  // Los ids de staff y de usuarios se enciman: el recado va a un mesero, que
  // vive en staff; el dueño (usuarios) nunca es el destinatario directo.
  const esStaff = persona.esEmpleado === true;
  const recibeEscalados = cap?.recibe_recados_escalados === true;
  return (recados || [])
    .filter((r) => !r.atendido_en)
    .filter(
      (r) => !turnoId || !r.turno_id || String(r.turno_id) === String(turnoId),
    )
    .filter((r) => {
      const esMio =
        esStaff &&
        r.para_id != null &&
        String(r.para_id) === String(persona.id);
      if (esMio) return true;
      return recibeEscalados && estaEscalado(r, ahora, segundos);
    })
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}
