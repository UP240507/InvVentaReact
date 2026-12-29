// Subir precios en masa y deshacerlo (diseño del 24-dic, §2.4 y §2.5).
//
// ── POR QUÉ OTRA CONEXIÓN ───────────────────────────────────────────────────
// La base pide que la contraseña del dueño se haya puesto hace menos de cinco
// minutos. Volver a entrar con el cliente de siempre cambiaría la sesión de la
// caja, y la caja está registrada con ella (H32): al cerrar el turno la base la
// trataría como un teléfono cualquiera. Así que la contraseña abre una sesión
// aparte, que hace una sola cosa y se cierra.
import { createClient } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { useAuthStore } from '../features/auth/useAuthStore';
import { hayInternet } from '../lib/Conexion';

const SIN_RED =
  'No hubo respuesta. Revisa la red y vuelve a intentar: no se aplica dos veces.';

const esDeRed = (e) =>
  !hayInternet() ||
  e?.name === 'AuthRetryableFetchError' ||
  /failed to fetch|networkerror|load failed|fetch failed|timeout/i.test(
    e?.message || '',
  );

function conexionAparte() {
  return createClient(
    import.meta.env.VITE_SUPABASE_URL || 'https://placeholder.supabase.co',
    import.meta.env.VITE_SUPABASE_KEY || 'placeholder-key',
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        // Llave propia: con la de siempre, el cierre de esta sesión se
        // confundiría con el de la caja.
        storageKey: 'invventa-contrasena-del-dueno',
      },
    },
  );
}

/** Llama a `funcion` con la contraseña recién puesta. */
export async function conContrasena(contrasena, funcion, datos) {
  const email = useAuthStore.getState().session?.user?.email;
  if (!email) return { ok: false, error: 'Entra otra vez con tu cuenta.' };
  const aparte = conexionAparte();
  try {
    const { error: malaClave } = await aparte.auth.signInWithPassword({
      email,
      password: contrasena,
    });
    if (malaClave) {
      return {
        ok: false,
        error: esDeRed(malaClave) ? SIN_RED : 'La contraseña no es correcta.',
      };
    }
    const { data, error } = await aparte.rpc(funcion, datos);
    if (error) {
      if (esDeRed(error)) return { ok: false, error: SIN_RED };
      return {
        ok: false,
        error:
          error.code === '42501'
            ? 'Sólo la cuenta del dueño puede hacer esto.'
            : `No se aplicó: ${error.message}`,
      };
    }
    return data ?? { ok: false, error: SIN_RED };
  } catch (e) {
    return {
      ok: false,
      error: esDeRed(e) ? SIN_RED : `No se aplicó: ${e?.message}`,
    };
  } finally {
    // 'local': sólo esta sesión. Sin eso cerraría todas las del dueño, la de la
    // caja incluida.
    await aparte.auth.signOut({ scope: 'local' }).catch(() => {});
  }
}

export const subirPrecios = ({ id, motivo, regla, cambios, contrasena }) =>
  conContrasena(contrasena, 'subir_precios', {
    p_id: id,
    p_motivo: motivo,
    p_regla: regla,
    p_cambios: cambios,
  });

export const deshacerSubida = ({ id, motivo, contrasena }) =>
  conContrasena(contrasena, 'deshacer_subida_precios', {
    p_id: id,
    p_motivo: motivo,
  });

/** La última subida que sigue puesta, `null` si no hay, `undefined` sin red. */
export async function ultimaSubida() {
  const { data, error } = await supabase
    .from('subidas_precios')
    .select('id, creada_en, hecha_por, motivo, regla, productos, precios')
    .is('deshecha_en', null)
    .order('orden', { ascending: false })
    .limit(1);
  if (error) return undefined;
  return data?.[0] ?? null;
}
