// Lo que la caja le pregunta a la base antes de cerrar un turno sola (0.3.19).
//
// `null` es "no contestó", y entonces no se cierra: la caja no puede saber si
// un teléfono sigue vendiendo. Se guía por la respuesta y no por
// `navigator.onLine`, que con wifi y sin internet dice que hay red.
import { supabase } from './supabase';

const ESPERA_MS = 8_000;

/** `{ estado, pospuesto_hasta, movimiento, mesas: [{ id, nombre }] }` o null. */
export async function lecturaParaCierre(turnoId) {
  let reloj;
  const vencida = new Promise((ok) => {
    reloj = setTimeout(() => ok(null), ESPERA_MS);
  });
  const leer = async () => {
    const { data, error } = await supabase.rpc('lectura_para_cierre', {
      p_turno: turnoId,
    });
    return error ? null : data;
  };
  try {
    return await Promise.race([leer().catch(() => null), vencida]);
  } finally {
    clearTimeout(reloj);
  }
}

/** La fila del turno como está en la base, o null. */
export async function leerTurno(turnoId) {
  try {
    const { data } = await supabase
      .from('turnos')
      .select('*')
      .eq('id', turnoId)
      .maybeSingle();
    return data ?? null;
  } catch {
    return null;
  }
}
