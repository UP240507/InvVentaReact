/**
 * CatalogoAcciones.js — el catálogo de lo que el sistema hace y deja en Auditoría.
 *
 * ── POR QUÉ EXISTE ──────────────────────────────────────────────────────────
 * El principio de Chris del 21-oct: todo se puede deshacer; lo OPERATIVO con la
 * menor fricción posible, lo ADMINISTRATIVO estricto (quién, motivo, rastro).
 * El censo de ese día (`CENSO_21-OCT_OPERATIVO_CONTRA_ADMINISTRATIVO.md`)
 * clasificó cada acción a mano. Hasta aquí esa clasificación vivía en un
 * documento y cada tipo de Auditoría era un texto suelto en su pantalla.
 *
 * Este archivo la pone en el código, y `src/test/acciones-registradas.test.js`
 * la hace cumplir: un tipo que se escribe en Auditoría y no está aquí, o una
 * administrativa que no dice qué la autoriza, tumban la suite. Así una acción
 * nueva no entra sin decidir de qué clase es.
 *
 * ── LOS CAMPOS ──────────────────────────────────────────────────────────────
 * - `clase`: `operativa` o `administrativa`.
 * - `autoriza`: qué la permite. `flag:<capacidad>` (PIN o sesión con esa
 *   capacidad, `lib/Permisos.js`) o `ruta:<pantalla>` (llegar a la pantalla ya
 *   la permite). Sólo administrativas.
 * - `motivo`: si pide motivo escrito.
 * - `audita`: si deja fila en Auditoría. Las que hoy NO la dejan están aquí
 *   igual, con `audita: false`, para que la deuda se vea en un solo sitio
 *   (censo §4.7) y no se olvide.
 * - `deuda`: lo que todavía no cumple su regla y en qué fase se arregla. Una
 *   administrativa sin `autoriza` tiene que decirlo aquí.
 *
 * No confundir con `lib/Acciones.js`: ése es lo que se puede hacer desde la
 * paleta Ctrl+K. Éste es lo que queda escrito en Auditoría.
 *
 * Los nombres con y sin acento (`EMISIÓN_OC`, `CANCELACION_COMANDA`) se quedan
 * como están: hay filas viejas en Auditoría con esos textos y los reportes las
 * buscan así.
 *
 * Puro: sin React, sin stores, sin red.
 */

export const ACCIONES = {
  // ── Operativas ─────────────────────────────────────────────────────────────
  APERTURA_TURNO: { clase: 'operativa', audita: true },
  CUENTA_IMPRESA: { clase: 'operativa', audita: true },
  COBRO_TICKET: { clase: 'operativa', audita: true },
  REIMPRESION_TICKET: { clase: 'operativa', audita: true },
  CANJE_RECOMPENSA: { clase: 'operativa', audita: true },
  MESAS_JUNTADAS: { clase: 'operativa', audita: true },
  TRASPASO_MESA: {
    clase: 'operativa',
    audita: true,
  },
  // Sólo con la cuenta en $0 y sin rondas en camino (H46).
  MESA_LIBERADA: { clase: 'operativa', audita: true },
  // Una ronda que mandó un aparato atrasado sí es de la gente que está en la
  // mesa (0.3.17). Quitarla es administrativo: ya salió de cocina.
  RONDA_ATRASADA_CONFIRMADA: { clase: 'operativa', audita: true },
  // Dentro del minuto y sin que la estación marcara nada (0.3.21).
  RONDA_REGRESADA: { clase: 'operativa', audita: true },
  // No mueve dinero: en Mostrador se cobró antes de mandarla.
  MOSTRADOR_ENTREGADO: { clase: 'operativa', audita: true },
  // Un pedido que nadie cobró ni mandó a cocina: como vaciar el carrito.
  MOSTRADOR_QUITADO: { clase: 'operativa', audita: true },
  MESAS_SEPARADAS: { clase: 'operativa', audita: true },
  RONDA_ATRASADA_QUITADA: {
    clase: 'administrativa',
    autoriza: 'flag:autoriza_descuentos',
    motivo: true,
    audita: true,
  },
  VALE_PROPINA_IMPRESO: { clase: 'operativa', audita: true },
  // Decidida operativa el 23-oct (censo §3.2): los clientes cambian de idea.
  CUENTA_PARCIAL_DESHECHA: { clase: 'operativa', audita: true },
  // Quitar una cortesía sube lo que se cobra: no abre una puerta de robo.
  DESCUENTO_PRODUCTO_QUITADO: { clase: 'operativa', audita: true },

  // ── Administrativas, con quién las autoriza ────────────────────────────────
  DESCUENTO_PRODUCTO: {
    clase: 'administrativa',
    autoriza: 'flag:autoriza_descuentos',
    audita: true,
    deuda: 'Queda a nombre de "Sistema"; quién autorizó va en el texto (H12).',
  },
  REAPERTURA_CUENTA: {
    clase: 'administrativa',
    autoriza: 'flag:autoriza_descuentos',
    audita: true,
    deuda: 'Sin motivo escrito (censo §2.2).',
  },
  SALIDA_ANTICIPADA: {
    clase: 'administrativa',
    autoriza: 'flag:autoriza_salidas',
    audita: true,
    deuda: 'Sin motivo escrito (censo §2.2).',
  },
  CONSULTA_PLANTILLA_ACTIVA: {
    clase: 'administrativa',
    autoriza: 'flag:gestion',
    audita: true,
  },
  CIERRE_REGISTRO_OLVIDADO: {
    clase: 'administrativa',
    autoriza: 'flag:gestion',
    audita: true,
    deuda: 'Sin motivo escrito (censo §2.2).',
  },
  SALIDA_CERRADA_POR_GESTION: {
    clase: 'administrativa',
    autoriza: 'flag:gestion',
    audita: true,
  },
  ARQUEO_DECLARADO: {
    clase: 'administrativa',
    autoriza: 'flag:autoriza_arqueo',
    audita: true,
  },
  CIERRE_TURNO: {
    clase: 'administrativa',
    autoriza: 'flag:autoriza_arqueo',
    audita: true,
  },
  // El cierre automático (0.3.19). Cerrarse solo no lo autoriza nadie: es la
  // regla del horario, y cambiar el horario sí es administrativo. La firma del
  // corte que queda pendiente es ARQUEO_DECLARADO, como la de cualquier otro.
  CIERRE_AUTOMATICO: { clase: 'operativa', audita: true },
  HORARIO_CAMBIADO: {
    clase: 'administrativa',
    autoriza: 'flag:gestion',
    audita: true,
  },
  CIERRE_POSPUESTO: {
    clase: 'administrativa',
    autoriza: 'flag:pospone_cierre',
    audita: true,
  },
  TURNO_REABIERTO: {
    clase: 'administrativa',
    autoriza: 'flag:pospone_cierre',
    motivo: true,
    audita: true,
  },
  CONTEO_PENDIENTE: {
    clase: 'administrativa',
    autoriza: 'flag:abre_caja',
    audita: true,
  },
  // Lo que se saca del cajón entre contar lo de ayer y abrir con el fondo.
  RETIRO_DE_CAJA: {
    clase: 'administrativa',
    autoriza: 'flag:abre_caja',
    audita: true,
  },
  CAJON_ABIERTO: {
    clase: 'administrativa',
    autoriza: 'flag:abre_cajon',
    audita: true,
    deuda: 'Sin motivo escrito (censo §2.2).',
  },
  // Quién lleva cada zona del turno (0.3.8, §5).
  ZONAS_REASIGNADAS: {
    clase: 'administrativa',
    autoriza: 'flag:asigna_zonas',
    audita: true,
  },
  // La caja vuelve a la administración tras el candado del PIN (0.3.8, §3).
  CAJA_DESBLOQUEADA: {
    clase: 'administrativa',
    autoriza: 'flag:gestion',
    audita: true,
  },
  KDS_DESBLOQUEADO: {
    clase: 'administrativa',
    autoriza: 'flag:gestion',
    audita: true,
  },
  REPARTO_PROPINAS: {
    clase: 'administrativa',
    autoriza: 'ruta:propinas',
    audita: true,
    deuda: 'Escribe directo, fuera de la cola (censo §4.8): fase 2.',
  },
  EMISIÓN_OC: {
    clase: 'administrativa',
    autoriza: 'ruta:compras',
    audita: true,
  },
  CANCELACIÓN_OC: {
    clase: 'administrativa',
    autoriza: 'ruta:compras',
    audita: true,
    deuda: 'Sin motivo escrito (censo §2.2).',
  },
  ALTA_EMPLEADO: {
    clase: 'administrativa',
    autoriza: 'ruta:empleados',
    audita: true,
  },
  EDICIÓN_EMPLEADO: {
    clase: 'administrativa',
    autoriza: 'ruta:empleados',
    audita: true,
  },

  // ── Administrativas que todavía no piden a nadie ───────────────────────────
  KDS_PURGADO: {
    clase: 'administrativa',
    autoriza: 'flag:purga_kds',
    motivo: true,
    audita: true,
  },
  CANCELACION_COMANDA: {
    clase: 'administrativa',
    autoriza: 'flag:autoriza_descuentos',
    motivo: true,
    audita: true,
  },

  // ── Lo que hoy no deja rastro (censo §4.7) ─────────────────────────────────
  // Están para que la deuda se cuente aquí. Su nombre es el que tendrá en
  // Auditoría cuando lo deje; nadie lo escribe todavía.
  PERMISOS_ROL_GUARDADOS: {
    clase: 'administrativa',
    autoriza: 'ruta:permisos',
    audita: false,
    deuda: 'Cambiar capacidades de un rol no deja rastro.',
  },
  CONFIGURACION_GUARDADA: {
    clase: 'administrativa',
    autoriza: 'ruta:configuracion',
    audita: false,
    deuda: 'Sin rastro y fuera de la cola sin red (censo §4.8).',
  },
  RECETA_GUARDADA: {
    clase: 'administrativa',
    autoriza: 'ruta:recetas',
    audita: false,
    deuda: 'El alta y los cambios de ingredientes no dejan rastro.',
  },
  NOMINA_GUARDADA: {
    clase: 'administrativa',
    autoriza: 'ruta:nominas',
    audita: false,
    deuda: 'Sin rastro.',
  },
  BAJA_EMPLEADO: {
    clase: 'administrativa',
    autoriza: 'ruta:empleados',
    audita: false,
    deuda: 'Dar de baja o reactivar no deja rastro.',
  },
  CLIENTE_BORRADO: {
    clase: 'administrativa',
    autoriza: 'ruta:clientes',
    audita: false,
    deuda: 'Borrar un cliente definitivo no deja rastro.',
  },
  MESA_GUARDADA: {
    clase: 'administrativa',
    autoriza: 'ruta:mesas',
    audita: false,
    deuda: 'Alta y edición de mesas sin rastro.',
  },
  // ── H32 (0.3.10) ──────────────────────────────────────────────────────────
  // La cuenta del dueño no cae al cerrar el turno (D4): su entrada queda aquí.
  // Entrar es entrar, no hay nada que autorizar más que su contraseña.
  ENTRADA_DUENO: { clase: 'operativa', audita: true },
  // `CIERRE_SESIONES` no va aquí: la escribe la base (el trigger del cierre,
  // migración `telefonos_fuera`), no la app, y este catálogo es de lo que la
  // app escribe.
  // ── H52 (0.3.12) ──────────────────────────────────────────────────────────
  // El reloj del aparato no cuadra con la base (D3). No se bloquea nada: la
  // app ya usa la hora de la base. Queda el rastro, una vez por sesión.
  HORA_DEL_APARATO_DISTINTA: { clase: 'operativa', audita: true },
  // `AJUSTE_HORA_ASISTENCIA` y `HORA_IMPOSIBLE` no van, como
  // `CIERRE_SESIONES`: las escribe la base (`ajustar_asistencia` y el trigger
  // `sellar_hora`). El ajuste es administrativo de todos modos: la app pide
  // PIN de gestión y motivo antes de llamar (MarcasPorRevisar.jsx).
  // Tampoco `CAMBIO_PRECIO`, `RECETA_ARCHIVADA` ni `RECETA_BORRADA` (0.3.14):
  // las escribe el trigger `rastro_de_carta`, y la RLS pide la ruta `recetas`
  // o `modificadores` para el cambio.
  // Ni `SUBIDA_PRECIOS` ni `SUBIDA_PRECIOS_DESHECHA`: las escriben
  // `subir_precios` y `deshacer_subida_precios`, que piden la cuenta del dueño,
  // su contraseña recién puesta y un motivo.
  // Ni `COBRO_REPETIDO`, `COBRO_REPETIDO_RESUELTO` ni `RONDA_ATRASADA` (0.3.17):
  // las escribe la migración `cuenta_por_mesa`. Resolver pide PIN de gestión, o
  // la contraseña del dueño, y motivo.
  // Ni `TURNO_PROTEGIDO` (0.3.19): la escribe el disparador que no deja que un
  // aparato atrasado reabra un turno cerrado (H65).
  // Ni `RECEPCION_CORREGIDA`, `INSUMO_TERMINADO` ni `BAJA_DESHECHA` (0.3.22):
  // las escribe la migración `lo_chico_fase_3`. Corregir una recepción pide PIN
  // de gestión y motivo; "Se terminó" en El Comal no pide nada.
  // Ni `AJUSTE_INVENTARIO`, `RECEPCION_MERCANCIA` ni `SE_TERMINO_EN_BARRA`: desde
  // `almacen_no_se_pisa` las escribe la base junto con la existencia que de
  // verdad quedó. Ajustar y contar son administrativas: piden entrar a Mermas o
  // a Ingredientes, y la merma pide motivo.
  // ── La reconexión (0.3.20) ────────────────────────────────────────────────
  // Volver a conectarse no abre ninguna puerta: no pide PIN.
  CORTE_DE_INTERNET: { clase: 'operativa', audita: true },
  RECONEXION_MANUAL: { clase: 'operativa', audita: true },
  RECARGA_MANUAL: { clase: 'operativa', audita: true },
};
