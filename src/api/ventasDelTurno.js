// Todas las ventas de un turno, de cualquier aparato (H64, 0.3.17).
//
// El corte sumaba lo que la caja tenía en memoria desde que entró. Lo cobrado
// después en un teléfono no estaba: el turno que cerró el 01-dic quedó $504
// corto. Ahora se le pregunta a la base al abrir el corte y otra vez al firmar.
import { supabase } from './supabase';
import { hayInternet } from '../lib/Conexion';

const ESPERA_MS = 8_000;
// PostgREST contesta hasta mil filas por petición.
const PAGINA = 1000;

/** `{ filas, alDia }`. Sin red `alDia` es false y el corte lo dice. */
export async function ventasDelTurno(turnoId) {
  if (turnoId == null || !hayInternet()) return { filas: [], alDia: false };
  let reloj;
  const vencida = new Promise((ok) => {
    reloj = setTimeout(() => ok(null), ESPERA_MS);
  });
  const leer = async () => {
    const filas = [];
    for (let desde = 0; ; desde += PAGINA) {
      const { data, error } = await supabase
        .from('ventas')
        .select('*')
        .eq('turno_id', turnoId)
        .order('id')
        .range(desde, desde + PAGINA - 1);
      if (error) return null;
      filas.push(...(data || []));
      if ((data || []).length < PAGINA) return filas;
    }
  };
  try {
    const filas = await Promise.race([leer().catch(() => null), vencida]);
    return filas ? { filas, alDia: true } : { filas: [], alDia: false };
  } finally {
    clearTimeout(reloj);
  }
}
