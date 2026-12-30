// En qué orden sale La Caja (0.3.21; diseño 28-dic, §9).
//
// La base calcula el orden una vez por turno (`pos_orden`); aquí sólo se
// aplica. Lo que no tiene lugar todavía va detrás y como venía.

export const LO_MAS_VENDIDO = 'Lo más vendido';
export const TODAS = 'Todas';
export const SIN_CATEGORIA = 'Sin Categoría';

/** Los 10 de arriba más los que van del 11 al 30. */
export const TOPE_LO_MAS_VENDIDO = 30;

const LLAVE = 'pos_orden_catalogo';

export function leerOrdenElegido() {
  try {
    return localStorage.getItem(LLAVE) === 'alfabetico'
      ? 'alfabetico'
      : 'ventas';
  } catch {
    return 'ventas';
  }
}

export function guardarOrdenElegido(orden) {
  try {
    localStorage.setItem(LLAVE, orden);
  } catch {
    // Sin almacenamiento el selector sirve igual, sólo no se recuerda.
  }
}

const categoriaDe = (p) => p.categoria || SIN_CATEGORIA;
const porNombre = (a, b) =>
  String(a ?? '').localeCompare(String(b ?? ''), 'es', { numeric: true });

function porLugar(lista, clave, lugares) {
  const lugar = new Map((lugares || []).map((id, i) => [String(id), i]));
  const de = (x) => lugar.get(String(clave(x))) ?? Infinity;
  return [...lista].sort((a, b) => {
    const [x, y] = [de(a), de(b)];
    return x === y ? 0 : x - y;
  });
}

/**
 * @param menu     las recetas de la carta que se está viendo
 * @param filas    las filas de `pos_orden` de este restaurante
 * @param franja   'matutino' | 'vespertino' | null (sin franjas)
 * @param orden    'ventas' | 'alfabetico'
 * @param inicial  la categoría que eligió el dueño en Ajustes
 * @param elegida  la que tocó quien opera; null si no ha tocado ninguna
 */
export function acomodarMenu({
  menu,
  filas,
  franja,
  orden,
  inicial,
  elegida = null,
}) {
  const fila = (filas || []).find((f) => f.carta === (franja || 'todo'));
  const az = orden === 'alfabetico';

  const productos = az
    ? [...menu].sort((a, b) => porNombre(a.nombre, b.nombre))
    : porLugar(menu, (p) => p.id, fila?.productos);
  const nombres = [...new Set(menu.map(categoriaDe))];
  const categorias = az
    ? nombres.sort(porNombre)
    : porLugar(nombres, (c) => c, fila?.categorias);

  // «Lo más vendido» no cambia con el selector: siempre va por ventas.
  const delMenu = new Map(menu.map((p) => [String(p.id), p]));
  const masVendidos = fila?.arranco
    ? (fila.productos || [])
        .slice(0, TOPE_LO_MAS_VENDIDO)
        .map((id) => delMenu.get(String(id)))
        .filter(Boolean)
    : [];

  const pestanas = [
    ...(masVendidos.length ? [LO_MAS_VENDIDO] : []),
    ...categorias,
    TODAS,
  ];
  // La que se tocó puede ya no estar: cambió la carta o se quedó sin platillos.
  const activa =
    [
      elegida,
      masVendidos.length ? LO_MAS_VENDIDO : null,
      inicial,
      pestanas[0],
    ].find((c) => c && pestanas.includes(c)) ?? TODAS;

  return {
    pestanas,
    activa,
    productos,
    enPantalla:
      activa === TODAS
        ? productos
        : activa === LO_MAS_VENDIDO
          ? masVendidos
          : productos.filter((p) => categoriaDe(p) === activa),
  };
}
