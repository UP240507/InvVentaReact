// ─── HOOK DE PERMISOS PARA COMPONENTES (Proyecto L, tanda 2) ──────────────────
// Resuelve quién opera (el empleado del PIN, si su sesión sigue vigente; si no,
// la cuenta del aparato: ver `quienOpera`) y expone sus capacidades vivas.
// Reactivo: si el Admin edita roles_permisos, los guards de pantalla se
// actualizan al llegar el fetch (Dexie ya hidrata roles_permisos), y si cierra
// el turno, la sesión del PIN deja de contar en el momento.

import { useAppStore } from '../store/useAppStore';
import { useSessionStore } from '../store/useSessionStore';
import { useAuthStore } from '../features/auth/useAuthStore';
import {
  quienOpera,
  getRolEfectivo,
  getCapacidades,
  puedeVerRuta,
  tieneFlag,
} from '../lib/Permisos';

export function usePermisos() {
  const rolesPermisos = useAppStore((s) => s.roles_permisos);
  // La vigencia depende de los turnos: suscribirse los vuelve reactivos.
  useAppStore((s) => s.turnos);
  const empleadoActivo = useSessionStore((s) => s.empleadoActivo);
  const empleadoVigente = useSessionStore.getState().sesionVigente();
  const user = useAuthStore((s) => s.user);

  const persona = quienOpera({ empleadoActivo, empleadoVigente, user });
  const rol = getRolEfectivo(persona);
  const cap = getCapacidades(rol, rolesPermisos);

  return {
    persona,
    porPin: !!persona && persona === empleadoActivo,
    rol,
    cap,
    puedeVerRuta: (ruta) => puedeVerRuta(cap, ruta),
    flag: (nombre) => tieneFlag(cap, nombre),
  };
}
