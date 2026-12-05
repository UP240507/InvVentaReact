// El PIN operativo (0.3.8, el salvavidas): lo pone cada quien en Mi perfil
// (Chris, 04-dic). Es de la persona: de su ficha de `staff` (el gerente y los
// cargos administrativos) o de su cuenta de `usuarios` (el dueño).
//
// Desde la 0.3.9 se guarda con hash en `pines`, por `poner_pin`, y el aparato
// ya no lo ve: para decir si hay uno puesto se pregunta `mis_pines`.
//
// Se guarda directo en la base y no por la cola: es un dato de acceso, y un
// PIN que «se guardará cuando haya red» no sirve para entrar ahora. Sin red se
// dice y no se guarda.
import { supabase } from './supabase';

export const PIN_OPERATIVO = /^\d{6}$/;

/**
 * Pone (o quita, con `pin` vacío) el PIN operativo de la cuenta del aparato.
 * @returns {Promise<{ok:true}|{ok:false,error:string}>}
 */
export async function guardarPinOperativo({ persona, pin }) {
  const valor = String(pin ?? '').trim();
  if (valor && !PIN_OPERATIVO.test(valor)) {
    return { ok: false, error: 'El PIN lleva seis dígitos.' };
  }
  if (!persona?.id)
    return { ok: false, error: 'No hay cuenta en este aparato.' };

  const { error } = await supabase.rpc('poner_pin', {
    p_tabla: persona.esEmpleado ? 'staff' : 'usuarios',
    p_id: persona.id,
    p_tipo: 'operativo',
    p_pin: valor,
  });
  if (error) {
    // 23505: `pines` es único por local. No se dice de quién: el que prueba
    // PIN no debe enterarse.
    if (error.code === '23505') {
      return {
        ok: false,
        error: 'Ese PIN ya lo usa alguien del local. Elige otro.',
      };
    }
    return {
      ok: false,
      error: 'No se pudo guardar. Revisa la red e inténtalo de nuevo.',
    };
  }
  return { ok: true };
}

/** ¿La cuenta del aparato tiene PIN operativo puesto? `null` si no se sabe. */
export async function tienePinOperativo() {
  const { data, error } = await supabase.rpc('mis_pines');
  if (error || !Array.isArray(data)) return null;
  return data.includes('operativo');
}
