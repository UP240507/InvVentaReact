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
  capacidadesOperativas,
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
  // El modo operativo (0.3.8): suscribirse a sus dos marcas lo vuelve reactivo.
  useSessionStore((s) => s.modoOperativo);
  useSessionStore((s) => s.cuentaOperativa);

  const persona = quienOpera({ empleadoActivo, empleadoVigente, user });
  const rol = getRolEfectivo(persona);
  const capRol = getCapacidades(rol, rolesPermisos);
  const operativo = useSessionStore.getState().enModoOperativo(persona);
  const cap = operativo ? capacidadesOperativas(capRol) : capRol;

  return {
    persona,
    porPin: !!persona && persona === empleadoActivo,
    operativo,
    rol,
    cap,
    puedeVerRuta: (ruta) => puedeVerRuta(cap, ruta),
    flag: (nombre) => tieneFlag(cap, nombre),
  };
}
