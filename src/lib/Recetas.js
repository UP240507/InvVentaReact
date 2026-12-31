/**
 * Recetas.js — reglas del catálogo de platillos que se pueden probar.
 *
 * Nace el 22-ago con lo de duplicar. La pantalla tiene 1350 líneas y todo lo
 * que decide algo vive dentro de ella; sacar aquí lo que es una regla —y no
 * pintura— es lo que permite fijarlo con pruebas.
 */

/** Texto comparable: sin espacios de sobra y sin importar mayúsculas. */
const clave = (v) =>
  String(v ?? '')
    .trim()
    .toLowerCase();

/**
 * El nombre de una copia, sin chocar con lo que ya existe.
 *
 * ── POR QUÉ NUMERA EN VEZ DE PONER «(copia)» Y YA ──────────────────────────
 * Porque duplicar se usa en ráfaga: se saca un platillo base y se hacen tres
 * variantes seguidas. Con un sufijo fijo, la segunda copia se llamaría igual
 * que la primera, y en una lista de cien platillos dos filas idénticas no se
 * distinguen — se edita la equivocada y el error aparece semanas después en un
 * ticket.
 *
 * ── Y POR QUÉ NO SE ENCADENA «(copia) (copia)» ─────────────────────────────
 * Duplicar una copia da «Tacos (copia 2)», no «Tacos (copia) (copia)». El
 * nombre crece una vez y deja de crecer; si no, a la cuarta variante el nombre
 * ya no cabe en el botón del POS ni en la comanda de cocina.
 *
 * @param {string} nombre    El de la receta original.
 * @param {Array}  recetas   Todas, para no chocar.
 * @returns {string}
 */
export function nombreDeCopia(nombre, recetas = []) {
  const base = String(nombre ?? '').trim() || 'Sin nombre';
  // Si ya es una copia, se numera la raíz en vez de anidar sufijos.
  const raiz = base.replace(/\s*\(copia(?:\s+\d+)?\)\s*$/i, '').trim() || base;

  const usados = new Set(
    (Array.isArray(recetas) ? recetas : []).map((r) => clave(r?.nombre)),
  );

  const candidato = (n) =>
    n === 1 ? `${raiz} (copia)` : `${raiz} (copia ${n})`;
  let n = 1;
  // El tope no es por miedo a un bucle infinito: es que si alguien tiene 99
  // copias del mismo platillo, el problema no es el nombre.
  while (n < 100 && usados.has(clave(candidato(n)))) n += 1;
  return candidato(n);
}

/**
 * La copia de una receta, lista para abrir en el formulario.
 *
 * ── LO QUE NO SE COPIA, Y ES LO IMPORTANTE ─────────────────────────────────
 *
 * **`id`** — la copia todavía no existe. Se le asigna al guardar, como a
 * cualquier receta nueva. Copiarlo sobrescribiría el original.
 *
 * **`codigo_pos`** — y esto se comprobó contra la base antes de decidirlo:
 * **la columna NO tiene índice único ni constraint**. O sea que dos platillos
 * con el mismo código entran sin dar un solo error, y a partir de ahí quien
 * busque por código se lleva uno de los dos —siempre el mismo, y no
 * necesariamente el que quería—. Un duplicado que el sistema acepta en
 * silencio es peor que uno que rechaza.
 *
 * **`activo`** — la copia nace visible. Heredar «oculto del menú» de un
 * platillo archivado daría una receta nueva que no aparece en el POS sin que
 * nadie sepa por qué.
 *
 * Lo que SÍ se copia es todo lo que cuesta teclear: los insumos con sus
 * cantidades y mermas, los componentes del paquete, los grupos de
 * modificadores, la categoría y el precio. Que es el motivo entero de que
 * exista este botón.
 *
 * ── NO GUARDA ──────────────────────────────────────────────────────────────
 * Devuelve el formulario relleno y ya. Autoguardar dejaría filas «(copia)» en
 * el catálogo cada vez que alguien pulsa por error, y en una pantalla que ya
 * cuesta configurar, la basura silenciosa es lo último que hace falta.
 */
/**
 * Los campos que NO viajan a la copia. Lista con nombre en vez de una
 * desestructuración con variables tiradas: aquí lo que se excluye es la
 * decisión, así que merece leerse de un vistazo y no deducirse de un `...resto`.
 */
const NO_SE_COPIA = new Set(['id', 'codigo_pos', 'created_at', 'activo']);

export function copiaDeReceta(receta, recetas = []) {
  if (!receta || typeof receta !== 'object') return null;

  const resto = Object.fromEntries(
    Object.entries(receta).filter(([campo]) => !NO_SE_COPIA.has(campo)),
  );

  return {
    ...resto,
    nombre: nombreDeCopia(receta.nombre, recetas),
    codigo_pos: '',
    activo: true,
    // Arrays nuevos, no los del original: el formulario los muta al editar, y
    // compartir la referencia haría que tocar la copia cambiara la receta de
    // la que salió. Sin error, y descubierto al mirar un costo que no cuadra.
    insumos: (receta.insumos || receta.ingredientes || []).map((i) => ({
      ...i,
    })),
    componentes: (receta.componentes || []).map((c) => ({
      ...c,
      ...(Array.isArray(c?.opciones)
        ? { opciones: c.opciones.map((o) => ({ ...o })) }
        : {}),
    })),
    grupos_modificadores: [...(receta.grupos_modificadores || [])],
  };
}

// ─── EL SELECTOR DE INSUMOS QUE SÍ BUSCA ────────────────────────────────────

/**
 * Texto comparable para buscar: sin acentos, sin mayúsculas, sin espacios de
 * sobra.
 *
 * ── POR QUÉ QUITAR ACENTOS NO ES UN LUJO ───────────────────────────────────
 * Es español y se teclea con prisa. «limon» tiene que encontrar «Limón»,
 * «platano» a «Plátano», «jitomate» a «Jitomate». Sin esto, el buscador
 * funciona sólo si escribes el acento — y quien carga un catálogo de cien
 * ingredientes no lo escribe. El resultado sería «no hay coincidencias» sobre
 * un insumo que existe, que es peor que no tener buscador: hace creer que el
 * ingrediente falta y lleva a darlo de alta dos veces.
 */
export function normalizaBusqueda(v) {
  return (
    String(v ?? '')
      .normalize('NFD')
      // Los diacríticos combinantes, por punto de código y no como caracteres
      // literales: escritos a pelo son invisibles en el editor y un reencodeo
      // del archivo los rompería sin que nadie lo viera — y el síntoma sería que
      // «limon» deja de encontrar «Limón», que es justo lo que esto arregla.
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
  );
}

/**
 * Los insumos que casan con lo tecleado, ordenados por utilidad.
 *
 * ── QUÉ SUSTITUYE ──────────────────────────────────────────────────────────
 * Un `<select>` cuyo primer `<option>` decía «Buscar insumo en almacén…» **y no
 * buscaba nada**. Es el patrón de este proyecto en la interfaz: un control que
 * promete algo que no hace, señalado por Chris el 13-ago y sin arreglar hasta
 * hoy. Con nueve insumos —los que hay ahora— se nota poco; con los cien de un
 * catálogo cargado de verdad, es la diferencia entre teclear tres letras y
 * recorrer una lista desplegable con el ratón.
 *
 * ── EL ORDEN ───────────────────────────────────────────────────────────────
 * Primero lo que EMPIEZA por lo tecleado, después lo que lo contiene. Escribir
 * «que» debe ofrecer «Queso fresco» antes que «Bisquet», aunque los dos casen.
 * A igualdad, alfabético, para que la lista no baile entre pulsaciones.
 *
 * Los inactivos se quedan fuera: son insumos archivados y meterlos en una
 * receta nueva es resucitar por accidente algo que alguien retiró a propósito.
 */
export function filtrarInsumos(productos = [], texto = '') {
  const activos = (Array.isArray(productos) ? productos : []).filter(
    (p) => p?.activo !== false,
  );
  const q = normalizaBusqueda(texto);

  const ordenAlfabetico = (a, b) =>
    normalizaBusqueda(a?.nombre).localeCompare(normalizaBusqueda(b?.nombre));

  if (!q) return [...activos].sort(ordenAlfabetico);

  const conPuntaje = activos
    .map((p) => {
      const n = normalizaBusqueda(p?.nombre);
      if (n.startsWith(q)) return { p, puntaje: 0 };
      if (n.includes(q)) return { p, puntaje: 1 };
      return null;
    })
    .filter(Boolean);

  return conPuntaje
    .sort((a, b) => a.puntaje - b.puntaje || ordenAlfabetico(a.p, b.p))
    .map((x) => x.p);
}

/**
 * Mueve la selección dentro de la lista sin salirse por los extremos.
 *
 * Se corta en vez de dar la vuelta a propósito: en una lista larga, pulsar
 * ↓ una vez de más y aparecer arriba del todo desorienta más de lo que ayuda.
 * Y se devuelve `-1` cuando no hay nada que elegir, para que quien llama no
 * tenga que distinguir «ninguno» de «el primero».
 */
export function moverSeleccion(indice, paso, total) {
  if (!Number.isFinite(total) || total <= 0) return -1;
  const actual = Number.isFinite(indice) ? indice : -1;
  const siguiente = actual + (paso > 0 ? 1 : -1);
  return Math.max(0, Math.min(total - 1, siguiente < 0 ? 0 : siguiente));
}

/**
 * ¿Hay otra receta con este mismo código POS?
 *
 * ── POR QUÉ HACE FALTA SI YA HAY ÍNDICE ÚNICO EN LA BASE ───────────────────
 * Porque el índice **rechaza**, pero no **explica**. Sin esto, guardar una
 * receta con un código repetido devuelve un `23505` desde la cola de
 * sincronización: la fila se va al buzón de fallidas y el usuario ve, en el
 * mejor de los casos, un código de error de Postgres. Peor todavía, lo ve
 * **después** —la cola es asíncrona—, así que la pantalla ya le dijo
 * «guardado».
 *
 * El índice es la garantía y esta función es la cortesía. Las dos hacen falta:
 * la comprobación de pantalla no puede ser la única porque la cola escribe
 * directo a Supabase y no pasa por aquí, y el índice no puede ser el único
 * porque «23505» no es una frase que nadie entienda.
 *
 * ── LA COMPARACIÓN ES LA MISMA QUE LA DEL ÍNDICE ───────────────────────────
 * `lower(trim(...))`, y las inactivas cuentan. Si la pantalla comparara de otra
 * forma que la base, habría códigos que la pantalla acepta y la base rechaza —
 * o sea el error de Postgres otra vez, sólo que ahora con la sorpresa añadida
 * de que la pantalla había dicho que sí.
 *
 * @returns {object|null} La receta que ya usa ese código, o `null`.
 */
export function recetaConMismoCodigo(codigo, recetas = [], idActual = null) {
  const c = String(codigo ?? '')
    .trim()
    .toLowerCase();
  if (!c) return null; // Sin código no hay choque: el índice es parcial.

  return (
    (Array.isArray(recetas) ? recetas : []).find(
      (r) =>
        String(r?.id ?? '') !== String(idActual ?? '') &&
        String(r?.codigo_pos ?? '')
          .trim()
          .toLowerCase() === c,
    ) || null
  );
}

// ── PLANTILLAS (06-oct) ──────────────────────────────────────────────────────
// Se cargan las recetas con sus ingredientes y la cantidad en 0, y quien sabe
// las porciones (el dueño, la barra) las llena desde esta pantalla. Una
// cantidad en 0 es inofensiva para el inventario —`construirDeltasStock`
// ignora los consumos en cero—, pero en pantalla una receta a medias se veía
// igual que una terminada, con costo $0 y margen 100 % en verde. Estas reglas
// existen para que «falta» se vea.

const cantidadValida = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0;
};

const esPaqueteDeReceta = (r) =>
  Array.isArray(r?.componentes) && r.componentes.length > 0;

/**
 * Qué le falta a una receta para estar capturada.
 *
 * Un paquete nunca está pendiente aquí: sus insumos salen de las recetas que
 * lo componen, y ésas se miran una por una.
 *
 * @returns {{ pendientes: number, sinInsumos: boolean, completa: boolean }}
 *   `pendientes`: ingredientes con cantidad vacía o en 0.
 *   `sinInsumos`: no tiene ningún ingrediente (nivel 1 de la carga).
 */
export function estadoDeCaptura(receta) {
  if (esPaqueteDeReceta(receta)) {
    return { pendientes: 0, sinInsumos: false, completa: true };
  }
  const insumos = Array.isArray(receta?.insumos)
    ? receta.insumos
    : Array.isArray(receta?.ingredientes)
      ? receta.ingredientes
      : [];
  const pendientes = insumos.filter((i) => !cantidadValida(i?.cantidad)).length;
  const sinInsumos = insumos.length === 0;
  return { pendientes, sinInsumos, completa: !sinInsumos && pendientes === 0 };
}

/**
 * ¿La porción parece escrita en la unidad equivocada?
 *
 * ── EL ERROR QUE VIGILA ─────────────────────────────────────────────────────
 * Quien llena la plantilla piensa en la tarjeta de la barra (100 ml, 18 g) y
 * el insumo puede estar en otra unidad. «100» en un insumo en litros son 100
 * litros por bebida: el costo y el stock se disparan y nada da error. Al
 * revés, «0.1» en un insumo en ml es una décima de mililitro.
 *
 * No bloquea: avisa. Hay porciones raras de verdad (una pizca de sal de
 * 0.5 g), y quien captura es quien sabe.
 *
 * @returns {string|null} el aviso, o null si la porción es razonable
 */
export function porcionSospechosa(cantidad, unidad) {
  const n = Number(cantidad);
  if (!Number.isFinite(n) || n <= 0) return null;
  const u = String(unidad || '')
    .trim()
    .toLowerCase();

  if (u === 'g' || u === 'ml') {
    if (n > 5000) {
      return `${n} ${u} en una sola porción es mucho. ¿Lo escribiste en otra unidad?`;
    }
    if (n < 1) {
      return `${n} ${u} es menos de un ${u === 'g' ? 'gramo' : 'mililitro'}. ¿Lo escribiste en ${u === 'g' ? 'kg' : 'litros'}?`;
    }
    return null;
  }
  if (u === 'kg' || u === 'l' || u === 'lt') {
    if (n > 5) {
      return `${n} ${unidad} en una sola porción es mucho. ¿Lo escribiste en ${u === 'kg' ? 'gramos' : 'mililitros'}?`;
    }
    return null;
  }
  if (u === 'pz' || u === 'pza' || u === 'pzas') {
    if (n > 50) return `${n} piezas en una sola porción es mucho.`;
    return null;
  }
  return null;
}

/**
 * Agrega un ingrediente o, si ya estaba, le PONE la cantidad nueva.
 *
 * ── POR QUÉ REEMPLAZA Y YA NO SUMA ──────────────────────────────────────────
 * Hasta el 06-oct volver a agregar un ingrediente sumaba. Con la cantidad sin
 * forma de editarse, era la única manera de corregir, y corregir sumaba: quien
 * ponía 100, veía el error y tecleaba 120, se quedaba con 220. Con plantillas
 * —todas las recetas llegan con el ingrediente ya puesto en 0— ese camino es
 * el normal, no la excepción.
 *
 * Además no muta: la versión anterior hacía `clone[idx].cantidad += …` sobre
 * el objeto del estado previo, y React en modo estricto ejecuta el
 * actualizador dos veces en desarrollo.
 *
 * @returns {{ insumos: Array, anterior: number|null }} `anterior` es la
 *   cantidad que había si el ingrediente ya estaba, para poder avisarlo.
 */
export function ponerIngrediente(
  insumos = [],
  { productoId, cantidad, merma = 0 },
) {
  const lista = Array.isArray(insumos) ? insumos : [];
  const id = String(productoId);
  const idx = lista.findIndex(
    (i) => String(i?.productoId ?? i?.id_producto) === id,
  );
  const nuevo = {
    productoId: Number(productoId),
    cantidad: Number(cantidad),
    merma: Number(merma) || 0,
  };
  if (idx === -1) return { insumos: [...lista, nuevo], anterior: null };
  return {
    insumos: lista.map((i, k) => (k === idx ? { ...i, ...nuevo } : i)),
    anterior: Number(lista[idx]?.cantidad) || 0,
  };
}

/**
 * Cambia la cantidad de un ingrediente en su lugar (el campo editable de la
 * tabla). Guarda lo que se teclea tal cual: vacío se queda vacío y cuenta como
 * pendiente, en vez de convertirse en un 0 que nadie escribió.
 */
export function cambiarCantidad(insumos = [], productoId, valor) {
  const id = String(productoId);
  return (Array.isArray(insumos) ? insumos : []).map((i) =>
    String(i?.productoId ?? i?.id_producto) === id
      ? { ...i, cantidad: valor }
      : i,
  );
}

/**
 * Lo que cuestan estos ingredientes con los precios de hoy, ya con su merma.
 * Uno que ya no está en el almacén no suma.
 */
export function costoDeInsumos(insumos, productos) {
  return (insumos || []).reduce((acc, ing) => {
    const prod = (productos || []).find(
      (p) => String(p.id) === String(ing.productoId ?? ing.id_producto),
    );
    if (!prod) return acc;
    const merma = Math.round(Number(ing.merma || 0) * 100) / 100;
    const rendimiento = 1 - merma / 100;
    return rendimiento > 0
      ? acc + ((Number(prod.precio) || 0) / rendimiento) * Number(ing.cantidad)
      : acc;
  }, 0);
}

/**
 * El costo de un platillo, o `null` si no se sabe.
 *
 * Un platillo se puede vender con sólo nombre y precio (H94). Su costo no es
 * cero: es un dato que falta, y contarlo como cero enseña 100 % de margen en
 * verde. Por eso quien lo pinta recibe `null` y dice «sin costo».
 *
 * Un paquete usa el costo guardado de lo que lo compone, y la opción más cara
 * de cada elección; si a una pieza le falta el costo, al paquete también.
 */
export function costoDeReceta(receta, { productos = [], recetas = [] } = {}) {
  if (!esPaqueteDeReceta(receta)) {
    if (!estadoDeCaptura(receta).completa) return null;
    const costo = costoDeInsumos(
      receta.insumos || receta.ingredientes,
      productos,
    );
    return costo > 0 ? costo : null;
  }
  let total = 0;
  for (const comp of receta.componentes) {
    const piezas = comp?.opciones?.length ? comp.opciones : [comp];
    const costos = piezas.map((p) => {
      const r = (recetas || []).find(
        (x) => String(x.id) === String(p?.recetaId),
      );
      return r && estadoDeCaptura(r).completa ? Number(r.costo) || 0 : 0;
    });
    if (costos.some((c) => c <= 0)) return null;
    total += Math.max(...costos) * (Number(comp.cantidad) || 1);
  }
  return total;
}

/**
 * La fila de `recetas` que sale del formulario: sólo columnas vivas.
 *
 * Un paquete guarda sus insumos vacíos: se expanden al vuelo en el POS desde
 * las recetas que lo componen, nunca copiados aquí.
 *
 * Vive fuera de la pantalla porque la usan los dos lados de la comparación:
 * lo que se va a guardar y cómo estaba la receta al abrirla (0.3.14).
 */
export function filaDeReceta(form, { id, categoria, costo } = {}) {
  return {
    id,
    nombre: String(form.nombre ?? '').trim(),
    codigo_pos: (form.codigo_pos || '').toUpperCase(),
    categoria,
    precio_venta: Number(form.precio_venta) || 0,
    costo,
    insumos: form.es_paquete
      ? []
      : (form.insumos || []).map((i) => ({
          productoId: Number(i.productoId ?? i.id_producto),
          cantidad: Number(i.cantidad) || 0,
          merma: Number(i.merma) || 0,
        })),
    componentes: form.es_paquete
      ? (form.componentes || []).map((c) =>
          Array.isArray(c?.opciones) && c.opciones.length > 0
            ? {
                grupo: c.grupo || 'Elección',
                cantidad: Number(c.cantidad) || 1,
                opciones: c.opciones.map((o) => ({
                  recetaId: Number(o.recetaId),
                  nombre: o.nombre || '',
                })),
              }
            : {
                recetaId: Number(c.recetaId),
                cantidad: Number(c.cantidad) || 1,
                nombre: c.nombre || '',
              },
        )
      : null,
    grupos_modificadores: form.grupos_modificadores || [],
    // Carta de la tarde (09-oct). Vacío = lo mismo todo el día. Una receta que
    // sólo se vende en la mañana no tiene precio de tarde que guardar.
    franja_carta: form.franja_carta || null,
    precio_vespertino:
      form.franja_carta === 'matutino' ||
      form.precio_vespertino === '' ||
      form.precio_vespertino == null
        ? null
        : Number(form.precio_vespertino),
    activo: true,
  };
}
