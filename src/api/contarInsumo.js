// Corregir a mano la existencia de un insumo: manda lo contado (A1, 02-ene).
//
// Directo a la base y no por la cola: un conteo que sube horas después ya no es
// cierto, y borraría lo que se vendió entre medio. Por eso pide internet.
import { supabase } from './supabase';
import { hayInternet } from '../lib/Conexion';

export async function contarInsumo({ producto, contado, id, usuario, franja }) {
  if (!hayInternet())
    return {
      ok: false,
      error: 'Cambiar la existencia a mano necesita internet.',
    };
  const { data, error } = await supabase
    .rpc('contar_insumo', {
      p_producto: producto,
      p_contado: contado,
      p_id: id,
      p_usuario: usuario,
      p_franja: franja ?? null,
    })
    .then(
      (r) => r,
      () => ({}),
    );
  if (data?.ok) return data;
  return {
    ok: false,
    error: error?.message || 'No hubo respuesta. Vuelve a intentar.',
  };
}
