// Lo que la base tiene en la cuenta de una mesa, antes de soltarla (H46).
//
// Un aparato que perdió un aviso de realtime (H49) puede ver vacía una mesa que
// otro acaba de comandar. Liberarla borraría esa cuenta, así que se pregunta.
import { supabase } from './supabase';

const ESPERA_MS = 3_000;

/**
 * La `orden_actual` guardada, o `undefined` si no se pudo saber. Sin red no se
 * detiene la operación: manda lo que ve el aparato, como al cobrar.
 */
export async function cuentaEnLaBase(mesaId) {
  if (!navigator.onLine) return undefined;
  let reloj;
  const vencida = new Promise((ok) => {
    reloj = setTimeout(ok, ESPERA_MS);
  });
  const lectura = Promise.resolve(
    supabase
      .from('mesas')
      .select('orden_actual')
      .eq('id', mesaId)
      .maybeSingle(),
  ).then(
    ({ data, error }) => (error || !data ? undefined : data.orden_actual),
    () => undefined,
  );
  try {
    return await Promise.race([lectura, vencida]);
  } finally {
    clearTimeout(reloj);
  }
}
