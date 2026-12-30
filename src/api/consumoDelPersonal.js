/**
 * consumoDelPersonal.js — lo que el personal se comió este mes (0.3.21).
 *
 * Se pregunta a la base porque el aparato sólo guarda los últimos 500
 * movimientos: en un mes con ventas el total saldría corto sin que nada lo
 * dijera. Devuelve `null` si no se pudo leer; no se enseña una cifra a medias.
 */
import { supabase } from './supabase';
import { hoyDelLocal, instanteDelLocal } from '../lib/Reloj';

export const CONSUMO_DEL_PERSONAL = 'Consumo del personal';

export async function consumoDelMes(restauranteId) {
  const [anio, mes] = hoyDelLocal().split('-').map(Number);
  const desde = instanteDelLocal(anio, mes, 1);
  try {
    const { data, error } = await supabase
      .from('movimientos')
      .select('producto_id, cantidad')
      .eq('restaurante_id', restauranteId)
      .eq('tipo', CONSUMO_DEL_PERSONAL)
      .gte('fecha', desde.toISOString());
    return error ? null : data;
  } catch {
    return null;
  }
}
