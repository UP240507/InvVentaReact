// La pregunta que hace la señal de conexión (0.3.20): la hora de la base, que
// contesta sin sesión. Va con `fetch` y no con el cliente a propósito: el
// cliente renueva primero el token vencido, y sin internet eso se queda
// esperando y taparía la respuesta.
import { TOPE_MS } from '../lib/Conexion';

const URL_BASE = import.meta.env.VITE_SUPABASE_URL;
const LLAVE = import.meta.env.VITE_SUPABASE_KEY;

export async function preguntarPorInternet() {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), TOPE_MS);
  try {
    const r = await fetch(`${URL_BASE}/rest/v1/rpc/hora_de_la_base`, {
      method: 'POST',
      headers: { apikey: LLAVE, 'Content-Type': 'application/json' },
      body: '{}',
      cache: 'no-store',
      signal: corte.signal,
    });
    // El portal de un wifi público contesta 200 con su página, no una hora.
    return r.ok && !Number.isNaN(Date.parse(await r.json()));
  } catch {
    return false;
  } finally {
    clearTimeout(reloj);
  }
}
