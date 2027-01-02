import { create } from 'zustand';
import { localDB } from './localDB';
import { supabase } from '../api/supabase';
import { useAuthStore } from '../features/auth/useAuthStore';
import { construirDeltasStock } from '../lib/Inventario';
import { aplicarRecepcion } from '../lib/Costos';
import { nuevoUuid } from '../lib/Uuid';
import { sinCamposDerivados } from '../lib/Payload';
import {
  anotacionesDe,
  claveDeRespaldo,
  TABLAS_SOLO_SE_AÑADEN,
} from '../lib/Respaldo';
import { respaldar, confirmarRespaldo, respaldoPendiente } from '../lib/Hub';
import { ESPERA_NUBE_MS } from '../lib/Rondas';
import { horaBase, horaBaseMs, estadoDeHora, formatoLocal } from '../lib/Reloj';
import { comprobar, hayInternet, suscribirConexion } from '../lib/Conexion';

// ── Respaldo en la caja (3.4 / 3.5) ─────────────────────────────────────────
// Segunda copia de los cobros en el disco de la caja, para que las ventas de un
// teléfono no se vayan con el teléfono. Qué se respalda y con qué clave está en
// `lib/Respaldo.js`; el porqué de que el hub sólo guarde —y nunca suba— está en
// `src-tauri/src/hub/respaldo.rs`.
//
// LA REGLA QUE MANDA SOBRE TODAS: **esto nunca puede tumbar un cobro.** Es la
// segunda copia, jamás la única. Si el hub está apagado, si la LAN parpadea o
// si el respaldo revienta, el cobro sigue su camino y `respaldarPendientes()`
// lo recupera después. Por eso todo lo de aquí abajo va en «fire and forget»
// con el error tragado, exactamente igual que `processQueue`.
const respaldarEnSegundoPlano = (items) => {
  const anotaciones = anotacionesDe(items);
  if (anotaciones.length === 0) return;

  Promise.resolve()
    .then(() => respaldar(anotaciones))
    .then(async (r) => {
      if (!r?.ok) return;
      // Se marca lo respaldado para que la barrida no lo reintente. Si esta
      // escritura falla, lo peor que pasa es un POST de más contra un hub que
      // ya lo tiene y responde «duplicado»: barato.
      await Promise.all(
        items
          .filter((t) => claveDeRespaldo(t) != null && t.id != null)
          .map((t) =>
            localDB.sync_queue
              .update(t.id, { respaldado: true })
              .catch(() => {}),
          ),
      );
    })
    .catch((e) =>
      console.warn(
        '[respaldo] no se pudo dejar la copia en la caja (se reintentará):',
        e?.message,
      ),
    );
};

// ── Clasificación de errores de sincronización ───────────────────────────────
// PERMANENTE = el reintento NUNCA va a arreglarlo (RLS, columna inexistente,
// constraint violada, payload malformado). Reintentarlo 5 veces con backoff
// solo retrasa el diagnóstico y atasca la cola. Va DIRECTO a dead-letter.
//
// Señales de permanencia:
//  - SQLSTATE de Postgres (error.code): 22xxx (datos inválidos, ej. uuid mal
//    formado), 23xxx (constraints: unique/FK/not-null), 42xxx (esquema y
//    permisos: columna/tabla inexistente, 42501 = RLS).
//  - Códigos PostgREST PGRST1xx/2xx (parsing del request, columna no
//    encontrada en el cache de esquema). PGRST3xx (JWT/auth) NO es permanente:
//    el refresh de token o el D1 pueden revivirlo.
//  - HTTP 4xx, EXCEPTO 401 (token vencido → refresh lo arregla), 408 (timeout)
//    y 429 (rate-limit) que son transitorios.
// ── La sesión cortada (H32, 0.3.10) ─────────────────────────────────────────
// Lo que lee quien sale: el cierre del turno, o «Revocar» desde la caja.
export const MENSAJE_FUERA =
  'Se cerró el turno o la caja quitó este teléfono. Entra otra vez con tu PIN.';

// Qué dice la base de la sesión de este aparato. «no-se» sin red o contra una
// base sin la función: la cola sigue como siempre. «sin-sesion» es el cliente
// anónimo, justo después de una expulsión: `sesion_viva` no se le concede a
// anon y contesta 42501. No se pregunta a `supabase.auth.getSession()`: llamado
// desde la cola, que a veces corre dentro de un aviso de Auth, se queda
// esperando el candado de Auth y la cola no vuelve a correr (06-dic, E2E 06).
export async function estadoDeSesion() {
  try {
    const { data, error } = await supabase.rpc('sesion_viva');
    if (error) return String(error.code) === '42501' ? 'sin-sesion' : 'no-se';
    if (data === false) return 'cortada';
    if (data === true) return 'viva';
    return 'no-se';
  } catch {
    return 'no-se';
  }
}

// Lo que queda por subir, leído de Dexie y no del contador del almacén, que
// se actualiza al final de cada pasada.
// Las que subieron desde que se abrió la app. Al volver el internet la cola se
// adelanta a cualquiera que quiera contar lo pendiente (H78).
let subidas = 0;
export const tareasSubidas = () => subidas;

export async function tareasPorSubir() {
  try {
    return await localDB.sync_queue.count();
  } catch {
    return 0;
  }
}

export async function sesionCortada() {
  return (await estadoDeSesion()) === 'cortada';
}

function expulsarPorSesionCortada() {
  try {
    useAuthStore
      .getState()
      ._expulsarSesionMuerta?.('sesión cerrada en la base', MENSAJE_FUERA);
  } catch {
    /* noop */
  }
}

// `patch`: sólo los campos que cambiaron, sobre filas que ya existen. Es lo
// que necesita la configuración (D7, 06-dic): con `upsert` de la fila entera,
// un aparato que guardó sin red pisaba al reconectarse lo que otro cambió
// mientras tanto. Y `update` no sirve: en esta cola hace `upsert`.
export function aplicarPatch(query, data) {
  const { filtro = {}, campos = {} } = data || {};
  const q = query.update(campos);
  if (Array.isArray(filtro.ids)) return q.in('id', filtro.ids);
  if (filtro.id != null) return q.eq('id', filtro.id);
  // Sin filtro no se toca nada: un update sin where cambiaría todas las filas
  // que la RLS deje ver.
  throw new Error('patch sin filtro');
}

// Tablas cuyo `id` lleva CARRIL DE DISPOSITIVO y por tanto no puede colisionar
// entre aparatos (ver `lib/IdVenta.js` y `siguienteIdComanda`). Sólo en éstas un
// 23505 al insertar significa «esta fila ya está» y no «alguien te pisó el id».
// Es la misma lista que respalda el hub, y no es casualidad: son justo las que
// la caja puede haber subido ya al adoptar un dispositivo caído.
export const TABLAS_ID_CON_CARRIL = [
  'ventas',
  'comandas',
  'movimientos',
  // `auditoria` entró el 17-ago, cuando su id dejó de ser `Date.now()` y pasó a
  // usar `SERIE_AUDITORIA`. El orden importa: sin carril de dispositivo, dar por
  // buena una clave duplicada habría tapado dos líneas distintas registradas en
  // el mismo milisegundo por dos aparatos.
  'auditoria',
  // `folios_reservados` entró el 01-dic (H34). Su id es el folio, que ya lleva
  // el prefijo del aparato (`lib/Folio.js`). Con la adopción arreglada, la caja
  // puede subir la reserva de un teléfono antes de que éste reviva; sin esto,
  // el teléfono se encontraría su propia reserva en rojo, como las ventas del
  // 17-ago.
  'folios_reservados',
  // `asistencias` entró el 08-dic (H52). Su id ya llevaba carril
  // (`SERIE_ASISTENCIA`), y desde la 0.3.12 sube con `insert`: la base no deja
  // cambiar una marca, así que un reintento de una que ya subió es éxito.
  'asistencias',
];

/**
 * ¿Este error significa «la fila ya estaba», o sea que el objetivo se cumplió?
 *
 * Se saca a función pura para poder probarla sin montar Dexie ni Supabase: la
 * decisión de tratar un error como éxito es delicada y merece prueba propia.
 *
 * @param {{tabla?:string, metodo?:string}} item  tarea de la cola
 * @param {{code?:string}} error                  error de Supabase
 */
export function esFilaYaExistente(item, error) {
  return (
    item?.metodo === 'insert' &&
    String(error?.code || '') === '23505' &&
    TABLAS_ID_CON_CARRIL.includes(item?.tabla)
  );
}

// ── LA RED CAÍDA NO ES CULPA DE LA TAREA (H37, barrida del 01-dic) ────────
// Un «Failed to fetch» dice que no hay internet, no que la venta esté mal. Hasta
// la 0.3.6 contaba como intento igual que un 500, y cinco seguidos —un minuto
// sin internet— mandaban la venta a la cola muerta como «reintentos_agotados»,
// de donde sólo salía con «Reintentar» a mano. Ahora un fallo de red no gasta
// intentos: la tarea espera, a lo más un minuto entre vueltas, lo que dure el
// corte. A la cola muerta sólo llega lo que el servidor rechaza.
const RE_FALLO_DE_RED =
  /failed to fetch|networkerror|network ?changed|name_not_resolved|fetch|load failed/i;
const esFalloDeRed = (msg) => RE_FALLO_DE_RED.test(String(msg || ''));

// Despertador de la cola. Tras un fallo NADIE volvía a llamar a processQueue:
// con la WAN cortada y el wifi arriba el navegador no dispara 'online', así que
// la caja esperaba a una venta nueva o a que alguien recargara. Vive fuera del
// almacén porque un temporizador no es estado que la UI tenga que ver.
let despertadorCola = null;
const ESPERA_MIN_DESPERTADOR_MS = 250;
const ESPERA_MAX_DESPERTADOR_MS = 60 * 1000;

function apagarDespertador() {
  if (despertadorCola) clearTimeout(despertadorCola);
  despertadorCola = null;
}

// Devuelve a la cola lo que murió SÓLO por falta de red: `reintentos_agotados`
// con un error de red. Lo que rechazó el servidor —permanente, o un 500 que se
// repitió cinco veces— se queda donde está, porque reintentarlo solo no lo
// arregla y alguien tiene que verlo. Conserva `createdAt`, así que sube en el
// orden en que se cobró. Con el arreglo de H37 ya no nace nada así; esto
// recoge lo que dejaron las versiones anteriores en cajas y teléfonos.
async function rescatarMuertasPorRed() {
  const muertas = await localDB.sync_dead
    .filter(
      (d) => d.motivo === 'reintentos_agotados' && esFalloDeRed(d.lastError),
    )
    .toArray();
  if (muertas.length === 0) return 0;
  await localDB.transaction(
    'rw',
    localDB.sync_queue,
    localDB.sync_dead,
    async () => {
      for (const d of muertas) {
        const { id, motivo, lastError, fecha_error, ...resto } = d;
        await localDB.sync_queue.add({
          ...resto,
          // Mismo saneo que «Reintentar» a mano (reencolarDeadLetter).
          data:
            resto.metodo === 'rpc'
              ? resto.data
              : sinCamposDerivados(resto.data),
          estado: 'pending',
          intentos: 0,
          intentosRed: 0,
          nextAttemptAt: null,
          error: null,
        });
        await localDB.sync_dead.delete(id);
      }
    },
  );
  console.info(
    `[cola] ${muertas.length} tarea(s) muertas por falta de red, de vuelta en la cola.`,
  );
  return muertas.length;
}

const esErrorPermanente = (error) => {
  const code = String(error?.code || '');
  if (/^(22|23|42)/.test(code)) return true;
  if (/^PGRST[12]/.test(code)) return true;
  const st = Number(error?.status);
  if (
    Number.isFinite(st) &&
    st >= 400 &&
    st < 500 &&
    st !== 401 &&
    st !== 408 &&
    st !== 429
  ) {
    return true;
  }
  return false;
};

// H52: las tablas con `hora_estado` (migración hora_de_la_base).
export const TABLAS_CON_HORA = new Set([
  'asistencias',
  'turnos',
  'ventas',
  'comandas',
  'movimientos',
  'ordenes_compra',
  'propinas_reparto',
  'auditoria',
]);

// Las que mueven existencia desde administración: al subir se relee el almacén.
// Las ventas no están a propósito: releerlo en cada ronda, en cada teléfono,
// sería mucho tráfico para un número que ahí casi no se mira.
const RPCS_DEL_ALMACEN = new Set(['recibir_orden', 'ajustar_insumo']);

function textoYaRecibida({ numero, por, recibida }) {
  const cuando = recibida
    ? ` el ${formatoLocal(new Date(recibida), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`
    : '';
  return `${numero || 'Esa orden'} ya estaba recibida${por ? `: la recibió ${por}${cuando}` : ''}. No se sumó otra vez.`;
}

/**
 * Adelanta en este aparato lo que la base hará con el stock, para no esperar a
 * la siguiente lectura. Cantidad negativa resta.
 */
async function sumarStockLocal(items) {
  try {
    const { useAppStore } = await import('./useAppStore');
    const mas = new Map(
      items.map((i) => [String(i.productoId), Number(i.cantidad)]),
    );
    const sumar = (p) =>
      mas.has(String(p.id))
        ? { ...p, stock: (Number(p.stock) || 0) + mas.get(String(p.id)) }
        : p;
    useAppStore.setState((prev) => ({
      productos: (prev.productos || []).map(sumar),
    }));
    await localDB.transaction('rw', localDB.productos, async () => {
      for (const i of items) {
        const prod = await localDB.productos.get(i.productoId);
        if (prod) await localDB.productos.put(sumar(prod));
      }
    });
  } catch (e) {
    console.error('Error al mover el stock local:', e);
  }
}

export const useSyncStore = create((set, get) => ({
  // Lo dice `lib/Conexion.js`; se pone al día al final de este archivo.
  isOffline: !hayInternet(),
  isProcessingQueue: false,
  pendingTasks: 0,
  deadTasks: 0, // tareas en dead-letter (para badge/diagnóstico en UI)
  // Tareas que fallaron por falta de red y esperan su siguiente vuelta. En el
  // teléfono no hay barra de estado: sin esto, un corte largo se veía como
  // «Sincronizado» (H37).
  esperandoRed: 0,
  // Lo último que subió la cola: `{ cantidad, en }`. Lo lee AvisoSincronizado
  // para iluminarse en la barra; ver el comentario al final de processQueue.
  ultimaSubida: null,

  /**
   * Sube ya lo que estaba esperando a que volviera la red, sin el minuto que
   * puede tardar el despertador. Termina cuando no queda nada listo por subir,
   * o a los `tope` ms: lo que falte sigue solo.
   */
  subirPendiente: async ({ tope = 30_000 } = {}) => {
    await localDB.sync_queue
      .filter((t) => t.nextAttemptAt && esFalloDeRed(t.error))
      .modify({ nextAttemptAt: null })
      .catch(() => {});
    const fin = horaBaseMs() + tope;
    while (horaBaseMs() < fin) {
      await Promise.race([
        get().processQueue(),
        new Promise((r) => setTimeout(r, Math.max(0, fin - horaBaseMs()))),
      ]);
      const ahora = horaBaseMs();
      const listas = await localDB.sync_queue
        .filter((t) => !(t.nextAttemptAt > ahora))
        .count()
        .catch(() => 0);
      if (!get().isProcessingQueue && listas === 0) return;
      await new Promise((r) => setTimeout(r, 200));
    }
  },

  enqueueAction: async (tabla, metodo, data) => {
    // 1. Clon profundo para evitar mutaciones extrañas en React
    const clon = JSON.parse(JSON.stringify(data));

    // 1a. Fuera los campos DERIVADOS (`_costo`, `_margen`…). Una pantalla puede
    //     decorar una fila para mostrarla; al guardar, esos campos no existen
    //     como columnas y PostgREST rechaza la fila ENTERA (PGRST204). Se limpia
    //     aquí, antes de la copia local y de la cola, porque esta función es la
    //     única puerta a la base: pedirle a cada pantalla que se acuerde de
    //     desnudar su fila es pedir que alguna se olvide, y el síntoma —"se
    //     guardó" en pantalla, nada en la nube— tarda días en notarse.
    const payload = sinCamposDerivados(clon);

    // 1b. ✅ Sprint 3: estampar restaurante_id en TODO insert/upsert/update que no lo traiga.
    //     Una sola fuente → ningún insert futuro se queda sin tenant (RLS WITH CHECK).
    if (metodo === 'insert' || metodo === 'upsert' || metodo === 'update') {
      const tenantId = useAuthStore.getState().restauranteId;
      if (
        tenantId &&
        payload &&
        typeof payload === 'object' &&
        payload.restaurante_id == null
      ) {
        payload.restaurante_id = tenantId;
      }
    }

    // 1c. H52: en lo que cuenta dinero o tiempo, la fila dice si su hora salió
    //     del reloj anclado a la base o del aparato sin verificar (D4). Se
    //     estampa aquí, en el momento del hecho, y no al subir: lo que se hizo
    //     sin red sube tarde y para entonces el reloj ya puede estar anclado.
    if (
      TABLAS_CON_HORA.has(tabla) &&
      (metodo === 'insert' || metodo === 'upsert') &&
      payload &&
      typeof payload === 'object' &&
      !Array.isArray(payload) &&
      payload.hora_estado == null
    ) {
      payload.hora_estado = estadoDeHora();
    }

    const queueItem = {
      tabla,
      metodo,
      data: payload,
      estado: 'pending',
      fecha: horaBase().toISOString(),
      createdAt: horaBaseMs(),
      intentos: 0,
      nextAttemptAt: null,
      error: null,
    };

    // 2. Mutación local inmediata (Optimistic UI)
    try {
      if (!localDB[tabla]) {
        // Tablas que sólo viven en la base (`cajas`, `revocaciones`): no hay
        // copia local que tocar, sólo la tarea de la cola.
      } else if (metodo === 'patch') {
        // Sólo los campos que cambiaron, sobre las filas que ya están.
        const { filtro = {}, campos = {} } = payload || {};
        const ids = filtro.ids ?? (filtro.id != null ? [filtro.id] : []);
        for (const id of ids) await localDB[tabla].update(id, campos);
      } else if (tabla === 'configuracion' && metodo === 'delete') {
        if (payload?.id) await localDB[tabla].delete(payload.id);
        else await localDB[tabla].clear();
      } else if (
        metodo === 'insert' ||
        metodo === 'upsert' ||
        metodo === 'update'
      ) {
        await localDB[tabla].put(payload);
      } else if (metodo === 'delete') {
        if (!payload?.id)
          throw new Error(`Se requiere data.id para eliminar en ${tabla}`);
        await localDB[tabla].delete(payload.id);
      }
    } catch (e) {
      console.error(`Error en mutación local (${tabla}):`, e);
    }

    // 3. Encolar. Si esto falla, el dato local ya quedó (paso 2), pero hay que
    //    saberlo: lanzamos para que el llamador no crea que se encoló si no fue así.
    let idTarea;
    try {
      idTarea = await localDB.sync_queue.add(queueItem);
      set({ pendingTasks: await localDB.sync_queue.count() });
    } catch (e) {
      console.error(
        `Error encolando en sync_queue (${tabla}/${metodo}):`,
        e?.message,
      );
      throw e; // el llamador decide; pero esto NO debería pasar offline (es IndexedDB local)
    }

    // 3b. Segunda copia en la caja, si es de las que se respaldan. Va DESPUÉS
    //     de encolar y en segundo plano: el respaldo no puede retrasar ni un
    //     milisegundo el camino del dinero.
    respaldarEnSegundoPlano([{ ...queueItem, id: idTarea }]);

    // 4. Intentar subir en segundo plano. NUNCA propaga: un fallo de red aquí
    //    no debe tumbar al llamador (el dato ya está guardado + encolado).
    //    Sin await + catch tragado = "fire and forget".
    Promise.resolve()
      .then(() => get().processQueue())
      .catch((e) =>
        console.warn(
          '[enqueueAction] processQueue en segundo plano falló (se reintentará):',
          e?.message,
        ),
      );

    // El id de la tarea, para quien necesite saber si ESTA llegó a la nube.
    // Ver `llegoALaNube`. Devolverlo no cambia nada para los demás llamadores.
    return idTarea;
  },

  /**
   * ¿Llegó esta tarea a Supabase?
   *
   * ── POR QUÉ SE SONDEA Y NO SE ESPERA A `processQueue` ───────────────────
   * `enqueueAction` ya dispara `processQueue` en segundo plano, y esa función
   * lleva un guardia contra ejecuciones en paralelo: un segundo `await
   * processQueue()` desde aquí volvería de INMEDIATO sin haber hecho nada,
   * porque la primera sigue corriendo. Se leería como «no llegó» cuando la
   * subida está en curso.
   *
   * Así que se mira el hecho en vez de la promesa: `processQueue` BORRA la
   * tarea de `sync_queue` cuando sube bien, de modo que «ya no está» es la
   * prueba de que llegó. Se comprueba cada `pasoMs` hasta agotar `esperaMs`.
   *
   * El tope importa: quien llama a esto está decidiendo si sacar un papel para
   * cocina, y cocina no puede esperar. Mejor un papel de más a los dos segundos
   * que un pedido que nadie prepara.
   */
  llegoALaNube: async (
    idTarea,
    { esperaMs = ESPERA_NUBE_MS, pasoMs = 150 } = {},
  ) => {
    if (idTarea == null) return false;
    const limite = horaBaseMs() + esperaMs;
    while (horaBaseMs() < limite) {
      const sigue = await localDB.sync_queue.get(idTarea);
      if (!sigue) return true; // subió y se borró
      if (sigue.estado === 'dead') return false; // permanente: no va a llegar
      await new Promise((r) => setTimeout(r, pasoMs));
    }
    return false;
  },

  // ✅ Sprint 3: encola una llamada RPC atómica (no es un CRUD de tabla).
  enqueueRpc: async (fn, args) => {
    const queueItem = {
      tabla: '__rpc__',
      metodo: 'rpc',
      rpc: fn,
      data: JSON.parse(JSON.stringify(args || {})),
      estado: 'pending',
      fecha: horaBase().toISOString(),
      createdAt: horaBaseMs(),
      intentos: 0,
      nextAttemptAt: null,
      error: null,
    };
    let idTarea;
    try {
      idTarea = await localDB.sync_queue.add(queueItem);
      set({ pendingTasks: await localDB.sync_queue.count() });
    } catch (e) {
      console.error('Error encolando RPC en sync_queue:', e?.message);
      throw e;
    }

    // Sólo las RPC con identidad propia llevan copia; `lib/Respaldo.js` decide.
    respaldarEnSegundoPlano([{ ...queueItem, id: idTarea }]);
    // Mismo patrón que enqueueAction: dispara processQueue en segundo plano sin
    // depender de isOffline (que causaba que la tarea quedara 'pending' para
    // siempre hasta un reload). Un fallo de red aquí no propaga.
    Promise.resolve()
      .then(() => get().processQueue())
      .catch((e) =>
        console.warn(
          '[enqueueRpc] processQueue en segundo plano falló (se reintentará):',
          e?.message,
        ),
      );
  },

  // ✅ Sprint 3: decremento de stock vía RPC atómica (reemplaza el viejo descontarStock).
  // 1) Calcula deltas expandiendo recetas → insumos. 2) Aplica optimista en Dexie + RAM.
  // 3) Encola la RPC 'decrementar_stock' (sube online o al reconectar → no se pierde offline).
  //
  // `origen` (4º argumento) es la IDENTIDAD del descuento y es obligatorio en
  // el camino del cobro: la RPC lo usa como clave de idempotencia. Sin él, un
  // reintento de la cola tras un timeout post-commit descuenta dos veces —y no
  // da error, sólo deja el almacén mal hasta el conteo—.
  //
  // Es texto y no un id de venta porque en MESA quien dispara el descuento es
  // la comanda (`CMD-7`) al mandar a producción, no la venta, que todavía no
  // existe. Se descubrió al cablearlo: la primera versión del ledger tenía la
  // columna en `bigint` y no habría admitido una comanda.
  descontarStockVenta: async (
    itemsVendidos,
    sustituciones = {},
    origen = null,
  ) => {
    const restauranteId = useAuthStore.getState().restauranteId;
    const deltas = construirDeltasStock(itemsVendidos, sustituciones);
    if (deltas.length === 0) return;

    // Optimista: bajar stock en RAM (useAppStore) y en Dexie inmediatamente
    try {
      const { useAppStore } = await import('./useAppStore');
      const mapaDelta = new Map(
        deltas.map((d) => [String(d.productoId), d.cantidad]),
      );

      const productosActuales = useAppStore.getState().productos || [];
      const productosNuevos = productosActuales.map((p) => {
        const d = mapaDelta.get(String(p.id));
        return d != null ? { ...p, stock: (Number(p.stock) || 0) - d } : p;
      });
      useAppStore.setState({ productos: productosNuevos });

      await localDB.transaction('rw', localDB.productos, async () => {
        for (const d of deltas) {
          const prod = await localDB.productos.get(d.productoId);
          if (prod) {
            await localDB.productos.put({
              ...prod,
              stock: (Number(prod.stock) || 0) - d.cantidad,
            });
          }
        }
      });
    } catch (e) {
      console.error('Error en decremento local de stock:', e);
    }

    // Encolar la RPC atómica (delta-based → sin race condition entre terminales)
    await get().enqueueRpc('decrementar_stock', {
      p_items: deltas,
      p_restaurante_id: restauranteId,
      p_origen: origen ? String(origen) : null,
    });
  },

  /**
   * Lo que consumió algo que se regresó o se canceló (0.3.21). El descuento ya
   * se hizo al mandar: sin `destino` regresa al almacén; con él sólo se dice a
   * dónde se fue, y el stock no se mueve.
   */
  moverInsumos: async ({ insumos, origen, destino, referencia, usuario }) => {
    const items = (insumos || []).filter((i) => Number(i.cantidad) > 0);
    if (items.length === 0) return;
    if (!destino) await sumarStockLocal(items);
    await get().enqueueRpc('mover_insumos', {
      p_items: items,
      p_restaurante_id: useAuthStore.getState().restauranteId,
      p_origen: String(origen),
      p_destino: destino || null,
      p_referencia: referencia || null,
      p_usuario: usuario || null,
    });
  },

  /**
   * "Se terminó" en El Comal (C8, 0.3.22), o su "Deshacer" con el mismo
   * `origen`. La base deja el movimiento y el renglón de Auditoría.
   */
  darDeBajaInsumo: async ({
    productoId,
    cantidad,
    origen,
    estacion,
    usuario,
    deshacer = false,
  }) => {
    await sumarStockLocal([
      { productoId, cantidad: deshacer ? cantidad : -cantidad },
    ]);
    await get().enqueueRpc('dar_de_baja_insumo', {
      p_producto: productoId,
      p_cantidad: cantidad,
      p_origen: String(origen),
      p_estacion: estacion || null,
      p_usuario: usuario || null,
      p_deshacer: deshacer,
    });
  },

  /**
   * Da entrada a una orden de compra (H77, H85). El aparato sólo dice cuál y
   * quién: la existencia y el costo promedio los calcula la base, que es la
   * única que sabe lo que vendieron los demás. Aquí se adelanta la misma cuenta
   * para no esperar; `refrescarAlmacen` la corrige al subir.
   */
  recibirOrden: async ({ orden, usuario, franja }) => {
    const { useAppStore } = await import('./useAppStore');
    const completada = { ...orden, estado: 'completada' };
    let tocados = [];
    useAppStore.setState((prev) => {
      const r = aplicarRecepcion(prev.productos, orden.items);
      const ids = new Set(r.aplicadas.map((a) => String(a.producto.id)));
      tocados = r.productos.filter((p) => ids.has(String(p.id)));
      return {
        productos: r.productos,
        ordenesCompra: (prev.ordenesCompra || []).map((o) =>
          String(o.id) === String(orden.id) ? completada : o,
        ),
      };
    });
    try {
      await localDB.productos.bulkPut(tocados);
      await localDB.ordenes_compra.put(completada);
    } catch (e) {
      console.error('Error al adelantar la recepción:', e);
    }
    await get().enqueueRpc('recibir_orden', {
      p_orden: orden.id,
      p_id: nuevoUuid(),
      p_usuario: usuario || null,
      p_fecha: horaBase().toISOString(),
      p_hora_estado: estadoDeHora(),
      p_franja: franja ?? null,
    });
  },

  /**
   * Una merma, un alta o "Se terminó" desde Mermas: manda cuánto y no cuánto
   * queda. `tipo` 'Ajuste' suma; los demás restan. El movimiento y Auditoría
   * los deja la base.
   */
  ajustarInsumo: async ({
    productoId,
    cantidad,
    tipo,
    etiqueta,
    motivo,
    usuario,
    franja,
  }) => {
    await sumarStockLocal([
      { productoId, cantidad: tipo === 'Ajuste' ? cantidad : -cantidad },
    ]);
    await get().enqueueRpc('ajustar_insumo', {
      p_producto: productoId,
      p_cantidad: cantidad,
      p_tipo: tipo,
      p_etiqueta: etiqueta,
      p_motivo: motivo || '',
      p_origen: `AJUSTE-${nuevoUuid()}`,
      p_usuario: usuario || null,
      p_fecha: horaBase().toISOString(),
      p_hora_estado: estadoDeHora(),
      p_franja: franja ?? null,
    });
  },

  // ✅ CRM: acumula visita/gasto/puntos del cliente al cobrar (offline-first).
  // 1) Aplica optimista en RAM + Dexie (los puntos se estiman con la regla
  //    local pesos_por_punto; el servidor es la fuente de verdad y el eco
  //    realtime de 'clientes' corrige cualquier deriva).
  // 2) Encola la RPC 'registrar_visita_cliente' — atómica (FOR UPDATE) e
  //    idempotente vía ledger crm_visitas con PK (restaurante_id, venta_id):
  //    un reintento de la cola tras timeout post-commit NO recuenta.
  registrarVisitaCliente: async (ventaId, clienteId, total) => {
    if (!ventaId || !clienteId) return;
    const restauranteId = useAuthStore.getState().restauranteId;
    const monto = Number(total) || 0;

    try {
      const { useAppStore } = await import('./useAppStore');
      const conf = useAppStore.getState().configuracion || {};
      const ppp = Number(conf.pesos_por_punto) || 0;
      const puntos = ppp > 0 ? Math.floor(Math.max(monto, 0) / ppp) : 0;

      const actual = (useAppStore.getState().clientes || []).find(
        (c) => String(c.id) === String(clienteId),
      );
      if (actual) {
        const actualizado = {
          ...actual,
          visitas: (Number(actual.visitas) || 0) + 1,
          total_gastado: (Number(actual.total_gastado) || 0) + monto,
          puntos_lealtad: (Number(actual.puntos_lealtad) || 0) + puntos,
        };
        useAppStore.getState().upsertCliente(actualizado);
        await localDB.clientes.put(actualizado);
      }
    } catch (e) {
      console.error('Error en acumulación local de cliente:', e);
    }

    await get().enqueueRpc('registrar_visita_cliente', {
      p_venta_id: ventaId,
      p_cliente_id: clienteId,
      p_restaurante_id: restauranteId,
      p_total: monto,
    });
  },

  // ✅ Lealtad: canjea puntos por una recompensa del catálogo del dueño.
  // Optimista en RAM+Dexie; la RPC canjear_puntos es atómica (FOR UPDATE) e
  // idempotente (ledger crm_canjes). Si los puntos locales estaban inflados
  // (offline con datos viejos), el server rechaza con error PERMANENTE →
  // dead-letter sin reintentos, y el eco realtime de clientes corrige el saldo.
  canjearPuntosCliente: async (canjeId, clienteId, puntos, descripcion) => {
    const pts = Number(puntos) || 0;
    if (!canjeId || !clienteId || pts <= 0) return;
    const restauranteId = useAuthStore.getState().restauranteId;

    try {
      const { useAppStore } = await import('./useAppStore');
      const actual = (useAppStore.getState().clientes || []).find(
        (c) => String(c.id) === String(clienteId),
      );
      if (actual) {
        const actualizado = {
          ...actual,
          puntos_lealtad: Math.max(
            0,
            (Number(actual.puntos_lealtad) || 0) - pts,
          ),
        };
        useAppStore.getState().upsertCliente(actualizado);
        await localDB.clientes.put(actualizado);
      }
    } catch (e) {
      console.error('Error en canje local de puntos:', e);
    }

    await get().enqueueRpc('canjear_puntos', {
      p_canje_id: canjeId,
      p_cliente_id: clienteId,
      p_restaurante_id: restauranteId,
      p_puntos: pts,
      p_descripcion: descripcion || null,
    });
  },

  processQueue: async () => {
    const state = get();
    // Solo evitamos correr en paralelo. NO bloqueamos por isOffline: ese flag es
    // para la UI (badge). Si de verdad no hay red, las tareas fallan con
    // 'Failed to fetch' y reintentan con backoff. Si la hay, suben. Bloquear aquí
    // por isOffline causaba un deadlock: la cola quedaba con tareas listas pero
    // nadie las procesaba tras reconectar.
    if (state.isProcessingQueue) return 0;

    const MAX_ATTEMPTS = 5;
    const BASE_BACKOFF_MS = 1000; // 1s
    const MAX_BACKOFF_MS = 60 * 1000; // 60s

    set({ isProcessingQueue: true });
    let processedCount = 0;
    // Hoisteado fuera del try{} para que el bloque finally pueda leer el
    // snapshot y detectar tareas que entraron mientras esta pasada corría.
    let pendingItems = [];
    // Claves cuya copia en la caja ya sobra. Se confirman en bloque al final.
    const confirmadas = [];

    try {
      // Lo que una versión anterior mandó a la cola muerta sólo por falta de
      // red vuelve a la cola antes de leerla, para que suba en esta misma
      // pasada. Va aquí y no sólo al volver la red porque el aviso de 'online'
      // no es de fiar; si sigue sin haber red, la tarea esperará como
      // cualquier otra, ya sin poder morir por eso.
      await rescatarMuertasPorRed();

      pendingItems = await localDB.sync_queue.orderBy('createdAt').toArray();

      // Con la sesión cortada (cierre del turno o «Revocar», H32) la RLS
      // rechaza todo, y la cola lo tomaría por permanente y lo mandaría a la
      // muerta. Se queda como está: lo sube quien entre después en este
      // aparato. Sin sesión (ya expulsado) igual, sin volver a expulsar: lo
      // que quedó detrás de la expulsión no puede morir como anónimo.
      if (pendingItems.length) {
        const estado = await estadoDeSesion();
        if (estado === 'cortada') expulsarPorSesionCortada();
        if (estado === 'cortada' || estado === 'sin-sesion') return 0;
      }

      for (const item of pendingItems) {
        if (item.estado === 'done') continue;

        const now = horaBaseMs();
        if (item.nextAttemptAt && item.nextAttemptAt > now) continue;

        try {
          await localDB.sync_queue.update(item.id, {
            estado: 'processing',
            error: null,
          });

          let res;

          if (item.metodo === 'rpc') {
            // ── Llamada RPC atómica (ej. decrementar_stock) ──
            res = await supabase.rpc(item.rpc, item.data);
            if (res?.error) {
              // El status HTTP vive en la respuesta, no en el error: adjuntarlo
              // para que el clasificador de permanencia pueda usarlo.
              if (res.error.status == null && res.status != null) {
                res.error.status = res.status;
              }
              throw res.error;
            }

            // Negocio: si algún producto quedó en negativo, NOTIFICAR sin rollback
            // (decisión del doc: preferir sobreventa notificada a venta fantasma).
            if (RPCS_DEL_ALMACEN.has(item.rpc)) {
              const { useAppStore } = await import('./useAppStore');
              const ya = (res?.data || []).find((r) => r?.ya_recibida);
              if (ya)
                useAppStore
                  .getState()
                  .showToast?.(textoYaRecibida(ya), 'warning');
              // Lo que se adelantó aquí salió de una lectura que pudo ser vieja.
              useAppStore.getState().programarAlmacen?.();
            }
            const insuficientes = (res?.data || []).filter(
              (r) => r?.insuficiente,
            );
            if (insuficientes.length > 0) {
              try {
                const { useAppStore } = await import('./useAppStore');
                useAppStore
                  .getState()
                  .showToast?.(
                    `Stock insuficiente en ${insuficientes.length} producto(s). Venta registrada; revisa inventario.`,
                    'warning',
                  );
              } catch {
                /* noop */
              }
            }
          } else {
            // ── CRUD normal sobre tabla ──
            const query = supabase.from(item.tabla);
            if (item.tabla === 'configuracion' && item.metodo === 'delete') {
              res = await query.delete().eq('id', item.data.id);
            } else if (item.metodo === 'insert') {
              res = await query.insert(item.data);
            } else if (item.metodo === 'upsert' || item.metodo === 'update') {
              res = await query.upsert(item.data);
            } else if (item.metodo === 'patch') {
              res = await aplicarPatch(query, item.data);
            } else if (item.metodo === 'delete') {
              res = await query.delete().eq('id', item.data.id);
            } else {
              throw new Error(`Método remoto no soportado: ${item.metodo}`);
            }
            if (res?.error) {
              if (res.error.status == null && res.status != null) {
                res.error.status = res.status;
              }
              throw res.error;
            }
          }

          // Éxito → fuera de la cola
          await localDB.sync_queue.delete(item.id);
          processedCount++;
          subidas++;

          // Ya está en Supabase: la caja puede olvidar su copia. Se acumulan
          // para confirmarlas de una sola vez al final — una petición por venta
          // sería una ráfaga contra el hub justo en hora de comida.
          const clave = claveDeRespaldo(item);
          if (clave) confirmadas.push(clave);
        } catch (error) {
          const attempts = (item.intentos || 0) + 1;
          const msg = error?.message || String(error);

          // ── LA FILA YA ESTABA: ESO ES ÉXITO, NO FALLO ───────────────────
          // El caso que lo destapó, en AZUL el 17-ago: la caja adopta el
          // trabajo de un teléfono que daba por muerto —con `upsert`, y bien— y
          // cuando el teléfono revive su propia cola inserta lo mismo y choca.
          // Resultado: tres errores permanentes en rojo en la pantalla del
          // mesero por ventas que **sí llegaron**, y que alguien tiene que
          // descartar a mano.
          //
          // `drenarRespaldo` ya había razonado exactamente esta carrera y la
          // resolvió por su lado poniendo `upsert`. Faltaba el otro lado.
          //
          // Por qué es seguro tratarlo como éxito, y por qué SÓLO en estas
          // tablas: sus ids llevan carril de dispositivo (`lib/IdVenta.js`,
          // `siguienteIdComanda`), así que dos aparatos no pueden acuñar el
          // mismo id para cosas distintas. Un 23505 aquí significa «esta misma
          // fila ya está», nunca «otra fila te robó el número». En una tabla con
          // una restricción única de negocio —un nombre repetido, por ejemplo—
          // esto sí escondería un problema real, y por eso no se aplica a todas.
          if (esFilaYaExistente(item, error)) {
            console.info(
              `[cola] ${item.tabla}/${item.id}: la fila ya estaba (23505). Se da por subida.`,
            );
            await localDB.sync_queue.delete(item.id);
            processedCount++;
            subidas++;
            const clave = claveDeRespaldo(item);
            if (clave) confirmadas.push(clave);
            continue;
          }

          // Sin red: espera sin gastar intentos (ver RE_FALLO_DE_RED). Lleva su
          // propio contador sólo para alargar la espera, hasta un minuto.
          if (esFalloDeRed(msg)) {
            void comprobar();
            const intentosRed = (item.intentosRed || 0) + 1;
            const espera = Math.min(
              BASE_BACKOFF_MS * 2 ** (intentosRed - 1),
              MAX_BACKOFF_MS,
            );
            console.warn(
              `🔄 Tarea ${item.id}: sin red (vuelta ${intentosRed}); reintenta en ${Math.round(espera / 1000)} s.`,
            );
            await localDB.sync_queue.update(item.id, {
              estado: 'error',
              intentosRed,
              error: msg || 'Error de red',
              fecha_error: horaBase().toISOString(),
              nextAttemptAt: horaBaseMs() + espera,
            });
            continue;
          }
          // ⛔ PERMANENTE (RLS, columna/tabla inexistente, constraint, payload
          // inválido): reintentar es inútil. Fast-path a dead-letter en el
          // PRIMER intento — antes daba 5 vueltas de backoff fingiendo ser red.
          // Lo demás (un 500, un 503) sí gasta intentos: el servidor contestó.
          const esPermanente = esErrorPermanente(error);

          // Un 42501 puede ser «no tienes permiso» o «ya no tienes sesión»: la
          // RLS no distingue. Si la sesión murió a media pasada, la tarea
          // vuelve a la cola tal cual, sin gastar intento.
          const estado = esPermanente ? await estadoDeSesion() : 'viva';
          if (estado === 'cortada' || estado === 'sin-sesion') {
            await localDB.sync_queue.update(item.id, {
              estado: 'pending',
              error: null,
            });
            if (estado === 'cortada') expulsarPorSesionCortada();
            break;
          }

          if (esPermanente || attempts >= MAX_ATTEMPTS) {
            const motivo = esPermanente
              ? `permanente (${error?.code || error?.status || '4xx'})`
              : 'reintentos_agotados';
            console.error(
              esPermanente
                ? `⛔ Tarea ${item.id} (${item.tabla}/${item.metodo}): error PERMANENTE → dead-letter directo, sin reintentos:`
                : `❌ Tarea ${item.id} a dead-letter tras ${attempts} intentos:`,
              msg,
            );
            try {
              await localDB.sync_dead.add({
                ...item,
                estado: 'dead',
                intentos: attempts,
                motivo,
                lastError: msg || 'Error de red',
                fecha_error: horaBase().toISOString(),
              });
              await localDB.sync_queue.delete(item.id);
            } catch (e) {
              console.error('Error moviendo item a sync_dead:', e);
              await localDB.sync_queue.update(item.id, {
                estado: 'error',
                intentos: attempts,
                error: msg || 'Error de red',
                fecha_error: horaBase().toISOString(),
              });
            }
          } else {
            console.error(
              `Error sincronizando tarea ${item.id} (intento ${attempts}/${MAX_ATTEMPTS}):`,
              msg,
            );
            const backoff = Math.min(
              BASE_BACKOFF_MS * 2 ** (attempts - 1),
              MAX_BACKOFF_MS,
            );
            const nextAttemptAt = horaBaseMs() + backoff;
            await localDB.sync_queue.update(item.id, {
              estado: 'error',
              intentos: attempts,
              error: msg || 'Error de red',
              fecha_error: horaBase().toISOString(),
              nextAttemptAt,
            });
          }
        }
      }
    } finally {
      // Que la caja olvide lo que ya subió. Va en segundo plano y con el error
      // tragado: si el hub no responde, la copia se queda de más —inofensivo—
      // y la siguiente pasada vuelve a intentarlo. Lo caro sería lo contrario.
      if (confirmadas.length > 0) {
        Promise.resolve()
          .then(() => confirmarRespaldo(confirmadas))
          .catch(() => {});
      }

      const enCola = await localDB.sync_queue.toArray().catch(() => []);
      const dead = await localDB.sync_dead.count().catch(() => 0);
      set({
        isProcessingQueue: false,
        pendingTasks: enCola.length,
        deadTasks: dead,
        esperandoRed: enCola.filter(
          (t) => t.estado === 'error' && esFalloDeRed(t.error),
        ).length,
      });

      // ⏰ Se programa para la tarea que vence primero, entre un cuarto de
      // segundo y un minuto. Si la cola quedó vacía, se apaga. Con red, esto
      // casi nunca hace falta (cada toque ya llama a la cola); sin red, es lo
      // único que la despierta.
      apagarDespertador();
      const vencimientos = enCola
        .filter((t) => t.estado !== 'done')
        .map((t) => t.nextAttemptAt || 0);
      if (vencimientos.length > 0) {
        const espera = Math.min(
          Math.max(
            Math.min(...vencimientos) - horaBaseMs(),
            ESPERA_MIN_DESPERTADOR_MS,
          ),
          ESPERA_MAX_DESPERTADOR_MS,
        );
        despertadorCola = setTimeout(() => {
          despertadorCola = null;
          // Sin sesión no se sube nada: como anónimo, el RLS rechazaría la
          // tarea y la mandaría a la cola muerta como permanente. Al entrar
          // otra vez, la primera acción vuelve a despertar la cola.
          if (!useAuthStore.getState()?.restauranteId) return;
          get().processQueue();
        }, espera);
        // En Node (pruebas) que el temporizador no retenga el proceso.
        despertadorCola?.unref?.();
      }

      // ── LO QUE SUBIÓ, SIN NOTIFICACIÓN (Chris, 25-nov) ──────────────────
      // Se anota aquí porque es donde DE VERDAD ocurre (el evento de red
      // sólo dice que hay enlace). Pero ya no salta como
      // toast: con conexión la cola sube algo en casi cada toque, y en la
      // barrida de la 0.3.3 «1 cambio sincronizado» tapaba la pantalla para
      // todo. Ahora es una frase en la barra de arriba que se ilumina
      // (`AvisoSincronizado`). Los avisos de error siguen siendo toasts: esos
      // sí tienen que interrumpir.
      if (processedCount > 0) {
        set({ ultimaSubida: { cantidad: processedCount, en: horaBaseMs() } });
      }

      // 🔁 Condición de carrera: si entraron tareas MIENTRAS este processQueue
      // corría (p.ej. la venta dispara processQueue, y el decremento de stock se
      // encola un instante después → su llamada a processQueue rebota por el guard
      // isProcessingQueue), esas tareas quedan 'pending' sin que nadie las drene
      // hasta un reload. Aquí revisamos si quedaron tareas LISTAS no vistas en esta
      // pasada y, de ser así, relanzamos.
      try {
        const ahora = horaBaseMs();
        const vistas = new Set(pendingItems.map((t) => t.id));
        const todas = await localDB.sync_queue.toArray();
        const nuevasListas = todas.filter(
          (t) =>
            t.estado !== 'done' &&
            !vistas.has(t.id) && // entró DESPUÉS de que empezó esta pasada
            (!t.nextAttemptAt || t.nextAttemptAt <= ahora),
        );
        if (nuevasListas.length > 0) {
          // Solo relanzamos por tareas NUEVAS (no vistas), así no hay bucle
          // infinito con tareas que fallan y reintentan dentro de la misma pasada.
          Promise.resolve().then(() => get().processQueue());
        }
      } catch {
        /* noop */
      }
    }

    return processedCount;
  },

  /**
   * Barre la cola y respalda lo que se quedó sin copia.
   *
   * Cubre el caso real: se cobró con el hub apagado, o con el teléfono fuera
   * del alcance del wifi. Sin esta barrida, esas ventas —justo las de la peor
   * situación— serían las únicas sin segunda copia.
   *
   * Se llama al recuperar la conectividad y desde la pantalla del hub.
   */
  respaldarPendientes: async () => {
    try {
      const todas = await localDB.sync_queue.toArray();
      const sinCopia = todas.filter(
        (t) => t.respaldado !== true && claveDeRespaldo(t) != null,
      );
      if (sinCopia.length === 0) return 0;
      respaldarEnSegundoPlano(sinCopia);
      return sinCopia.length;
    } catch (e) {
      console.warn('[respaldo] no se pudo barrer la cola:', e?.message);
      return 0;
    }
  },

  /**
   * Adopta las ventas de los dispositivos que ya no dan señales y las sube.
   *
   * ── SÓLO LA CAJA ────────────────────────────────────────────────────────
   * El hub responde a `/respaldo/pendientes` únicamente con el token de la
   * caja: ese endpoint entrega los cobros de todo el local. Un teléfono recibe
   * 401 y esta función devuelve 0 sin ruido, que es lo correcto.
   *
   * ── POR QUÉ `upsert` Y NO `insert` ──────────────────────────────────────
   * Puede darse una carrera real: el teléfono revive con red justo cuando la
   * caja lo daba por muerto, y las dos suben la misma venta. Con `insert` eso
   * es un 23505 que acaba en dead-letter — un error rojo por algo que salió
   * bien. Con `upsert` sobre una clave que ya es única entre dispositivos
   * (`lib/IdVenta.js`), la segunda escritura es inofensiva.
   *
   * Las tres RPC son idempotentes por su cuenta desde que `decrementar_stock`
   * tiene su ledger; si no lo fueran, esto descontaría inventario dos veces.
   *
   * ── DEVUELVE UN RECUENTO, NO UN NÚMERO, Y NO PINTA NADA ─────────────────
   * Antes devolvía `subidas.length` y además sacaba su propio aviso. Con eso,
   * «falló todo» y «no había nada que hacer» daban el mismo cero, así que la
   * pantalla decía **«No había nada que recuperar»** cuando la verdad era que
   * sí había y no se pudo. El único rastro iba a `console.warn`, y la consola
   * no se abre en un build de release: un fallo al recuperar una venta era
   * literalmente invisible. Encontrado en AZUL el 15-ago.
   *
   * Ahora informa de los tres casos y deja el aviso a quien tiene la pantalla
   * delante. Una función de sincronización que además pinta toasts acaba
   * dando dos mensajes distintos para el mismo suceso, que es lo que pasaba.
   *
   * @returns {Promise<{subidas:number, fallidas:number, total:number, errores:string[]}>}
   */
  drenarRespaldo: async () => {
    const vacio = { subidas: 0, fallidas: 0, total: 0, errores: [] };
    let anotaciones;
    try {
      const r = await respaldoPendiente();
      if (!r?.ok) return vacio;
      anotaciones = Array.isArray(r.anotaciones) ? r.anotaciones : [];
    } catch {
      return vacio;
    }
    if (anotaciones.length === 0) return vacio;

    const subidas = [];
    const errores = [];

    for (const a of anotaciones) {
      const t = a?.tarea;
      if (!t) continue;
      try {
        let res;
        if (t.metodo === 'rpc' && t.rpc) {
          res = await supabase.rpc(t.rpc, t.data);
        } else if (t.tabla) {
          // Lo que sólo se añade se sube ignorando el duplicado: `upsert` a
          // secas pide UPDATE, y esas tablas no lo dan (H34, TABLAS_SOLO_SE_AÑADEN).
          res = TABLAS_SOLO_SE_AÑADEN.includes(t.tabla)
            ? await supabase
                .from(t.tabla)
                .upsert(t.data, { onConflict: 'id', ignoreDuplicates: true })
            : await supabase.from(t.tabla).upsert(t.data);
        } else {
          continue;
        }
        if (res?.error) throw res.error;
        subidas.push(a.clave);
      } catch (e) {
        // Una que falle NO detiene a las demás: son ventas independientes y no
        // hay FK entre ellas (comprobado el 10-ago). Se queda sin confirmar, o
        // sea que sigue en el disco de la caja para el siguiente intento —que
        // es exactamente lo que se quiere.
        const detalle = e?.message || String(e);
        errores.push(detalle);
        console.warn(`[respaldo] no se pudo adoptar ${a?.clave}:`, detalle);
      }
    }

    if (subidas.length > 0) {
      await confirmarRespaldo(subidas).catch(() => {});
    }

    return {
      subidas: subidas.length,
      fallidas: errores.length,
      total: anotaciones.length,
      errores,
    };
  },

  // ── Gestión de dead-letter ───────────────────────────────────────────────
  // Ganchos para una futura UI de diagnóstico (y para consola mientras tanto).

  // Devuelve las tareas muertas (más recientes primero) para inspección.
  listarDeadLetter: async () => {
    try {
      const items = await localDB.sync_dead.toArray();
      return items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    } catch {
      return [];
    }
  },

  // Reencola una tarea muerta (p.ej. tras corregir el esquema/policy que la
  // mataba). Resetea intentos y backoff.
  reencolarDeadLetter: async (deadId) => {
    const item = await localDB.sync_dead.get(deadId);
    if (!item) return false;
    const { id, motivo, lastError, fecha_error, ...resto } = item;
    await localDB.sync_queue.add({
      ...resto,
      // Se sanea otra vez al reencolar: la tarea se guardó ANTES de que
      // existiera este filtro, así que su payload todavía puede traer los
      // campos derivados que la mataron. Sin esto, "Reintentar" fallaría igual
      // y el usuario concluiría, con razón, que el botón no sirve.
      data:
        resto.metodo === 'rpc'
          ? resto.data // los argumentos de una función SÍ pueden llamarse `_algo`
          : sinCamposDerivados(resto.data),
      estado: 'pending',
      intentos: 0,
      nextAttemptAt: null,
      error: null,
    });
    await localDB.sync_dead.delete(deadId);
    set({
      pendingTasks: await localDB.sync_queue.count(),
      deadTasks: await localDB.sync_dead.count().catch(() => 0),
    });
    Promise.resolve().then(() => get().processQueue());
    return true;
  },

  // Apaga el despertador de la cola. Para pruebas y para cerrar sesión: que no
  // quede una vuelta programada contra un almacén que ya no es de nadie.
  detenerReintentos: () => apagarDespertador(),

  // Descarta definitivamente: una tarea (con id) o toda la dead-letter (sin id).
  descartarDeadLetter: async (deadId = null) => {
    if (deadId != null) await localDB.sync_dead.delete(deadId);
    else await localDB.sync_dead.clear();
    set({ deadTasks: await localDB.sync_dead.count().catch(() => 0) });
  },
}));

suscribirConexion((c) =>
  useSyncStore.setState({ isOffline: c.estado === 'sin_internet' }),
);
