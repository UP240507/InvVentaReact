// La cuenta de una mesa y su identidad (H42, 0.3.17).
//
// Hasta la 0.3.16 "la cuenta" no existía: era lo que hubiera en
// `mesas.orden_actual`, y al cobrar se borraba. Un teléfono que se quedó con la
// mesa vieja podía cobrarla otra vez y nada lo sabía.
//
// Ahora viaja dentro de `orden_actual`:
//  - `cuenta_id`: nace con la primera ronda y no cambia hasta que se suelta.
//  - `abierta_en`, `abierta_por`: se copian a cada venta; al cobrar la mesa se
//    limpia y después ya no hay de dónde sacarlos.
//  - `cobros`: los ids de las ventas de esta cuenta que este aparato conoce.
//    La base compara esa lista para reconocer un cobro repetido.
//
// La base tiene la otra mitad (migración `cuenta_por_mesa`): sin estos campos
// no protege nada, así que ninguna pantalla debe armar `orden_actual` desde
// cero. `src/test/cuenta-de-mesa.test.js` lo vigila.
//
// Puro: sin React, sin almacén, sin red.
import { nuevoUuid } from './Uuid';
import { horaBase } from './Reloj';

const ids = (v) => (Array.isArray(v) ? v : []);

/** La orden con su cuenta. Si ya la tiene, vuelve tal cual. */
export function conCuenta(orden, { usuario = null } = {}) {
  if (orden?.cuenta_id) return orden;
  return {
    ...(orden || {}),
    cuenta_id: nuevoUuid(),
    abierta_en: horaBase().toISOString(),
    abierta_por: usuario,
    cobros: [],
  };
}

/**
 * La orden después de cobrar una parte.
 *
 * Si la venta se llevó el folio impreso de la mesa, lo que queda estrena el
 * suyo: dos ventas no pueden llevar el mismo número. Con un papel parcial la
 * venta lleva el de ese papel, y la mesa conserva el que tuviera.
 */
export function conCobro(orden, { id, folio } = {}) {
  const queda = { ...orden, cobros: [...ids(orden?.cobros), id] };
  if (folio && queda.folio === folio) {
    delete queda.folio;
    delete queda.impresiones;
  }
  return queda;
}

/**
 * Los campos de la cuenta que lleva una venta. En mostrador (sin mesa) cada
 * venta es una cuenta.
 */
export function cuentaDeVenta(mesa, { folioParcial = null } = {}) {
  if (!mesa) return { cuenta_id: nuevoUuid(), cobros_previos: [] };
  const orden = mesa.orden_actual || {};
  return {
    cuenta_id: orden.cuenta_id ?? null,
    cobros_previos: ids(orden.cobros),
    cuenta_folio: folioParcial,
    mesa_abierta_en: orden.abierta_en ?? null,
    mesa_abierta_por: orden.abierta_por ?? null,
    comensales: Number(mesa.comensales_reales) || null,
  };
}

/**
 * La mesa libre. Dice qué cuenta suelta: la base ignora a quien suelta una que
 * no es la que está en la mesa.
 */
export function soltarCuenta(mesa) {
  return {
    ...mesa,
    estado: 'libre',
    mesa_principal_id: null,
    comensales_reales: 0,
    orden_actual: null,
    cuenta_soltada:
      mesa?.orden_actual?.cuenta_id ?? mesa?.cuenta_soltada ?? null,
  };
}

/** Las líneas que mandó un aparato atrasado y nadie ha confirmado. */
export function porConfirmar(items = []) {
  return ids(items).filter((i) => i?.por_confirmar);
}

export function confirmarLinea(items = [], id) {
  return ids(items).map((i) => {
    if (String(i?.id) !== String(id)) return i;
    const { por_confirmar: _, ...linea } = i;
    return linea;
  });
}

// Lo que decide el dinero de una orden, sin importar el orden de las líneas.
const huella = (orden) =>
  ids(orden?.items)
    .map((i) =>
      [i?.id, Number(i?.cantidad) || 0, i?.descuento?.tipo, i?.descuento?.valor]
        .map(String)
        .join(':'),
    )
    .sort()
    .join('|');

/**
 * ¿Este aparato está atrasado con esta mesa?
 *
 * @param {object} mesa    la mesa como la ve el aparato
 * @param {object} enBase  `{ mesa, ventas }` de `leerCuenta`, o null si no hubo
 *   respuesta: sin red no se detiene a nadie
 * @param {boolean} haySinSubir  si la cola trae cambios, la base es la vieja y
 *   que la mesa se vea distinta no dice nada. Un cobro que no conocíamos sí.
 * @param {boolean} alCobrar  además, que se cobre lo mismo que hay en la base:
 *   sin esto se cobraría sin la ronda que otro acaba de mandar. Al mandar no
 *   hace falta detenerse por eso.
 * @returns {null | {cobros: Array, otraCuenta: boolean}}
 */
export function atrasoDeCuenta(
  mesa,
  enBase,
  { haySinSubir = false, alCobrar = false } = {},
) {
  if (!enBase) return null;
  const orden = mesa?.orden_actual;
  const conocidos = new Set(ids(orden?.cobros).map(String));
  const cobros = ids(enBase.ventas).filter(
    (v) => v?.repetida_estado !== 'anulada' && !conocidos.has(String(v?.id)),
  );
  const enBaseId = enBase.mesa?.orden_actual?.cuenta_id ?? null;
  const otraCuenta = !haySinSubir && enBaseId !== (orden?.cuenta_id ?? null);
  const otraRonda =
    alCobrar &&
    !haySinSubir &&
    huella(enBase.mesa?.orden_actual) !== huella(orden);
  // Una mesa abierta en la 0.3.16 no tiene cuenta en ninguno de los dos lados.
  return cobros.length > 0 || otraCuenta || otraRonda
    ? { cobros, otraCuenta }
    : null;
}

/** Qué se le dice a quien iba a cobrar o a mandar. */
export function textoDeAtraso(atraso, { mesa, enBase, hora, dinero }) {
  const nombre = mesa?.nombre || 'La mesa';
  const viva = enBase?.mesa?.orden_actual;
  const partes = [];
  if (atraso.cobros.length > 0) {
    const cobros = atraso.cobros
      .map(
        (v) =>
          `${v.usuario || 'otro aparato'} a las ${hora(v.fecha)} (${dinero(v.total)})`,
      )
      .join(', ');
    partes.push(`${nombre} ya la cobró ${cobros}.`);
  } else {
    partes.push(`${nombre} cambió en otro aparato.`);
  }
  if (atraso.otraCuenta && viva?.cuenta_id) {
    partes.push(`Ahora tiene otra cuenta, de ${dinero(viva.total || 0)}.`);
  }
  partes.push('Ya se actualizó en esta pantalla.');
  return partes.join(' ');
}

// ── VENTAS ANULADAS ─────────────────────────────────────────────────────────
// Un cobro repetido que resultó no ser dinero no se borra, pero no cuenta en
// ningún total. Se separa al entrar al almacén, en un solo sitio: `ventas` son
// las que cuentan y ninguna pantalla que suma tiene que acordarse.

export const estaAnulada = (v) => v?.repetida_estado === 'anulada';

export function separarVentas(filas = []) {
  const ventas = [];
  const anuladas = [];
  for (const v of ids(filas)) (estaAnulada(v) ? anuladas : ventas).push(v);
  return { ventas, ventas_anuladas: anuladas };
}

/** El almacén con estas filas puestas al día (realtime, corte, revisión). */
export function ponerVentas(estado, filas = []) {
  const nuevas = new Map(ids(filas).map((v) => [String(v.id), v]));
  const quedan = [...ids(estado?.ventas), ...ids(estado?.ventas_anuladas)].map(
    (v) => {
      const n = nuevas.get(String(v.id));
      nuevas.delete(String(v.id));
      return n ? { ...v, ...n } : v;
    },
  );
  return separarVentas([...nuevas.values(), ...quedan]);
}

/** Un cobro marcado como repetido, junto con el que repite. */
export function repetidoCon(venta, todas = []) {
  const otra = ids(todas).find(
    (v) => String(v.id) === String(venta.repetida_de),
  );
  return { venta, otra: otra || null };
}

/** Los cobros repetidos sin revisar, cada uno con el que repite. */
export function repetidosPendientes(ventas = []) {
  return ids(ventas)
    .filter((v) => v?.repetida_estado === 'pendiente')
    .map((v) => repetidoCon(v, ventas));
}
