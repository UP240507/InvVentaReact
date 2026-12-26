// ─── PERMISOS: FUENTE ÚNICA DE CAPACIDADES POR ROL (Proyecto L, tanda 2) ──────
// Los guards YA NO comparan nombres de rol: leen FLAGS de capacidad.
// Fuente primaria: roles_permisos.capacidades (jsonb, editable por tenant).
// Fallback: CAPACIDADES_BASE (espejo del comportamiento histórico) — cubre la
// primera sesión sin fetch y roles sin fila todavía. Roles desconocidos caen a
// la base de Mesero (mismo criterio que el RUTAS_POR_ROL[rol] || Mesero legado).
//
// Flags:
//   rutas               string[] — slugs de ruta permitidos; ['*'] = todas
//   ruta_inicial        string   — landing tras login/checador
//   elevado             bool     — credencial por contraseña (no PIN); ve Perfil completo
//   gestion             bool     — shell de administración (App.jsx / secciones sidebar)
//   autoriza_descuentos bool     — puede autorizar descuentos en cobro
//   abre_caja           bool     — puede abrir caja/turno
//   abre_cajon          bool     — puede abrir el CAJÓN desde el botón
//   autoriza_arqueo     bool     — su PIN firma el cierre de turno
//   autoriza_salidas    bool     — su PIN autoriza salidas anticipadas del checador
//   exento_jornada      bool     — sin candado de horas_jornada al salir
//   exento_turno        bool     — navega sin turno de caja abierto
//   admin_config        bool     — edita configuración sensible (jornada, lealtad)
//   es_sistema          bool     — rol no borrable/renombrable (Admin)
//   kds_solo_lectura    bool     — entra al KDS a MIRAR: no marca platillos
//   kds_estacion_fija   bool     — sólo marca los platillos de SU estación
//   purga_kds           bool     — su PIN purga rondas del KDS y las saca de
//                                  la cuenta (0.3.7). Es de los encargados de
//                                  área —Chef y Barista nacen con él—, no del
//                                  mando: es poco probable que el gerente se
//                                  meta a cocinar (Chris, 23-oct y 30-nov). En
//                                  positivo, así que lleva relleno de datos:
//                                  migración `roles_purga_kds`.
//
// Los de la 0.3.8 (diseño 04-dic, §2), todos con relleno en la migración
// `roles_capacidades_0_3_8`, que se aplica antes de compilar:
//   cobra                    bool     — ve y usa «Cobrar», en mesa y Mostrador
//   limita_a_su_zona         bool     — sólo comanda las mesas de sus zonas
//   asigna_zonas             bool     — reasigna zonas durante el turno
//   recibe_recados_escalados bool     — le llega el recado que nadie atendió
//   purga_estaciones         string[] — estaciones donde purga su PIN. Va
//                                       aparte de `purga_kds` porque la 0.3.7
//                                       lee `purga_kds === true`: volverlo
//                                       lista le quitaba la purga al Chef
//                                       hasta instalar la 0.3.8 (Chris, 04-dic)
//   checa                    bool     — marca en el reloj; todos salvo el Admin
//
// De la 0.3.19, con relleno en la migración `cierre_automatico`:
//   pospone_cierre           bool     — su PIN pospone el cierre automático y
//                                       reabre un turno que se cerró solo.
//                                       Aparte de `abre_caja`, que el Capitán
//                                       tiene y no debe posponer (Chris, 14-nov)
//
// ── POR QUÉ LOS DOS ÚLTIMOS SON RESTRICCIONES Y NO PERMISOS ─────────────────
// Es la diferencia entre añadir una capacidad sin romper nada y romper el KDS
// de todos los locales a la vez. `getCapacidades` **reemplaza**: si el rol tiene
// fila en `roles_permisos`, la base de aquí abajo NO se consulta. O sea que un
// flag nuevo llega como `undefined` a todo tenant que ya tenga sus filas —y los
// tienen todos— y `tieneFlag` lo lee como `false`.
//
// Con un flag en positivo (`kds_marca`) eso significaría que **nadie puede
// marcar nada** en cuanto se publique la versión: la cocina se queda mirando una
// pantalla que no responde, sin ningún error. Con el flag en negativo, ausente
// = sin restricción = exactamente como funcionaba ayer, y cada local activa lo
// que necesite desde Roles y Permisos. Que es además lo que se decidió el
// 17-ago: esto se configura, no se codifica.

export const CAPACIDADES_BASE = {
  Admin: {
    rutas: ['*'],
    ruta_inicial: '/dashboard',
    elevado: true,
    gestion: true,
    autoriza_arqueo: true,
    autoriza_descuentos: true,
    abre_caja: true,
    abre_cajon: true,
    autoriza_salidas: true,
    exento_jornada: true,
    exento_turno: true,
    admin_config: true,
    es_sistema: true,
    purga_kds: false,
    cobra: true,
    limita_a_su_zona: false,
    asigna_zonas: true,
    recibe_recados_escalados: true,
    purga_estaciones: ['Barra'],
    checa: false,
    pospone_cierre: true,
  },
  Gerente: {
    rutas: [
      'dashboard',
      'mesas',
      'pos',
      'kds',
      'propinas',
      'ingredientes',
      'compras',
      'recepcion',
      'mermas',
      'proveedores',
      'gastos',
      'empleados',
      'asistencias',
      'nominas',
      'clientes',
      'reportes',
      'facturas',
      'zonas-produccion',
      'auditoria',
      'configuracion',
      'perfil',
      'mi-plan',
    ],
    ruta_inicial: '/dashboard',
    elevado: true,
    gestion: true,
    autoriza_arqueo: true,
    autoriza_descuentos: true,
    abre_caja: true,
    abre_cajon: true,
    autoriza_salidas: false,
    exento_jornada: false,
    exento_turno: true,
    admin_config: false,
    es_sistema: false,
    purga_kds: false,
    cobra: true,
    limita_a_su_zona: false,
    asigna_zonas: true,
    recibe_recados_escalados: true,
    purga_estaciones: ['Barra'],
    checa: true,
    pospone_cierre: true,
  },
  Cajero: {
    rutas: ['pos', 'mesas', 'propinas', 'facturas', 'reportes', 'perfil'],
    ruta_inicial: '/mesas',
    elevado: false,
    gestion: false,
    autoriza_arqueo: false,
    autoriza_descuentos: false,
    abre_caja: true,
    abre_cajon: true,
    autoriza_salidas: false,
    exento_jornada: false,
    exento_turno: false,
    admin_config: false,
    es_sistema: false,
    purga_kds: false,
    cobra: true,
    limita_a_su_zona: false,
    asigna_zonas: false,
    recibe_recados_escalados: false,
    purga_estaciones: [],
    checa: true,
    pospone_cierre: true,
  },
  Mesero: {
    rutas: ['mesas', 'pos', 'perfil'],
    ruta_inicial: '/mesas',
    elevado: false,
    gestion: false,
    autoriza_arqueo: false,
    autoriza_descuentos: false,
    abre_caja: false,
    abre_cajon: false,
    autoriza_salidas: false,
    exento_jornada: false,
    exento_turno: false,
    admin_config: false,
    es_sistema: false,
    purga_kds: false,
    cobra: false,
    limita_a_su_zona: true,
    asigna_zonas: false,
    recibe_recados_escalados: false,
    purga_estaciones: [],
    checa: true,
    pospone_cierre: false,
  },
  Chef: {
    rutas: ['kds', 'perfil'],
    ruta_inicial: '/kds',
    elevado: false,
    gestion: false,
    autoriza_arqueo: false,
    autoriza_descuentos: false,
    abre_caja: false,
    abre_cajon: false,
    autoriza_salidas: false,
    exento_jornada: false,
    exento_turno: false,
    admin_config: false,
    es_sistema: false,
    purga_kds: true,
    cobra: false,
    limita_a_su_zona: false,
    asigna_zonas: false,
    recibe_recados_escalados: false,
    purga_estaciones: ['Cocina'],
    checa: true,
    pospone_cierre: false,
  },
  Barista: {
    rutas: ['kds', 'perfil'],
    ruta_inicial: '/kds',
    elevado: false,
    gestion: false,
    autoriza_arqueo: false,
    autoriza_descuentos: false,
    abre_caja: false,
    abre_cajon: false,
    autoriza_salidas: false,
    exento_jornada: false,
    exento_turno: false,
    admin_config: false,
    es_sistema: false,
    purga_kds: true,
    cobra: false,
    limita_a_su_zona: false,
    asigna_zonas: false,
    recibe_recados_escalados: false,
    purga_estaciones: ['Barra'],
    checa: true,
    pospone_cierre: false,
  },
};

// Rol efectivo de una persona (empleado por PIN o dueño/elevado por correo).
// Mantiene el criterio legado: rol || puesto || 'Mesero'.
export function getRolEfectivo(persona) {
  return persona?.rol || persona?.puesto || 'Mesero';
}

// ─── QUIÉN OPERA (0.3.8, diseño 04-dic §3) ────────────────────────────────────
// La regla de las rutas, el menú y los botones: **la persona que puso el PIN,
// si hay una vigente; si no, el usuario del aparato.**
//
// Antes, las guardas de ruta y el menú preguntaban sólo por el usuario del
// aparato. En el teléfono da igual (el aparato es del que puso el PIN), pero
// en la caja la sesión es la del dueño: el cajero que checaba ahí heredaba el
// menú entero de la administración, y `EmpleadoRoute` lo dejaba pasar a todo.
//
// Una sesión de PIN caducada (su turno cerró) ya no cuenta: opera el aparato,
// igual que si nadie hubiera puesto el PIN.
export function quienOpera({ empleadoActivo, empleadoVigente, user }) {
  if (empleadoActivo && empleadoVigente) return empleadoActivo;
  return user || null;
}

// ─── EL MODO OPERATIVO (0.3.8, el salvavidas) ────────────────────────────────
// El dueño, el gerente o cualquier cargo administrativo que pueda operar entra
// con su PIN operativo «a lo que va: a tomar mesas» (D11), sin la
// administración, pero con las capacidades de su puesto: cobra, autoriza
// descuentos, abre el cajón y purga según su rol real (F, 03-dic). Así el
// gerente que mesea autoriza sin cambiar de sesión.
//
// Las pantallas son las de un mesero, más el KDS si purga. `exento_turno` se
// apaga: como un mesero, espera a que abra la caja (y la abre él si su puesto
// lo deja, desde la misma espera).
export function capacidadesOperativas(cap) {
  const base = cap && typeof cap === 'object' ? cap : {};
  const purga =
    base.purga_kds === true ||
    (Array.isArray(base.purga_estaciones) && base.purga_estaciones.length > 0);
  return {
    ...base,
    rutas: ['mesas', 'pos', 'perfil', ...(purga ? ['kds'] : [])],
    ruta_inicial: '/mesas',
    gestion: false,
    elevado: false,
    admin_config: false,
    exento_turno: false,
  };
}

// ¿Son la misma persona? Un empleado vive en `staff` y el dueño en
// `usuarios`, y los `id` de las dos tablas se pisan: el 1 de una no es el 1 de
// la otra. `esEmpleado` dice de qué tabla viene.
export function esMismaPersona(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  return (
    a.id != null &&
    String(a.id) === String(b.id) &&
    !!a.esEmpleado === !!b.esEmpleado
  );
}

// Capacidades de un rol: fila viva (Dexie/fetch) → base quemada → base Mesero.
export function getCapacidades(rol, rolesPermisos) {
  const fila = Array.isArray(rolesPermisos)
    ? rolesPermisos.find((r) => r?.rol === rol)
    : null;
  if (fila?.capacidades && typeof fila.capacidades === 'object') {
    return fila.capacidades;
  }
  return CAPACIDADES_BASE[rol] || CAPACIDADES_BASE.Mesero;
}

// ── UNA RUTA QUE GUARDA ALGO EXIGE SU CAPACIDAD (0.3.9, S5) ────────────────
// Desde la 0.3.9 la RLS pide una capacidad para escribir cada tabla. Una
// pantalla que se ve sin ella se llena y al final no guarda. Chris pidió
// pensarlo en general (05-dic): el mismo mapa que usa la RLS decide aquí qué
// se ve, la plantilla lo cumple y la pantalla Permisos no deja armar un rol
// que lo rompa.
export const RUTA_EXIGE = {
  permisos: 'admin_config',
  empleados: 'gestion',
  nominas: 'gestion',
  auditoria: 'gestion',
};

/** ¿El rol tiene la capacidad que exige esa ruta (si exige alguna)? */
export function cumpleLaRuta(cap, slug) {
  const exige = RUTA_EXIGE[slug];
  return !exige || cap?.[exige] === true;
}

// ¿La capacidad permite ver esta ruta? ('*' = todas; slug = primer segmento)
export function puedeVerRuta(cap, ruta) {
  const rutas = Array.isArray(cap?.rutas) ? cap.rutas : [];
  const slug =
    String(ruta || '')
      .replace(/^\//, '')
      .split('/')[0] || 'dashboard';
  if (!cumpleLaRuta(cap, slug)) return false;
  if (rutas.includes('*')) return true;
  return rutas.includes(slug);
}

// Flag booleano estricto (capacidades corruptas o ausentes = false).
export function tieneFlag(cap, flag) {
  return cap?.[flag] === true;
}

/**
 * ¿Puede este usuario marcar ESTE platillo en el KDS?
 *
 * ── QUÉ PROBLEMA RESUELVE ───────────────────────────────────────────────────
 * Lo pidió Chris el 17-ago: que un barista no marque listo un platillo de
 * cocina por error, ni al revés; y que quien entra a supervisar —dueño,
 * gerente— entre a mirar. No es una muralla de permisos: es un seguro contra el
 * toque involuntario en una pantalla que se usa con las manos ocupadas.
 *
 * Devuelve un MOTIVO y no un booleano porque la pantalla tiene que poder decir
 * por qué. Un botón que está y no responde es exactamente el fallo del «Salir»
 * del barista que se arregló el 12-ago: las dos salidas honestas son no
 * pintarlo, o pintarlo apagado **diciendo por qué**.
 *
 * `sin_estacion` es el caso incómodo y por eso tiene nombre propio: el rol lleva
 * la restricción activada pero el empleado no tiene estación asignada, así que
 * no hay con qué comparar. Se deja pasar —bloquear todo sería un muro que nadie
 * entiende— y la pantalla avisa de que la restricción no está haciendo nada. Un
 * ajuste que promete y no cumple es peor que uno apagado.
 *
 * @returns {{puede: boolean, motivo: 'ok'|'solo_lectura'|'otra_estacion'|'sin_estacion'}}
 */
export function permisoDeMarcadoKds(
  cap,
  { estacionUsuario = null, estacionItem = null } = {},
) {
  if (tieneFlag(cap, 'kds_solo_lectura')) {
    return { puede: false, motivo: 'solo_lectura' };
  }
  if (!tieneFlag(cap, 'kds_estacion_fija')) {
    return { puede: true, motivo: 'ok' };
  }
  const suya = String(estacionUsuario || '').trim();
  if (!suya) return { puede: true, motivo: 'sin_estacion' };

  return String(estacionItem || '').trim() === suya
    ? { puede: true, motivo: 'ok' }
    : { puede: false, motivo: 'otra_estacion' };
}
