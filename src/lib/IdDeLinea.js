// ─── EL ID DE UNA LÍNEA CUANDO EL PRECIO CAMBIÓ (H57, 25-dic) ───────────────
// El mismo producto puede estar dos veces en la cuenta: lo pedido antes de la
// subida, a su precio, y lo pedido después. El porqué está en
// `PrecioDeLinea.js`; aquí sólo vive cómo se nombra cada línea.
//
// El precio entra en el id sólo si hace falta: la línea normal conserva el de
// siempre, y las mesas guardadas antes de esto se leen igual.
//
// Aparte y sin imports porque lo usan `Modificadores.js` y `PrecioDeLinea.js`,
// y el segundo ya importa al primero.

const SUFIJO_PRECIO = '::precio-';

/** El precio de una línea o receta, en el orden en que lo lee el POS. */
export function precioDe(x) {
  const v = x?.precio_venta ?? x?.precio ?? x?.precioVenta;
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(typeof v === 'string' ? v.replace(',', '.') : v);
  return Number.isFinite(n) ? n : 0;
}

export const mismoPrecio = (a, b) =>
  Math.abs(precioDe(a) - precioDe(b)) < 0.005;

/** El id sin el precio: dos líneas con la misma clave son el mismo pedido. */
export const claveDe = (id) => String(id).replace(/::precio-[\d.]+$/, '');

/**
 * La línea del carrito a la que se suma `item`, o el id con el que entra.
 *
 * Se busca por pedido Y precio. Si el id de siempre está libre se usa ése; si
 * lo tiene una línea con otro precio, el nuevo lleva su precio en el id.
 */
export function destinoDeLinea(carrito, item) {
  const clave = claveDe(item.id);
  const hermanas = (carrito || []).filter((l) => claveDe(l.id) === clave);
  const igual = hermanas.find((l) => mismoPrecio(l, item));
  if (igual) return { id: igual.id, existe: true };
  if (!hermanas.some((l) => String(l.id) === clave)) {
    return { id: String(item.id) === clave ? item.id : clave, existe: false };
  }
  return { id: `${clave}${SUFIJO_PRECIO}${precioDe(item)}`, existe: false };
}
