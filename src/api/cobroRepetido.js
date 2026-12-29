// Resolver un cobro repetido (H42, 0.3.17).
//
// Con PIN de gestión, o con la contraseña del dueño, que abre una sesión aparte
// (ver `conContrasena`). El PIN lo comprueba la base dentro de la misma
// operación: en la caja la sesión es la del dueño aunque opere el cajero.
import { supabase } from './supabase';
import { conContrasena } from './subirPrecios';
import { hayInternet } from '../lib/Conexion';

const CAUSAS = {
  pin: 'Ese PIN no puede resolverlo. Tiene que ser de un gerente.',
  dueno:
    'Ese corte ya está firmado: sólo el dueño puede cambiarlo, con su contraseña.',
};

export async function resolverCobroRepetido({
  venta,
  anula = null,
  motivo,
  pin = '',
  contrasena = '',
}) {
  const datos = { p_venta: venta, p_anula: anula, p_motivo: motivo };
  let r;
  if (contrasena) {
    r = await conContrasena(contrasena, 'resolver_cobro_repetido', datos);
  } else {
    if (!hayInternet())
      return { ok: false, error: 'Resolverlo necesita internet.' };
    const { data, error } = await supabase.rpc('resolver_cobro_repetido', {
      ...datos,
      p_pin: pin,
    });
    r = error ? { ok: false, error: error.message } : data;
  }
  if (r?.ok) return r;
  return {
    ok: false,
    causa: r?.causa,
    error:
      CAUSAS[r?.causa] || r?.error || 'No hubo respuesta. Vuelve a intentar.',
  };
}
