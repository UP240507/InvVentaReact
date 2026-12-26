// Quién está frente al aparato, si es que se sabe, y si puede hacer algo.
//
// En la caja la cuenta del aparato es la del dueño. Con el candado puesto, o en
// la pantalla del PIN, no hay nadie identificado aunque `quienOpera` conteste
// con el dueño: cualquiera que pase por ahí tocaría el botón con su permiso.
import { useLocation } from 'react-router-dom';
import { usePermisos } from './usePermisos';
import { useSessionStore } from '../store/useSessionStore';

/** El nombre de quien opera si tiene `capacidad`; si no, `null` (pide PIN). */
export function useIdentificado(capacidad) {
  const { persona, porPin, flag } = usePermisos();
  const bloqueada = useSessionStore((s) => s.cajaBloqueada);
  const enElReloj = useLocation().pathname === '/checador';
  if (enElReloj || !persona || (!porPin && bloqueada)) return null;
  return flag(capacidad) ? persona.nombre || 'Sin identificar' : null;
}
