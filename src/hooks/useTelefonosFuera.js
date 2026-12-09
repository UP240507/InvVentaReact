// Al cerrar el turno, los teléfonos quedan fuera (H32, 0.3.10).
//
// El corte lo hace la base (trigger en `turnos`); aquí va lo que le toca a la
// app, distinto en la caja y en el teléfono:
//
//  · La caja registra su sesión en `cajas`, para que el cierre no la saque, y
//    le pone o le quita al hub la pausa de la impresión según haya turno
//    abierto. Lo vigila ella y no el hub porque el hub no sabe del turno.
//  · El teléfono le dice al hub con qué sesión entró (para «Revocar») y
//    pregunta cada tanto si la base se la cortó. Tiene que preguntar: con la
//    sesión cortada la RLS ya no le manda el evento del cierre por realtime.
import { useEffect, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../features/auth/useAuthStore';
import {
  useSyncStore,
  sesionCortada,
  tareasPorSubir,
  MENSAJE_FUERA,
} from '../store/useSyncStore';
import {
  enTauri,
  pausarImpresion,
  decirSesionAlHub,
  nombreDeEsteDispositivo,
} from '../lib/Hub';
import { getCapacidades, tieneFlag } from '../lib/Permisos';
import { sesionDeToken } from '../lib/Sesion';
import { horaBaseMs } from '../lib/Reloj';

// Cada cuánto pregunta un teléfono si sigue dentro. Un minuto: el cierre se
// nota casi enseguida y son 60 consultas por hora y teléfono, sobre una llave.
export const VIGILANCIA_MS = 60_000;

// Lo más que espera el teléfono que cerró el turno a que su cola suba antes de
// salir. Con red sobra; sin red, lo que quede lo sube quien entre después.
export const ESPERA_SUBIDA_MS = 30_000;

// Espera un segundo antes de mirar: el turno se ve cerrado en pantalla antes
// de que el cierre entre en la cola, y una cola vacía en ese instante lo
// sacaba sin haber subido nada (06-dic, E2E 06).
async function esperarColaVacia(limite = ESPERA_SUBIDA_MS) {
  const fin = horaBaseMs() + limite;
  for (;;) {
    await new Promise((r) => setTimeout(r, 1000));
    await useSyncStore.getState().processQueue?.();
    if ((await tareasPorSubir()) === 0) return;
    if (horaBaseMs() >= fin) return;
  }
}

export function useTelefonosFuera() {
  const token = useAuthStore((s) => s.session?.access_token);
  const restauranteId = useAuthStore((s) => s.restauranteId);
  const rol = useAuthStore((s) => s.user?.rol);
  const roles_permisos = useAppStore((s) => s.roles_permisos);
  const cargando = useAppStore((s) => s.isLoading);
  const hayAbierto = useAppStore((s) =>
    (s.turnos || []).some((t) => t.estado === 'abierto'),
  );
  const esEmpleado = useAuthStore((s) => !!s.user?.esEmpleado);
  const gestion = tieneFlag(getCapacidades(rol, roles_permisos), 'gestion');
  const sesion = sesionDeToken(token);
  const habiaAbierto = useRef(null);

  // ── La caja se registra ────────────────────────────────────────────────
  // Por la cola, que sube en orden: un cierre hecho después siempre llega
  // detrás del registro, también sin red. Sólo con `gestion`, que es lo que
  // la base exige: sin ella la tarea iría a la cola muerta.
  useEffect(() => {
    if (!enTauri() || !sesion || !restauranteId || !gestion) return;
    useSyncStore
      .getState()
      .enqueueAction('cajas', 'upsert', {
        session_id: sesion,
        restaurante_id: restauranteId,
        nombre: nombreDeEsteDispositivo(),
      })
      .catch(() => {});
  }, [sesion, restauranteId, gestion]);

  // ── La caja pausa la impresión sin turno ───────────────────────────────
  // Después de la primera carga: con la lista de turnos todavía vacía al
  // arrancar, pausaría a media comida. Sirve igual si el turno lo abre o lo
  // cierra otro aparato: llega por realtime.
  useEffect(() => {
    if (!enTauri() || cargando || !restauranteId) return;
    void pausarImpresion(!hayAbierto);
  }, [hayAbierto, cargando, restauranteId]);

  // ── El teléfono que cerró el turno sale solo ───────────────────────────
  // La base no le borra la sesión a quien cierra (06-dic): lo que va detrás
  // del cierre en su cola —el arqueo, el cajón, la auditoría del corte— se
  // quedaría sin nadie en nombre de quién subir. Aquí sube eso y luego sale,
  // con el mismo mensaje que los demás. La cuenta del dueño no sale nunca.
  useEffect(() => {
    if (enTauri() || cargando || !restauranteId) return;
    const antes = habiaAbierto.current;
    habiaAbierto.current = hayAbierto;
    if (antes !== true || hayAbierto || !esEmpleado) return;
    void esperarColaVacia().then(() =>
      useAuthStore
        .getState()
        ._expulsarSesionMuerta?.(
          'cerró el turno desde este aparato',
          MENSAJE_FUERA,
        ),
    );
  }, [hayAbierto, cargando, restauranteId, esEmpleado]);

  // ── El teléfono le dice al hub su sesión ───────────────────────────────
  useEffect(() => {
    if (enTauri() || !sesion) return;
    void decirSesionAlHub(sesion);
  }, [sesion]);

  // ── El teléfono pregunta si sigue dentro ───────────────────────────────
  useEffect(() => {
    if (enTauri() || !sesion) return undefined;
    let vivo = true;
    const revisar = async () => {
      if (!vivo || document.hidden) return;
      if (await sesionCortada()) {
        useAuthStore
          .getState()
          ._expulsarSesionMuerta?.('sesión cerrada en la base', MENSAJE_FUERA);
      }
    };
    const alVolver = () => {
      if (!document.hidden) void revisar();
    };
    const reloj = setInterval(revisar, VIGILANCIA_MS);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      vivo = false;
      clearInterval(reloj);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [sesion]);
}
