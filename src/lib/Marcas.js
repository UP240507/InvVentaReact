// H52 (D4 y D5): qué marcas del reloj hay que revisar.
//
// Se saca de la pantalla para usarla en Staff, en el Reloj y en Nómina, y para
// probarla sin montar nada.

export const ESTADOS_POR_REVISAR = new Set(['sin_verificar', 'dudosa']);

/** Las marcas cuya hora no salió de la base, de todos o de un empleado. */
export const porRevisar = (asistencias = [], empleadoId = null) =>
  (asistencias || []).filter(
    (a) =>
      ESTADOS_POR_REVISAR.has(a?.hora_estado) &&
      (empleadoId == null || String(a.empleado_id) === String(empleadoId)),
  );
