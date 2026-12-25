/**
 * verificarPin.js — ¿de quién es este PIN? (0.3.9, decisión S2 del 05-dic).
 *
 * Hasta la 0.3.8 cada aparato comparaba el PIN contra la plantilla que tenía
 * guardada, con los PIN en claro. Desde la 0.3.9 el aparato no tiene PIN ni
 * hash de nadie: pregunta, y le contestan quién es (`{ tabla, id, tipo }`) o
 * nadie. Qué puede autorizar esa persona lo sigue decidiendo
 * `lib/Autorizacion.js` con las capacidades.
 *
 * A quién pregunta, en este orden:
 *
 *   1. La caja de escritorio y el teléfono emparejado, al hub. Funciona sin
 *      internet: la caja guarda la plantilla (`src-tauri/src/hub/pines.rs`).
 *   2. Si no hay hub (un local que sólo usa el navegador) o el hub no
 *      contesta, a la base (`verificar_pin`). Necesita red.
 *
 * El freno (5 fallos seguidos: 60 s, 30 s si la sesión es de un puesto alto)
 * está en los dos sitios. Cuando frena se lanza `PinFrenado`, con los
 * segundos que faltan: no es «PIN incorrecto», y quien teclea tiene que saber
 * que esperar es lo que toca.
 */
import { supabase } from './supabase';
import { enTauri, leerToken, verificarPinEnHub } from '../lib/Hub';
import { PIN_MINIMO } from '../lib/Autorizacion';

export class PinFrenado extends Error {
  constructor(segundos) {
    super(`Demasiados intentos. Espera ${segundos} segundos.`);
    this.name = 'PinFrenado';
    this.segundos = segundos;
  }
}

const enLinea = () =>
  typeof navigator === 'undefined' || navigator.onLine !== false;

const esPersona = (p) =>
  p && (p.tabla === 'staff' || p.tabla === 'usuarios') && p.id != null
    ? { tabla: p.tabla, id: p.id, tipo: p.tipo || 'acceso' }
    : null;

async function preguntarALaBase(pin) {
  const { data, error } = await supabase.rpc('verificar_pin', { p_pin: pin });
  if (error) {
    if (error.code === 'P0429') {
      const s = Number(String(error.message).match(/(\d+)/)?.[1]) || 60;
      throw new PinFrenado(s);
    }
    throw error;
  }
  return esPersona(Array.isArray(data) ? data[0] : data);
}

/**
 * @param {string} pin
 * @param {{elevado?: boolean}} opciones  la sesión del aparato es de un
 *   puesto alto (el freno dura 30 s y no 60)
 * @returns {Promise<{tabla:string,id:number,tipo:string}|null>}
 */
export async function verificarPin(pin, { elevado = false } = {}) {
  const p = String(pin ?? '').trim();
  // Un PIN de menos de 4 dígitos ni se pregunta (23-nov): evita que un campo
  // a medio teclear gaste un intento del freno.
  if (p.length < PIN_MINIMO) return null;

  if (enTauri() || leerToken()) {
    const r = await verificarPinEnHub({ pin: p, elevado });
    if (r?.frenado || r?.status === 429) throw new PinFrenado(r.segundos || 60);
    if (r?.ok) {
      const persona = esPersona(r.persona);
      if (persona) return persona;
      // El hub dijo "nadie". Puede ser un PIN equivocado o uno nuevo que su
      // plantilla todavía no trae (H58: C2 dejó a la caja sin poder
      // actualizarla del 17 al 24-dic). Con red, la base tiene la última
      // palabra; sin red, "nadie" es lo único que hay. Hasta el 24-dic aquí no
      // se insistía con la base, para no gastar dos intentos del freno; Chris
      // eligió que un PIN nuevo no se quede fuera.
      if (!enLinea()) return null;
    }
    // El hub no contestó o todavía no tiene la plantilla: a la base.
  }
  return preguntarALaBase(p);
}
