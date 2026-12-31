import { nuevoUuid } from '../../lib/Uuid';
import { useState, useMemo } from 'react';
import { useAppStore } from '../../store/useAppStore';
import {
  PageShell,
  PageHeader,
  Button,
  Modal,
  ConfirmModal,
  Field,
  Input,
  Select,
} from '../../components/ui';
import { useSyncStore } from '../../store/useSyncStore';
import { useAuthStore } from '../auth/useAuthStore';
import { CAPACIDADES_BASE, RUTA_EXIGE, cumpleLaRuta } from '../../lib/Permisos';
import { estacionesQuePurga } from '../../lib/Estaciones';
import {
  ShieldCheck,
  MonitorPlay,
  LayoutGrid,
  ChefHat,
  Package,
  BookOpen,
  Users,
  Banknote,
  LineChart,
  Settings,
  Save,
  AlertTriangle,
  Plus,
  Trash2,
  Pencil,
  Copy,
  Compass,
  SlidersHorizontal,
} from 'lucide-react';

// ─── PERMISOS v2 (Proyecto L, tanda 4): ROLES LIBRES ──────────────────────────
// roles_permisos es la fuente única: el tenant crea/renombra/duplica/borra
// roles y edita sus CAPACIDADES (las que leen los guards y las EFs).
// La FK staff.rol → roles_permisos hace el trabajo sucio en el server:
// renombrar propaga a staff (ON UPDATE CASCADE) y borrar un rol con empleados
// se rechaza (ON DELETE RESTRICT). El array `permisos` (módulos) se conserva.

const MODULOS_SISTEMA = [
  {
    id: 'POS',
    nombre: 'Punto de Venta',
    icono: MonitorPlay,
    desc: 'Cobro, apertura de caja y toma de pedidos',
  },
  {
    id: 'Mesas',
    nombre: 'Mapa de Mesas',
    icono: LayoutGrid,
    desc: 'Gestión de zonas y asignación de cuentas',
  },
  {
    id: 'Comandas',
    nombre: 'Monitor KDS (Cocina)',
    icono: ChefHat,
    desc: 'Ver, preparar y despachar platillos',
  },
  {
    id: 'Inventario',
    nombre: 'Inventario y Compras',
    icono: Package,
    desc: 'Stock, órdenes de compra y proveedores',
  },
  {
    id: 'Menu',
    nombre: 'Ingeniería de Menú',
    icono: BookOpen,
    desc: 'Gestión de recetas, modificadores y costos',
  },
  {
    id: 'Staff',
    nombre: 'Directorio de Staff',
    icono: Users,
    desc: 'Altas, bajas y perfiles de empleados',
  },
  {
    id: 'Nominas',
    nombre: 'Nóminas y Pagos',
    icono: Banknote,
    desc: 'Cálculo de sueldos y dispersión de propinas',
  },
  {
    id: 'Reportes',
    nombre: 'Análisis y Reportes',
    icono: LineChart,
    desc: 'Métricas de ventas, cortes y rentabilidad',
  },
  {
    id: 'Configuracion',
    nombre: 'Ajustes del Sistema',
    icono: Settings,
    desc: 'Zonas, impresoras, IVA y catálogos base',
  },
];

const RUTAS_SISTEMA = [
  { slug: 'dashboard', nombre: 'Dashboard' },
  { slug: 'mesas', nombre: 'Mapa de Mesas' },
  { slug: 'pos', nombre: 'Punto de Venta' },
  { slug: 'kds', nombre: 'Monitor KDS' },
  { slug: 'propinas', nombre: 'Propinas' },
  { slug: 'ingredientes', nombre: 'Ingredientes' },
  { slug: 'compras', nombre: 'Compras' },
  { slug: 'recepcion', nombre: 'Recepción' },
  { slug: 'mermas', nombre: 'Mermas' },
  { slug: 'proveedores', nombre: 'Proveedores' },
  { slug: 'empleados', nombre: 'Empleados' },
  { slug: 'asistencias', nombre: 'Asistencias' },
  { slug: 'nominas', nombre: 'Nóminas' },
  { slug: 'permisos', nombre: 'Permisos' },
  { slug: 'clientes', nombre: 'Clientes' },
  { slug: 'reportes', nombre: 'Reportes' },
  { slug: 'facturas', nombre: 'Facturas' },
  { slug: 'zonas-produccion', nombre: 'Zonas de Impresión' },
  { slug: 'auditoria', nombre: 'Auditoría' },
  { slug: 'configuracion', nombre: 'Configuración' },
  { slug: 'perfil', nombre: 'Perfil' },
  { slug: 'mi-plan', nombre: 'Mi Plan' },
];

const FLAGS_SISTEMA = [
  {
    id: 'elevado',
    nombre: 'Acceso elevado',
    desc: 'Inicia sesión con correo y contraseña (no con PIN)',
  },
  {
    id: 'gestion',
    nombre: 'Gestión',
    desc: 'Entra al panel de administración y da de alta empleados',
  },
  {
    id: 'autoriza_descuentos',
    nombre: 'Autoriza descuentos',
    desc: 'Su sesión o su PIN autorizan descuentos en el cobro',
  },
  {
    id: 'abre_caja',
    nombre: 'Abre y cierra caja',
    desc: 'Puede abrir el turno desde Espera y hacer el corte',
  },
  {
    id: 'autoriza_arqueo',
    nombre: 'Firma el corte',
    desc: 'Su PIN firma el cierre del turno y revisa los que se cerraron solos',
  },
  {
    id: 'abre_cajon',
    nombre: 'Abre el cajón',
    desc: 'Su sesión o su PIN abren el cajón sin cobrar una venta',
  },
  {
    id: 'pospone_cierre',
    nombre: 'Pospone el cierre automático',
    desc: 'Puede aplazar 30 minutos el cierre del turno, y reabrirlo si se cerró solo',
  },
  {
    id: 'autoriza_salidas',
    nombre: 'Autoriza salidas',
    desc: 'Su PIN autoriza salidas anticipadas en el checador',
  },
  {
    id: 'exento_jornada',
    nombre: 'Exento de jornada',
    desc: 'Sale sin cumplir las horas mínimas de jornada',
  },
  {
    id: 'exento_turno',
    nombre: 'Exento de turno',
    desc: 'Navega el sistema aunque la caja esté cerrada',
  },
  {
    id: 'admin_config',
    nombre: 'Configuración sensible',
    desc: 'Edita jornada, lealtad y ajustes críticos',
  },
];

const uuid = () => nuevoUuid();

/** Un renglón de casillas, una por estación del local. */
function CasillasDeEstacion({
  icono: Icono,
  titulo,
  ayuda,
  estaciones,
  elegidas,
  onToggle,
}) {
  return (
    <fieldset>
      <legend className="text-sm font-black text-adm-ink mb-1 flex items-center gap-2">
        <Icono className="w-4 h-4" /> {titulo}
      </legend>
      <p className="text-xs font-bold text-adm-muted mb-3">{ayuda}</p>
      <div className="flex flex-wrap gap-2">
        {estaciones.map((e) => {
          const activa = !!elegidas?.includes(e);
          return (
            <label
              key={e}
              className={`flex items-center gap-2 px-4 py-3 rounded-ui border-2 cursor-pointer text-sm font-black ${
                activa
                  ? 'border-adm-warn bg-adm-warn/10 text-adm-ink'
                  : 'border-adm-border text-adm-muted'
              }`}
            >
              <input
                type="checkbox"
                checked={activa}
                onChange={() => onToggle(e)}
              />
              {e}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function PermisosScreen() {
  const { roles_permisos, staff, configuracion, showToast } = useAppStore();
  const estaciones = configuracion?.zonas_produccion?.length
    ? configuracion.zonas_produccion
    : ['Cocina', 'Barra'];
  const { enqueueAction } = useSyncStore();

  const roles = useMemo(
    () =>
      [...(roles_permisos || [])].sort((a, b) => {
        const sa = a?.capacidades?.es_sistema ? 0 : 1;
        const sb = b?.capacidades?.es_sistema ? 0 : 1;
        return sa - sb || String(a.rol).localeCompare(String(b.rol));
      }),
    [roles_permisos],
  );

  const [rolActivoId, setRolActivoId] = useState(null);
  const fila =
    roles.find((r) => String(r.id) === String(rolActivoId)) || roles[0];
  const rolActivo = fila?.rol || '';
  const esSistema = fila?.capacidades?.es_sistema === true;
  const cap = useMemo(
    () =>
      fila?.capacidades && typeof fila.capacidades === 'object'
        ? fila.capacidades
        : { ...CAPACIDADES_BASE.Mesero },
    [fila],
  );
  const permisosActuales = useMemo(() => {
    try {
      if (!fila) return [];
      if (typeof fila.permisos === 'string') return JSON.parse(fila.permisos);
      return fila.permisos || [];
    } catch {
      return [];
    }
  }, [fila]);

  const empleadosConRol = useMemo(
    () => (staff || []).filter((s) => (s.rol || s.puesto) === rolActivo).length,
    [staff, rolActivo],
  );

  // Modales propios (window.confirm VETADO)
  const [modalNuevo, setModalNuevo] = useState(null); // {nombre, copiarDeId}
  const [modalRenombrar, setModalRenombrar] = useState(null); // {nombre}
  const [modalEliminar, setModalEliminar] = useState(false);

  // ── ESCAPE CIERRA EL CUADRO DE ENCIMA ────────────────────────────────────
  // Estos cuadros se pintan con un `div` suelto y no con los componentes base,
  // así que no heredan el cierre con Escape: se les pone a mano. Cada uno
  // cierra igual que su propio botón de cancelar.

  const nombreDuplicado = (nombre, exceptoId = null) =>
    (roles_permisos || []).some(
      (r) =>
        String(r.id) !== String(exceptoId) &&
        String(r.rol).trim().toLowerCase() === nombre.trim().toLowerCase(),
    );

  // ── Persistencia (patrón de la cola: optimista en RAM + enqueue) ───────────
  const guardarFila = (payload) => {
    useAppStore.setState((prev) => ({
      roles_permisos: [
        payload,
        ...(prev.roles_permisos || []).filter(
          (r) => String(r.id) !== String(payload.id),
        ),
      ],
    }));
    enqueueAction('roles_permisos', 'upsert', payload);
  };

  const actualizarActivo = (cambios) => {
    if (!fila) return;
    guardarFila({
      id: fila.id,
      rol: fila.rol,
      permisos: permisosActuales,
      capacidades: { ...cap },
      restaurante_id:
        fila.restaurante_id || useAuthStore.getState().restauranteId,
      ...cambios,
    });
  };

  const toggleFlag = (flagId) => {
    if (esSistema) return; // Admin es intocable
    const nuevas = { ...cap, [flagId]: cap[flagId] !== true };
    // Sin la capacidad, las pantallas que la exigen se van con ella (S5): si
    // se quedaran, el rol las vería y no podría guardar nada.
    if (Array.isArray(nuevas.rutas) && !nuevas.rutas.includes('*')) {
      nuevas.rutas = nuevas.rutas.filter((r) => cumpleLaRuta(nuevas, r));
    }
    actualizarActivo({ capacidades: nuevas });
  };

  // También para el Admin: no es un permiso que se le quite, es decir en qué
  // estación trabaja el dueño que cocina.
  const toggleEstacion = (estacion) => {
    const suyas = Array.isArray(cap.estaciones) ? cap.estaciones : [];
    actualizarActivo({
      capacidades: {
        ...cap,
        estaciones: suyas.includes(estacion)
          ? suyas.filter((e) => e !== estacion)
          : [...suyas, estacion],
      },
    });
  };

  // La purga es por estación desde la 0.3.8, y aquí seguía el interruptor de
  // antes, `purga_kds`, que ya no decide nada si el rol trae su lista (H81).
  // También para el Admin, como «Trabaja en»: el dueño que cocina solo tiene
  // que poder purgar su cocina.
  const quePurga = estacionesQuePurga(cap);
  const purgaEn = quePurga === 'todas' ? estaciones : quePurga;
  const togglePurga = (estacion) => {
    const nuevas = purgaEn.includes(estacion)
      ? purgaEn.filter((e) => e !== estacion)
      : [...purgaEn, estacion];
    actualizarActivo({
      capacidades: {
        ...cap,
        purga_estaciones: nuevas,
        // Sin estaciones no purga: el dato viejo no puede seguir diciendo sí,
        // porque a la sesión con PIN operativo todavía le abre El Comal.
        purga_kds: cap.purga_kds === true && nuevas.length > 0,
      },
    });
  };

  const toggleRuta = (slug) => {
    if (esSistema) return;
    if (!cumpleLaRuta(cap, slug)) return;
    // Comodín '*' (rol copiado de Admin): expandir a la lista completa antes
    // de tocar — si no, el asterisco seguiría forzando acceso total.
    let rutas = Array.isArray(cap.rutas) ? [...cap.rutas] : [];
    if (rutas.includes('*')) rutas = RUTAS_SISTEMA.map((r) => r.slug);
    const idx = rutas.indexOf(slug);
    if (idx >= 0) rutas.splice(idx, 1);
    else rutas.push(slug);
    const nuevas = { ...cap, rutas };
    // Si la ruta inicial quedó fuera de la lista, recolocarla.
    const inicialSlug = String(cap.ruta_inicial || '').replace(/^\//, '');
    if (!rutas.includes(inicialSlug) && !rutas.includes('*')) {
      nuevas.ruta_inicial = rutas.length ? `/${rutas[0]}` : '/perfil';
    }
    actualizarActivo({ capacidades: nuevas });
  };

  const setRutaInicial = (slug) => {
    if (esSistema) return;
    actualizarActivo({ capacidades: { ...cap, ruta_inicial: `/${slug}` } });
  };

  const togglePermiso = (moduloId) => {
    if (esSistema) return;
    // Comodín 'TODO' (rol copiado de Admin): expandir a módulos concretos
    // antes de tocar — el bug era que 'TODO' forzaba todo ON aunque el click
    // sí encolara cambios (toast sin movimiento visual).
    const base = permisosActuales.includes('TODO')
      ? MODULOS_SISTEMA.map((m) => m.id)
      : permisosActuales;
    const nuevos = base.includes(moduloId)
      ? base.filter((id) => id !== moduloId)
      : [...base, moduloId];
    actualizarActivo({ permisos: nuevos });
  };

  // ── CRUD de roles ──────────────────────────────────────────────────────────
  const crearRol = () => {
    const nombre = String(modalNuevo?.nombre || '').trim();
    if (!nombre) return showToast('Ponle nombre al rol.', 'error');
    if (nombreDuplicado(nombre))
      return showToast('Ya existe un rol con ese nombre.', 'error');
    const base = (roles_permisos || []).find(
      (r) => String(r.id) === String(modalNuevo?.copiarDeId),
    );
    const capBase =
      base?.capacidades && typeof base.capacidades === 'object'
        ? base.capacidades
        : CAPACIDADES_BASE.Mesero;
    // Expandir comodines al copiar (p.ej. de Admin): un rol nuevo NUNCA nace
    // con '*'/'TODO' — nacen editables con la lista concreta equivalente.
    const rutasBase = Array.isArray(capBase.rutas) ? capBase.rutas : [];
    const rutasNuevas = rutasBase.includes('*')
      ? RUTAS_SISTEMA.map((r) => r.slug)
      : [...rutasBase];
    const permisosBase = base ? [...(base.permisos || [])] : ['Mesas'];
    const permisosNuevos = permisosBase.includes('TODO')
      ? MODULOS_SISTEMA.map((m) => m.id)
      : permisosBase;
    const payload = {
      id: uuid(),
      rol: nombre,
      permisos: permisosNuevos,
      capacidades: { ...capBase, rutas: rutasNuevas, es_sistema: false },
      restaurante_id: useAuthStore.getState().restauranteId,
    };
    guardarFila(payload);
    setRolActivoId(payload.id);
    setModalNuevo(null);
    showToast(`Rol "${nombre}" creado.`, 'success');
  };

  const renombrarRol = () => {
    const nombre = String(modalRenombrar?.nombre || '').trim();
    if (!fila || esSistema) return;
    if (!nombre) return showToast('El nombre no puede quedar vacío.', 'error');
    if (nombreDuplicado(nombre, fila.id))
      return showToast('Ya existe un rol con ese nombre.', 'error');
    actualizarActivo({ rol: nombre });
    setModalRenombrar(null);
    showToast(
      'Rol renombrado. Los empleados asignados se actualizan solos al sincronizar.',
      'success',
    );
  };

  const eliminarRol = () => {
    if (!fila || esSistema || empleadosConRol > 0) return;
    useAppStore.setState((prev) => ({
      roles_permisos: (prev.roles_permisos || []).filter(
        (r) => String(r.id) !== String(fila.id),
      ),
    }));
    enqueueAction('roles_permisos', 'delete', { id: fila.id });
    setModalEliminar(false);
    setRolActivoId(null);
    showToast(`Rol "${rolActivo}" eliminado.`, 'success');
  };

  const rutasDelRol = Array.isArray(cap.rutas) ? cap.rutas : [];
  const accesoTotal = rutasDelRol.includes('*');
  const inicialSlug = String(cap.ruta_inicial || '').replace(/^\//, '');

  return (
    <PageShell>
      <PageHeader
        icono={ShieldCheck}
        titulo="Matriz de Seguridad"
        descripcion="Roles y capacidades del restaurante"
        acciones={
          <Button
            icono={Plus}
            onClick={() => setModalNuevo({ nombre: '', copiarDeId: fila?.id })}
          >
            Nuevo rol
          </Button>
        }
      />

      <div className="flex flex-col lg:flex-row gap-8 flex-1 overflow-hidden">
        {/* PANEL IZQUIERDO: LISTA DE ROLES (VIVA) */}
        <div className="w-full lg:w-1/3 bg-white dark:bg-adm-panel rounded-ui-lg border-2 border-adm-border shadow-sm p-6 flex flex-col h-full overflow-y-auto custom-scrollbar transition-colors">
          <h3 className="text-xs font-black text-adm-muted uppercase tracking-widest mb-6 px-2">
            Roles del restaurante
          </h3>
          <div className="space-y-3">
            {roles.map((r) => {
              const isActivo = String(r.id) === String(fila?.id);
              const esRoot = r?.capacidades?.es_sistema === true;
              return (
                <button
                  key={r.id}
                  onClick={() => setRolActivoId(r.id)}
                  className={`w-full text-left px-6 py-5 rounded-ui font-black transition-all border-2 flex justify-between items-center ${
                    isActivo
                      ? 'bg-adm-warn/10 border-adm-warn text-adm-warn shadow-md scale-100'
                      : 'bg-adm-bg border-transparent text-adm-muted dark:text-adm-ink hover:bg-adm-chip dark:hover:bg-adm-border hover:scale-[0.98]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    {esRoot && (
                      <ShieldCheck
                        className={`w-5 h-5 ${isActivo ? 'text-adm-warn' : 'text-adm-muted'}`}
                      />
                    )}
                    {r.rol}
                  </span>
                  {isActivo && (
                    <div className="w-2 h-2 rounded-full bg-adm-warn animate-pulse" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* PANEL DERECHO: EDITOR DEL ROL */}
        <div className="w-full lg:w-2/3 bg-white dark:bg-adm-panel rounded-ui-lg border-2 border-adm-border shadow-sm flex flex-col h-full overflow-hidden transition-colors">
          <div className="p-8 border-b border-adm-border flex justify-between items-center bg-adm-bg/50">
            <div>
              <h2 className="text-2xl font-black text-adm-ink">
                {rolActivo || 'Sin roles'}
              </h2>
              <p className="text-sm font-bold text-adm-muted mt-1">
                {empleadosConRol} empleado{empleadosConRol === 1 ? '' : 's'} con
                este rol
              </p>
            </div>
            <div className="flex items-center gap-2">
              {esSistema ? (
                <div className="bg-adm-danger/10 text-adm-danger px-4 py-2 rounded-ui text-xs font-black uppercase tracking-widest flex items-center gap-2 border border-adm-danger/30">
                  <AlertTriangle className="w-4 h-4" /> Acceso total
                </div>
              ) : (
                fila && (
                  <>
                    <button
                      onClick={() => setModalRenombrar({ nombre: rolActivo })}
                      title="Renombrar rol"
                      className="p-3 rounded-ui bg-adm-chip dark:bg-adm-bg text-adm-muted hover:text-adm-warn dark:hover:text-adm-warn transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() =>
                        setModalNuevo({
                          nombre: `${rolActivo} (copia)`,
                          copiarDeId: fila.id,
                        })
                      }
                      title="Duplicar rol"
                      className="p-3 rounded-ui bg-adm-chip dark:bg-adm-bg text-adm-muted hover:text-adm-warn dark:hover:text-adm-warn transition-colors"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() =>
                        empleadosConRol === 0 && setModalEliminar(true)
                      }
                      disabled={empleadosConRol > 0}
                      title={
                        empleadosConRol > 0
                          ? 'No se puede eliminar: hay empleados con este rol'
                          : 'Eliminar rol'
                      }
                      className={`p-3 rounded-ui transition-colors ${
                        empleadosConRol > 0
                          ? 'bg-adm-bg text-adm-muted dark:text-adm-border cursor-not-allowed'
                          : 'bg-adm-danger/10 text-adm-danger hover:bg-adm-danger/15'
                      }`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-8 custom-scrollbar space-y-10">
            {/* CAPACIDADES */}
            <section>
              <h3 className="text-xs font-black text-adm-muted uppercase tracking-widest mb-4 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4" /> Capacidades
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {FLAGS_SISTEMA.map((f) => {
                  const activo = esSistema || cap[f.id] === true;
                  return (
                    <div
                      key={f.id}
                      onClick={() => toggleFlag(f.id)}
                      className={`p-4 rounded-ui border-2 flex items-center justify-between gap-3 transition-all ${
                        esSistema
                          ? 'opacity-70 cursor-not-allowed border-adm-border bg-adm-bg'
                          : 'cursor-pointer hover:border-adm-border dark:hover:border-adm-muted border-adm-border dark:border-adm-bg bg-white dark:bg-adm-bg'
                      } ${activo && !esSistema ? 'border-adm-warn/30 bg-adm-warn/30' : ''}`}
                    >
                      <div>
                        <h4
                          className={`font-black text-sm ${activo ? 'text-adm-ink' : 'text-adm-muted'}`}
                        >
                          {f.nombre}
                        </h4>
                        <p className="text-[11px] font-bold text-adm-muted mt-0.5">
                          {f.desc}
                        </p>
                      </div>
                      <div
                        className={`w-12 h-7 shrink-0 rounded-full relative transition-colors duration-media ${activo ? 'bg-adm-warn' : 'bg-adm-chip dark:bg-adm-border'}`}
                      >
                        <div
                          className={`absolute top-1 bg-white dark:bg-adm-ink w-5 h-5 rounded-full shadow-sm transition-all duration-media ${activo ? 'left-6' : 'left-1'}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* ESTACIONES (0.3.21) Y PURGA (0.3.8) */}
            <CasillasDeEstacion
              icono={ChefHat}
              titulo="Trabaja en"
              ayuda="En El Comal abre su estación y marca sólo ésas. Sin ninguna, entra a mirar."
              estaciones={estaciones}
              elegidas={cap.estaciones}
              onToggle={toggleEstacion}
            />
            <CasillasDeEstacion
              icono={Trash2}
              titulo="Purga en"
              ayuda="Su PIN cancela rondas de esas estaciones y las saca de la cuenta."
              estaciones={estaciones}
              elegidas={purgaEn}
              onToggle={togglePurga}
            />

            {/* RUTAS */}
            <section>
              <h3 className="text-xs font-black text-adm-muted uppercase tracking-widest mb-4 flex items-center gap-2">
                <Compass className="w-4 h-4" /> Pantallas permitidas
              </h3>
              {esSistema ? (
                <p className="text-sm font-bold text-adm-muted bg-adm-bg rounded-ui p-4">
                  Este rol tiene acceso a TODAS las pantallas.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                    {RUTAS_SISTEMA.map((r) => {
                      // La ruta exige una capacidad que el rol no tiene:
                      // apagada y dice cuál (S5, 0.3.9).
                      const falta = !cumpleLaRuta(cap, r.slug);
                      const activo =
                        !falta && (accesoTotal || rutasDelRol.includes(r.slug));
                      const nombreFalta = falta
                        ? FLAGS_SISTEMA.find((f) => f.id === RUTA_EXIGE[r.slug])
                            ?.nombre || RUTA_EXIGE[r.slug]
                        : '';
                      return (
                        <button
                          key={r.slug}
                          onClick={() => toggleRuta(r.slug)}
                          aria-disabled={falta || undefined}
                          title={
                            falta ? `Necesita "${nombreFalta}"` : undefined
                          }
                          className={`px-4 py-3 rounded-ui text-xs font-black text-left transition-all border-2 ${
                            falta
                              ? 'bg-adm-bg border-transparent text-adm-muted opacity-50 cursor-not-allowed'
                              : activo
                                ? 'bg-adm-warn/10 border-adm-warn text-adm-warn'
                                : 'bg-adm-bg border-transparent text-adm-muted hover:border-adm-border'
                          }`}
                        >
                          {r.nombre}
                          {falta && (
                            <span className="block text-[10px] font-bold normal-case">
                              Necesita "{nombreFalta}"
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-4 flex items-center gap-3">
                    <span className="text-xs font-black text-adm-muted uppercase tracking-widest">
                      Pantalla inicial:
                    </span>
                    <select
                      value={inicialSlug}
                      onChange={(e) => setRutaInicial(e.target.value)}
                      className="px-4 py-2 bg-adm-bg border-2 border-adm-field rounded-ui font-bold text-sm text-adm-ink outline-none cursor-pointer"
                    >
                      {rutasDelRol.map((slug) => (
                        <option key={slug} value={slug}>
                          {RUTAS_SISTEMA.find((r) => r.slug === slug)?.nombre ||
                            slug}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </section>

            {/* MÓDULOS (LEGADO) */}
            <section>
              <h3 className="text-xs font-black text-adm-muted uppercase tracking-widest mb-4">
                Módulos operativos
              </h3>
              <div className="space-y-3">
                {MODULOS_SISTEMA.map((modulo) => {
                  const Icono = modulo.icono;
                  const tieneAcceso =
                    permisosActuales.includes('TODO') ||
                    permisosActuales.includes(modulo.id);
                  return (
                    <div
                      key={modulo.id}
                      onClick={() => togglePermiso(modulo.id)}
                      className={`p-4 rounded-ui border-2 flex items-center justify-between transition-all ${
                        esSistema
                          ? 'opacity-70 cursor-not-allowed border-adm-border bg-adm-bg'
                          : 'cursor-pointer hover:border-adm-border dark:hover:border-adm-muted border-adm-border dark:border-adm-bg bg-white dark:bg-adm-bg'
                      } ${tieneAcceso && !esSistema ? 'border-adm-warn/30 bg-adm-warn/30' : ''}`}
                    >
                      <div className="flex items-center gap-4">
                        <div
                          className={`p-2.5 rounded-ui transition-colors ${tieneAcceso ? 'bg-adm-warn text-adm-warn-fg shadow-lg shadow-adm-warn/30' : 'bg-adm-chip dark:bg-adm-panel text-adm-muted'}`}
                        >
                          <Icono className="w-5 h-5" />
                        </div>
                        <div>
                          <h4
                            className={`font-black ${tieneAcceso ? 'text-adm-ink' : 'text-adm-muted'}`}
                          >
                            {modulo.nombre}
                          </h4>
                          <p className="text-xs font-bold text-adm-muted mt-0.5">
                            {modulo.desc}
                          </p>
                        </div>
                      </div>
                      <div
                        className={`w-14 h-8 shrink-0 rounded-full relative transition-colors duration-media ${tieneAcceso ? 'bg-adm-warn' : 'bg-adm-chip dark:bg-adm-border'}`}
                      >
                        <div
                          className={`absolute top-1 bg-white dark:bg-adm-ink w-6 h-6 rounded-full shadow-sm transition-all duration-media ${tieneAcceso ? 'left-7' : 'left-1'}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <div className="p-6 bg-adm-bg flex justify-between items-center z-10 relative border-t border-adm-border transition-colors">
            <p className="text-adm-muted text-xs font-bold w-2/3">
              Los cambios se guardan y sincronizan automáticamente y toman
              efecto en el siguiente inicio de sesión. Renombrar un rol reasigna
              a sus empleados en automático.
            </p>
            <div className="bg-adm-ok/20 text-adm-ok px-4 py-2 rounded-ui text-xs font-black uppercase flex items-center gap-2 border border-adm-ok/30">
              <Save className="w-4 h-4" /> Auto-Guardado
            </div>
          </div>
        </div>
      </div>

      {/* MODAL: NUEVO / DUPLICAR ROL */}
      {modalNuevo && (
        <Modal
          titulo="Nuevo rol"
          ancho="max-w-md"
          onClose={() => setModalNuevo(null)}
          pie={
            <>
              <Button variante="secundario" onClick={() => setModalNuevo(null)}>
                Cancelar
              </Button>
              <Button onClick={crearRol}>Crear rol</Button>
            </>
          }
        >
          <Field label="Nombre del rol" requerido>
            <Input
              autoFocus
              aria-label="Nombre del rol"
              value={modalNuevo.nombre}
              onChange={(e) =>
                setModalNuevo({ ...modalNuevo, nombre: e.target.value })
              }
              onKeyDown={(e) => e.key === 'Enter' && crearRol()}
              placeholder="Ej. Capitán de Meseros"
            />
          </Field>
          <Field label="Copiar capacidades de">
            <Select
              value={modalNuevo.copiarDeId || ''}
              onChange={(e) =>
                setModalNuevo({ ...modalNuevo, copiarDeId: e.target.value })
              }
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.rol}
                </option>
              ))}
            </Select>
          </Field>
        </Modal>
      )}

      {/* MODAL: RENOMBRAR */}
      {modalRenombrar && (
        <Modal
          titulo={`Renombrar "${rolActivo}"`}
          ancho="max-w-md"
          onClose={() => setModalRenombrar(null)}
          pie={
            <>
              <Button
                variante="secundario"
                onClick={() => setModalRenombrar(null)}
              >
                Cancelar
              </Button>
              <Button onClick={renombrarRol}>Renombrar</Button>
            </>
          }
        >
          <Input
            autoFocus
            aria-label="Nombre del rol"
            value={modalRenombrar.nombre}
            onChange={(e) => setModalRenombrar({ nombre: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && renombrarRol()}
          />
          <p className="text-xs text-adm-muted">
            Los {empleadosConRol} empleado{empleadosConRol === 1 ? '' : 's'} con
            este rol se reasignan automáticamente al nuevo nombre.
          </p>
        </Modal>
      )}

      {/* MODAL: ELIMINAR */}
      {modalEliminar && (
        <ConfirmModal
          icono={AlertTriangle}
          titulo={`¿Eliminar "${rolActivo}"?`}
          mensaje="Esta acción no se puede deshacer. Nadie tiene este rol asignado, así que es seguro eliminarlo."
          textoConfirmar="Eliminar"
          onCancelar={() => setModalEliminar(false)}
          onConfirmar={eliminarRol}
        />
      )}
    </PageShell>
  );
}
