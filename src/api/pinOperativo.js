// El PIN operativo (0.3.8, el salvavidas): lo pone cada quien en Mi perfil
// (Chris, 04-dic). Vive en el registro que ya tiene cada uno: `staff` para el
// gerente y los cargos administrativos, `usuarios` para el dueño.
//
// Se guarda directo en la base y no por la cola: es un dato de acceso, y un
// PIN que «se guardará cuando haya red» no sirve para entrar ahora. Sin red se
// dice y no se guarda.
import { supabase } from './supabase';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../features/auth/useAuthStore';

export const PIN_OPERATIVO = /^\d{6}$/;

/**
 * Pone (o quita, con `pin` vacío) el PIN operativo de la cuenta del aparato.
 * @returns {Promise<{ok:true}|{ok:false,error:string}>}
 */
export async function guardarPinOperativo({ persona, pin }) {
  const valor = String(pin ?? '').trim() || null;
  if (valor && !PIN_OPERATIVO.test(valor)) {
    return { ok: false, error: 'El PIN lleva seis dígitos.' };
  }
  if (!persona?.id)
    return { ok: false, error: 'No hay cuenta en este aparato.' };

  const tabla = persona.esEmpleado ? 'staff' : 'usuarios';
  const { error } = await supabase
    .from(tabla)
    .update({ pin_operativo: valor })
    .eq('id', persona.id);
  if (error) {
    // 23505: el disparador `verificar_pin_operativo` dice que ya es de alguien.
    // No se dice de quién: el que prueba PIN no debe enterarse.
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

  // Que el checador de este aparato lo reconozca sin esperar a la recarga.
  if (persona.esEmpleado) {
    useAppStore.setState((s) => ({
      staff: (s.staff || []).map((f) =>
        String(f.id) === String(persona.id)
          ? { ...f, pin_operativo: valor }
          : f,
      ),
    }));
  }
  const user = useAuthStore.getState().user;
  if (user && String(user.id) === String(persona.id)) {
    useAuthStore.setState({ user: { ...user, pin_operativo: valor } });
  }
  return { ok: true };
}
