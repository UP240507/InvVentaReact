// ─── LA CUENTA DE UNA SUBIDA DE PRECIOS (25-dic) ─────────────────────────────
// Diseño: DISENO_24-DIC_SUBIR_PRECIOS_EN_MASA.md, §2.1 y §2.2.
//
// El dueño dice cuánto ("8%" o "$3"), ve la lista con el precio de hoy y el
// nuevo, corrige lo que quiera y aplica. La base guarda lo que él revisó: no
// vuelve a calcular nada. Por eso esta cuenta sólo vive aquí.
//
// - Porcentaje: al peso, y medio peso sube. Es como están los precios de AZUL.
//   Al $5 más cercano, en subidas chicas había precios que BAJABAN.
// - Pesos: precio más el monto, sin redondear.
// - Mañana y tarde, cada una sobre su propio precio.
// - Ninguno baja. Los que con el redondeo quedan igual "no cambian".
//
// Todo en centavos enteros: 34.5 * 1.1 en flotante no da 37.95.
//
// Módulo puro: sin React, sin store, sin red.
import { categoriasDeMenu } from './Catalogo';

export const PORCENTAJE = '%';
export const PESOS = '$';

/** Texto o número → centavos. `null` si no es una cantidad. */
export function aCentavos(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(typeof v === 'string' ? v.trim().replace(',', '.') : v);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** El precio nuevo, en centavos, según la regla. Nunca menos que el de hoy. */
export function precioNuevo(antesCent, { modo, valor }) {
  // Centésimas en los dos casos: de peso o de punto porcentual (7.25%).
  const v = aCentavos(valor);
  if (v === null || v <= 0) return antesCent;
  if (modo === PESOS) return antesCent + v;
  // centavos × (1 + v/10000), al peso: se suma medio peso y se corta.
  const enPesos = Math.floor((antesCent * (10000 + v) + 500000) / 1000000);
  return Math.max(antesCent, enPesos * 100);
}

/** "8%" o "$3.00", como queda escrito en la subida. */
export function textoDeRegla({ modo, valor }) {
  const v = aCentavos(valor);
  if (v === null || v <= 0) return '';
  const n = String(v / 100);
  return modo === PESOS ? `$${n}` : `${n}%`;
}

const precio = (campo, etiqueta, crudo, llave) => ({
  clave: `${llave}/${campo}`,
  campo,
  etiqueta,
  antes: aCentavos(crudo),
  // Como está en la base, que es contra lo que ella compara. Un precio con más
  // de dos decimales, redondeado, le parecería cambiado siempre.
  crudo: Number(crudo),
});

/**
 * Los productos que pueden subir, por categoría y en el orden del menú.
 *
 * Sin los archivados y sin los que no tienen precio: a un extra "sin costo" no
 * se le pone uno subiendo en masa. Los extras van al final, por su grupo.
 */
export function gruposDeSubida({
  recetas = [],
  modificadores = [],
  configuracion = null,
  conExtras = false,
}) {
  const activas = recetas.filter((r) => r.activo !== false);
  const { lista, sueltas } = categoriasDeMenu(configuracion, activas);
  const orden = new Map([...lista, ...sueltas].map((c, i) => [c, i]));

  const porCategoria = new Map();
  for (const r of activas) {
    const id = `receta/${r.id}`;
    const venta = aCentavos(r.precio_venta) ?? 0;
    const tarde = aCentavos(r.precio_vespertino) ?? 0;
    const precios = [
      venta > 0 &&
        precio(
          'precio_venta',
          tarde > 0 ? 'Mañana' : 'Precio',
          r.precio_venta,
          id,
        ),
      tarde > 0 &&
        precio('precio_vespertino', 'Tarde', r.precio_vespertino, id),
    ].filter(Boolean);
    if (precios.length === 0) continue;
    const categoria = String(r.categoria || '').trim() || 'Sin categoría';
    if (!porCategoria.has(categoria)) porCategoria.set(categoria, []);
    porCategoria.get(categoria).push({
      clave: id,
      tipo: 'receta',
      id: r.id,
      nombre: r.nombre || '',
      precios,
    });
  }

  const alFinal = orden.size;
  const grupos = [...porCategoria.entries()]
    .sort(
      ([a], [b]) =>
        (orden.get(a) ?? alFinal) - (orden.get(b) ?? alFinal) ||
        a.localeCompare(b),
    )
    .map(([titulo, productos]) => ({
      clave: `categoria/${titulo}`,
      titulo,
      productos: productos.sort((a, b) => a.nombre.localeCompare(b.nombre)),
    }));
  if (!conExtras) return grupos;

  for (const m of modificadores) {
    if (m.activo === false) continue;
    const productos = (Array.isArray(m.opciones) ? m.opciones : [])
      .filter(
        (o) => o?.id_opcion != null && (aCentavos(o.precio_extra) ?? 0) > 0,
      )
      .map((o) => {
        const id = `extra/${m.id}/${o.id_opcion}`;
        return {
          clave: id,
          tipo: 'extra',
          id: m.id,
          opcion: String(o.id_opcion),
          nombre: o.nombre || '',
          precios: [precio('precio_extra', 'Precio', o.precio_extra, id)],
        };
      });
    if (productos.length > 0) {
      grupos.push({
        clave: `extras/${m.id}`,
        titulo: `Extras: ${m.nombre || ''}`,
        productos,
      });
    }
  }
  return grupos;
}

/**
 * La lista con sus precios nuevos y su resumen.
 *
 * @param {Array}  grupos       lo que da `gruposDeSubida`
 * @param {object} regla        {modo, valor}
 * @param {object} aMano        {clavePrecio: texto} lo corregido. Manda sobre
 *                              la regla aunque después cambie el porcentaje.
 * @param {Set}    fuera        claves de producto sin palomear
 */
export function calcularSubida(grupos, regla, aMano = {}, fuera = new Set()) {
  const cambios = [];
  let conError = 0;
  const calculados = grupos.map((g) => {
    let entran = 0;
    let suma = 0;
    let cuantos = 0;
    const productos = g.productos.map((p) => {
      const dentro = !fuera.has(p.clave);
      let cambia = false;
      const precios = p.precios.map((x) => {
        const corregido = Object.hasOwn(aMano, x.clave);
        const despues = corregido
          ? aCentavos(aMano[x.clave])
          : precioNuevo(x.antes, regla);
        const error =
          despues === null
            ? 'Escribe un precio'
            : despues < x.antes
              ? 'No puede bajar'
              : null;
        if (dentro && error) conError += 1;
        if (dentro && !error && despues > x.antes) {
          cambia = true;
          cuantos += 1;
          suma += (despues - x.antes) / x.antes;
          cambios.push({
            tipo: p.tipo,
            id: p.id,
            opcion: p.opcion ?? null,
            nombre: p.nombre,
            campo: x.campo,
            antes: x.crudo,
            despues: despues / 100,
          });
        }
        return { ...x, despues, corregido, error };
      });
      if (cambia) entran += 1;
      return { ...p, dentro, cambia, precios };
    });
    return {
      ...g,
      productos,
      entran,
      promedio: cuantos > 0 ? (suma / cuantos) * 100 : 0,
    };
  });
  return {
    grupos: calculados,
    cambios,
    productos: calculados.reduce((n, g) => n + g.entran, 0),
    conError,
  };
}

/** "Agua de fruta (tarde)": cómo se nombra un cambio en un aviso. */
export function nombreDeCambio(c) {
  return c?.campo === 'precio_vespertino' ? `${c.nombre} (tarde)` : c?.nombre;
}
