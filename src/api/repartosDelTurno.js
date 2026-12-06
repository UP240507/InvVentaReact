// Los repartos de propinas pagados de la caja de un turno (D8, 06-dic).
//
// De la copia local (lo que se repartió en este aparato, aunque no haya
// subido) y de la base (lo que se repartió en otro aparato). Sin red, o si la
// base falla, se queda con lo local: el corte no puede esperar a la red.
import { supabase } from './supabase';
import { localDB } from '../store/localDB';

export async function repartosDelTurno(turnoId) {
  if (turnoId == null) return [];
  let locales = [];
  try {
    locales = await localDB.propinas_reparto
      .where('turno_pago_id')
      .equals(turnoId)
      .toArray();
  } catch {
    /* sin la tabla local (otra versión abierta en otra pestaña) */
  }
  let remotos = [];
  try {
    const { data, error } = await supabase
      .from('propinas_reparto')
      .select('id, turno_pago_id, pagado_de_caja')
      .eq('turno_pago_id', turnoId);
    if (!error && Array.isArray(data)) remotos = data;
  } catch {
    /* sin red */
  }
  return [...locales, ...remotos];
}
