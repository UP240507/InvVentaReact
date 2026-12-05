// La comprobación del candado de la caja (0.3.8): ver `DesbloqueoCaja.jsx`.
// Vive aquí y no en el componente para probarla sin pintar el cuadro.
import { autorizar } from './autorizar';
import { supabase } from './supabase';
import { useAuthStore } from '../features/auth/useAuthStore';

const ES_PIN = /^\d{4,6}$/;

/** Comprueba lo tecleado. Devuelve el nombre de quien abrió, o `null`. */
export async function comprobarDesbloqueo(valor) {
  const v = String(valor ?? '').trim();
  if (!v) return null;

  if (ES_PIN.test(v)) {
    const quien = await autorizar({ pin: v, flag: 'gestion' });
    return quien?.nombre || null;
  }

  // La contraseña de la cuenta del aparato. Iniciar sesión otra vez con la
  // misma cuenta sólo renueva su token: no cambia quién es el aparato.
  const { session, user } = useAuthStore.getState();
  const email = session?.user?.email;
  if (!email) return null;
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: v,
  });
  if (error) return null;
  return user?.nombre || email;
}
