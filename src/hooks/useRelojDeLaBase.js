// H52 (0.3.12): ancla el reloj de la app a la base y le da la zona del local.
//
// `lib/Reloj.js` no importa nada (H48), así que la consulta a la base y la
// zona de la configuración se le dan desde aquí. Se sincroniza al arrancar, al
// volver la red, al volver la app al frente (un teléfono que se durmió) y cada
// 5 minutos. Sin red no pasa nada: el reloj sigue con su última ancla.
import { useEffect, useState } from 'react';
import { supabase } from '../api/supabase';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../features/auth/useAuthStore';
import {
  sincronizar,
  fijarZona,
  suscribirReloj,
  estadoDelReloj,
} from '../lib/Reloj';
import { suscribirConexion } from '../lib/Conexion';

const CADA_MS = 5 * 60 * 1000;

async function consultarHoraDeLaBase() {
  const { data, error } = await supabase.rpc('hora_de_la_base');
  if (error) throw error;
  return data;
}

// Una vez por carga de la app: el aviso a Auditoría es para saber que pasó,
// no para llenarla cada 5 minutos mientras el teléfono siga con la hora mal.
let yaSeAudito = false;

export function useRelojDeLaBase() {
  const zona = useAppStore((s) => s.configuracion?.zona_horaria);
  const restauranteId = useAuthStore((s) => s.restauranteId);

  useEffect(() => {
    fijarZona(zona);
  }, [zona]);

  useEffect(() => {
    const sync = () => {
      sincronizar(consultarHoraDeLaBase).catch(() => {});
    };
    const alVolver = () => {
      if (document.visibilityState === 'visible') sync();
    };
    sync();
    const t = setInterval(sync, CADA_MS);
    const baja = suscribirConexion((_, volvio) => {
      if (volvio) sync();
    });
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(t);
      baja();
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, []);

  useEffect(() => {
    if (!restauranteId) return undefined;
    const revisar = (e) => {
      if (!e.relojDistinto || yaSeAudito) return;
      yaSeAudito = true;
      const min = Math.round(e.desfaseMs / 60000);
      useAppStore.getState().registrarAuditoria({
        accion: 'HORA_DEL_APARATO_DISTINTA',
        modulo: 'Reloj',
        nivel: 'warning',
        detalles: `El reloj de este aparato va ${Math.abs(min)} min ${
          min > 0 ? 'adelantado' : 'atrasado'
        } respecto a la base. La app usa la hora de la base. Aparato: ${
          globalThis.navigator?.userAgent?.slice(0, 120) || 'desconocido'
        }`,
      });
    };
    revisar(estadoDelReloj());
    return suscribirReloj(revisar);
  }, [restauranteId]);
}

/** El estado del reloj para pintar el aviso (D3). */
export function useEstadoDelReloj() {
  const [estado, setEstado] = useState(estadoDelReloj);
  useEffect(() => suscribirReloj(setEstado), []);
  return estado;
}
