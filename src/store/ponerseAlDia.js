// El recorrido al volver el internet (0.3.20, diseño §2). Siempre en este
// orden: sesión, canal, subir lo pendiente y leer lo que cambió. El canal va
// antes de leer para que nada se quede entre los dos.
import { useAppStore } from './useAppStore';
import { useAuthStore } from '../features/auth/useAuthStore';
import { useConexionStore } from './useConexionStore';
import { useSyncStore, sesionCortada, MENSAJE_FUERA } from './useSyncStore';
import { hayInternet } from '../lib/Conexion';
import { unoALaVez } from '../lib/Relectura';

// Ningún paso puede dejar el recorrido colgado: el que no conteste se salta.
const conTope = (promesa, ms) => {
  let reloj;
  return Promise.race([
    promesa,
    new Promise((r) => {
      reloj = setTimeout(r, ms);
    }),
  ]).finally(() => clearTimeout(reloj));
};

async function recorrer() {
  const { ponerPuesta } = useConexionStore.getState();
  const auth = useAuthStore.getState();
  if (!auth.restauranteId) return false;
  ponerPuesta('corriendo');
  let listo = false;
  try {
    if ((await conTope(auth.verificarSesionViva(), 10_000)) === false)
      return false;
    if (await conTope(sesionCortada(), 10_000)) {
      await auth._expulsarSesionMuerta(
        'sesión cerrada en la base',
        MENSAJE_FUERA,
      );
      return false;
    }
    await useAppStore.getState().asegurarCanal();
    const cola = useSyncStore.getState();
    await cola.subirPendiente();
    void cola.respaldarPendientes();
    listo = !!(await useAppStore.getState().releerServicio({ completo: true }));
  } catch (e) {
    console.error('[conexión] no se pudo poner al día:', e);
  } finally {
    // Sin sesión o sin internet no hay nada que ofrecer: la franja de "sin
    // internet" ya lo dice.
    const falla =
      !listo && hayInternet() && !!useAuthStore.getState().restauranteId;
    ponerPuesta(falla ? 'fallo' : null);
  }
  return listo;
}

export const ponerseAlDia = unoALaVez(recorrer);
