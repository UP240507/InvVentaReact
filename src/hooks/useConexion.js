// Vigila el internet y pone la app al día cuando vuelve (0.3.20).
//
// También revisa cada minuto aunque todo parezca bien (D3): si se perdió un
// aviso por cualquier causa, la pantalla está mal un minuto y no todo el turno.
import { useEffect } from 'react';
import {
  arrancarConexion,
  comprobar,
  hayInternet,
  suscribirConexion,
} from '../lib/Conexion';
import { preguntarPorInternet } from '../api/preguntarPorInternet';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../features/auth/useAuthStore';
import { useConexionStore } from '../store/useConexionStore';
import { useSyncStore, tareasPorSubir } from '../store/useSyncStore';
import { ponerseAlDia } from '../store/ponerseAlDia';
import { enTauri } from '../lib/Hub';
import { formatoLocal } from '../lib/Reloj';

export const REVISION_MS = 60_000;
// Un corte más corto no se anota (D6).
const CORTE_QUE_SE_ANOTA_MS = 60_000;

const hora = (ms) =>
  formatoLocal(new Date(ms), {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

export async function alVolver({ desde, hasta }) {
  if (!useAuthStore.getState().restauranteId) return;
  const habia = await tareasPorSubir();
  await ponerseAlDia();
  if (!enTauri() || hasta - desde <= CORTE_QUE_SE_ANOTA_MS) return;
  const subio = Math.max(0, habia - (await tareasPorSubir()));
  await useAppStore.getState().registrarAuditoria({
    accion: 'CORTE_DE_INTERNET',
    modulo: 'Conexión',
    nivel: 'info',
    detalles:
      `La caja estuvo sin internet del ${hora(desde)} al ${hora(hasta)} ` +
      `(${Math.round((hasta - desde) / 60_000)} min). ` +
      `Al volver subieron ${subio} de ${habia} cambios.`,
  });
}

/** Una revisión del minuto. `sospechas` son las seguidas en que algo faltó. */
export async function revisarElServicio(sospechas = 0) {
  const app = useAppStore.getState();
  if (
    !useAuthStore.getState().restauranteId ||
    app.isLoading ||
    !hayInternet() ||
    (!enTauri() && document.visibilityState === 'hidden')
  )
    return sospechas;
  void useSyncStore.getState().processQueue();
  if (useConexionStore.getState().puesta === 'fallo') {
    await ponerseAlDia();
    return 0;
  }
  const estado = app._kdsChannel?.state;
  if (!app._kdsChannel || estado === 'closed') {
    await app.asegurarCanal();
    await app.releerServicio();
    return 0;
  }
  const r = await app.releerServicio();
  if (!r) return sospechas;
  if (r.distintas === 0 && estado === 'joined') return 0;
  // Una vez puede ser un aviso que venía en camino; dos seguidas, no.
  if (sospechas < 1) return sospechas + 1;
  console.warn('[conexión] el canal no está avisando: se abre otro.');
  await app.asegurarCanal({ forzar: true });
  await app.releerServicio();
  return 0;
}

export function useConexion() {
  useEffect(() => {
    let sospechas = 0;
    const revisar = async () => {
      sospechas = await revisarElServicio(sospechas);
    };
    const baja = suscribirConexion((_, volvio) => {
      if (volvio) void alVolver(volvio);
    });
    const parar = arrancarConexion({
      pregunta: preguntarPorInternet,
      siempre: enTauri,
    });
    // Un parpadeo del wifi no llega a "sin internet", pero lo que falló en ese
    // momento no tiene por qué esperar su minuto.
    const alVolverElEnlace = async () => {
      if (await comprobar()) void useSyncStore.getState().subirPendiente();
    };
    const alDesbloquear = () => {
      if (document.visibilityState === 'visible') void revisar();
    };
    const cada = setInterval(revisar, REVISION_MS);
    window.addEventListener('online', alVolverElEnlace);
    document.addEventListener('visibilitychange', alDesbloquear);
    return () => {
      baja();
      parar();
      clearInterval(cada);
      window.removeEventListener('online', alVolverElEnlace);
      document.removeEventListener('visibilitychange', alDesbloquear);
    };
  }, []);
}
