/**
 * Estaciones.js — una ronda por estación, y quién purga cuál (0.3.8;
 * decisión A del 03-dic, camino 1 del diseño 04-dic §7 y §11.6).
 *
 * ── LO DECIDIDO ─────────────────────────────────────────────────────────────
 * En la cocina purga sólo el Chef; en la barra, el Barista, el gerente y el
 * dueño. Una ronda llevaba todos sus artículos, de cocina y de barra, con un
 * solo `estado`: purgar la de la barra tiraba también lo de la cocina. Ahora
 * la ronda se parte al mandarla, una fila de `comandas` por estación. La
 * purga, «Listo» y «Entregar» siguen siendo por ronda, pero cada ronda es de
 * una sola estación. Las partes comparten el folio: para quien la lee, sigue
 * siendo la misma ronda.
 *
 * ── EL PAQUETE PARTIDO ──────────────────────────────────────────────────────
 * El Desayuno Mexicano de AZUL lleva el jugo a la barra y los chilaquiles a
 * la cocina. Su precio es del paquete y no se cobra medio, así que la cuenta
 * y la entrega siguen a UNA parte, el ancla: la de la cocina (la estación por
 * omisión) si la hay, y si no la del primer componente. En las otras partes
 * el componente va sin `unidades_linea`, y `lib/Entregas.js` no lo cuenta.
 * Purgar sólo el jugo no cambia la cuenta; purgar los chilaquiles saca el
 * paquete. Decidido por Chris el 04-dic por la noche: el paquete se cobra
 * completo aunque se pida sólo una parte.
 *
 * Puro: sin React, sin stores, sin red.
 */

export const ESTACION_POR_OMISION = 'Cocina';

export const estacionDe = (item) => item?.destino || ESTACION_POR_OMISION;

/** Las estaciones de una ronda, en el orden en que aparecen. */
export function estacionesDeRonda(comanda) {
  const vistas = [];
  for (const it of comanda?.items || []) {
    const e = estacionDe(it);
    if (!vistas.includes(e)) vistas.push(e);
  }
  return vistas;
}

/**
 * Parte una ronda en una por estación. La primera conserva el id; las demás
 * piden uno nuevo a `nuevoId`. Si sólo hay una estación, devuelve la misma
 * ronda, sin tocarla.
 *
 * @param {object}   comanda
 * @param {Function} nuevoId  () => id de comanda (`siguienteIdComanda`)
 * @returns {object[]}
 */
export function partirPorEstacion(comanda, nuevoId) {
  const estaciones = estacionesDeRonda(comanda);
  if (estaciones.length <= 1) return [comanda];

  // El ancla de cada paquete: la parte que lleva su cuenta y su entrega.
  const ancla = new Map(); // linea_id → estación
  for (const it of comanda.items) {
    if (it?.unidades_linea == null) continue;
    const id = String(it.linea_id ?? it.id);
    const e = estacionDe(it);
    if (!ancla.has(id) || e === ESTACION_POR_OMISION) ancla.set(id, e);
  }

  return estaciones.map((estacion, i) => ({
    ...comanda,
    id: i === 0 ? comanda.id : nuevoId(),
    items: comanda.items
      .filter((it) => estacionDe(it) === estacion)
      .map((it) => {
        if (it?.unidades_linea == null) return it;
        if (ancla.get(String(it.linea_id ?? it.id)) === estacion) return it;
        // No es el ancla: viaja para que la estación lo prepare, pero no
        // cuenta ni para la cuenta ni para la entrega del paquete.
        const { unidades_linea, ...resto } = it;
        return { ...resto, parte_de_paquete: true };
      }),
  }));
}

/**
 * Las estaciones que purga un rol. `purga_estaciones` manda (0.3.8); un rol
 * que todavía no la tiene y trae `purga_kds: true` purga todas, como en la
 * 0.3.7, para no dejar a nadie sin poder purgar mientras se aplica la
 * migración.
 *
 * @returns {string[]|'todas'}
 */
export function estacionesQuePurga(cap) {
  if (Array.isArray(cap?.purga_estaciones)) return cap.purga_estaciones;
  return cap?.purga_kds === true ? 'todas' : [];
}

/** ¿Puede este rol purgar todas estas rondas? */
export function puedePurgar(cap, rondas = []) {
  const suyas = estacionesQuePurga(cap);
  if (suyas === 'todas') return true;
  if (suyas.length === 0) return false;
  return (rondas || []).every((r) =>
    estacionesDeRonda(r).every((e) => suyas.includes(e)),
  );
}
