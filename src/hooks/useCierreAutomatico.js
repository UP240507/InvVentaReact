// El vigilante del cierre automático (H8, 0.3.19). Sólo trabaja en la caja
// instalada: es el único aparato que se queda en el local toda la noche.
//
// Revisa cada 30 segundos, al arrancar, al volver la red y en el segundo exacto
// en que le toca. La regla es de `lib/CierreAutomatico.js`; aquí se juntan los
// datos. Primero decide con lo que ya sabe la caja, que sólo puede adelantarse
// (más movimiento retrasa el cierre, nunca lo acerca), y sólo si con eso ya
// tocaría le pregunta a la base. Así no hay una consulta cada 30 segundos todo
// el día.
import { useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../features/auth/useAuthStore';
import { useCierreStore } from '../store/useCierreStore';
import { tareasPorSubir } from '../store/useSyncStore';
import { lecturaParaCierre, leerTurno } from '../api/lecturaParaCierre';
import { decidirCierre } from '../lib/CierreAutomatico';
import { mesasAbiertas, aFecha } from '../lib/Franjas';
import { enTauri } from '../lib/Hub';
import { horaBaseMs, horaVerificada } from '../lib/Reloj';
import { suscribirConexion } from '../lib/Conexion';

export const CADA_MS = 30_000;

const instante = (v) => aFecha(v)?.getTime() ?? 0;
const turnoAbierto = () =>
  (useAppStore.getState().turnos || []).find((t) => t.estado === 'abierto') ||
  null;

/** Lo último que esta caja sabe que pasó en el turno. */
function movimientoLocal(turno) {
  const { ventas, comandas_activas } = useAppStore.getState();
  let ultimo = useCierreStore.getState().toque;
  for (const v of ventas || []) {
    if (String(v.turno_id) === String(turno.id))
      ultimo = Math.max(ultimo, instante(v.fecha));
  }
  for (const c of comandas_activas || [])
    ultimo = Math.max(ultimo, instante(c.fecha_hora));
  return ultimo;
}

const mesasLocales = () =>
  mesasAbiertas(useAppStore.getState().mesas).map((m) => ({
    id: m.id,
    nombre: m.nombre || `Mesa ${m.id}`,
  }));

/**
 * Qué haría la caja con el turno abierto si el horario fuera éste (H70). Es la
 * misma cuenta que la revisión de abajo, para avisar antes de guardarlo: con un
 * horario nuevo la salida del turno puede haber pasado hace horas.
 *
 * `null` si no lo cierra pronto. Sin respuesta de la base se decide con lo que
 * sabe este aparato.
 */
export async function cierreConHorario(horario) {
  const turno = turnoAbierto();
  if (!turno) return null;
  // Sin movimiento es lo más pronto que podría cerrarse: si ni así toca, no hay
  // nada que preguntar.
  if (decidirCierre({ horario, turno }).que === 'nada') return null;
  const lectura = await lecturaParaCierre(turno.id);
  if (lectura && lectura.estado !== 'abierto') return null;
  const decision = decidirCierre({
    horario,
    turno,
    movimiento: Math.max(instante(lectura?.movimiento), movimientoLocal(turno)),
    mesas: (lectura?.mesas || mesasLocales()).length,
  });
  return decision.que === 'nada' ? null : { ...decision, turno };
}

/** Una revisión completa. Devuelve lo que decidió, para las pruebas. */
export async function revisarCierre() {
  const { ponerAviso, toque } = useCierreStore.getState();
  const nada = () => {
    ponerAviso(null);
    return { que: 'nada' };
  };
  const turno = turnoAbierto();
  const horario = useAppStore.getState().configuracion?.horario;
  const antes = decidirCierre({ horario, turno, movimiento: toque });
  if (antes.que === 'nada') return nada();

  const lectura = await lecturaParaCierre(turno.id);
  useCierreStore.getState().anotarLectura(!!lectura);
  if (!lectura) {
    const local = decidirCierre({
      horario,
      turno,
      movimiento: movimientoLocal(turno),
    });
    if (horaBaseMs() < local.tope) return nada();
    // Ya abrió el día siguiente y nadie contesta: se ofrece cerrar con lo que
    // esta caja sabe, porque sin eso no se podría abrir caja.
    const aviso = { ...local, que: 'sin_red', mesas: mesasLocales() };
    ponerAviso(aviso);
    return aviso;
  }

  // Sin la hora de la base no se decide: un reloj adelantado cerraría antes.
  // Contesta, así que el ancla llega enseguida; se mira en la siguiente vuelta.
  if (!horaVerificada()) return nada();

  if (lectura.estado !== 'abierto') {
    // Otro aparato lo cerró y el aviso en vivo se perdió (H49).
    const fila = await leerTurno(turno.id);
    if (fila) {
      useAppStore.setState((s) => ({
        turnos: s.turnos.map((t) =>
          String(t.id) === String(fila.id) ? fila : t,
        ),
      }));
    }
    return nada();
  }

  // Lo que esta caja no ha subido, la base no lo sabe todavía.
  const sinSubir = (await tareasPorSubir()) > 0;
  const mesas = new Map(lectura.mesas.map((m) => [String(m.id), m]));
  if (sinSubir) for (const m of mesasLocales()) mesas.set(String(m.id), m);

  // Mientras se preguntaba, alguien pudo cerrar, posponer o tocar el corte.
  const vigente = turnoAbierto();
  if (String(vigente?.id) !== String(turno.id)) return nada();
  const lista = [...mesas.values()];
  const decision = decidirCierre({
    horario: useAppStore.getState().configuracion?.horario,
    turno: {
      ...vigente,
      pospuesto_hasta: Math.max(
        instante(vigente.pospuesto_hasta),
        instante(lectura.pospuesto_hasta),
      ),
    },
    movimiento: Math.max(
      instante(lectura.movimiento),
      movimientoLocal(vigente),
    ),
    mesas: lista.length,
    volvioLaRed: useCierreStore.getState().volvioLaRed,
  });

  if (decision.que === 'nada') return nada();
  if (decision.que === 'cerrar') {
    ponerAviso(null);
    await useAppStore.getState().cerrarTurnoSolo({
      turno: vigente,
      hora: decision.hora,
      mesas: lista,
    });
    return decision;
  }
  const aviso = { ...decision, mesas: lista };
  ponerAviso(aviso);
  return aviso;
}

export function useCierreAutomatico() {
  const restauranteId = useAuthStore((s) => s.restauranteId);
  const cargando = useAppStore((s) => s.isLoading);
  const turnoId = useAppStore(
    (s) => (s.turnos || []).find((t) => t.estado === 'abierto')?.id,
  );
  // Posponer cambia el turno sin cambiar su id: hay que volver a mirar.
  const pospuesto = useAppStore(
    (s) =>
      (s.turnos || []).find((t) => t.estado === 'abierto')?.pospuesto_hasta,
  );
  const horario = useAppStore((s) => s.configuracion?.horario);

  useEffect(() => {
    if (!enTauri() || !restauranteId || cargando) return undefined;
    let vivo = true;
    let ocupado = false;
    let alPunto;
    const revisar = async () => {
      if (!vivo || ocupado) return;
      ocupado = true;
      try {
        const r = await revisarCierre();
        clearTimeout(alPunto);
        const falta = r?.que === 'avisar' ? r.toca - horaBaseMs() : 0;
        if (vivo && falta > 0) alPunto = setTimeout(revisar, falta + 50);
      } catch (e) {
        console.error('[cierre automático]', e);
      } finally {
        ocupado = false;
      }
    };
    void revisar();
    const cada = setInterval(revisar, CADA_MS);
    const baja = suscribirConexion((_, volvio) => {
      if (!volvio) return;
      // Un corte entre dos preguntas del vigilante también cuenta: los
      // teléfonos vuelven a la vez y todavía están subiendo sus ventas.
      useCierreStore.getState().anotarVuelta();
      void revisar();
    });
    return () => {
      vivo = false;
      clearInterval(cada);
      clearTimeout(alPunto);
      baja();
    };
  }, [restauranteId, cargando, turnoId, pospuesto, horario]);
}
