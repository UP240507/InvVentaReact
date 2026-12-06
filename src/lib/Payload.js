// ─── SANEADO DE PAYLOADS ANTES DE PERSISTIR ──────────────────────────────────
// Bug real (27-jul-2026): dos recetas quedaron en dead-letter con
// `Could not find the '_costo' column of 'recetas' in the schema cache`.
//
// La causa: la tabla de Recetas decora cada fila con campos calculados para
// poder ordenar por rentabilidad (`_costo`, `_precio`, `_margen`). Al ocultar
// un platillo se hacía `{ ...fila, activo: false }`, así que esos campos —que
// no son columnas— viajaban al upsert y PostgREST rechazaba la fila entera.
//
// El fallo es de una clase incómoda: la pantalla decía "ocultado", el cambio
// quedaba en el equipo, y solo NO estaba en la nube. Por eso la regla no vive
// en la pantalla sino aquí: cualquier vista puede decorar una fila para
// mostrarla, y ninguna debería tener que acordarse de desnudarla al guardar.
//
// Convención: el guion bajo inicial marca un campo DERIVADO, de interfaz.
// Verificado contra el esquema el 27-jul: ninguna columna de `public` empieza
// por `_`, así que el filtro no puede borrar un dato real.

/**
 * Quita las claves derivadas (`_algo`) del NIVEL SUPERIOR de una fila.
 *
 * Solo el nivel superior a propósito: las claves internas de una columna jsonb
 * (los insumos de una receta, por ejemplo) son contenido, no columnas, y ahí un
 * `_` puede ser legítimo. Bajar recursivamente borraría datos buenos.
 *
 * @param {object|Array|any} data fila, arreglo de filas, o cualquier otra cosa
 * @returns {any} lo mismo, sin campos derivados arriba
 */
export function sinCamposDerivados(data) {
  if (Array.isArray(data)) return data.map(sinCamposDerivados);
  if (!data || typeof data !== 'object' || data instanceof Date) return data;

  const limpio = {};
  for (const clave of Object.keys(data)) {
    if (clave.startsWith('_')) continue;
    limpio[clave] = data[clave];
  }
  return limpio;
}

/** ¿La fila trae campos derivados? Útil para avisar en desarrollo. */
export function camposDerivadosDe(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  return Object.keys(data).filter((k) => k.startsWith('_'));
}

/**
 * Las columnas que cambiaron entre dos versiones de una fila (D7, 06-dic).
 *
 * Es lo que sube la configuración por la cola: sólo lo que cambió, para que un
 * aparato que guardó sin red no pise al reconectarse lo que otro cambió
 * mientras tanto. Compara por valor (un jsonb igual con otro objeto no es un
 * cambio). Deja fuera la llave y el restaurante, que no se cambian así, y los
 * campos derivados.
 *
 * @param {object} antes
 * @param {object} despues
 * @returns {object} sólo las columnas con valor distinto, con el de `despues`
 */
export function camposQueCambiaron(antes = {}, despues = {}) {
  const fuera = new Set(['id', 'restaurante_id']);
  const cambios = {};
  for (const [k, v] of Object.entries(sinCamposDerivados(despues || {}))) {
    if (fuera.has(k)) continue;
    const previo = (antes || {})[k];
    if (JSON.stringify(previo ?? null) !== JSON.stringify(v ?? null)) {
      cambios[k] = v === undefined ? null : v;
    }
  }
  return cambios;
}

/**
 * La configuración que llega de la base, con lo que este aparato todavía no
 * sube encima. Desde que la configuración va por la cola (D7, 06-dic), recargar
 * justo después de guardar traía el valor viejo de la base y pisaba el nuevo
 * hasta la siguiente recarga: la E2E 10 guardaba 30 s de escala y la caja
 * seguía esperando 120.
 */
export function conCambiosEnCola(conf, tareas = []) {
  let r = conf;
  const propias = tareas
    .filter((t) => t?.tabla === 'configuracion')
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  for (const t of propias) {
    if (t.metodo === 'patch') r = r ? { ...r, ...(t.data?.campos || {}) } : r;
    else if (t.metodo === 'upsert' || t.metodo === 'update')
      r = { ...(r || {}), ...(t.data || {}) };
  }
  return r;
}
