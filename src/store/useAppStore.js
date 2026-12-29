import { create } from 'zustand';
import { supabase } from '../api/supabase';
import { useAuthStore } from '../features/auth/useAuthStore';
import { localDB } from './localDB';
import { useSyncStore } from './useSyncStore';
import { siguienteIdUnico, SERIE_AUDITORIA } from '../lib/IdVenta';
import { camposQueCambiaron, conCambiosEnCola } from '../lib/Payload';
import { nuevoUuid } from '../lib/Uuid';
import { mesasAbiertas } from '../lib/Franjas';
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
// ── HELPER UTC ────────────────────────────────────────────────────────────────
// Supabase a veces omite 'Z' en timestamps → browser los interpreta como local.
// Esta función fuerza interpretación UTC en cualquier formato.
export function parseUTC(str) {
  if (!str) return null;
  if (/Z|[+-]\d{2}:\d{2}$/.test(str)) return new Date(str);
  return new Date(str + 'Z');
}

// Estados que sacan una comanda de la fila activa (ya no se cocina ni se entrega).
const ESTADOS_TERMINADOS = ['entregada', 'completada', 'cancelada'];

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
    // No confiamos en navigator.onLine (miente: reporta true sin internet real).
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
          comandas_activas: (comandasLocal || []).filter(
            (c) => !ESTADOS_TERMINADOS.includes(c.estado),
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
    // navigator.onLine === false → ni intentamos. Si dice true pero no hay red,
    // el timeout evita que peticiones colgadas dejen todo en espera.
    if (!navigator.onLine) {
      console.log('⚠️ [Network] Offline: operando con datos locales (Dexie).');
      useSyncStore.getState().setOfflineStatus(true); // enciende indicador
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
          // Solo comandas vivas: ni completadas, ni entregadas, ni canceladas.
          supabase
            .from('comandas')
            .select('*')
            .eq('restaurante_id', restauranteId)
            .neq('estado', 'completada')
            .neq('estado', 'entregada')
            .neq('estado', 'cancelada')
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
        useSyncStore.getState().setOfflineStatus(true); // enciende indicador offline
        set({ isLoading: false, _fetchEnCurso: false });
        return;
      }

      const enCola = await localDB.sync_queue
        .where('tabla')
        .equals('configuracion')
        .toArray()
        .catch(() => []);
      const payload = {
        configuracion: conCambiosEnCola(confData || null, enCola),
        productos: prodData || [],
        recetas: recData || [],
        mesas: mesasData || [],
        ...separarVentas(ventasData),
        proveedores: provData || [],
        proveedorProducto: empaquesData || [],
        usuarios: usersData || [],
        movimientos: movData || [],
        turnos: turnosData || [],
        ordenesCompra: ocData || [],
        facturas: factData || [],
        modificadores: modifData || [],
        staff: staffData || [],
        nominas: nominasData || [],
        gastos: gastosData || [],
        categorias_gasto: categoriasGastoData || [],
        gastos_recurrentes: recurrentesData || [],
        roles_permisos: rolesData || [],
        clientes: clientesData || [],
        auditoria: auditoriaData || [],
        // Si la consulta de marcas falló, se quedan las de Dexie: con la lista
        // vacía la pared (H54) mandaría al reloj a quien ya marcó.
        asistencias: Array.isArray(asistenciasData)
          ? asistenciasData
          : get().asistencias || [],
        asistenciasCargadas:
          Array.isArray(asistenciasData) || get().asistenciasCargadas,
        recados: recadosData || [],
        comandas_activas: comandasData || [],
        _ultimoFetchOk: horaBaseMs(), // arma el TTL anti-estampida
      };
      set(payload);
      useSyncStore.getState().setOfflineStatus(false); // red confirmada → apaga indicador
      // (Proyecto D) tema del tenant desde el server (fuente de verdad)
      if (confData?.tema_color) get().aplicarTemaColor(confData.tema_color);

      // Backup en Dexie (su fallo no debe tumbar nada)
      try {
        const safe = (arr) => arr || [];
        await localDB.transaction(
          'rw',
          localDB.configuracion,
          localDB.productos,
          localDB.recetas,
          localDB.mesas,
          localDB.ventas,
          localDB.proveedores,
          localDB.proveedor_producto,
          localDB.usuarios,
          localDB.movimientos,
          localDB.turnos,
          localDB.ordenes_compra,
          localDB.facturas,
          localDB.modificadores,
          localDB.staff,
          localDB.nominas,
          localDB.gastos,
          localDB.categorias_gasto,
          localDB.gastos_recurrentes,
          localDB.roles_permisos,
          localDB.clientes,
          localDB.auditoria,
          localDB.asistencias,
          localDB.recados,
          localDB.comandas,
          async () => {
            if (payload.configuracion)
              await localDB.configuracion.put(payload.configuracion);
            await localDB.productos.bulkPut(safe(prodData));
            await localDB.recetas.bulkPut(safe(recData));
            await localDB.mesas.bulkPut(safe(mesasData));
            await localDB.ventas.bulkPut(safe(ventasData));
            await localDB.proveedores.bulkPut(safe(provData));
            await localDB.proveedor_producto.bulkPut(safe(empaquesData));
            await localDB.usuarios.bulkPut(safe(usersData));
            await localDB.movimientos.bulkPut(safe(movData));
            await localDB.turnos.bulkPut(safe(turnosData));
            await localDB.ordenes_compra.bulkPut(safe(ocData));
            await localDB.facturas.bulkPut(safe(factData));
            await localDB.modificadores.bulkPut(safe(modifData));
            await localDB.staff.bulkPut(safe(staffData));
            await localDB.nominas.bulkPut(safe(nominasData));
            await localDB.gastos.bulkPut(safe(gastosData));
            await localDB.categorias_gasto.bulkPut(safe(categoriasGastoData));
            await localDB.gastos_recurrentes.bulkPut(safe(recurrentesData));
            await localDB.roles_permisos.bulkPut(safe(rolesData));
            await localDB.clientes.bulkPut(safe(clientesData));
            await localDB.auditoria.bulkPut(safe(auditoriaData));
            await localDB.asistencias.bulkPut(safe(asistenciasData));
            await localDB.recados.bulkPut(safe(recadosData));
            await localDB.comandas.bulkPut(safe(comandasData));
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
        useSyncStore.getState().setOfflineStatus(true); // enciende indicador offline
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
    if (!restauranteId || !navigator.onLine) return false;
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

  // ─── 3. MOTOR KDS (REALTIME GLOBAL) ──────────────────────────────────────
  // Se monta UNA vez desde fetchInitialData (arranque de cualquier sesión
  // autenticada, con o sin sidebar). Así Espera, Mesas, KDS y POS reciben
  // cambios de comandas en vivo, en cualquier dispositivo o pestaña.
  // También escucha 'turnos' → apertura/cierre de caja se propaga a todos los
  // dispositivos (EsperaScreen redirige y TurnoRoute expulsa en tiempo real).
  iniciarSuscripcionKDS: async () => {
    // Guard anti-duplicado: si ya hay canal (o se está montando), no duplicar
    // (StrictMode/dobles montajes/llamadas desde fetchInitialData + layouts).
    if (get()._kdsChannel || get()._kdsIniciando) return get()._kdsChannel;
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
    let canalYaUnido = false;
    const suscripcion = supabase
      .channel('kds-channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'comandas' },
        (payload) => {
          const comanda = payload.new;
          const tipo = payload.eventType;

          if (tipo === 'INSERT') {
            // No metas a la fila una comanda que ya nació terminada.
            if (ESTADOS_TERMINADOS.includes(comanda?.estado)) return;
            set((state) => {
              const yaEsta = state.comandas_activas.some(
                (c) => String(c.id) === String(comanda.id),
              );
              if (yaEsta) return state; // dedup (insert optimista previo)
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
              if (ESTADOS_TERMINADOS.includes(comanda?.estado)) {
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
        // reconexión relee el catálogo. La primera no: lo acaba de leer la
        // carga inicial.
        if (estado !== 'SUBSCRIBED') return;
        if (canalYaUnido) get().programarCatalogo();
        canalYaUnido = true;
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

  detenerSuscripcionKDS: () => {
    clearTimeout(relojCatalogo);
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
      zonas: (get().mesas || []).map((m) => m.zona).filter(Boolean),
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
