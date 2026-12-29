// Juntar lo que contesta la base con lo que este aparato tiene (0.3.20).
//
// La base manda, menos en dos casos: lo que este aparato todavía no sube y lo
// que cambió aquí mientras se leía. Ahí vale lo de aquí, incluso si es "ya no
// está": una ronda recién entregada no reaparece. Hasta la 0.3.19 recargar con
// una mesa sin subir la pintaba libre.
//
// Puro: sin red y sin almacenes.

/** Igualdad por contenido: la base ordena las llaves de un jsonb a su manera. */
export function iguales(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  return (
    ka.length === Object.keys(b).length &&
    ka.every((k) => Object.hasOwn(b, k) && iguales(a[k], b[k]))
  );
}

/** Los ids que cada tabla tiene en la cola: `{ mesas: Set, … }`. */
export function idsEnCola(tareas = [], restauranteId = null) {
  const r = {};
  for (const t of tareas) {
    const filas = Array.isArray(t?.data) ? t.data : [t?.data];
    for (const f of filas) {
      // Lo que dejó otra cuenta en este aparato no es de este local.
      const suyo = f?.restaurante_id;
      if (restauranteId && suyo && suyo !== restauranteId) continue;
      const ids = f?.filtro ? (f.filtro.ids ?? [f.filtro.id]) : [f?.id];
      for (const id of ids)
        if (id != null) (r[t.tabla] ??= new Set()).add(String(id));
    }
  }
  return r;
}

/** Lo que cambió, entró o salió de `antes` a `ahora`. */
export function idsQueCambiaron(antes, ahora) {
  if (antes === ahora) return [];
  const viejas = new Map((antes || []).map((f) => [String(f.id), f]));
  const r = [];
  for (const f of ahora || []) {
    const id = String(f.id);
    if (viejas.get(id) !== f) r.push(id);
    viejas.delete(id);
  }
  return [...r, ...viejas.keys()];
}

/**
 * @param {Array} aqui      las filas de este aparato
 * @param {Array} leidas    las de la base
 * @param {Iterable} protegidas ids que se quedan como están aquí
 * @param {object} opciones
 *   `parcial`: la lectura no trae toda la tabla; lo que falta en ella se queda.
 *   `alFrente`: lo que sólo está en un lado va primero (listas de lo más nuevo
 *   a lo más viejo).
 *   `ordenDeLaBase`: en la carga inicial manda el orden de la base; en las
 *   demás, el de la pantalla, para que nada salte de lugar.
 * @returns {Array} `aqui` tal cual si no cambió nada, para no repintar
 */
export function combinar(
  aqui,
  leidas,
  protegidas,
  { parcial = false, alFrente = false, ordenDeLaBase = false } = {},
) {
  const local = aqui || [];
  const p = new Set([...protegidas].map(String));
  const deLaBase = new Map((leidas || []).map((f) => [String(f.id), f]));
  const mias = new Map(local.map((f) => [String(f.id), f]));
  const elegir = (id) => {
    const mia = mias.get(id);
    if (p.has(id)) return mia;
    const suya = deLaBase.get(id);
    if (!suya) return parcial ? mia : undefined;
    return mia && iguales(mia, suya) ? mia : suya;
  };
  const primeras = ordenDeLaBase ? deLaBase : mias;
  const otras = ordenDeLaBase ? mias : deLaBase;
  const cuerpo = [...primeras.keys()].map(elegir);
  const sueltas = [...otras.keys()]
    .filter((id) => !primeras.has(id))
    .map(elegir);
  const r = (
    alFrente ? [...sueltas, ...cuerpo] : [...cuerpo, ...sueltas]
  ).filter(Boolean);
  return aqui && r.length === local.length && r.every((f, i) => f === local[i])
    ? aqui
    : r;
}

/**
 * Cuántas filas dicen algo distinto en lo que importa (`huella`). Es como se
 * nota que el canal perdió avisos. No se comparan las filas enteras: el canal y
 * la consulta escriben la misma fecha de dos maneras.
 */
export function cuantasDistintas(antes, despues, huella) {
  if (antes === despues) return 0;
  const a = new Map((antes || []).map((f) => [String(f.id), huella(f)]));
  let n = 0;
  for (const f of despues || []) {
    const id = String(f.id);
    if (a.get(id) !== huella(f)) n += 1;
    a.delete(id);
  }
  return n + a.size;
}

/**
 * Una corrida a la vez. Si la piden mientras corre, se repite una sola vez al
 * terminar y todos los que la pidieron esperan a ésa: lo que estaba corriendo
 * pudo leer antes de lo que ellos quieren ver.
 */
export function unoALaVez(hacer) {
  let corriendo = null;
  let siguiente = null;
  let opciones = {};
  const correr = (o) => {
    corriendo = Promise.resolve()
      .then(() => hacer(o))
      .finally(() => {
        corriendo = null;
      });
    return corriendo;
  };
  return (o = {}) => {
    if (!corriendo && !siguiente) return correr(o);
    // Basta que uno la pida completa.
    for (const [k, v] of Object.entries(o)) opciones[k] = opciones[k] || v;
    siguiente ??= corriendo
      .catch(() => {})
      .then(() => {
        const juntas = opciones;
        siguiente = null;
        opciones = {};
        return correr(juntas);
      });
    return siguiente;
  };
}
