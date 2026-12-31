/**
 * Rondas.js — cuánto lleva una ronda en su estación, y qué pasa cuando se
 * regresa o se cancela algo de ella (0.3.21; diseño 28-dic §2 a §6).
 *
 * Una ronda es de una sola estación desde la 0.3.8 (`lib/Estaciones.js`). Lo
 * cancelado no se borra: el artículo baja su `cantidad` y lo guarda en
 * `canceladas`, para que la cocina lo vea tachado y no lo siga preparando.
 *
 * Puro: sin React, sin almacenes, sin red.
 */
import { estacionesDeRonda } from './Estaciones';
import { horaBase, horaBaseMs } from './Reloj';

/** El minuto en que se regresa sin PIN (Chris, 23-oct). */
export const GRACIA_SEG = 60;

/**
 * Lo que la app espera a la nube antes de sacar el papel. Lo usa
 * `llegoALaNube`, y aquí dice desde cuándo la cocina tuvo ese papel.
 */
export const ESPERA_NUBE_MS = 2000;

/** Los ids son los textos que quedan en `movimientos` y que lee Mermas. */
export const DESTINOS_DE_LO_CANCELADO = [
  { id: 'Merma', texto: 'Se tira' },
  { id: 'Consumo del personal', texto: 'Consumo del personal' },
];

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const tresDecimales = (n) => Math.round(n * 1000) / 1000;
const lineaDe = (it) => String(it?.linea_id ?? it?.id ?? it?.nombre ?? '');

export const itemEstaListo = (it) =>
  it?.estado === 'listo' || it?.completado === true;

/** Lo que todavía hay que preparar o entregar: sin lo cancelado por completo. */
export const itemsVivos = (comanda) =>
  (comanda?.items || []).filter((it) => num(it?.cantidad ?? 1) > 0);

export const rondaLista = (comanda) => {
  const vivos = itemsVivos(comanda);
  return vivos.length > 0 && vivos.every(itemEstaListo);
};

export const canceladasDe = (it) =>
  Array.isArray(it?.canceladas) ? it.canceladas : [];

/** Unidades canceladas que la estación tiene que saber que ya no van. */
export const unidadesCanceladas = (it) =>
  tresDecimales(canceladasDe(it).reduce((a, c) => a + num(c?.unidades), 0));

/** «2x Tacos, 1x Agua»: lo cancelado de una ronda, para leerlo de un vistazo. */
export const textoDeCanceladas = (comanda) =>
  (comanda?.items || [])
    .filter((it) => unidadesCanceladas(it) > 0)
    .map((it) => `${unidadesCanceladas(it)}x ${it.nombre}`)
    .join(', ');

const TERMINADAS = ['entregada', 'completada', 'cancelada'];
export const rondaTerminada = (c) => TERMINADAS.includes(c?.estado);

/** ¿Esta mesa tiene rondas sin entregar? Para el aviso antes de cobrar. */
export const hayRondasSinEntregar = (comandas, mesaId) =>
  (comandas || []).some(
    (c) => String(c.mesa_id) === String(mesaId) && !rondaTerminada(c),
  );

/**
 * Un aviso de cancelación que nadie contestó en medio día ya no le sirve a
 * nadie. Sin tope, un local sin pantallas los juntaría para siempre.
 */
export const AVISO_CANCELACION_MS = 12 * 3_600_000;

export const hayAvisoDeCancelacion = (c, ahora = horaBaseMs()) =>
  !!(c?.cancelacion_por_ver || c?.cancelacion_por_confirmar) &&
  ahora - (ms(c?.fecha_hora) ?? 0) < AVISO_CANCELACION_MS;

/**
 * ¿La ronda se queda en memoria? Las vivas, y las terminadas que todavía
 * tienen algo que decir: la cocina no ha visto lo cancelado, o el mesero no ha
 * ido a confirmarlo.
 */
export const sigueEnPantalla = (c, ahora = horaBaseMs()) =>
  !rondaTerminada(c) || hayAvisoDeCancelacion(c, ahora);

/** Lo mismo, como filtro de la consulta a la base. */
export const filtroDeRondas = (ahora = horaBaseMs()) =>
  `estado.not.in.(${TERMINADAS.join(',')}),` +
  `and(or(cancelacion_por_ver.is.true,cancelacion_por_confirmar.is.true),` +
  `fecha_hora.gte.${new Date(ahora - AVISO_CANCELACION_MS).toISOString()})`;

// ── CUÁNDO LLEGÓ A LA ESTACIÓN ──────────────────────────────────────────────

const ms = (v) => {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) ? t : null;
};

/**
 * ¿Esta ronda salió en papel? Se deduce y no se guarda: apuntarlo sería otra
 * escritura de la ronda completa, justo mientras la cocina la está marcando.
 */
export function salioEnPapel(comanda, modo, ahora = horaBaseMs()) {
  const m = String(modo || 'siempre').toLowerCase();
  if (m === 'nunca') return false;
  if (m !== 'sin_nube') return true;
  const mandada = ms(comanda?.fecha_hora);
  if (mandada === null) return false;
  return (ms(comanda?.recibido_en) ?? ahora) - mandada > ESPERA_NUBE_MS;
}

/**
 * Desde cuándo la tiene la estación, en ms; `null` si nadie la tiene todavía.
 *
 * Con pantalla, cuando la base la recibió. En papel, cuando salió el papel. El
 * papel de una ronda que tardó en subir ya estaba en la cocina, así que cuenta
 * lo que pasó primero.
 */
export function llegoAEstacion(comanda, modo, ahora = horaBaseMs()) {
  const m = String(modo || 'siempre').toLowerCase();
  const mandada = ms(comanda?.fecha_hora);
  const recibida = ms(comanda?.recibido_en);
  if (m === 'nunca') return recibida;
  if (mandada === null) return recibida;
  if (m !== 'sin_nube') return mandada;
  const papel = mandada + ESPERA_NUBE_MS;
  if (recibida !== null) return Math.min(recibida, papel);
  return ahora >= papel ? papel : null;
}

/**
 * Segundos que quedan para regresar la ronda sin PIN. 0 si ya no se puede.
 *
 * Se acaba antes si la estación marcó algo. En Mostrador no hay: ahí la ronda
 * nace al cobrar, y regresarla sería devolver dinero.
 */
export function segundosDeGracia(comanda, modo, ahora = horaBaseMs()) {
  if (!comanda || comanda.mesa_id == null || comanda.estado !== 'preparando')
    return 0;
  const vivos = itemsVivos(comanda);
  if (vivos.length === 0 || vivos.some(itemEstaListo)) return 0;
  const desde = llegoAEstacion(comanda, modo, ahora);
  if (desde === null) return GRACIA_SEG;
  const quedan = Math.ceil((desde + GRACIA_SEG * 1000 - ahora) / 1000);
  return Math.max(0, Math.min(GRACIA_SEG, quedan));
}

/** Los minutos en que «listo» pide confirmar en esta estación (G6). */
export function minutosDeSeguro(configuracion, estacion) {
  const m = Number(configuracion?.confirmar_listo_min?.[estacion]);
  return Number.isFinite(m) && m > 0 ? m : 0;
}

/**
 * Minutos completos que lleva, si «listo» tiene que preguntar; `null` si no.
 */
export function preguntarSiEstaLista(
  comanda,
  configuracion,
  estacion,
  ahora = horaBaseMs(),
) {
  const minutos = minutosDeSeguro(configuracion, estacion);
  if (!minutos) return null;
  const desde =
    llegoAEstacion(comanda, configuracion?.imprimir_comandas, ahora) ?? ahora;
  const lleva = Math.max(0, ahora - desde);
  return lleva < minutos * 60_000 ? Math.floor(lleva / 60_000) : null;
}

// ── QUITAR ALGO DE UNA RONDA ────────────────────────────────────────────────

/**
 * Lo que se puede quitar de una ronda, un renglón por línea de la cuenta. Un
 * paquete es un solo renglón: su precio es del paquete y no se cancela medio.
 *
 * @param {object} comanda
 * @param {Array}  hermanas  las demás rondas vivas de la misma mesa: la parte
 *   ancla de un paquete puede ir en la otra estación.
 */
export function renglonesDeRonda(comanda, hermanas = []) {
  const vistos = new Map();
  for (const it of itemsVivos(comanda)) {
    const linea = lineaDe(it);
    if (vistos.has(linea)) continue;
    const esPaquete = it.unidades_linea != null || it.parte_de_paquete;
    const unidades = esPaquete
      ? unidadesDePaquete([comanda, ...parientes(comanda, hermanas)], linea)
      : num(it.cantidad ?? 1);
    // La parte ancla ya se entregó: el paquete está en la mesa y se cobra.
    if (unidades <= 0) continue;
    vistos.set(linea, {
      linea,
      nombre: esPaquete ? it.paquete || it.nombre : it.nombre,
      unidades,
      esPaquete: !!esPaquete,
    });
  }
  return [...vistos.values()];
}

/** Las otras partes de la misma ronda: comparten folio y mesa. */
function parientes(comanda, rondas = []) {
  if (!comanda?.folio) return [];
  return (rondas || []).filter(
    (r) =>
      String(r?.id) !== String(comanda.id) &&
      r?.folio === comanda.folio &&
      String(r?.mesa_id ?? '') === String(comanda.mesa_id ?? '') &&
      r?.estado === 'preparando',
  );
}

function unidadesDePaquete(rondas, linea) {
  for (const r of rondas)
    for (const it of r?.items || [])
      if (lineaDe(it) === linea && it.unidades_linea != null)
        return num(it.unidades_linea);
  return 0;
}

/**
 * Quita unidades de una ronda. Si toca un paquete, también de su otra parte.
 *
 * @param {object} comanda
 * @param {Array}  hermanas  rondas vivas de la mesa
 * @param {object} pedido    `{ [linea]: unidades }`; `null` es todo
 * @param {object} datos     `{ motivo, destino, quien }`
 * @returns {{
 *   rondas: object[],        las que cambian, ya cambiadas
 *   salen: object,           pseudo ronda para `quitarRondaDeCuenta`
 *   insumos: Array,          lo que se había descontado por lo que se quita
 *   nombres: Array<{nombre:string, unidades:number}>,
 *   sinInsumos: boolean      la mandó un aparato anterior a la 0.3.21
 * }}
 */
export function quitarDeRonda(comanda, hermanas, pedido, datos = {}) {
  const renglones = renglonesDeRonda(comanda, hermanas);
  const quitar = new Map();
  for (const r of renglones) {
    const n = pedido ? Math.min(num(pedido[r.linea]), r.unidades) : r.unidades;
    if (n > 0) quitar.set(r.linea, { ...r, n });
  }

  const insumos = new Map();
  let sinInsumos = false;
  const hora = horaBase().toISOString();
  const rondas = [];
  for (const ronda of [comanda, ...parientes(comanda, hermanas)]) {
    let cambio = false;
    const items = (ronda.items || []).map((it) => {
      // «Todo» incluye la parte suelta de un paquete que ya se entregó: no sale
      // de la cuenta, pero tampoco se queda atorada en la estación.
      const q =
        quitar.get(lineaDe(it)) ??
        (!pedido && ronda === comanda ? { n: 1, unidades: 1 } : null);
      const cantidad = num(it.cantidad ?? 1);
      if (!q || cantidad <= 0) return it;
      // En las otras partes sólo se toca lo que es del paquete.
      if (ronda !== comanda && !q.esPaquete) return it;
      cambio = true;
      const fuera = tresDecimales((cantidad * q.n) / q.unidades);
      if (!Array.isArray(it.insumos)) sinInsumos = true;
      for (const ins of it.insumos || []) {
        const k = String(ins.productoId);
        const previo = insumos.get(k)?.cantidad ?? 0;
        insumos.set(k, {
          productoId: ins.productoId,
          cantidad: previo + num(ins.cantidad) * fuera,
        });
      }
      return {
        ...it,
        cantidad: tresDecimales(cantidad - fuera),
        ...(it.unidades_linea != null
          ? { unidades_linea: num(it.unidades_linea) - q.n }
          : {}),
        canceladas: [
          ...canceladasDe(it),
          {
            unidades: fuera,
            motivo: datos.motivo || '',
            destino: datos.destino || null,
            quien: datos.quien || null,
            hora,
          },
        ],
      };
    });
    if (!cambio) continue;
    const queda = items.some((it) => num(it?.cantidad ?? 1) > 0);
    rondas.push({
      ...ronda,
      items,
      ...(queda
        ? {}
        : { estado: 'cancelada', motivo_cancelacion: datos.motivo || '' }),
    });
  }

  const lista = [...quitar.values()];
  return {
    rondas,
    salen: { items: lista.map((q) => ({ linea_id: q.linea, cantidad: q.n })) },
    insumos: [...insumos.values()].map((i) => ({
      ...i,
      cantidad: tresDecimales(i.cantidad),
    })),
    nombres: lista.map((q) => ({ nombre: q.nombre, unidades: q.n })),
    sinInsumos,
  };
}

/**
 * ¿Regresar esta ronda arrastra la otra parte de un paquete, y esa parte ya no
 * se puede regresar? Entonces no se regresa ninguna: medio paquete no existe.
 */
export function sePuedeRegresar(comanda, hermanas, modo, ahora = horaBaseMs()) {
  if (segundosDeGracia(comanda, modo, ahora) <= 0) return false;
  const paquetes = new Set(
    itemsVivos(comanda)
      .filter((it) => it.unidades_linea != null || it.parte_de_paquete)
      .map(lineaDe),
  );
  if (paquetes.size === 0) return true;
  if (
    renglonesDeRonda(comanda, hermanas).filter((r) => r.esPaquete).length <
    paquetes.size
  )
    return false;
  return parientes(comanda, hermanas)
    .filter((r) => itemsVivos(r).some((it) => paquetes.has(lineaDe(it))))
    .every((r) => segundosDeGracia(r, modo, ahora) > 0);
}

/** «Mesa 4», sin repetir «Mesa» si el nombre ya la trae. */
export const nombreDeMesa = (comanda) =>
  !comanda?.mesa
    ? 'Mostrador'
    : /^(mesa|mostrador)\b/i.test(comanda.mesa)
      ? comanda.mesa
      : `Mesa ${comanda.mesa}`;

// ── EL AVISO A QUIEN LA MANDÓ (G7) ──────────────────────────────────────────

/**
 * Las rondas de mesa ya listas que mandó esta persona. Se compara por clave y
 * no por nombre: dos personas pueden llamarse igual. Las de Mostrador no
 * entran: las entrega la estación.
 */
export const listasDe = (comandas, clave) =>
  !clave
    ? []
    : (comandas || []).filter(
        (c) =>
          c.mandada_por === clave &&
          c.mesa_id != null &&
          !rondaTerminada(c) &&
          rondaLista(c),
      );

/** «Mesa 4 · Barra: listo», o las que sean en una sola línea. */
export const avisoDeListas = (rondas) => {
  const donde = rondas.map(
    (c) => `${nombreDeMesa(c)} · ${estacionesDeRonda(c).join(' y ')}`,
  );
  return donde.length === 1
    ? `${donde[0]}: listo`
    : `${donde.length} listas: ${donde.join(', ')}`;
};
