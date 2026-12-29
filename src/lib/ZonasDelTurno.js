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
 * Lo que identifica a una zona, sin mirar acentos, mayúsculas ni espacios de
 * más: "Salon 1" y "Salón  1" son la misma escrita distinto (H73). En AZUL
 * había tres mesas en una y una mesa en la otra, y cada una se filtraba y se
 * asignaba por separado.
 */
export const claveDeZona = (zona) =>
  String(zona ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Al cambiarle la escritura a una zona, su mesero la sigue llevando: lo que
 * quedó asignado a un nombre que ya no tiene ninguna mesa pasa al que se
 * escribe parecido. Si ése ya tiene mesero, manda el suyo, y el préstamo del
 * nombre viejo se olvida con él.
 *
 * @param {string[]} p.zonas  las zonas que hoy tienen alguna mesa
 */
export function alinearZonas({ asignaciones, prestadas, zonas = [] } = {}) {
  const nuevas = { ...(asignaciones || {}) };
  const nuevasPrestadas = { ...(prestadas || {}) };
  let cambio = false;
  for (const vieja of Object.keys(nuevas)) {
    if (zonas.includes(vieja)) continue;
    const actual = zonas.find((z) => claveDeZona(z) === claveDeZona(vieja));
    if (!actual) continue;
    if (!nuevas[actual]) {
      nuevas[actual] = nuevas[vieja];
      if (nuevasPrestadas[vieja]) {
        nuevasPrestadas[actual] = nuevasPrestadas[vieja];
      }
    }
    delete nuevas[vieja];
    delete nuevasPrestadas[vieja];
    cambio = true;
  }
  return { asignaciones: nuevas, prestadas: nuevasPrestadas, cambio };
}

/**
 * La asignación con que nace un turno: la del último turno que tuvo una; si no
 * hay ninguno, la de Configuración. Los préstamos de la comida no se heredan:
 * el día siguiente empieza con cada zona en su dueño. Con `zonas` se alinea a
 * como se escriben hoy: pudieron renombrarse con la caja cerrada (H73).
 */
export function asignacionesParaTurnoNuevo({
  turnos = [],
  configuracion,
  zonas = [],
} = {}) {
  const alineadas = (asignaciones) =>
    alinearZonas({ asignaciones, zonas }).asignaciones;
  const ultimo = [...(turnos || [])]
    .filter(
      (t) => t?.asignaciones_zona && typeof t.asignaciones_zona === 'object',
    )
    .sort(
      (a, b) =>
        new Date(b.fecha_apertura || 0).getTime() -
        new Date(a.fecha_apertura || 0).getTime(),
    )[0];
  if (!ultimo) return alineadas(configuracion?.asignaciones_zona);
  const base = { ...ultimo.asignaciones_zona };
  for (const [zona, dueno] of Object.entries(ultimo.zonas_prestadas || {})) {
    if (dueno) base[zona] = dueno;
  }
  return alineadas(base);
}
