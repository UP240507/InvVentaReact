// Corregir una recepción ya ingresada (C7, 0.3.22).
//
// La cuenta la hace la base y no el aparato: mientras alguien corrige, otro
// puede estar vendiendo ese insumo, y escribir la existencia que se ve en
// pantalla borraría esa venta. Por eso pide internet.
import { supabase } from './supabase';
import { hayInternet } from '../lib/Conexion';

export async function corregirRecepcion({ orden, id, renglones, motivo, pin }) {
  if (!hayInternet())
    return { ok: false, error: 'Corregir una recepción necesita internet.' };
  const { data, error } = await supabase
    .rpc('corregir_recepcion', {
      p_orden: orden,
      p_id: id,
      p_renglones: renglones,
      p_motivo: motivo,
      p_pin: pin,
    })
    .then(
      (r) => r,
      () => ({}),
    );
  if (data?.ok) return data;
  return {
    ok: false,
    error:
      data?.causa === 'pin'
        ? 'Ese PIN no puede corregirla. Tiene que ser de un gerente.'
        : error?.message || 'No hubo respuesta. Vuelve a intentar.',
  };
}
