/**
 * ZonasDelTurno.js — quién lleva cada zona en un turno (0.3.8, D6). Se
 * reexporta desde `Zonas.js`, que explica lo decidido.
 *
 * Sin imports a propósito: ver la nota en `Zonas.js`.
 */

/** La asignación que manda ahora: la del turno abierto, o la de arranque. */
export function asignacionesVigentes({ turnoAbierto, configuracion } = {}) {
  const delTurno = turnoAbierto?.asignaciones_zona;
  if (delTurno && typeof delTurno === 'object') return delTurno;
  const deArranque = configuracion?.asignaciones_zona;
  return deArranque && typeof deArranque === 'object' ? deArranque : {};
}

/**
 * La asignación con que nace un turno: la del último turno que tuvo una; si no
 * hay ninguno, la de Configuración. Los préstamos de la comida no se heredan:
 * el día siguiente empieza con cada zona en su dueño.
 */
export function asignacionesParaTurnoNuevo({
  turnos = [],
  configuracion,
} = {}) {
  const ultimo = [...(turnos || [])]
    .filter(
      (t) => t?.asignaciones_zona && typeof t.asignaciones_zona === 'object',
    )
    .sort(
      (a, b) =>
        new Date(b.fecha_apertura || 0).getTime() -
        new Date(a.fecha_apertura || 0).getTime(),
    )[0];
  if (!ultimo) return { ...(configuracion?.asignaciones_zona || {}) };
  const base = { ...ultimo.asignaciones_zona };
  for (const [zona, dueno] of Object.entries(ultimo.zonas_prestadas || {})) {
    if (dueno) base[zona] = dueno;
  }
  return base;
}
