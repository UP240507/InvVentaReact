/**
 * Entregas.js — lo enviado de cada línea, partido en entregado, listo y en
 * cocina (0.3.7).
 *
 * ── DE DÓNDE SALE ───────────────────────────────────────────────────────────
 * Chris, 28-nov: el chip «Enviado: 1» de la línea tiene que pasar a
 * «Entregado: 1». Hasta la 0.3.6 la línea sólo sabía cuántas unidades habían
 * salido a producción; qué pasó después vivía en la ronda, y la ronda
 * entregada ni siquiera se carga al arrancar (`useAppStore`, comandas vivas).
 *
 * ── LO QUE SE GUARDA Y LO QUE SE DEDUCE (decidido el 29-nov) ────────────────
 *  - **Entregado se guarda** en la línea: `cantidad_entregada`, dentro de
 *    `mesa.orden_actual`. Se escribe al pulsar «Entregar» en la ronda. Si se
 *    dedujera de las rondas, después de un F5 o en otro teléfono volvería a
 *    cero sin dar error, porque la ronda entregada ya no está en memoria.
 *  - **Listo se deduce** de las rondas vivas: los artículos que el KDS ya
 *    marcó. Ésas sí se cargan siempre.
 *  - **En cocina es el resto.** Si al otro teléfono le llegó la mesa antes que
 *    la ronda, ese hueco cuenta como en cocina, que es la verdad.
 *
 * El invariante, en todos los caminos: 0 ≤ entregada ≤ enviada ≤ cantidad.
 *
 * ── CÓMO ENCUENTRA LA RONDA SU LÍNEA ────────────────────────────────────────
 * Cada artículo de la ronda lleva `linea_id`, el id de la línea del carrito en
 * el momento de mandarla (`construirItemsComanda`), y el componente de un
 * paquete lleva además `unidades_linea`: cuántos paquetes son. Antes de la
 * 0.3.7 no lo llevaban, y partir el id del artículo no sirve: la firma de la
 * línea mete la nota dentro y usa `::`, igual que el componente del paquete.
 * Para las rondas viejas queda el id del artículo, que acierta en todo lo que
 * no es paquete.
 *
 * Después de mandar, la línea se puede partir: una cortesía a unas unidades
 * (`id::desc-…`, OrdenMesa) o una cuenta aparte (`id#folio`, CuentasParciales).
 * Lo de la ronda llena primero la línea exacta y luego sus partes, cada una
 * hasta lo que tenga enviado.
 *
 * Este módulo es puro: sin React, sin almacén, sin red.
 */

import { totalesDeOrden } from './Fiscal';

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const TERMINADAS = ['entregada', 'cancelada', 'completada'];

/** Lo entregado de una línea, siempre dentro de lo enviado. */
export const entregadas = (linea) =>
  Math.min(num(linea?.cantidad_entregada), num(linea?.cantidad_enviada));

const itemListo = (it) => it?.estado === 'listo' || it?.completado === true;

/** Las rondas de la mesa que siguen vivas: ni entregadas ni canceladas. */
export function rondasVivasDeMesa(comandas = [], mesaId) {
  return (Array.isArray(comandas) ? comandas : []).filter(
    (c) =>
      String(c?.mesa_id) === String(mesaId) && !TERMINADAS.includes(c?.estado),
  );
}

/**
 * Cuántas unidades de cada línea van en una ronda: `Map(linea_id → n)`.
 *
 * Con `listas: true`, sólo las que el KDS ya marcó. Un paquete cuenta como
 * listo cuando TODOS sus componentes de esa ronda lo están: medio paquete en
 * la barra no es un paquete listo.
 */
export function unidadesDeRonda(comanda, { listas = false } = {}) {
  const paquetes = new Map(); // linea_id → { unidades, todosListos }
  const sueltas = new Map();
  for (const it of Array.isArray(comanda?.items) ? comanda.items : []) {
    const id = String(it?.linea_id ?? it?.id ?? '');
    if (!id) continue;
    // La parte de un paquete que viajó a otra estación (0.3.8, ver
    // `lib/Estaciones.js`): la cuenta y la entrega las lleva la parte ancla.
    if (it?.parte_de_paquete) continue;
    if (it?.unidades_linea != null) {
      const p = paquetes.get(id) ?? {
        unidades: num(it.unidades_linea),
        todosListos: true,
      };
      p.todosListos = p.todosListos && itemListo(it);
      paquetes.set(id, p);
      continue;
    }
    if (listas && !itemListo(it)) continue;
    sueltas.set(id, (sueltas.get(id) ?? 0) + num(it?.cantidad));
  }
  for (const [id, p] of paquetes) {
    if (listas && !p.todosListos) continue;
    sueltas.set(id, (sueltas.get(id) ?? 0) + p.unidades);
  }
  return sueltas;
}

/**
 * Las líneas del carrito que descienden de `idOrigen`, la exacta primero.
 *
 * Las partes se reconocen por cómo las nombra quien las crea: `idDeParte`
 * (OrdenMesa) pone `::desc-` detrás, e `idFacturado` (CuentasParciales) pone
 * `#folio`. Es la misma lectura que ya hace `deshacerCuenta`.
 */
export function familiaDeLinea(lineas = [], idOrigen) {
  const base = String(idOrigen);
  const exacta = [];
  const partes = [];
  for (const l of Array.isArray(lineas) ? lineas : []) {
    const id = String(l?.id);
    if (id === base) exacta.push(l);
    else if (
      id.startsWith(`${base}::desc-`) ||
      id.startsWith(`${base}#`) ||
      // La que mandó un aparato atrasado (`cuidar_cuenta_de_mesa`, 0.3.17).
      id.startsWith(`${base}@`)
    )
      partes.push(l);
  }
  return [...exacta, ...partes];
}

/**
 * Marca como entregadas las unidades de una ronda en las líneas del carrito.
 * Devuelve el carrito nuevo; si nada cambia, el mismo arreglo.
 *
 * Cada línea toma hasta lo que tiene enviado y aún sin entregar. Lo que no
 * encuentra línea —una ronda de una línea que ya se cobró o se movió— se
 * pierde: no hay a quién marcárselo, y marcárselo a otra sería mentir.
 */
export function marcarEntregada(lineas = [], comanda) {
  const lista = Array.isArray(lineas) ? lineas : [];
  const nuevas = new Map(); // línea → entregadas nuevas
  for (const [idOrigen, unidades] of unidadesDeRonda(comanda)) {
    let resto = unidades;
    for (const l of familiaDeLinea(lista, idOrigen)) {
      if (resto <= 0) break;
      const ya = nuevas.has(l) ? nuevas.get(l) : entregadas(l);
      const cabe = Math.max(0, num(l.cantidad_enviada) - ya);
      const toma = Math.min(cabe, resto);
      if (toma > 0) {
        nuevas.set(l, ya + toma);
        resto -= toma;
      }
    }
  }
  if (nuevas.size === 0) return lista;
  return lista.map((l) =>
    nuevas.has(l) ? { ...l, cantidad_entregada: nuevas.get(l) } : l,
  );
}

/**
 * El estado de lo enviado de cada línea: `Map(id → {entregado, listo,
 * enCocina})`. Los tres suman lo enviado.
 *
 * Lo listo se reparte como lo entregado: la línea exacta primero, cada una
 * hasta lo que le queda sin entregar.
 */
export function estadoDeLineas(lineas = [], rondasVivas = []) {
  const lista = Array.isArray(lineas) ? lineas : [];
  const listo = new Map();
  for (const ronda of Array.isArray(rondasVivas) ? rondasVivas : []) {
    for (const [idOrigen, unidades] of unidadesDeRonda(ronda, {
      listas: true,
    })) {
      let resto = unidades;
      for (const l of familiaDeLinea(lista, idOrigen)) {
        if (resto <= 0) break;
        const ya = listo.get(l) ?? 0;
        const cabe = Math.max(0, num(l.cantidad_enviada) - entregadas(l) - ya);
        const toma = Math.min(cabe, resto);
        if (toma > 0) {
          listo.set(l, ya + toma);
          resto -= toma;
        }
      }
    }
  }
  const out = new Map();
  for (const l of lista) {
    const enviado = num(l.cantidad_enviada);
    const entregado = entregadas(l);
    const lis = listo.get(l) ?? 0;
    out.set(String(l.id), {
      entregado,
      listo: lis,
      enCocina: Math.max(0, enviado - entregado - lis),
    });
  }
  return out;
}

/**
 * Reparte lo entregado cuando una línea se parte en dos.
 *
 * La parte que se va —la cortesía, la cuenta que se cobra— se lleva primero
 * lo entregado, porque se cobra o se regala lo que ya está en la mesa (Chris,
 * 29-nov; la misma regla que el 19-nov para lo enviado de la cortesía). Pero
 * nunca más de lo que esa parte tiene enviado: lo entregado no puede rebasar
 * lo enviado, y lo enviado ya lo repartió quien llama, con su propia regla.
 *
 * @returns {{parte: number, resto: number}}
 */
export function repartirEntregadas(entregadasTotales, enviadasDeLaParte) {
  const total = num(entregadasTotales);
  const parte = Math.min(total, num(enviadasDeLaParte));
  return { parte, resto: total - parte };
}

/**
 * Por qué una línea no se puede traspasar todavía (Chris, 30-nov), o `null`
 * si se puede.
 *
 * Lo enviado y sin entregar no se mueve, esté en cocina o ya listo. La ronda
 * es de la mesa donde se pidió: si la línea se va a otra, la ronda o se queda
 * sin su línea o se lleva a otra mesa las de las líneas que se quedan, que es
 * lo que hacía el traspaso hasta la 0.3.6. Lo que no se mandó y lo ya
 * entregado sí se mueve: así el refresco servido no espera a la pizza que
 * sigue en el horno.
 *
 * @param {{listo:number, enCocina:number}} estado  de `estadoDeLineas`
 * @returns {null | 'en_cocina' | 'listo'}
 */
export function bloqueoDeTraspaso(estado) {
  if ((estado?.enCocina || 0) > 0) return 'en_cocina';
  if ((estado?.listo || 0) > 0) return 'listo';
  return null;
}

/** Lo que se le dice al mesero, por línea. */
export const TEXTO_BLOQUEO_TRASPASO = {
  en_cocina: 'sigue en cocina',
  listo: 'está lista: entrégala primero',
};

/**
 * Saca de la cuenta lo que una ronda cancelada o purgada nunca entregó
 * (Chris, 30-nov: «todo movimiento que cancele algo de la cuenta tiene que
 * eliminar las unidades»). Hasta la 0.3.6 cancelar o purgar sólo cambiaba la
 * ronda, y la mesa cobraba lo que la cocina tiró (H2).
 *
 * Por cada línea de la ronda, en su familia (la exacta primero), resta de
 * `cantidad` y de `cantidad_enviada` hasta lo que esa línea tiene enviado y
 * sin entregar: lo entregado se comió y se cobra. La línea que se queda en
 * cero sale de la cuenta. El stock no se toca: el insumo pudo haberse usado.
 *
 * @returns {{lineas: Array, quitadas: Array<{nombre:string, unidades:number}>}}
 *   Si nada cambia, `lineas` es el mismo arreglo y `quitadas` está vacío.
 */
export function quitarRondaDeCuenta(lineas = [], comanda) {
  const lista = Array.isArray(lineas) ? lineas : [];
  const resta = loQueSale(lista, comanda);
  if (resta.size === 0) return { lineas: lista, quitadas: [] };
  const quitadas = [];
  const nuevas = [];
  for (const l of lista) {
    const sale = resta.get(l) ?? 0;
    if (sale === 0) {
      nuevas.push(l);
      continue;
    }
    quitadas.push({ nombre: l.nombre, unidades: sale });
    const cantidad = num(l.cantidad) - sale;
    if (cantidad <= 0) continue;
    nuevas.push({
      ...l,
      cantidad,
      cantidad_enviada: num(l.cantidad_enviada) - sale,
    });
  }
  return { lineas: nuevas, quitadas };
}

/**
 * El carrito en pantalla cuando la ronda se regresa a la comanda (0.3.21): la
 * línea conserva sus unidades, sus notas y sus extras, y esas unidades vuelven
 * a estar sin mandar.
 */
export function regresarAlCarrito(lineas = [], comanda) {
  const lista = Array.isArray(lineas) ? lineas : [];
  const resta = loQueSale(lista, comanda);
  if (resta.size === 0) return lista;
  return lista.map((l) =>
    resta.has(l)
      ? { ...l, cantidad_enviada: num(l.cantidad_enviada) - resta.get(l) }
      : l,
  );
}

/** Cuántas unidades enviadas y sin entregar pone cada línea. */
function loQueSale(lista, comanda) {
  const resta = new Map(); // línea → unidades que salen
  for (const [idOrigen, unidades] of unidadesDeRonda(comanda)) {
    let resto = unidades;
    for (const l of familiaDeLinea(lista, idOrigen)) {
      if (resto <= 0) break;
      const ya = resta.get(l) ?? 0;
      const sinEntregar = Math.max(
        0,
        num(l.cantidad_enviada) - entregadas(l) - ya,
      );
      const toma = Math.min(sinEntregar, resto);
      if (toma > 0) {
        resta.set(l, ya + toma);
        resto -= toma;
      }
    }
  }
  return resta;
}

/**
 * Aplica a las mesas lo que sale de la cuenta por un grupo de rondas
 * canceladas (la purga del KDS). Devuelve sólo las mesas que cambian, ya con
 * su orden y sus totales nuevos, para que quien llama las encole y las ponga
 * en el almacén.
 *
 * `cuentaImpresa` dice si la mesa ya tenía el papel de la cuenta: se le resta
 * igual —la cocina atascada no puede esperar— y quien llama avisa que hay que
 * reimprimirla (Chris, 30-nov).
 *
 * @returns {Array<{mesa:object, quitadas:Array, cuentaImpresa:boolean}>}
 */
export function cancelarRondasEnMesas(mesas = [], rondas = [], fiscal = {}) {
  const porMesa = new Map();
  for (const r of Array.isArray(rondas) ? rondas : []) {
    if (r?.mesa_id == null) continue; // mostrador: no hay cuenta abierta
    const k = String(r.mesa_id);
    porMesa.set(k, [...(porMesa.get(k) ?? []), r]);
  }
  const out = [];
  for (const mesa of Array.isArray(mesas) ? mesas : []) {
    const suyas = porMesa.get(String(mesa?.id));
    const items = mesa?.orden_actual?.items;
    if (!suyas || !Array.isArray(items)) continue;
    let lineas = items;
    const quitadas = [];
    for (const r of suyas) {
      const paso = quitarRondaDeCuenta(lineas, r);
      lineas = paso.lineas;
      quitadas.push(...paso.quitadas);
    }
    if (lineas === items) continue;
    const { subtotal, total } = totalesDeOrden(lineas, fiscal);
    out.push({
      mesa: {
        ...mesa,
        orden_actual: { ...mesa.orden_actual, items: lineas, subtotal, total },
      },
      quitadas,
      cuentaImpresa:
        Boolean(mesa.orden_actual?.folio) || mesa.estado === 'por_cobrar',
    });
  }
  return out;
}
