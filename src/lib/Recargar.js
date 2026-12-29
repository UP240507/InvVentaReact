// "Recargar sistema" (0.3.20). La app de un teléfono la sirve la caja: si no
// contesta, recargar lo dejaría en blanco. La caja la lleva dentro.
import { enTauri } from './Hub';

const TOPE_MS = 4_000;

export async function contestaLaCaja() {
  if (enTauri()) return true;
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), TOPE_MS);
  try {
    const r = await fetch(`${window.location.origin}/`, {
      method: 'HEAD',
      cache: 'no-store',
      signal: corte.signal,
    });
    return r.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(reloj);
  }
}

export const recargar = () => window.location.reload();
