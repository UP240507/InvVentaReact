// Lo que la base sabe de la cuenta de una mesa, antes de cobrarla, de mandarle
// una ronda (H42) o de soltarla (H46).
//
// Un aparato que perdió un aviso de realtime (H49) puede ver viva una cuenta
// que otro ya cobró, o vacía una mesa que otro acaba de comandar.
import { supabase } from './supabase';
import { hayInternet } from '../lib/Conexion';

const ESPERA_MS = 3_000;

/**
 * `{ mesa, ventas }`, o `null` si no se pudo saber. Sin red no se detiene la
 * operación: manda lo que ve el aparato.
 */
export async function leerCuenta(mesaId, cuentaId = null) {
  if (!hayInternet()) return null;
  let reloj;
  const vencida = new Promise((ok) => {
    reloj = setTimeout(() => ok(null), ESPERA_MS);
  });
  const leer = async () => {
    const [m, v] = await Promise.all([
      supabase.from('mesas').select('*').eq('id', mesaId).maybeSingle(),
      cuentaId
        ? supabase
            .from('ventas')
            .select('id, folio, total, usuario, fecha, repetida_estado')
            .eq('cuenta_id', cuentaId)
        : { data: [] },
    ]);
    if (m.error || v.error) return null;
    // Sin fila no es «no se pudo saber»: es una mesa que ya no existe, como el
    // pedido de Mostrador que otra caja acaba de cobrar (0.3.22).
    return { mesa: m.data || {}, ventas: v.data || [] };
  };
  try {
    return await Promise.race([leer().catch(() => null), vencida]);
  } finally {
    clearTimeout(reloj);
  }
}

/** La `orden_actual` guardada, o `undefined` si no se pudo saber. */
export async function cuentaEnLaBase(mesaId) {
  const r = await leerCuenta(mesaId);
  return r ? r.mesa.orden_actual : undefined;
}
