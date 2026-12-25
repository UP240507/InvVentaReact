// ─── LA LÍNEA Y EL PRECIO DE HOY (H57, 25-dic) ───────────────────────────────
// Cuando el dueño sube los precios a media jornada hay mesas abiertas. La regla
// (Chris, 24-dic): lo ya pedido conserva su precio y lo que se pida después
// sale al nuevo, en su propia línea.
//
// Hasta la 0.3.15 el POS juntaba por id de receta: con un agua a $34 en la
// cuenta y el precio ya en $38, la segunda agua se sumaba a la primera y salía
// a $34. La carta de la tarde ya resolvió lo mismo con un id de línea propio
// (`SUFIJO_TARDE`); aquí es igual, con el precio dentro del id.
//
// Módulo puro, como Cartas.js y Modificadores.js.

import { claveDe, precioDe, mismoPrecio, destinoDeLinea } from './IdDeLinea';
import { VESPERTINO } from './Franjas';
import { conPrecioDeCarta } from './Cartas';
import {
  gruposDeProducto,
  opcionesElegidas,
  lineaConOpciones,
} from './Modificadores';

/** Suma una unidad de `item` al carrito, en la línea de su mismo precio. */
export function sumarAlCarrito(carrito, item) {
  const prev = Array.isArray(carrito) ? carrito : [];
  const { id, existe } = destinoDeLinea(prev, item);
  if (existe) {
    return prev.map((l) =>
      l.id === id ? { ...l, cantidad: (Number(l.cantidad) || 0) + 1 } : l,
    );
  }
  return [
    ...prev,
    {
      ...item,
      id,
      // Con el precio en el id, éste ya no es el de la receta: se guarda
      // aparte, que es de donde lo leen la base y el inventario.
      ...(id === item.id ? {} : { receta_id: item.receta_id ?? item.id }),
      cantidad: 1,
    },
  ];
}

/**
 * La misma línea al precio de hoy, o `null` si su precio no ha cambiado.
 *
 * La usa el "+" de la línea: sumar una unidad a una línea de precio viejo
 * vendería barato lo que se pide ahora. Se compara contra el precio de SU
 * carta: una línea de la mañana no pasa a la de la tarde por tocar el "+".
 *
 * También devuelve `null` cuando no se puede saber: la receta ya no está, o una
 * de las opciones elegidas ya no existe. Ahí se suma como siempre.
 */
export function lineaAlPrecioDeHoy(linea, { recetas, modificadores } = {}) {
  // Una parte con descuento (`idDeParte`) es de la misma línea, pero el
  // descuento lo autorizó alguien para esas unidades: no pasa a la nueva.
  const clave = claveDe(String(linea?.id).replace(/::desc-[a-z0-9]+$/, ''));
  const receta = (recetas || []).find(
    (r) => String(r.id) === String(linea?.receta_id ?? clave),
  );
  if (!receta) return null;

  const base = precioDe(
    linea.precio_carta === VESPERTINO
      ? conPrecioDeCarta(receta, VESPERTINO)
      : receta,
  );
  const elegidas = opcionesElegidas(
    gruposDeProducto(receta, modificadores),
    linea.seleccion_mods || {},
  );
  if (elegidas.length !== (linea.modificadores || []).length) return null;

  const conOpciones = lineaConOpciones({ precioBase: base, elegidas });
  const nueva = {
    ...linea,
    id: clave,
    receta_id: receta.id,
    precio: conOpciones.precio,
    precio_venta: conOpciones.precio,
    ...(linea.precio_base == null
      ? {}
      : {
          precio_base: conOpciones.precio_base,
          precio_extras: conOpciones.precio_extras,
          modificadores: elegidas,
        }),
    descuento: null,
    cantidad_enviada: 0,
    cantidad_entregada: 0,
  };
  return mismoPrecio(nueva, linea) ? null : nueva;
}
