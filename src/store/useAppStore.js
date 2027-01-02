import { create } from 'zustand';
import { supabase } from '../api/supabase';
import { useAuthStore } from '../features/auth/useAuthStore';
import { localDB } from './localDB';
import { useSyncStore } from './useSyncStore';
import { siguienteIdUnico, SERIE_AUDITORIA } from '../lib/IdVenta';
import { camposQueCambiaron, conCambiosEnCola } from '../lib/Payload';
import { nuevoUuid } from '../lib/Uuid';
import { mesasAbiertas } from '../lib/Franjas';
import { mesasDelSalon } from '../lib/Mostrador';
import { asignacionesParaTurnoNuevo } from '../lib/ZonasDelTurno';
import { separarVentas, ponerVentas } from '../lib/Cuenta';
import { COLUMNAS_STAFF, COLUMNAS_USUARIOS, sinPin } from '../lib/Columnas';
import {
  agregarAviso,
  quitarAviso,
  tiempoDeAviso,
  tipoDeAviso,
  seMuestraAviso,
  leerConfirmaciones,
} from '../lib/Avisos';
import { horaBase, horaBaseMs } from '../lib/Reloj';
import { hayInternet, comprobar } from '../lib/Conexion';
import { filtroDeRondas, sigueEnPantalla } from '../lib/Rondas';
import {
  combinar,
  cuantasDistintas,
  idsEnCola,
  idsQueCambiaron,
  unoALaVez,
} from '../lib/Relectura';
import { ventasDelTurno } from '../api/ventasDelTurno';
// ── HELPER UTC ────────────────────────────────────────────────────────────────
// Supabase a veces omite 'Z' en timestamps → browser los interpreta como local.
// Esta función fuerza interpretación UTC en cualquier formato.
export function parseUTC(str) {
  if (!str) return null;
  if (/Z|[+-]\d{2}:\d{2}$/.test(str)) return new Date(str);
  return new Date(str + 'Z');
}

// Tema claro/oscuro de arranque: preferencia guardada > preferencia del sistema.
function temaInicial() {
  try {
    const guardado = localStorage.getItem('theme');
    if (guardado === 'dark' || guardado === 'light') return guardado;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  } catch {
    return 'light';
  }
}

// Los relojes de los avisos viven fuera del estado: no se pintan y no tienen
// por qué disparar un render al cambiar.
const relojesAvisos = new Map();
let contadorAvisos = 0;
function soltarReloj(id) {
  clearTimeout(relojesAvisos.get(id));
  relojesAvisos.delete(id);
}

// ── EL CATÁLOGO QUE CAMBIÓ EN OTRO APARATO (H57) ─────────────────────────────
// Una subida de precios avisa una vez por receta: noventa avisos seguidos. Se
// espera a que se junten y se lee el catálogo una sola vez.
const ESPERA_CATALOGO_MS = 500;
// Con cambios propios en la cola, leer la base regresaría a la vista lo que
// este aparato acaba de corregir. Se vuelve a intentar cuando ya subieron.
const REINTENTO_CATALOGO_MS = 3_000;
let relojCatalogo = null;
let relojAlmacen = null;

// ── LO QUE SE RELEE EN SERVICIO (0.3.20) ────────────────────────────────────
// El canal no repite lo que pasó mientras estuvo caído. Estas cuatro tablas se
// leen al volver el internet y cada minuto; las demás, sólo al volver.
// `huella` es lo que tiene que coincidir para dar por bueno al canal.
const DEL_SERVICIO = {
  comandas: {
    clave: 'comandas_activas',
    huella: (c) => c.estado,
    leer: (q) =>
      q.or(filtroDeRondas()).order('fecha_hora', { ascending: true }),
  },
  mesas: { clave: 'mesas', huella: (m) => m.estado },
  recados: {
    clave: 'recados',
    huella: (r) => Boolean(r.atendido_en),
    leer: (q) =>
      q
        .gte('created_at', new Date(horaBaseMs() - 864e5).toISOString())
        .order('created_at', { ascending: true }),
  },
  turnos: {
    clave: 'turnos',
    huella: (f) => f.estado,
    opciones: { parcial: true, alFrente: true },
    leer: (q) => q.order('fecha_apertura', { ascending: false }).limit(5),
  },
};
// Las que se muestran de lo más nuevo a lo más viejo: lo que aún no sube es lo
// más nuevo y va delante.
const DE_LO_NUEVO_A_LO_VIEJO = new Set([
  'movimientos',
  'turnos',
  'auditoria',
  'asistencias',
  'gastos',
]);
const TOPE_RELECTURA_MS = 15_000;

const leerCola = () => localDB.sync_queue.toArray().catch(() => []);

/** La copia del aparato queda igual que la pantalla, sin lo que ya se fue. */
async function guardarServicio(tabla, filas) {
  if (tabla !== 'turnos') {
    const quedan = new Set(filas.map((f) => String(f.id)));
    const sobran = (await localDB[tabla].toArray())
      .filter((f) => !quedan.has(String(f.id)))
      .map((f) => f.id);
    if (sobran.length) await localDB[tabla].bulkDelete(sobran);
  }
  await localDB[tabla].bulkPut(filas);
}

let contadorCanales = 0;

export const useAppStore = create((set, get) => ({
  // ─── 1. ESTADO GLOBAL (RAM) ──────────────────────────────────────────────
  isLoading: false,
  // Las marcas ya llegaron frescas de la base. Hasta entonces la pared (H54)
  // no decide: con la lista vacía mandaría a todos al reloj en cada arranque,
  // y con la de Dexie, que es la de la última carga, rebotaba a quien marcó en
  // otro aparato después (lo vio el flujo E2E 07: el cajero marca en su
  // teléfono y la caja, al recargar, no lo tenía). Sin red no se cierra el
  // paso: lo operativo sigue offline y la pared vuelve con la siguiente carga.
  asistenciasCargadas: false,
  // ¿La base ya contestó quién trabaja aquí? Una lista vacía puede ser un local
  // que empieza o una carga que no llegó: la caja las distingue con esto antes
  // de mandarle los PIN al hub (H93).
  staffCargado: false,
  avisos: [],
  // (Proyecto D · tanda 3) MISMO criterio que el boot de App.jsx: sin
  // preferencia guardada manda el sistema operativo. Si aquí asumiéramos
  // 'light', en un equipo en modo oscuro el DOM arrancaría con .dark y el
  // store diría 'light' → iconos al revés y primer toggle sin efecto.
  temaGlobal: temaInicial(),
  temaColor: localStorage.getItem('tema_color') || 'terracota',

  configuracion: null,
  productos: [],
  recetas: [],
  mesas: [],
  ventas: [], // las que cuentan; ver `separarVentas` en lib/Cuenta
  ventas_anuladas: [], // cobros repetidos que no fueron dinero (0.3.17)
  proveedores: [],
  // Empaques de compra por pareja proveedor-producto («1 arpilla = 30 kg»).
  proveedorProducto: [],
  usuarios: [],
  movimientos: [],
  turnos: [],
  ordenesCompra: [],
  facturas: [],
  modificadores: [],
  staff: [],
  nominas: [],
  gastos: [],
  categorias_gasto: [],
  gastos_recurrentes: [],
  roles_permisos: [],
  clientes: [],
  auditoria: [],
  asistencias: [],
  // Los recados entre meseros (0.3.8). Ver `lib/Recados.js`.
  recados: [],
  comandas_activas: [],
  _kdsChannel: null, // ref del canal realtime (para no duplicar suscripción)
  _canalYaUnido: false, // el primero que se une no relee: lo hizo la carga inicial
  _kdsIniciando: false, // guard síncrono: evita doble montaje mientras resuelve el token
  _authSub: null, // ref del listener de refresh de token (realtime setAuth)
  _fetchEnCurso: false, // guard: evita fetchInitialData concurrentes (estampida de 19 queries)
  _ultimoFetchOk: 0, // ts del último refresh exitoso (TTL anti-refetch por foco/redirect)

  // ─── 2. CARGA INICIAL (ONLINE / OFFLINE HYBRID) ────────────────────────
  fetchInitialData: async () => {
    // ── GUARD DE ESTAMPIDA ────────────────────────────────────────────────────
    // supabase-js dispara SIGNED_IN al recuperar el foco de la pestaña
    // (multi-tab) y el flujo de auth re-llama fetchInitialData. Sin guard, las
    // 19 queries se re-disparan en paralelo compitiendo con el handshake del
    // realtime, la cola de sync subiendo el turno y el navigator-lock de la
    // sesión de supabase-js → el timeout revienta ('timeout-red') y marca
    // OFFLINE FALSO aunque la red esté viva (el propio evento realtime acaba
    // de llegar). Regla: (a) nunca dos fetch concurrentes, (b) si el último
    // refresh exitoso tiene < 30s, RAM sigue fresca (realtime la mantiene
    // viva) → no hay nada que refrescar.
    if (get()._fetchEnCurso) {
      console.log(
        '⏭️ [Store] fetchInitialData ya en curso; ignorando re-disparo.',
      );
      return;
    }
    if (horaBaseMs() - get()._ultimoFetchOk < 30_000) {
      console.log(
        '⏭️ [Store] Datos frescos (<30s) + realtime activo; sin refetch.',
      );
      get().iniciarSuscripcionKDS(); // idempotente: garantiza canal vivo
      return;
    }
    set({ _fetchEnCurso: true, isLoading: true });

    const restauranteId = useAuthStore.getState().restauranteId;
    if (!restauranteId) {
      console.error(
        '❌ [Store] fetchInitialData sin restaurante_id. Abortando.',
      );
      set({ isLoading: false, _fetchEnCurso: false });
      return;
    }

    // ── 0) REALTIME GLOBAL ────────────────────────────────────────────────────
    // Se monta AQUÍ porque fetchInitialData corre en el arranque de CUALQUIER
    // sesión autenticada, sin importar el layout. Montarlo solo en SidebarLayout
    // dejaba mudas las rutas full-screen (/espera, /kds, /pos): un Chef que
    // aterriza directo en /kds jamás renderiza el sidebar → cero realtime.
    // El guard interno lo hace idempotente (llamadas repetidas no duplican).
    get().iniciarSuscripcionKDS();

    // ── 1) SIEMPRE hidratar desde Dexie primero ──────────────────────────────
    // Local es la fuente inmediata; si la red existe, refrescamos después.
    const hidratarDesdeDexie = async () => {
      try {
        const comandasLocal = await localDB.comandas.toArray();
        set({
          configuracion:
            (await localDB.configuracion.toCollection().first()) || null,
          productos: await localDB.productos.toArray(),
          recetas: await localDB.recetas.toArray(),
          mesas: await localDB.mesas.toArray(),
          ...separarVentas(await localDB.ventas.toArray()),
          proveedores: await localDB.proveedores.toArray(),
          proveedorProducto: await localDB.proveedor_producto.toArray(),
          usuarios: await localDB.usuarios.toArray(),
          movimientos: await localDB.movimientos.toArray(),
          turnos: await localDB.turnos.toArray(),
          ordenesCompra: await localDB.ordenes_compra.toArray(),
          facturas: await localDB.facturas.toArray(),
          modificadores: await localDB.modificadores.toArray(),
          // Lo que guardó la 0.3.8 trae los PIN: no pasan a memoria. En la
          // siguiente carga con red, `bulkPut` reemplaza las filas sin ellos.
          staff: (await localDB.staff.toArray()).map(sinPin),
          nominas: await localDB.nominas.toArray(),
          gastos: await localDB.gastos.toArray(),
          categorias_gasto: await localDB.categorias_gasto.toArray(),
          gastos_recurrentes: await localDB.gastos_recurrentes.toArray(),
          roles_permisos: await localDB.roles_permisos.toArray(),
          clientes: await localDB.clientes.toArray(),
          auditoria: await localDB.auditoria.toArray(),
          asistencias: await localDB.asistencias.toArray(),
          recados: await localDB.recados.toArray(),
          // Defensivo: nunca arrastrar terminadas a la fila activa.
          comandas_activas: (comandasLocal || []).filter((c) =>
            sigueEnPantalla(c),
          ),
        });
      } catch (e) {
        console.error('❌ [Store] No se pudo leer de Dexie:', e?.message);
      }
    };

    await hidratarDesdeDexie();
    // (Proyecto D) aplicar el tema del tenant desde la config local de Dexie
    if (get().configuracion?.tema_color) {
      get().aplicarTemaColor(get().configuracion.tema_color);
    }

    // ── 2) Refrescar desde Supabase con TIMEOUT ──────────────────────────────
    // Si la señal dice que no hay internet, ni intentamos. Recién abierta la
    // app la señal todavía no sabe: el timeout evita que peticiones colgadas
    // dejen todo en espera.
    if (!hayInternet()) {
      console.log('⚠️ [Network] Offline: operando con datos locales (Dexie).');
      set({ isLoading: false, _fetchEnCurso: false });
      return;
    }

    // 15s (antes 8s): en tablets con red lenta o arranque con handshake de
    // realtime + cola de sync en paralelo, 8s producía falsos 'timeout-red'.
    const conTimeout = (promesa, ms = 15000) =>
      Promise.race([
        promesa,
        new Promise((_, rej) =>
          setTimeout(() => rej(new Error('timeout-red')), ms),
        ),
      ]);

    try {
      console.log('🌐 [Network] Refrescando desde Supabase...');
      const colaAntes = await leerCola();
      const foto = get();

      const [
        { data: confData },
        { data: prodData },
        { data: recData },
        { data: mesasData },
        { data: ventasData },
        { data: provData },
        { data: usersData },
        { data: movData },
        { data: turnosData },
        { data: ocData },
        { data: factData },
        { data: modifData },
        { data: staffData },
        { data: nominasData },
        { data: rolesData },
        { data: clientesData },
        { data: auditoriaData },
        { data: asistenciasData },
        { data: comandasData },
        { data: gastosData },
        { data: categoriasGastoData },
        { data: recurrentesData },
        { data: empaquesData },
        { data: recadosData },
      ] = await conTimeout(
        Promise.all([
          supabase
            .from('configuracion')
            .select('*')
            .eq('restaurante_id', restauranteId)
            .single(),
          // Cargar TODOS (activos e inactivos); la UI filtra por pestaña.
          // Filtrar activo aquí rompía las vistas de "Inactivos" tras recargar
          // y dejaba insumos ocultos sin resolver en recetas.
          supabase
            .from('productos')
            .select('*')
            .eq('restaurante_id', restauranteId),
          supabase
            .from('recetas')
            .select('*')
            .eq('restaurante_id', restauranteId),
          supabase
            .from('mesas')
            .select('*')
            .eq('restaurante_id', restauranteId),
          supabase
            .from('ventas')
            .select('*')
            .eq('restaurante_id', restauranteId)
            .order('fecha', { ascending: false })
            .limit(500),
          supabase
            .from('proveedores')
            .select('*')
            .eq('restaurante_id', restauranteId),
          supabase
            .from('usuarios')
            .select(COLUMNAS_USUARIOS)
            .eq('restaurante_id', restauranteId),
          supabase
            .from('movimientos')
            .select('*')
            .eq('restaurante_id', restauranteId)
            .order('fecha', { ascending: false })
            .limit(500),
          supabase
            .from('turnos')
            .select('*')
            .eq('restaurante_id', restauranteId)
            .order('fecha_apertura', { ascending: false }),
          supabase
            .from('ordenes_compra')
            .select('*')
            .eq('restaurante_id', restauranteId),
          supabase
            .from('facturas')
            .select('*')
            .eq('restaurante_id', restauranteId),
          supabase
            .from('modificadores')
            .select('*')
            .eq('restaurante_id', restauranteId),
          // Sin PIN (0.3.9): ver `lib/Columnas.js`.
          supabase
            .from('staff')
            .select(COLUMNAS_STAFF)
            .eq('restaurante_id', restauranteId),
          supabase
            .from('nominas')
            .select('*')
            .eq('restaurante_id', restauranteId),
          supabase
            .from('roles_permisos')
            .select('*')
            .eq('restaurante_id', restauranteId),
          supabase
            .from('clientes')
            .select('*')
            .eq('restaurante_id', restauranteId),
          supabase
            .from('auditoria')
            .select('*')
            .eq('restaurante_id', restauranteId)
            .order('fecha', { ascending: false })
            .limit(200),
          supabase
            .from('asistencias')
            .select('*')
            .eq('restaurante_id', restauranteId)
            .order('fecha_hora', { ascending: false }),
          // Las vivas, y las canceladas que alguien tiene que ver.
          supabase
            .from('comandas')
            .select('*')
            .eq('restaurante_id', restauranteId)
            .or(filtroDeRondas())
            .order('fecha_hora', { ascending: true }),
          // ── Fase 2.5: gastos ──
          supabase
            .from('gastos')
            .select('*')
            .eq('restaurante_id', restauranteId)
            .order('fecha', { ascending: false }),
          // Las categorías de SISTEMA no llevan restaurante_id: la RLS ya
          // decide qué ve cada tenant, así que aquí no se filtra por columna.
          supabase.from('categorias_gasto').select('*').order('orden'),
          supabase
            .from('gastos_recurrentes')
            .select('*')
            .eq('restaurante_id', restauranteId),
          // Los empaques de compra. Sin `activo` en el filtro: la pantalla que
          // los administra tiene que poder volver a encender uno apagado.
          supabase
            .from('proveedor_producto')
            .select('*')
            .eq('restaurante_id', restauranteId),
          // Los recados de las últimas 24 horas: basta para el turno abierto,
          // y el historial completo se consulta aparte.
          supabase
            .from('recados')
            .select('*')
            .eq('restaurante_id', restauranteId)
            .gte('created_at', new Date(horaBaseMs() - 864e5).toISOString())
            .order('created_at', { ascending: true }),
        ]),
      );

      // 🛟 La red puede MENTIR: supabase-js resuelve con { data: null } en vez de
      // rechazar cuando el fetch falla. Si todo viene nulo/vacío, NO pisamos los
      // datos buenos que ya cargó Dexie en el paso 1.
      const huboRespuestaReal =
        confData != null ||
        (Array.isArray(prodData) && prodData.length > 0) ||
        (Array.isArray(recData) && recData.length > 0) ||
        (Array.isArray(mesasData) && mesasData.length > 0);

      if (!huboRespuestaReal) {
        console.warn(
          '⚠️ [Store] Supabase respondió vacío/nulo (red caída): se conservan los datos de Dexie.',
        );
        void comprobar();
        set({ isLoading: false, _fetchEnCurso: false });
        return;
      }

      // Manda la base, menos en lo que este aparato no ha subido o cambió
      // mientras se leía (`lib/Relectura.js`). Una consulta que falló tampoco
      // vacía nada: se queda lo de aquí.
      const colaDespues = await leerCola();
      const protegidas = [
        idsEnCola(colaAntes, restauranteId),
        idsEnCola(colaDespues, restauranteId),
      ];
      const juntar = (tabla, clave, leidas) => {
        const aqui = get()[clave] || [];
        if (!Array.isArray(leidas)) return aqui;
        return combinar(
          aqui,
          leidas,
          [
            ...(protegidas[0][tabla] || []),
            ...(protegidas[1][tabla] || []),
            ...idsQueCambiaron(foto[clave], aqui),
          ],
          { ordenDeLaBase: true, alFrente: DE_LO_NUEVO_A_LO_VIEJO.has(tabla) },
        );
      };
      const todasLasVentas = Array.isArray(ventasData)
        ? combinar(
            [...get().ventas, ...get().ventas_anuladas],
            ventasData,
            [
              ...(protegidas[0].ventas || []),
              ...(protegidas[1].ventas || []),
              ...idsQueCambiaron(foto.ventas, get().ventas),
              ...idsQueCambiaron(foto.ventas_anuladas, get().ventas_anuladas),
            ],
            { ordenDeLaBase: true, alFrente: true },
          )
        : [...get().ventas, ...get().ventas_anuladas];
      const payload = {
        configuracion: conCambiosEnCola(confData || get().configuracion, [
          ...new Map(
            [...colaAntes, ...colaDespues].map((c) => [c.id, c]),
          ).values(),
        ]),
        ...separarVentas(todasLasVentas),
        asistenciasCargadas:
          Array.isArray(asistenciasData) || get().asistenciasCargadas,
        staffCargado: Array.isArray(staffData) || get().staffCargado,
        _ultimoFetchOk: horaBaseMs(), // arma el TTL anti-estampida
      };
      const porTabla = {
        productos: ['productos', prodData],
        recetas: ['recetas', recData],
        mesas: ['mesas', mesasData],
        proveedores: ['proveedores', provData],
        proveedor_producto: ['proveedorProducto', empaquesData],
        usuarios: ['usuarios', usersData],
        movimientos: ['movimientos', movData],
        turnos: ['turnos', turnosData],
        ordenes_compra: ['ordenesCompra', ocData],
        facturas: ['facturas', factData],
        modificadores: ['modificadores', modifData],
        staff: ['staff', staffData],
        nominas: ['nominas', nominasData],
        gastos: ['gastos', gastosData],
        categorias_gasto: ['categorias_gasto', categoriasGastoData],
        gastos_recurrentes: ['gastos_recurrentes', recurrentesData],
        roles_permisos: ['roles_permisos', rolesData],
        clientes: ['clientes', clientesData],
        auditoria: ['auditoria', auditoriaData],
        asistencias: ['asistencias', asistenciasData],
        recados: ['recados', recadosData],
        comandas: ['comandas_activas', comandasData],
      };
      for (const [tabla, [clave, leidas]] of Object.entries(porTabla))
        payload[clave] = juntar(tabla, clave, leidas);
      set(payload);
      // Lo que quedó en la cola al cerrar la app no tiene quien lo despierte.
      void useSyncStore.getState().processQueue();
      void useSyncStore.getState().respaldarPendientes();
      // (Proyecto D) tema del tenant desde el server (fuente de verdad)
      if (confData?.tema_color) get().aplicarTemaColor(confData.tema_color);

      // Copia en Dexie, ya combinada (su fallo no debe tumbar nada)
      try {
        await localDB.transaction(
          'rw',
          [
            localDB.configuracion,
            localDB.ventas,
            ...Object.keys(porTabla).map((tabla) => localDB[tabla]),
          ],
          async () => {
            if (payload.configuracion)
              await localDB.configuracion.put(payload.configuracion);
            await localDB.ventas.bulkPut(todasLasVentas);
            for (const [tabla, [clave, leidas]] of Object.entries(porTabla)) {
              if (!Array.isArray(leidas)) continue;
              if (DEL_SERVICIO[tabla])
                await guardarServicio(tabla, payload[clave]);
              else await localDB[tabla].bulkPut(payload[clave]);
            }
          },
        );
      } catch (bkErr) {
        console.warn(
          '⚠️ [Store] No se pudo respaldar en Dexie:',
          bkErr?.message,
        );
      }
    } catch (error) {
      // La red mintió o se cayó: ya tenemos los datos de Dexie del paso 1.
      // PERO: si el socket de realtime está unido ('joined'), la red está VIVA
      // (evidencia directa) → el fallo fue congestión puntual, no offline.
      // No enciendas el indicador ni degrades la app por un falso positivo.
      const socketVivo = get()._kdsChannel?.state === 'joined';
      console.warn(
        '⚠️ [Store] Refresh online falló; seguimos con datos locales:',
        error?.message,
        socketVivo ? '(socket realtime vivo: NO se marca offline)' : '',
      );
      if (!socketVivo) {
        void comprobar();
      }
    } finally {
      set({ isLoading: false, _fetchEnCurso: false });
    }
  },

  /** Ventas leídas de la base: del canal, del corte o de una revisión. */
  ponerVentas: (filas) => {
    if (!filas?.length) return;
    set((state) => ponerVentas(state, filas));
    // A la copia local va la fila ya mezclada: un aviso de realtime no trae las
    // columnas largas que no cambiaron, y guardarlo tal cual borraría `items`.
    const { ventas, ventas_anuladas } = get();
    const tocadas = new Set(filas.map((v) => String(v.id)));
    const completas = [...ventas, ...ventas_anuladas].filter((v) =>
      tocadas.has(String(v.id)),
    );
    void Promise.resolve(localDB.ventas?.bulkPut?.(completas)).catch(() => {
      // La copia local se repone en la siguiente carga.
    });
  },

  /** Lo que contesta la base al corregir una recepción (C7, 0.3.22). */
  ponerRecepcion: ({ orden, productos }) => {
    const nuevos = new Map((productos || []).map((p) => [String(p.id), p]));
    set((state) => ({
      ordenesCompra: (state.ordenesCompra || []).map((o) =>
        String(o.id) === String(orden.id) ? orden : o,
      ),
      productos: (state.productos || []).map(
        (p) => nuevos.get(String(p.id)) || p,
      ),
    }));
    void Promise.all([
      localDB.ordenes_compra?.put?.(orden),
      localDB.productos?.bulkPut?.([...nuevos.values()]),
    ]).catch(() => {
      // La copia local se repone en la siguiente carga.
    });
  },

  // ─── 2b. EL CATÁLOGO, AL DÍA (H57) ──────────────────────────────────────
  // Hasta la 0.3.15 las recetas sólo se leían al arrancar: tras una subida de
  // precios, los demás aparatos seguían cobrando el de antes hasta recargar.
  programarCatalogo: (espera = ESPERA_CATALOGO_MS) => {
    clearTimeout(relojCatalogo);
    relojCatalogo = setTimeout(() => get().refrescarCatalogo(), espera);
  },

  /** Lee recetas y modificadores completos. Devuelve si quedó al día. */
  refrescarCatalogo: async () => {
    clearTimeout(relojCatalogo);
    const restauranteId = useAuthStore.getState().restauranteId;
    if (!restauranteId || !hayInternet()) return false;
    try {
      const propios = () =>
        localDB.sync_queue
          .where('tabla')
          .anyOf('recetas', 'modificadores')
          .count();
      if ((await propios()) > 0) {
        get().programarCatalogo(REINTENTO_CATALOGO_MS);
        return false;
      }
      const [rec, mod] = await Promise.all([
        supabase
          .from('recetas')
          .select('*')
          .eq('restaurante_id', restauranteId),
        supabase
          .from('modificadores')
          .select('*')
          .eq('restaurante_id', restauranteId),
      ]);
      if (rec.error || mod.error) return false;
      // Una sesión que ya cayó no da error: la RLS contesta una lista vacía.
      // Con eso la caja se quedaría sin menú.
      if (!rec.data?.length && (get().recetas || []).length > 0) return false;
      // Mientras se leía, alguien guardó aquí: lo leído ya es viejo.
      if ((await propios()) > 0) {
        get().programarCatalogo(REINTENTO_CATALOGO_MS);
        return false;
      }
      set({ recetas: rec.data || [], modificadores: mod.data || [] });
      await localDB.transaction(
        'rw',
        localDB.recetas,
        localDB.modificadores,
        async () => {
          // Se vacía antes: lo borrado en otro aparato también se va de aquí.
          await localDB.recetas.clear();
          await localDB.recetas.bulkPut(rec.data || []);
          await localDB.modificadores.clear();
          await localDB.modificadores.bulkPut(mod.data || []);
        },
      );
      return true;
    } catch (e) {
      console.warn('⚠️ [Store] No se pudo leer el catálogo:', e?.message);
      return false;
    }
  },

  // ─── 2c. EL ALMACÉN, AL DÍA (H85) ───────────────────────────────────────
  // `productos` no va en el tiempo real: cada venta mandaría un aviso por
  // insumo a todos los aparatos. Se relee al abrir las pantallas que lo usan
  // para decidir, al subir una entrada o una merma y al volver el internet.
  programarAlmacen: (espera = ESPERA_CATALOGO_MS) => {
    clearTimeout(relojAlmacen);
    relojAlmacen = setTimeout(() => get().refrescarAlmacen(), espera);
  },

  /** Lee insumos, movimientos y órdenes de compra. Devuelve si quedó al día. */
  refrescarAlmacen: async () => {
    clearTimeout(relojAlmacen);
    const restauranteId = useAuthStore.getState().restauranteId;
    if (!restauranteId || !hayInternet()) return false;
    try {
      // Lo que este aparato ya descontó y la base todavía no sabe: leer ahora
      // lo regresaría a la pantalla.
      const propios = () =>
        localDB.sync_queue
          .filter(
            (t) =>
              t.metodo === 'rpc' ||
              ['productos', 'movimientos', 'ordenes_compra'].includes(t.tabla),
          )
          .count();
      const luego = () => {
        get().programarAlmacen(REINTENTO_CATALOGO_MS);
        return false;
      };
      if ((await propios()) > 0) return luego();
      const foto = get();
      const leer = (tabla) =>
        supabase.from(tabla).select('*').eq('restaurante_id', restauranteId);
      const [prod, mov, oc] = await Promise.all([
        leer('productos'),
        leer('movimientos').order('fecha', { ascending: false }).limit(500),
        leer('ordenes_compra'),
      ]);
      if (prod.error || mov.error || oc.error) return false;
      // Una sesión que ya cayó no da error: la RLS contesta listas vacías.
      if (!prod.data?.length && (foto.productos || []).length > 0) return false;
      if (useAuthStore.getState().restauranteId !== restauranteId) return false;
      // Mientras se leía se vendió o se guardó algo aquí: lo leído ya es viejo.
      if (
        (await propios()) > 0 ||
        get().productos !== foto.productos ||
        get().ordenesCompra !== foto.ordenesCompra
      )
        return luego();
      set({
        productos: prod.data || [],
        movimientos: mov.data || [],
        ordenesCompra: oc.data || [],
      });
      await Promise.all([
        localDB.productos.bulkPut(prod.data || []),
        localDB.movimientos.bulkPut(mov.data || []),
        localDB.ordenes_compra.bulkPut(oc.data || []),
      ]);
      return true;
    } catch (e) {
      console.warn('⚠️ [Store] No se pudo leer el almacén:', e?.message);
      return false;
    }
  },

  // ─── 3. MOTOR KDS (REALTIME GLOBAL) ──────────────────────────────────────
  // Se monta UNA vez desde fetchInitialData (arranque de cualquier sesión
  // autenticada, con o sin sidebar). Así Espera, Mesas, KDS y POS reciben
  // cambios de comandas en vivo, en cualquier dispositivo o pestaña.
  // También escucha 'turnos' → apertura/cierre de caja se propaga a todos los
  // dispositivos (EsperaScreen redirige y TurnoRoute expulsa en tiempo real).
  iniciarSuscripcionKDS: async () => {
    // Guard anti-duplicado: si ya hay canal (o se está montando), no duplicar
    // (StrictMode/dobles montajes/llamadas desde fetchInitialData + layouts).
    // Uno que cerró el servidor no revive solo: ése sí se cambia.
    const previo = get()._kdsChannel;
    if (get()._kdsIniciando || (previo && previo.state !== 'closed'))
      return previo;
    set({ _kdsIniciando: true });

    // 🔑 CLAVE: pasar el JWT de la sesión al canal de realtime. Sin esto, el
    // WebSocket escucha con la anon key → get_restaurante_id() = null → RLS
    // descarta TODOS los eventos en silencio (HTTP funciona, realtime mudo).
    // El token se pide a supabase.auth.getSession() — la fuente AUTORITATIVA
    // (lección D1: el estado cacheado del store puede estar vacío o muerto
    // aunque la sesión real exista, y viceversa).
    try {
      const { data } = await supabase.auth.getSession();
      const token =
        data?.session?.access_token ||
        useAuthStore.getState().session?.access_token ||
        null;
      if (token) {
        supabase.realtime.setAuth(token);
      } else {
        console.warn(
          '⚠️ [KDS] Sin access_token al montar realtime: RLS silenciará los eventos hasta el próximo refresh de sesión.',
        );
      }
    } catch (e) {
      console.warn(
        '⚠️ [KDS] No se pudo fijar el token del realtime:',
        e?.message,
      );
    }

    console.log('📡 [KDS] Túnel WebSocket abierto (global)...');
    const suscripcion = supabase
      // Cada uno con su nombre: ver `asegurarCanal`.
      .channel(`kds-channel-${++contadorCanales}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'comandas' },
        (payload) => {
          const comanda = payload.new;
          const tipo = payload.eventType;

          if (tipo === 'INSERT') {
            // No metas a la fila una comanda que ya nació terminada.
            if (!sigueEnPantalla(comanda)) return;
            set((state) => {
              const mia = state.comandas_activas.find(
                (c) => String(c.id) === String(comanda.id),
              );
              // El eco de la que mandó este aparato: no se repite, pero trae la
              // hora en que la base la recibió, que es desde cuándo la tiene la
              // estación.
              if (mia) {
                if (mia.recibido_en || !comanda.recibido_en) return state;
                return {
                  comandas_activas: state.comandas_activas.map((c) =>
                    c === mia ? { ...c, recibido_en: comanda.recibido_en } : c,
                  ),
                };
              }
              return {
                comandas_activas: [...state.comandas_activas, comanda],
              };
            });
            return;
          }

          if (tipo === 'UPDATE') {
            set((state) => {
              // Si pasó a terminada → sacarla de la fila (KDS y badge reaccionan
              // al instante, aunque el mesero la entregue desde otro dispositivo).
              if (!sigueEnPantalla(comanda)) {
                return {
                  comandas_activas: state.comandas_activas.filter(
                    (c) => String(c.id) !== String(comanda.id),
                  ),
                };
              }
              const existe = state.comandas_activas.some(
                (c) => String(c.id) === String(comanda.id),
              );
              // Carrera: llegó el UPDATE antes que esta pantalla viera el INSERT.
              if (!existe) {
                return {
                  comandas_activas: [...state.comandas_activas, comanda],
                };
              }
              return {
                comandas_activas: state.comandas_activas.map((c) =>
                  String(c.id) === String(comanda.id) ? comanda : c,
                ),
              };
            });
            return;
          }

          if (tipo === 'DELETE') {
            set((state) => ({
              comandas_activas: state.comandas_activas.filter(
                (c) => String(c.id) !== String(payload.old?.id),
              ),
            }));
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'turnos' },
        (payload) => {
          const turno = payload.new;
          const tipo = payload.eventType;

          if (tipo === 'DELETE') {
            set((state) => ({
              turnos: (state.turnos || []).filter(
                (t) => String(t.id) !== String(payload.old?.id),
              ),
            }));
            return;
          }

          // INSERT/UPDATE: upsert por id. Propaga apertura/cierre de caja a TODOS
          // los dispositivos → EsperaScreen redirige y TurnoRoute expulsa en vivo,
          // aunque la caja se abra/cierre desde otra tablet. Dedup por id: el
          // dispositivo que abrió el turno ya lo tiene optimista (mismo id de
          // cliente), así que el eco del realtime solo lo reemplaza, no duplica.
          set((state) => {
            const existe = (state.turnos || []).some(
              (t) => String(t.id) === String(turno?.id),
            );
            if (existe) {
              return {
                turnos: state.turnos.map((t) =>
                  String(t.id) === String(turno.id) ? turno : t,
                ),
              };
            }
            return { turnos: [turno, ...(state.turnos || [])] };
          });
        },
      )
      // Los recados (0.3.8): le llegan al mesero de la zona en el momento.
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'recados' },
        (payload) => {
          const fila = payload.new;
          if (!fila?.id) return;
          set((state) => {
            const lista = state.recados || [];
            const existe = lista.some((r) => r.id === fila.id);
            return {
              recados: existe
                ? lista.map((r) => (r.id === fila.id ? fila : r))
                : [...lista, fila],
            };
          });
        },
      )
      // Las entradas y salidas del reloj (0.3.8): la zona de un mesero sin
      // entrada abierta la toca cualquiera, y el teléfono de cada mesero
      // tiene que enterarse cuando el otro checa. Ver `lib/Zonas.js`.
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'asistencias' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            set((state) => ({
              asistencias: (state.asistencias || []).filter(
                (a) => String(a.id) !== String(payload.old?.id),
              ),
            }));
            return;
          }
          const fila = payload.new;
          set((state) => {
            const lista = state.asistencias || [];
            const existe = lista.some((a) => String(a.id) === String(fila?.id));
            return {
              asistencias: existe
                ? lista.map((a) =>
                    String(a.id) === String(fila.id) ? fila : a,
                  )
                : [fila, ...lista],
            };
          });
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'mesas' },
        (payload) => {
          const mesa = payload.new;
          const tipo = payload.eventType;

          if (tipo === 'DELETE') {
            set((state) => ({
              mesas: (state.mesas || []).filter(
                (m) => String(m.id) !== String(payload.old?.id),
              ),
            }));
            return;
          }

          // INSERT/UPDATE: upsert por id (mismo patrón que turnos). Propaga
          // ocupación, orden_actual y 'por_cobrar' entre dispositivos: el
          // popup de cobro del cajero y el mapa de mesas del mesero reaccionan
          // en vivo sin recargar. El dispositivo que hizo el cambio ya lo
          // tiene optimista → el eco solo reemplaza, no duplica.
          set((state) => {
            const existe = (state.mesas || []).some(
              (m) => String(m.id) === String(mesa?.id),
            );
            if (existe) {
              return {
                mesas: state.mesas.map((m) =>
                  String(m.id) === String(mesa.id) ? mesa : m,
                ),
              };
            }
            return { mesas: [...(state.mesas || []), mesa] };
          });
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'clientes' },
        (payload) => {
          const cliente = payload.new;
          const tipo = payload.eventType;

          if (tipo === 'DELETE') {
            set((state) => ({
              clientes: (state.clientes || []).filter(
                (c) => String(c.id) !== String(payload.old?.id),
              ),
            }));
            return;
          }

          // INSERT/UPDATE: upsert por id (mismo patrón que mesas/turnos).
          // Propaga la acumulación del CRM (visitas/gasto/puntos que escribe
          // la RPC registrar_visita_cliente) y las altas exprés del ModalCobro
          // a TODAS las terminales en vivo. El eco corrige la estimación
          // optimista local de puntos si la regla cambió a media sesión.
          set((state) => {
            const existe = (state.clientes || []).some(
              (c) => String(c.id) === String(cliente?.id),
            );
            if (existe) {
              return {
                clientes: state.clientes.map((c) =>
                  String(c.id) === String(cliente.id) ? cliente : c,
                ),
              };
            }
            return { clientes: [cliente, ...(state.clientes || [])] };
          });
        },
      )
      // Las ventas de los demás aparatos (H64, 0.3.17). Sin esto la caja sólo
      // conocía las suyas y las que leyó al entrar, y el corte sumaba eso.
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ventas' },
        (payload) => {
          if (payload.new?.id != null) get().ponerVentas([payload.new]);
        },
      )
      // El aviso sólo sirve de señal: se relee el catálogo completo.
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'recetas' },
        () => get().programarCatalogo(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'modificadores' },
        () => get().programarCatalogo(),
      )
      .subscribe((estado) => {
        // Lo que cambió con el canal caído no se repite al volver (H49): cada
        // reconexión relee el servicio y la carta. La primera no: lo acaba de
        // leer la carga inicial.
        if (estado !== 'SUBSCRIBED') return;
        if (get()._canalYaUnido) {
          get().programarCatalogo();
          void get().releerServicio();
        }
        set({ _canalYaUnido: true });
      });

    set({ _kdsChannel: suscripcion, _kdsIniciando: false });

    // Tras un refresh de token (cada ~1h supabase-js lo renueva), el canal se
    // quedaría con el token viejo → realtime mudo. Re-aplicar el token nuevo
    // mantiene vivo el filtro RLS sin tener que reconectar el canal.
    try {
      if (!get()._authSub) {
        const { data: authSub } = supabase.auth.onAuthStateChange(
          (_event, session) => {
            if (session?.access_token) {
              supabase.realtime.setAuth(session.access_token);
            }
          },
        );
        set({ _authSub: authSub?.subscription || null });
      }
    } catch (e) {
      console.warn(
        '⚠️ [KDS] No se pudo escuchar refresh de token:',
        e?.message,
      );
    }

    return suscripcion;
  },

  /**
   * Deja un canal vivo, y espera a que lo esté. Primero se abre el nuevo y
   * después se quita el viejo: quitar el único canal cierra la conexión y tumba
   * al que venga detrás (medido con realtime-js 2.104.1). Por eso cada canal
   * lleva su propio nombre: con el mismo, la librería devuelve el viejo.
   */
  asegurarCanal: async ({ forzar = false } = {}) => {
    const vivo = () => get()._kdsChannel?.state === 'joined';
    if (vivo() && !forzar) return true;
    const viejo = get()._kdsChannel;
    set({ _kdsChannel: null });
    await get().iniciarSuscripcionKDS();
    if (viejo) void supabase.removeChannel(viejo);
    const fin = horaBaseMs() + 10_000;
    while (!vivo() && horaBaseMs() < fin)
      await new Promise((r) => setTimeout(r, 100));
    return vivo();
  },

  /**
   * Lee otra vez lo que se mueve en servicio y lo junta con lo de aquí
   * (`lib/Relectura.js`). `completo` es para cuando vuelve el internet: suma
   * entradas y salidas, ventas del turno, carta, configuración y permisos.
   * Devuelve `{ distintas }`, o `null` si no se pudo leer.
   */
  releerServicio: unoALaVez(async ({ completo = false } = {}) => {
    const restauranteId = useAuthStore.getState().restauranteId;
    if (!restauranteId || !hayInternet()) return null;
    const lecturas = { ...DEL_SERVICIO };
    if (completo) {
      lecturas.asistencias = {
        clave: 'asistencias',
        opciones: { parcial: true, alFrente: true },
        leer: (q) => q.order('fecha_hora', { ascending: false }).limit(500),
      };
      lecturas.roles_permisos = { clave: 'roles_permisos' };
      lecturas.configuracion = {};
    }
    const tablas = Object.keys(lecturas);
    let reloj;
    try {
      const colaAntes = await leerCola();
      const foto = get();
      const respuestas = await Promise.race([
        Promise.all(
          tablas.map((tabla) => {
            const q = supabase
              .from(tabla)
              .select('*')
              .eq('restaurante_id', restauranteId);
            return lecturas[tabla].leer ? lecturas[tabla].leer(q) : q;
          }),
        ),
        new Promise((_, mal) => {
          reloj = setTimeout(
            () => mal(new Error('timeout-red')),
            TOPE_RELECTURA_MS,
          );
        }),
      ]);
      const falla = respuestas.find((r) => r.error || !Array.isArray(r.data));
      if (falla) throw falla.error || new Error('lectura vacía');
      const leidas = Object.fromEntries(
        tablas.map((tabla, i) => [tabla, respuestas[i].data]),
      );
      // Una sesión que ya cayó no da error: la RLS contesta listas vacías.
      if (!leidas.mesas.length && foto.mesas?.length) return null;
      // Otra cuenta entró mientras se leía.
      if (useAuthStore.getState().restauranteId !== restauranteId) return null;

      const cola = [...colaAntes, ...(await leerCola())];
      const enCola = idsEnCola(cola, restauranteId);
      const cambios = {};
      let distintas = 0;
      set((s) => {
        for (const tabla of tablas) {
          const { clave, huella, opciones } = lecturas[tabla];
          if (!clave) continue;
          const aqui = s[clave] || [];
          const nuevas = combinar(
            aqui,
            leidas[tabla],
            [...(enCola[tabla] || []), ...idsQueCambiaron(foto[clave], aqui)],
            opciones,
          );
          if (nuevas === aqui) continue;
          cambios[clave] = nuevas;
          if (huella) distintas += cuantasDistintas(aqui, nuevas, huella);
        }
        const conf = leidas.configuracion?.[0];
        if (conf && s.configuracion === foto.configuracion)
          cambios.configuracion = conCambiosEnCola(conf, [
            ...new Map(cola.map((c) => [c.id, c])).values(),
          ]);
        return Object.keys(cambios).length ? cambios : s;
      });

      try {
        for (const tabla of tablas) {
          const { clave } = lecturas[tabla];
          if (!clave || !cambios[clave]) continue;
          await localDB.transaction('rw', localDB[tabla], () =>
            // Lo que hay AHORA en pantalla: pudo cambiar mientras tanto.
            DEL_SERVICIO[tabla]
              ? guardarServicio(tabla, get()[clave])
              : localDB[tabla].bulkPut(get()[clave]),
          );
        }
        if (cambios.configuracion)
          await localDB.configuracion.put(get().configuracion);
      } catch (e) {
        console.warn('⚠️ [Store] No se pudo guardar la relectura:', e?.message);
      }

      if (completo) {
        const abierto = (get().turnos || []).find(
          (t) => t.estado === 'abierto',
        );
        if (abierto) {
          const { filas, alDia } = await ventasDelTurno(abierto.id);
          if (!alDia) return null;
          // Lo que aquí cambió y no ha subido, por ejemplo una venta anulada.
          get().ponerVentas(
            filas.filter((v) => !enCola.ventas?.has(String(v.id))),
          );
        }
        get().programarCatalogo(0);
        get().programarAlmacen(0);
      }
      return { distintas };
    } catch (e) {
      console.warn('⚠️ [Store] No se pudo releer el servicio:', e?.message);
      void comprobar();
      return null;
    } finally {
      clearTimeout(reloj);
    }
  }),

  detenerSuscripcionKDS: () => {
    clearTimeout(relojCatalogo);
    clearTimeout(relojAlmacen);
    set({ _canalYaUnido: false });
    const ch = get()._kdsChannel;
    if (ch) {
      try {
        supabase.removeChannel(ch);
      } catch (e) {
        console.warn('⚠️ [KDS] Error cerrando canal:', e?.message);
      }
      set({ _kdsChannel: null });
    }
    set({ _kdsIniciando: false });
    const authSub = get()._authSub;
    if (authSub) {
      try {
        authSub.unsubscribe();
      } catch (e) {
        console.warn('⚠️ [KDS] Error cerrando listener de auth:', e?.message);
      }
      set({ _authSub: null });
    }
  },

  registrarComandaKDS: (nuevaComanda) => {
    set((state) => {
      const yaEsta = state.comandas_activas.some(
        (c) => String(c.id) === String(nuevaComanda.id),
      );
      if (yaEsta) return state;
      return { comandas_activas: [...state.comandas_activas, nuevaComanda] };
    });
  },

  // ─── 4. SEGURIDAD Y AUDITORÍA ────────────────────────────────────────────
  //
  // ── LA AUDITORÍA PASA POR LA COLA, COMO TODO LO DEMÁS ────────────────────
  // Antes hacía `supabase.insert` directo bajo un `if (navigator.onLine)`, y de
  // ahí salían dos agujeros, los dos callados:
  //
  //   1. **Sin red no se intentaba siquiera.** La línea se guardaba en Dexie y
  //      nadie recordaba subirla nunca: no había cola, ni reintento, ni copia
  //      en el hub. Se perdía con el aparato.
  //   2. **Con red pero sin llegar a Supabase** —wifi sin salida, que es el
  //      caso corriente en un local— el insert fallaba y el error moría en un
  //      `console.error`. En un build de release no hay consola que abrir.
  //
  // Medido en AZUL el 17-ago: la venta `AZULHN-V-000005` está en los libros a
  // las 20:09 y la auditoría se corta a las 19:40. **Un cobro sin rastro, en la
  // pantalla que se llama «Registro inmutable».** Y el hueco cae justo donde un
  // auditor miraría con más atención: un dispositivo que desapareció con dinero
  // dentro. La discrepancia no distingue un teléfono sin batería de alguien
  // borrando lo suyo.
  //
  // Con `enqueueAction` hereda lo que ya funciona: persistencia en Dexie,
  // reintentos con backoff, y —desde hoy— copia en el hub, porque `auditoria`
  // entra en `TABLAS_RESPALDADAS`.
  //
  // ── Y POR ESO EL `id` DEJA DE SER `Date.now()` ──────────────────────────
  // Para respaldarse hace falta una clave de deduplicado, y `Date.now()` la
  // comparten todos los aparatos: dos teléfonos registrando en el mismo
  // milisegundo darían la misma. Es el mismo fallo que `IdVenta.js` arregló
  // para las ventas, y la serie ya estaba reservada sin usar (`SERIE_AUDITORIA`).
  // La columna en Postgres es `GENERATED BY DEFAULT`, así que acepta el nuestro.
  registrarAuditoria: async (logInfo) => {
    const fila = {
      id: logInfo.id || siguienteIdUnico({ serie: SERIE_AUDITORIA }),
      fecha: logInfo.fecha || horaBase().toISOString(),
      usuario: logInfo.usuario || 'Sistema',
      accion: logInfo.accion || 'ACCIÓN_DESCONOCIDA',
      modulo: logInfo.modulo || 'GENERAL',
      detalles: logInfo.detalles || '',
      nivel: logInfo.nivel || 'info',
      restaurante_id: useAuthStore.getState().restauranteId,
    };

    set((state) => ({ auditoria: [fila, ...(state.auditoria || [])] }));

    try {
      await localDB.auditoria.put(fila);
      // Sin `await`: registrar una acción no puede hacer esperar a quien la
      // hizo. La cola ya garantiza que no se pierde.
      void useSyncStore.getState().enqueueAction('auditoria', 'insert', fila);
    } catch (err) {
      console.error('⚠️ Error guardando auditoría:', err);
    }
  },

  // ─── 5. LÓGICA DE NEGOCIO Y FINANZAS ─────────────────────────────────────

  // ─── 6. HELPERS UI Y CRUD RÁPIDOS ────────────────────────────────────────

  // ── LOS AVISOS SON UNA PILA (0.3.5, H30) ─────────────────────────────────
  // Hasta la 0.3.4 había un solo aviso con un reloj de 3.5 s: el nuevo pisaba
  // al anterior y el reloj del viejo borraba al nuevo antes de tiempo. La
  // regla (cuántos, cuánto dura cada tipo, cuáles se pueden apagar) está en
  // lib/Avisos.js; aquí sólo se llevan los relojes, uno por aviso.
  showToast: (mensaje, tipo = 'info') => {
    const type = tipoDeAviso(tipo);
    if (!seMuestraAviso(type, leerConfirmaciones())) return;
    const r = agregarAviso(get().avisos, {
      id: `aviso-${++contadorAvisos}`,
      msg: mensaje,
      type,
    });
    r.fuera.forEach(soltarReloj);
    set({ avisos: r.lista });
    // Uno nuevo o uno repetido: en los dos casos su tiempo empieza ahora.
    soltarReloj(r.id);
    const ms = tiempoDeAviso(type);
    if (ms != null)
      relojesAvisos.set(
        r.id,
        setTimeout(() => get().cerrarAviso(r.id), ms),
      );
  },

  cerrarAviso: (id) => {
    soltarReloj(id);
    set({ avisos: quitarAviso(get().avisos, id) });
  },

  // (Proyecto D) Tema de color del TENANT: terracota | vino-cesped | fenix.
  // Se aplica como data-tema en <html> (los tokens --adm-* reaccionan solos);
  // localStorage lo adelanta en el boot sin parpadeo y configuracion.tema_color
  // es la fuente de verdad por tenant (llega por fetch/Dexie).
  aplicarTemaColor: (tema) => {
    const t = ['terracota', 'vino-cesped', 'fenix'].includes(tema)
      ? tema
      : 'terracota';
    if (t === 'terracota') delete document.documentElement.dataset.tema;
    else document.documentElement.dataset.tema = t;
    localStorage.setItem('tema_color', t);
    set({ temaColor: t });
  },

  toggleTemaGlobal: () => {
    const { temaGlobal } = get();
    const nuevoTema = temaGlobal === 'dark' ? 'light' : 'dark';
    if (nuevoTema === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('theme', nuevoTema);
    set({ temaGlobal: nuevoTema });
  },

  // Por la cola (D7, 06-dic). Antes escribía directo y sólo con red: sin red
  // el cambio se quedaba en el aparato y nunca subía. Sube SÓLO lo que cambió
  // (`patch`), no la fila entera: un aparato que guardó sin red no pisa, al
  // reconectarse, lo que otro cambió mientras tanto. Sin fila en la base
  // todavía (sin `id`), se crea con la fila completa.
  updateConfiguracion: (payload) => {
    const restauranteId = useAuthStore.getState().restauranteId;
    const antes = get().configuracion || {};
    const data = { ...payload, restaurante_id: restauranteId };
    set({ configuracion: data });

    const { enqueueAction } = useSyncStore.getState();
    const id = data.id ?? antes.id;
    if (id == null) {
      return enqueueAction('configuracion', 'upsert', data).catch((e) =>
        console.error('⚠️ Error guardando configuración:', e?.message),
      );
    }
    const campos = camposQueCambiaron(antes, data);
    localDB.configuracion.put({ ...data, id });
    if (!Object.keys(campos).length) return Promise.resolve();
    return enqueueAction('configuracion', 'patch', {
      filtro: { id },
      campos,
    }).catch((e) =>
      console.error('⚠️ Error guardando configuración:', e?.message),
    );
  },

  upsertStaff: (empleado) => {
    set((state) => ({
      staff: [empleado, ...state.staff.filter((s) => s.id !== empleado.id)],
    }));
  },

  upsertCliente: (cliente) => {
    set((state) => ({
      clientes: [
        cliente,
        ...state.clientes.filter((c) => String(c.id) !== String(cliente.id)),
      ],
    }));
  },

  upsertProveedor: (proveedor) => {
    set((state) => ({
      proveedores: [
        proveedor,
        ...state.proveedores.filter((p) => p.id !== proveedor.id),
      ],
    }));
  },

  upsertReceta: (receta) => {
    set((state) => ({
      recetas: [
        receta,
        ...state.recetas.filter((r) => String(r.id) !== String(receta.id)),
      ],
    }));
  },

  // ─── 7. GESTIÓN DE TURNOS ─────────────────────────────────────────────────

  // Reasignar las zonas del turno abierto (0.3.8). Lo llama Mesas, sólo para
  // quien tiene `asigna_zonas`. Sin turno abierto cambia el valor de arranque
  // de Configuración, como antes. Queda en Auditoría.
  guardarZonasDelTurno: async ({
    asignaciones,
    prestadas,
    usuario,
    detalle,
  }) => {
    const abierto = (get().turnos || []).find((t) => t.estado === 'abierto');
    if (!abierto) {
      await get().updateConfiguracion?.({
        ...get().configuracion,
        asignaciones_zona: asignaciones,
      });
    } else {
      // Sólo las zonas (H65): la fila entera llevaba `estado: 'abierto'` y, si
      // la caja ya había cerrado, reabría el turno y borraba su conteo.
      await get()._cambiarTurno(abierto.id, {
        asignaciones_zona: asignaciones,
        zonas_prestadas: prestadas ?? abierto.zonas_prestadas ?? {},
      });
    }
    get().registrarAuditoria({
      usuario: usuario || 'Sistema',
      accion: 'ZONAS_REASIGNADAS',
      modulo: 'Mesas',
      nivel: 'info',
      detalles: detalle || 'Se cambió quién lleva cada zona.',
    });
  },

  // ── LOS RECADOS (0.3.8) ─────────────────────────────────────────────────
  // Se escriben por la cola, como todo: un recado se pasa aunque no haya red.
  // La lógica de a quién va y cuándo se escala vive en `lib/Recados.js`; aquí
  // no se importa a propósito (ver H48: un import nuevo en el almacén puede
  // dejar la app compilada en blanco).
  pasarRecado: async (recado) => {
    const fila = {
      id: nuevoUuid(),
      created_at: horaBase().toISOString(),
      atendido_en: null,
      atendido_por: null,
      ...recado,
    };
    set((state) => ({ recados: [...(state.recados || []), fila] }));
    await useSyncStore.getState().enqueueAction('recados', 'upsert', fila);
    return fila;
  },

  atenderRecado: async (recado, por) => {
    if (!recado?.id || recado.atendido_en) return;
    const fila = {
      ...recado,
      atendido_en: horaBase().toISOString(),
      atendido_por: por || 'Sistema',
    };
    set((state) => ({
      recados: (state.recados || []).map((r) => (r.id === fila.id ? fila : r)),
    }));
    await useSyncStore.getState().enqueueAction('recados', 'upsert', fila);
  },

  abrirTurno: async (datosApertura) => {
    const restauranteId = useAuthStore.getState().restauranteId;
    const { enqueueAction } = useSyncStore.getState();

    // Quién lleva cada zona hoy (0.3.8): nace con la del último turno, antes
    // de que el huérfano de abajo cambie de estado. Ver `lib/Zonas.js`.
    const asignacionesIniciales = asignacionesParaTurnoNuevo({
      turnos: get().turnos,
      configuracion: get().configuracion,
      zonas: mesasDelSalon(get().mesas)
        .map((m) => m.zona)
        .filter(Boolean),
    });

    // Un turno que seguía abierto se cierra como automático (0.3.19): queda por
    // revisar, con su conteo pendiente. Hasta la 0.3.18 sólo se marcaba en la
    // memoria de este aparato y en la base quedaban dos turnos abiertos.
    for (const t of get().turnos || []) {
      if (t.estado === 'abierto') {
        await get().cerrarTurnoSolo({
          turno: t,
          motivo: 'se abrió otro turno',
        });
      }
    }

    // id de cliente: mismo valor online y offline. Sin colisiones de secuencia.
    const nuevoTurno = {
      id: nuevoUuid(),
      usuario: datosApertura.usuario,
      fecha_apertura: horaBase().toISOString(),
      fondo_inicial: Number(datosApertura.fondoCaja) || 0,
      // El conteo del que sale ese `fondo_inicial`. `undefined` cuando quien
      // llama no contó: no se guarda `{}` por defecto, porque `{}` significa
      // «conté y no había nada» y eso sería inventar el dato.
      fondo_desglose: datosApertura.fondoDesglose ?? null,
      asignaciones_zona: asignacionesIniciales,
      zonas_prestadas: {},
      estado: 'abierto',
      restaurante_id: restauranteId,
    };

    // Optimistic en RAM (la UI ve el turno abierto al instante, online u offline).
    set((state) => ({ turnos: [nuevoTurno, ...(state.turnos || [])] }));

    try {
      // enqueueAction persiste en Dexie + encola el upsert remoto.
      // Si resuelve, el turno YA está guardado local y en cola: éxito garantizado
      // aunque no haya red (la subida ocurre luego). Solo revertimos si el
      // ENCOLADO local falló (IndexedDB), no por fallos de red.
      await enqueueAction('turnos', 'upsert', nuevoTurno);

      get().registrarAuditoria({
        usuario: datosApertura.usuario,
        accion: 'APERTURA_TURNO',
        modulo: 'CAJA',
        nivel: 'info',
        detalles: `Turno abierto. Fondo: $${nuevoTurno.fondo_inicial}`,
      });
      // Lo que falta entre lo contado de ayer y el fondo de hoy (D2).
      const contado = datosApertura.contadoAntes;
      const retiro = contado == null ? 0 : contado - nuevoTurno.fondo_inicial;
      if (Math.abs(retiro) >= 0.005) {
        get().registrarAuditoria({
          usuario: datosApertura.usuario,
          accion: 'RETIRO_DE_CAJA',
          modulo: 'CAJA',
          nivel: 'warning',
          detalles:
            `Había $${contado.toFixed(2)} contados del turno anterior y se abrió con ` +
            `$${nuevoTurno.fondo_inicial.toFixed(2)}: ` +
            `se ${retiro > 0 ? 'retiraron' : 'agregaron'} $${Math.abs(retiro).toFixed(2)}.`,
        });
      }
    } catch (err) {
      console.error('❌ Error abriendo turno (encolado local falló):', err);
      // Revertir el optimistic solo si NO se pudo persistir local.
      set((state) => ({
        turnos: (state.turnos || []).filter((t) => t.id !== nuevoTurno.id),
      }));
      get().showToast('No se pudo abrir el turno. Intenta de nuevo.', 'error');
    }
  },

  // ── EL CIERRE AUTOMÁTICO (H8, 0.3.19) ───────────────────────────────────
  // La regla de cuándo vive en `lib/CierreAutomatico.js`; aquí sólo se escribe.
  // No se importa a propósito (H48). Sube por la cola y con `patch`: sólo los
  // campos que cambian, para no pisar lo que otro aparato hizo en el turno.
  _cambiarTurno: async (id, campos) => {
    const antes = (get().turnos || []).find((t) => String(t.id) === String(id));
    const poner = (fila) =>
      set((state) => ({
        turnos: (state.turnos || []).map((t) =>
          String(t.id) === String(id) ? fila(t) : t,
        ),
      }));
    poner((t) => ({ ...t, ...campos }));
    try {
      await useSyncStore
        .getState()
        .enqueueAction('turnos', 'patch', { filtro: { id }, campos });
      return true;
    } catch (err) {
      console.error('❌ No se pudo guardar el turno en este aparato:', err);
      if (antes) poner(() => antes);
      get().showToast('No se pudo guardar. Intenta de nuevo.', 'error');
      return false;
    }
  },

  // Sin arqueo: el dinero va en `null` y no en cero, que diría que se contó.
  // `contado_*` va explícito para que la base reconozca un cierre que llega
  // tarde y no le deje pisar un conteo (`turno_protegido`).
  cerrarTurnoSolo: async ({ turno, hora, mesas = [], motivo } = {}) => {
    const ahora = horaBase().toISOString();
    const listo = await get()._cambiarTurno(turno.id, {
      estado: 'cerrado',
      cierre_automatico: true,
      fecha_cierre: hora ? new Date(hora).toISOString() : ahora,
      cierre_ejecutado_en: ahora,
      ventas_totales: null,
      efectivo_esperado: null,
      efectivo_declarado: null,
      efectivo_desglose: null,
      diferencia: null,
      contado_por: null,
      contado_en: null,
      arqueo_autorizado_por: null,
    });
    if (!listo) return false;
    const quedaron = mesas.map((m) => m.nombre).join(', ');
    get().registrarAuditoria({
      accion: 'CIERRE_AUTOMATICO',
      modulo: 'CAJA',
      nivel: 'warning',
      detalles:
        `Turno ${turno.id} cerrado sin arqueo: ${motivo || 'le tocaba por el horario'}.` +
        (quedaron ? ` Quedaron abiertas: ${quedaron}.` : ''),
    });
    return true;
  },

  posponerCierre: async ({ turno, hasta, usuario }) => {
    const pospuesto_hasta = new Date(hasta).toISOString();
    if (!(await get()._cambiarTurno(turno.id, { pospuesto_hasta })))
      return false;
    get().registrarAuditoria({
      usuario,
      accion: 'CIERRE_POSPUESTO',
      modulo: 'CAJA',
      nivel: 'info',
      detalles: `El cierre automático del turno ${turno.id} se pospuso 30 minutos.`,
    });
    return true;
  },

  reabrirTurno: async ({ turno, usuario, motivo }) => {
    const listo = await get()._cambiarTurno(turno.id, {
      estado: 'abierto',
      fecha_cierre: null,
      cierre_automatico: false,
      cierre_ejecutado_en: null,
      reabierto_en: horaBase().toISOString(),
      reabierto_por: usuario,
    });
    if (!listo) return false;
    get().registrarAuditoria({
      usuario,
      accion: 'TURNO_REABIERTO',
      modulo: 'CAJA',
      nivel: 'warning',
      detalles: `Turno ${turno.id}, que se había cerrado solo. Motivo: ${motivo}`,
    });
    return true;
  },

  // El conteo de lo que quedó en el cajón (D2). Lo firma otro, después.
  contarTurno: async ({ turno, usuario, desglose, contado }) => {
    const listo = await get()._cambiarTurno(turno.id, {
      efectivo_declarado: contado,
      efectivo_desglose: desglose,
      contado_por: usuario,
      contado_en: horaBase().toISOString(),
    });
    if (!listo) return false;
    get().registrarAuditoria({
      usuario,
      accion: 'CONTEO_PENDIENTE',
      modulo: 'CAJA',
      nivel: 'info',
      detalles: `Turno ${turno.id}: se contaron $${contado.toFixed(2)}. Falta la firma.`,
    });
    return true;
  },

  // La firma del corte que se cerró solo. `corte` trae las cifras, recalculadas
  // en ese momento por quien llama.
  firmarTurno: async ({ turno, usuario, corte }) => {
    const listo = await get()._cambiarTurno(turno.id, {
      ...corte,
      arqueo_autorizado_por: usuario,
    });
    if (!listo) return false;
    const pesos = (n) => `$${Number(n).toFixed(2)}`;
    get().registrarAuditoria({
      usuario,
      accion: 'ARQUEO_DECLARADO',
      modulo: 'CAJA',
      nivel: corte.diferencia === 0 ? 'info' : 'warning',
      detalles:
        `Turno ${turno.id} (se cerró solo): esperado ${pesos(corte.efectivo_esperado)}, ` +
        (corte.diferencia == null
          ? 'sin contar.'
          : `contado ${pesos(turno.efectivo_declarado)} por ${turno.contado_por}, ` +
            `diferencia ${pesos(corte.diferencia)}.`) +
        ` Firma: ${usuario}.`,
    });
    return true;
  },

  cerrarTurno: async (datosCierre) => {
    const { enqueueAction } = useSyncStore.getState();
    const turnoActivo = (get().turnos || []).find(
      (t) => t.estado === 'abierto',
    );
    if (!turnoActivo) {
      console.warn('[cerrarTurno] No hay turno abierto para cerrar.');
      return;
    }

    // Con mesas abiertas no hay corte (10-oct). El cuadro de cierre ya no deja
    // confirmar, pero la regla vive también aquí para que ningún otro camino
    // (paleta de comandos, un botón futuro) pueda saltársela.
    const abiertas = mesasAbiertas(get().mesas);
    if (abiertas.length > 0) {
      get().showToast(
        `No se puede hacer el corte con ${abiertas.length === 1 ? 'una mesa abierta' : `${abiertas.length} mesas abiertas`}.`,
        'error',
      );
      return;
    }

    // Objeto completo con el MISMO id → el upsert actualiza la fila existente.
    const turnoCerrado = {
      ...turnoActivo,
      estado: 'cerrado',
      fecha_cierre: horaBase().toISOString(),
      ventas_totales: datosCierre.ventasTotales || 0,
      efectivo_esperado: datosCierre.efectivo_esperado ?? null,
      efectivo_declarado: datosCierre.efectivo_declarado ?? null,
      diferencia: datosCierre.diferencia ?? null,
      // El conteo del que sale `efectivo_declarado`, y quién lo atestiguó. Van
      // como `?? null` y no `?? {}`: `{}` significaría «se contó y no había
      // nada», y un cierre sin desglose no es una caja vacía.
      efectivo_desglose: datosCierre.efectivo_desglose ?? null,
      arqueo_autorizado_por: datosCierre.arqueo_autorizado_por ?? null,
      // Sprint 4: desglose completo del corte (antes se perdía).
      tarjeta_total: datosCierre.tarjeta_total ?? 0,
      transferencia_total: datosCierre.transferencia_total ?? 0,
      propinas_total: datosCierre.propinas_total ?? 0,
      // Lo que la caja pagó de propinas en el turno (D8): ya va restado del
      // esperado; se guarda para que el corte Z que se reimprime lo diga.
      propinas_pagadas: datosCierre.propinas_pagadas ?? 0,
      restaurante_id:
        turnoActivo.restaurante_id || useAuthStore.getState().restauranteId,
    };

    // Optimistic: marcar cerrado en RAM de inmediato.
    set((state) => ({
      turnos: (state.turnos || []).map((t) =>
        t.id === turnoActivo.id ? turnoCerrado : t,
      ),
    }));

    try {
      // Si enqueueAction resuelve, el cierre YA quedó en Dexie + cola: éxito
      // garantizado offline. La subida a Supabase ocurre después sin bloquear.
      await enqueueAction('turnos', 'upsert', turnoCerrado);

      get().registrarAuditoria({
        usuario: datosCierre.usuario,
        accion: 'CIERRE_TURNO',
        modulo: 'CAJA',
        nivel: 'warning',
        detalles: `Turno ${turnoActivo.id} cerrado. Ventas: $${datosCierre.ventasTotales || 0}`,
      });
    } catch (err) {
      console.error('❌ Error cerrando turno (encolado local falló):', err);
      // Revertir a abierto SOLO si no se pudo persistir local (no por red).
      set((state) => ({
        turnos: (state.turnos || []).map((t) =>
          t.id === turnoActivo.id ? turnoActivo : t,
        ),
      }));
      get().showToast('No se pudo cerrar el turno. Intenta de nuevo.', 'error');
    }
  },
}));
