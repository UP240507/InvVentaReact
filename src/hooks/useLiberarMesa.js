// Soltar una mesa que quedó en $0 (H46). Lo usan el mapa de mesas y el POS.
//
// Operativa: un toque, sin PIN. No se pierde nada que cobrar y, si la gente
// sigue ahí, la mesa se vuelve a abrir. Queda en Auditoría quién la soltó.
import { useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useSyncStore } from '../store/useSyncStore';
import { useSessionStore } from '../store/useSessionStore';
import { useAuthStore } from '../features/auth/useAuthStore';
import { cuentaEnLaBase } from '../api/cuentaDeMesa';
import { rondasVivasDeMesa } from '../lib/Entregas';
import { mesasLiberadas, puedeLiberar, tieneConsumo } from '../lib/OrdenMesa';
import { horaBase } from '../lib/Reloj';

export function useLiberarMesa() {
  const { enqueueAction } = useSyncStore();
  const ocupado = useRef(false);

  /** Devuelve si la mesa quedó libre. */
  return async (mesaId) => {
    if (ocupado.current) return false;
    ocupado.current = true;
    try {
      const enLaBase = await cuentaEnLaBase(mesaId);
      // Después de esperar: mientras se preguntaba pudo llegar una ronda.
      const app = useAppStore.getState();
      const mesa = (app.mesas || []).find(
        (m) => String(m.id) === String(mesaId),
      );
      const vivas = rondasVivasDeMesa(app.comandas_activas, mesaId);
      if (!puedeLiberar(mesa, vivas) || tieneConsumo(enLaBase)) {
        app.showToast(
          `${mesa?.nombre || 'La mesa'} todavía tiene algo en su cuenta. Espera unos segundos y revísala.`,
          'warning',
        );
        return false;
      }

      const liberadas = mesasLiberadas(app.mesas, mesaId);
      for (const m of liberadas) enqueueAction('mesas', 'upsert', m);
      const porId = new Map(liberadas.map((m) => [String(m.id), m]));
      useAppStore.setState((prev) => ({
        mesas: prev.mesas.map((m) => porId.get(String(m.id)) ?? m),
      }));

      const folio = mesa.orden_actual?.folio;
      app.registrarAuditoria?.({
        fecha: horaBase().toISOString(),
        usuario:
          useSessionStore.getState().empleadoActivo?.nombre ||
          useAuthStore.getState().user?.nombre ||
          'Sin identificar',
        accion: 'MESA_LIBERADA',
        modulo: 'Mesas',
        nivel: 'info',
        detalles: `${mesa.nombre} se liberó sin consumo${folio ? ` (folio ${folio})` : ''}.`,
      });
      app.showToast(`${mesa.nombre} quedó libre.`, 'success');
      return true;
    } finally {
      ocupado.current = false;
    }
  };
}
