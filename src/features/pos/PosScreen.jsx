import { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAppStore } from '../../store/useAppStore';
import { useSyncStore } from '../../store/useSyncStore';
import { useSessionStore } from '../../store/useSessionStore';
import { useAuthStore } from '../auth/useAuthStore';
import {
  getRolEfectivo,
  claveDePersona,
  getCapacidades,
  puedeVerRuta,
  tieneFlag,
} from '../../lib/Permisos';
import { rutaDeEscape } from '../../lib/Escape';
import {
  ShoppingCart,
  ChefHat,
  CreditCard,
  ArrowLeft,
  Trash2,
  Plus,
  Minus,
  ArrowDownAZ,
  TrendingUp,
  Utensils,
  ReceiptText,
  BellRing,
  Users,
  X,
  Package,
  Percent,
  StickyNote,
  SlidersHorizontal,
  Search,
  Send,
} from 'lucide-react';
import ModalCobro from '../operacion/components/ModalCobro';
import TicketImpresion from './components/TicketImpresion';
import PanelRondas from '../operacion/PanelRondas';
import {
  calcularVenta,
  importeDeLinea,
  totalesDeOrden,
} from '../../lib/Fiscal';
import { metodoDePago, montosDeVenta } from '../../lib/Pago';
import {
  acomodarMenu,
  guardarOrdenElegido,
  leerOrdenElegido,
} from '../../lib/OrdenDelPos';
import { usePosOrdenStore } from '../../store/posOrden';
import { filtrarPorBusqueda } from '../../lib/BusquedaPos';
import {
  fusionarConGuardado,
  firmaDeLineas,
  aplicarDescuentoEnLineas,
  quitarDescuentoEnLineas,
  idDeParte,
  puedeLiberar,
} from '../../lib/OrdenMesa';
import {
  rondasVivasDeMesa,
  estadoDeLineas,
  marcarEntregada,
  regresarAlCarrito,
} from '../../lib/Entregas';
import EstadoDeLinea from '../operacion/EstadoDeLinea';
import {
  verificarStock,
  esPaquete,
  expandirInsumosPaquete,
  tieneElecciones,
  gruposDeEleccion,
  resolverComponentesPaquete,
  construirItemsComanda,
} from '../../lib/Inventario';
import ConfirmacionStockModal from './components/ConfirmacionStockModal';
import DescuentoLineaModal from './components/DescuentoLineaModal';
import { etiquetaDescuento } from '../../lib/Descuentos';
import {
  enviarComanda,
  enviarTicket,
  enviarPreCuenta,
  abrirCajon,
  salioPapel,
  nombreDeEsteDispositivo,
} from '../../lib/Hub';
import { debeImprimirComanda } from '../../lib/Comanda';
import { abrirCajonConRegistro, MOTIVOS } from '../../lib/Cajon';
import {
  gruposDeProducto,
  necesitaEleccion,
  alternar,
  faltantes,
  seleccionCompleta,
  opcionesElegidas,
  lineaConOpciones,
  baseDeLinea,
  textoDeReglas,
  firmaDeLinea,
  repartirPorNota,
} from '../../lib/Modificadores';
import { sesionAutoriza } from '../../lib/Autorizacion';
import { sumarAlCarrito, lineaAlPrecioDeHoy } from '../../lib/PrecioDeLinea';
import {
  siguienteFolio,
  reservaDeFolio,
  SERIE_VENTA,
  SERIE_COMANDA,
} from '../../lib/Folio';
import { siguienteIdVenta, siguienteIdComanda } from '../../lib/IdVenta';
import { franjaAlEscribir } from '../../lib/Franjas';
import {
  franjaDeCarta,
  conPrecioDeCarta,
  seVendeEn,
  sufijoDeCarta,
  nombreDeOtraCarta,
} from '../../lib/Cartas';
import {
  separarCuenta,
  haySeleccion,
  quedaPorFacturar,
  lineasDeCuenta,
  trasCobrarCuenta,
  estaFacturada,
  foliosDelCarrito,
  pendientes,
  deshacerCuenta,
  loQueQuedaTrasPagar,
  CAMPO_FOLIO,
} from '../../lib/CuentasParciales';
import { useAtajos } from '../../hooks/useAtajos';
import { seRegreso } from '../../store/rondas';
import {
  hayAvisoDeCancelacion,
  rondaTerminada,
  hayRondasSinEntregar,
} from '../../lib/Rondas';
import { useCierreConEscape } from '../../hooks/useCierreConEscape';
import {
  useConectividad,
  motivoSinImpresion,
} from '../../hooks/useConectividad';
import PanelAcoplable from '../../components/PanelAcoplable';
import HintsAtajos from '../../components/HintsAtajos';
import BotonAyuda from '../../components/BotonAyuda';
import { OpsButton, OpsModal } from '../../components/ui';
import { cartaDeRuta } from '../../lib/Navegacion';
import { formatoDinero } from '../../lib/Dinero';
import { autorizar } from '../../api/autorizar';
import { useAcoplado } from '../../hooks/useAcoplado';
import AvisoSincronizado from '../../components/AvisoSincronizado';
import { usePermisos } from '../../hooks/usePermisos';
import { useLiberarMesa } from '../../hooks/useLiberarMesa';
import { partirPorEstacion } from '../../lib/Estaciones';
import { asignacionesVigentes, puedeTocarMesa, zonaDe } from '../../lib/Zonas';
import { horaBase, formatoLocal } from '../../lib/Reloj';
import {
  conCuenta,
  conCobro,
  cuentaDeVenta,
  soltarCuenta,
  porConfirmar,
  confirmarLinea,
  atrasoDeCuenta,
  textoDeAtraso,
} from '../../lib/Cuenta';
import { leerCuenta } from '../../api/cuentaDeMesa';
import { esMostrador, pedidoDeMostrador } from '../../lib/Mostrador';

const CARTA_POS = cartaDeRuta('/pos');

// ─── HELPERS DE SANITIZACIÓN Y MATEMÁTICA ──────────────────────────────────
const safeNumber = (val, fallback = 0) => {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number(val);
  return isNaN(n) ? fallback : n;
};

const safePriceString = (val) => {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'string') {
    val = val.replace(',', '.');
  }
  const n = Number(val);
  return isNaN(n) ? 0 : n;
};

const getPrecio = (item) => {
  const v = item?.precio_venta ?? item?.precio ?? item?.precioVenta;
  return safePriceString(v);
};

// ─── COMPONENTE PRINCIPAL ──────────────────────────────────────────────────
export default function PosScreen() {
  // Teléfono o no: el mismo criterio que usa la hoja del carrito.
  const acoplado = useAcoplado();
  const {
    recetas,
    mesas,
    productos,
    getIva,
    showToast,
    configuracion,
    registrarComandaKDS,
    registrarAuditoria,
    turnos,
    roles_permisos,
    modificadores,
    comandas_activas,
    asistencias,
    staff,
  } = useAppStore();

  const {
    enqueueAction,
    llegoALaNube,
    descontarStockVenta,
    registrarVisitaCliente,
    canjearPuntosCliente,
  } = useSyncStore();

  /**
   * El papel de cocina sólo si hace falta.
   *
   * `enqueueAction` devuelve el id de la tarea; `llegoALaNube` espera un poco a
   * ver si sube. Si subió, el KDS ya la tiene por realtime y el papel sobra —
   * salvo que el local no tenga pantallas, que es lo que dice el ajuste.
   *
   * Nada de esto bloquea al mesero: se resuelve en segundo plano mientras la
   * comanda ya viajó al KDS y quedó en Dexie.
   */
  const imprimirComandaSiHaceFalta = (comanda, idTarea) => {
    void (async () => {
      const modo = configuracion?.imprimir_comandas || 'siempre';
      // Con `siempre` no se espera a nadie: el papel sale ya, que es lo que
      // necesita una cocina sin pantalla.
      // `llegoALaNube?.()` — un store simulado puede no traerlo. Sin la guarda,
      // no imprimir una comanda se convertiría en un error no capturado.
      const llego =
        modo === 'sin_nube' && typeof llegoALaNube === 'function'
          ? await llegoALaNube(idTarea)
          : false;
      if (!debeImprimirComanda(modo, llego) || seRegreso(comanda.id)) return;

      const r = await enviarComanda(comanda, configuracion);
      if (!r?.ok && r?.total > 0) {
        showToast(avisoDeImpresion('La comanda'), 'info');
      }
    })();
  };
  const { user } = useAuthStore();
  const { persona, cap: capPos } = usePermisos();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const liberarMesa = useLiberarMesa();

  const mesaId = searchParams.get('mesa');
  const mesaActual = useMemo(
    () => (mesas || []).find((m) => String(m.id) === String(mesaId)),
    [mesas, mesaId],
  );
  const isMesa = Boolean(mesaActual);

  // `isMesa` es «hay una cuenta guardada», y también lo cumple el pedido de
  // Mostrador que un mesero mandó a la caja (0.3.22). Lo que es de una mesa del
  // salón —producción, papel de la cuenta, a qué mesa va la venta— pregunta por
  // `esDeSalon`.
  const esPedidoMostrador = esMostrador(mesaActual);
  const esDeSalon = isMesa && !esPedidoMostrador;

  // Por la capacidad y no por el nombre del puesto (H67): el Capitán de Meseros
  // cobra, y un mesero no cobra tampoco en Mostrador.
  const puedeCobrarAqui = tieneFlag(capPos, 'cobra');

  // Capacidades de QUIEN está usando la pantalla: el empleado del PIN si lo hay,
  // y si no la cuenta del aparato. Sólo se usan para calcular la salida.
  const capDeLaSesion = useMemo(() => {
    const empleado = useSessionStore.getState().empleadoActivo;
    return getCapacidades(
      getRolEfectivo(empleado || user),
      useAppStore.getState().roles_permisos,
    );
  }, [user]);

  // Salida del POS por rol (deuda #1 del traspaso): navigate(-1) era ambiguo
  // para quien aterriza DIRECTO en /pos (historial vacío) y /dashboard
  // hardcodeado expulsaba a roles cuyo guard lo rechaza. Regla:
  //  - En mesa → volver al mapa de mesas (origen natural del flujo).
  //  - Mostrador → lo que diga `lib/Escape.js`.
  //
  // El `?? '/mesas'` de antes tapaba el mismo agujero que encerró al barista en
  // el KDS —un destino que es la propia pantalla—, pero lo tapaba SUPONIENDO que
  // todo el mundo puede abrir `/mesas`. Un rol futuro con `['pos']` y nada más
  // se habría quedado igual de atrapado. Ahora la salida se calcula en un solo
  // sitio y se prueba contra roles que todavía no existen.
  const salirDelPos = () => {
    // El mapa de mesas es el origen natural del flujo, pero sólo vale como
    // salida si este rol puede abrirlo.
    if (isMesa && puedeVerRuta(capDeLaSesion, '/mesas')) {
      navigate('/mesas');
      return;
    }
    navigate(rutaDeEscape({ cap: capDeLaSesion, rutaActual: '/pos' }));
  };

  const [carrito, setCarrito] = useState([]);
  // null: nadie ha tocado una; abre en la que toque (`acomodarMenu`).
  const [categoriaTocada, setCategoriaTocada] = useState(null);
  const [ordenCatalogo, setOrdenCatalogo] = useState(leerOrdenElegido);
  const filasDeOrden = usePosOrdenStore((s) => s.filas);
  // Lo tecleado en el buscador (0.3.3). Mientras haya algo, la categoría se
  // ignora y se busca en todo; al borrarlo, vuelve la categoría que había.
  const [busqueda, setBusqueda] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [showModalCobro, setShowModalCobro] = useState(false);

  // Sólo se mira en pantallas estrechas: en tablet y escritorio el carrito es
  // una columna fija y nunca se cierra. Ver `PanelAcoplable`.
  const [carritoAbierto, setCarritoAbierto] = useState(false);
  const [mostrarGateStock, setMostrarGateStock] = useState(false);
  const [subsVenta, setSubsVenta] = useState({});
  // Gate de inventario: 'cobro' (venta directa) o 'produccion' (mesa → A Producción).
  const [gateContext, setGateContext] = useState('cobro');
  const [gateItems, setGateItems] = useState([]); // delta a producir (modo producción)

  // Aviso de rondas sin entregar: modal PROPIO (window.confirm está vetado).
  const [modalRondasPendientes, setModalRondasPendientes] = useState(false);

  // ── CUENTA CERRADA ───────────────────────────────────────────────────────
  // Una vez impresa la cuenta, la mesa deja de aceptar cambios. Hasta ahora
  // `por_cobrar` sólo pintaba la mesa distinta en el mapa y NADIE lo consultaba:
  // el mesero podía seguir agregando platillos a una cuenta que el cliente ya
  // tenía en la mano, y el papel dejaba de coincidir con lo que se iba a cobrar.
  //
  // Sólo aplica al flujo de un solo papel. Con `precuenta_y_ticket` el papel que
  // se llevó era una propuesta y añadir después es legítimo: el ticket definitivo
  // sale al cobrar y recoge lo que haya.
  const cuentaCerrada =
    esDeSalon &&
    mesaActual?.estado === 'por_cobrar' &&
    (configuracion?.flujo_cuenta || '') === 'ticket_final';

  // Copia en vuelo, para apagar su botón. Una a la vez: dos pulsaciones
  // seguidas son el error caro aquí — gastan número de copia y papel.
  const [reimprimiendoCuenta, setReimprimiendoCuenta] = useState(false);
  // Candado del botón «Imprimir» del ticket recién cobrado: ahora ese papel va
  // a la cola del hub y tarda, y dos clics seguidos gastarían un número de
  // copia que el hub descartaría sin decir nada.
  const [reimprimiendoTicket, setReimprimiendoTicket] = useState(false);
  // Cuadro de «¿cuántas personas?». Se abre solo, al pedir la cuenta de una
  // mesa a la que nadie le puso el número. `null` = cerrado.
  const [modalComensales, setModalComensales] = useState(null);
  // ── CUENTAS PARCIALES (§F) ────────────────────────────────────────────────
  // `modalParcial` es la selección de unidades que se está armando; `null` =
  // cerrado. `cuentaACobrar` es el folio de la cuenta que se está pagando: con
  // él puesto, el cobro NO vuelve a preguntar qué se cobra, porque eso ya lo
  // dice el papel que el cliente tiene delante.
  const [modalParcial, setModalParcial] = useState(null);
  const [cuentaACobrar, setCuentaACobrar] = useState(null);
  // Este cuadro se pinta con un `div` suelto y no con `OpsModal`, así que no
  // hereda el Escape de los componentes base: se le pone aquí. Sin esto, la
  // tecla llegaba a los atajos del POS y te SACABA de la pantalla con la
  // selección a medias.
  useCierreConEscape(() => setModalParcial(null), modalParcial !== null);
  const [pinReapertura, setPinReapertura] = useState('');
  const [pinReaperturaError, setPinReaperturaError] = useState('');
  const [pidiendoReapertura, setPidiendoReapertura] = useState(false);

  /**
   * Rechaza una acción sobre una cuenta ya entregada.
   *
   * Devuelve `true` si la acción NO debe seguir. Se llama al principio de cada
   * mutación del carrito en vez de esconder los botones: un botón que
   * desaparece no explica nada, y el mesero acaba pensando que la app se rompió.
   * Así el aviso dice qué pasa y dónde está la salida.
   */
  const bloqueadoPorCuenta = () => {
    if (!cuentaCerrada) return false;
    showToast(
      'La cuenta ya se imprimió. Para agregar algo, reábrela con PIN.',
      'info',
    );
    return true;
  };

  /**
   * Reabre una cuenta ya entregada.
   *
   * ── POR QUÉ EL BLOQUEO NECESITA LLAVE ───────────────────────────────────
   * El cliente que pide la cuenta y luego pide un café pasa todo el tiempo. Sin
   * salida, el mesero se queda atascado con un cliente delante y el bloqueo
   * deja de proteger para empezar a estorbar — y lo que se estorba a esa hora
   * se acaba resolviendo saltándose el sistema.
   *
   * La capacidad es `autoriza_descuentos` y no `gestion`: es la que ya
   * significa «autoriza una excepción EN LA MESA», y la tienen Admin, Gerente y
   * Capitán de Meseros. `gestion` dejaría fuera al Capitán, que es justamente
   * quien está en el piso cuando esto ocurre.
   *
   * Quien ya tiene la capacidad no teclea nada: pedirle al encargado que se
   * autorice a sí mismo es fricción sin ganancia. Ver `sesionAutoriza`.
   */
  const puedeReabrirSinPin = sesionAutoriza({
    usuario: user,
    roles_permisos,
    flag: 'autoriza_descuentos',
  });

  const reabrirCuenta = (autorizador) => {
    const mesaReabierta = {
      ...mesaActual,
      estado: 'ocupada',
      // El folio NO se toca. El cliente tiene ese número en la mano; una cuenta
      // reabierta sigue siendo la misma cuenta, y darle otro folio dejaría dos
      // papeles distintos para un solo consumo.
      orden_actual: { ...(mesaActual?.orden_actual || {}) },
    };
    enqueueAction('mesas', 'upsert', mesaReabierta);
    useAppStore.setState((prev) => ({
      mesas: prev.mesas.map((m) =>
        m.id === mesaActual.id ? mesaReabierta : m,
      ),
    }));

    registrarAuditoria?.({
      fecha: horaBase().toISOString(),
      usuario: autorizador?.nombre || user?.nombre || 'Gestión',
      accion: 'REAPERTURA_CUENTA',
      modulo: 'POS',
      nivel: 'warning',
      detalles:
        `Mesa ${mesaActual?.nombre ?? mesaActual?.id} reabierta tras imprimir la cuenta` +
        `${mesaActual?.orden_actual?.folio ? ` (folio ${mesaActual.orden_actual.folio})` : ''}. ` +
        `Autorizó: ${autorizador?.nombre || user?.nombre || 'sesión con permiso'}.`,
    });

    setPidiendoReapertura(false);
    setPinReapertura('');
    setPinReaperturaError('');
    showToast('Cuenta reabierta. Se puede volver a agregar.', 'success');
  };

  const intentarReabrir = () => {
    if (puedeReabrirSinPin) {
      reabrirCuenta(null);
      return;
    }
    setPinReapertura('');
    setPinReaperturaError('');
    setPidiendoReapertura(true);
  };

  const confirmarReapertura = async () => {
    const quien = await autorizar({
      pin: pinReapertura,
      flag: 'autoriza_descuentos',
    });
    if (!quien) {
      setPinReaperturaError('PIN inválido para reabrir la cuenta.');
      setPinReapertura('');
      return;
    }
    reabrirCuenta(quien);
  };

  // ── NADIE COBRA SIN CAJA ABIERTA (H38, barrida del 01-dic) ─────────────
  // Chris: «nadie debe de cobrar sin turno abierto». Medido: la venta
  // `AZULHH-V-000029` se cobró en la caja a las 20:10 con `turno_id` vacío,
  // entre un cierre y la siguiente apertura. Esa venta no entra en ningún
  // corte: el dinero está en el cajón y ningún Z lo espera.
  //
  // La guarda de ruta (`TurnoRoute`) no lo impedía: deja pasar a los roles con
  // `exento_turno`, que es justo quien está en la caja. Y no debe impedirlo
  // ella: exento de turno quiere decir que puede ENTRAR sin caja abierta (a
  // revisar, a configurar), no que pueda cobrar. Por eso la regla vive en el
  // cobro, sin excepción por rol.
  //
  // Se lee el almacén en el momento del toque, no lo que pintó la pantalla:
  // el turno puede cerrarse en otro aparato mientras ésta sigue abierta.
  const hayCajaParaCobrar = () => {
    const abierto = (useAppStore.getState().turnos || []).some(
      (t) => t.estado === 'abierto',
    );
    if (!abierto) {
      showToast(
        'No hay caja abierta. Abre la caja para poder cobrar.',
        'warning',
      );
    }
    return abierto;
  };

  // ── ¿SIGUE VIVA ESTA CUENTA? (H42, 0.3.17) ───────────────────────────────
  // Un teléfono que perdió la red un rato enseña la mesa de hace un rato.
  // Antes de cobrarla o de mandarle una ronda se le pregunta a la base. Sin
  // red, o si no contesta en 3 segundos, se sigue: si resultó repetido, la base
  // lo marca al subir y la caja lo revisa en el corte.
  const [avisoAtraso, setAvisoAtraso] = useState('');
  const ordenAlCobrar = useRef(null);
  useEffect(() => {
    if (showModalCobro) ordenAlCobrar.current = mesaActual?.orden_actual;
    // Sólo al abrir: lo que cambie después es justo lo que hay que notar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showModalCobro]);
  const avisarSiVaAtrasado = async ({ alCobrar = false } = {}) => {
    if (!isMesa) return false;
    // Contra lo que se está viendo. Al cobrar, lo que había al abrir el cuadro:
    // si otro la cobra con el cuadro abierto, realtime vacía la mesa por debajo
    // y se estaría confirmando un cobro de $0.
    const vista = alCobrar
      ? { ...mesaActual, orden_actual: ordenAlCobrar.current }
      : mesaActual;
    const enBase = await leerCuenta(
      mesaActual.id,
      vista.orden_actual?.cuenta_id,
    );
    // Después de esperar: realtime pudo ponerla al día mientras tanto.
    const mesa =
      (useAppStore.getState().mesas || []).find(
        (m) => String(m.id) === String(mesaActual.id),
      ) || mesaActual;
    const atraso =
      atrasoDeCuenta(vista, enBase, {
        haySinSubir: useSyncStore.getState().pendingTasks > 0,
        alCobrar,
      }) ||
      // Sin respuesta, o con algo por subir, vale lo que ya llegó aquí: con el
      // cuadro abierto sólo otro aparato pudo cambiar la mesa.
      (alCobrar
        ? atrasoDeCuenta(vista, { mesa, ventas: [] }, { alCobrar })
        : null);
    if (!atraso) return false;
    // Otro aparato ya cobró o quitó este pedido: de él no queda ni la fila. Lo
    // que sigue (avisar y salir) lo hace el efecto de `pedidoALaVista`.
    if (esPedidoMostrador && !enBase?.mesa?.orden_actual) {
      useAppStore.setState((prev) => ({
        mesas: (prev.mesas || []).filter(
          (m) => String(m.id) !== String(mesa.id),
        ),
      }));
      return true;
    }
    useAppStore.setState((prev) => ({
      mesas: (prev.mesas || []).map((m) =>
        String(m.id) === String(mesa.id) ? { ...m, ...enBase?.mesa } : m,
      ),
    }));
    setAvisoAtraso(
      textoDeAtraso(atraso, {
        mesa,
        enBase: enBase || { mesa, ventas: [] },
        hora: (f) => formatoLocal(f, { hour: 'numeric', minute: '2-digit' }),
        dinero: formatoDinero,
      }),
    );
    return true;
  };

  // ── EL PEDIDO DE MOSTRADOR QUE ESPERA EN LA CAJA (0.3.22) ────────────────
  const [quitandoPedido, setQuitandoPedido] = useState(false);
  const sacarPedido = (pedido) => {
    pedidoALaVista.current = null;
    enqueueAction('mesas', 'delete', { id: pedido.id });
    useAppStore.setState((prev) => ({
      mesas: prev.mesas.filter((m) => String(m.id) !== String(pedido.id)),
    }));
  };
  // Si otro aparato lo cobra mientras éste lo tiene abierto, la fila
  // desaparece. Sin esto la pantalla se quedaría en un Mostrador vacío, y con
  // el cuadro de cobro abierto se confirmaría una venta de $0.
  const pedidoALaVista = useRef(null);
  useEffect(() => {
    if (esPedidoMostrador) {
      pedidoALaVista.current = mesaActual;
      return;
    }
    const antes = pedidoALaVista.current;
    pedidoALaVista.current = null;
    if (!antes || String(antes.id) !== String(mesaId)) return;
    showToast(
      `${antes.nombre}: ya se cobró o se quitó en otro aparato.`,
      'warning',
    );
    navigate('/mesas');
  }, [esPedidoMostrador, mesaActual, mesaId, navigate, showToast]);
  const quitarPedido = () => {
    setQuitandoPedido(false);
    if (!esPedidoMostrador) return;
    sacarPedido(mesaActual);
    registrarAuditoria?.({
      fecha: horaBase().toISOString(),
      usuario: persona?.nombre || user?.nombre || 'Sin identificar',
      accion: 'MOSTRADOR_QUITADO',
      modulo: 'POS',
      nivel: 'warning',
      detalles: `${mesaActual.nombre} se quitó sin cobrar: ${formatoDinero(mesaActual.orden_actual.total)}.`,
    });
    showToast(`${mesaActual.nombre} se quitó.`, 'info');
    navigate('/mesas');
  };

  /** Lo que mandó un aparato atrasado: nadie lo cobra hasta que se confirme. */
  const faltaConfirmar = () => {
    const n = porConfirmar(carrito).length;
    if (n === 0) return false;
    showToast(
      'Hay productos por confirmar. Di si son de esta mesa antes de seguir.',
      'warning',
    );
    return true;
  };

  const continuarCobro = () => {
    setModalRondasPendientes(false);
    // MESA: el inventario ya se corroboró y descontó al mandar A PRODUCCIÓN.
    // El cobro no vuelve a tocar stock → va directo al modal de cobro.
    if (esDeSalon) {
      setShowModalCobro(true);
      return;
    }
    // VENTA DIRECTA: se vende y se corrobora inventario aquí (antes de cobrar).
    const problemas = verificarStock(carrito, productos, subsVenta);
    setGateContext('cobro');
    if (problemas.length > 0) setMostrarGateStock(true);
    else setShowModalCobro(true);
  };

  // ── LAS ACCIONES DE LA CUENTA PARCIAL ────────────────────────────────────
  const abrirParcial = () => {
    if (!isMesa || !quedaPorFacturar(carrito)) return;
    setModalParcial({});
  };

  const cambiarUnidadesParcial = (linea, delta) => {
    setModalParcial((prev) => {
      const actual = safeNumber(prev?.[linea.id], 0);
      const tope = safeNumber(linea.cantidad, 0);
      const nueva = Math.min(Math.max(actual + delta, 0), tope);
      const copia = { ...(prev || {}) };
      if (nueva > 0) copia[linea.id] = nueva;
      else delete copia[linea.id];
      return copia;
    });
  };

  const confirmarParcial = () => {
    const seleccion = modalParcial || {};
    setModalParcial(null);
    // Pasa por el mismo camino que la cuenta entera: mismo folio reservado,
    // misma auditoría, mismo papel. Lo único distinto es qué líneas lleva.
    handlePedirCuenta({ seleccion });
  };

  /** Cobrar una cuenta ya impresa: se paga lo que dice ESE papel. */
  const cobrarCuenta = (folio) => {
    if (!hayCajaParaCobrar() || faltaConfirmar()) return;
    setCuentaACobrar(folio);
    setShowModalCobro(true);
  };

  /** Devolver un grupo al carrito común, antes de que pague. */
  const deshacerCuentaParcial = (folio) => {
    setCarrito((prev) => deshacerCuenta(prev, folio));
    registrarAuditoria?.({
      accion: 'CUENTA_PARCIAL_DESHECHA',
      modulo: 'POS',
      nivel: 'warning',
      detalles: `Folio ${folio} devuelto al carrito en ${mesaActual?.nombre ?? mesaActual?.id}. El papel impreso queda sin venta.`,
    });
    showToast(`Cuenta ${folio} deshecha. Ese papel ya no vale.`, 'info');
  };

  const intentarCobrar = () => {
    if (!hayCajaParaCobrar() || faltaConfirmar()) return;
    // Aviso si hay rondas en producción/listas que aún no se entregan a la mesa.
    if (
      isMesa &&
      hayRondasSinEntregar(
        useAppStore.getState().comandas_activas,
        mesaActual.id,
      )
    ) {
      setModalRondasPendientes(true);
      return;
    }
    continuarCobro();
  };
  const [ticketGenerado, setTicketGenerado] = useState(null);

  // ── EL CARRITO SE REHACE DESDE LA MESA, SIN BORRAR LO NO MANDADO (0.3.3) ──
  // Este efecto corre cada vez que la mesa cambia en el almacén: la abre otro
  // aparato, alguien le pone una cortesía, un traspaso. Hasta la 0.3.2
  // reemplazaba el carrito entero con lo guardado, y lo que el mesero había
  // agregado aquí y todavía no mandaba **desaparecía sin aviso** (medido en
  // campo el 19-nov con el contador de comensales). Ahora, mientras sea la
  // misma mesa, lo guardado se fusiona con lo que esta pantalla tiene sin
  // mandar (`fusionarConGuardado`). Al cambiar de mesa sí se empieza de cero:
  // lo de la otra mesa no es de ésta.
  //
  // Al regresar una ronda (0.3.21) puede llegar tarde el aviso de cuando se
  // mandó. Tomarlo por bueno la da por enviada otra vez, y el aviso siguiente,
  // ya sin ella, la borra del carrito. Las copias de antes de regresar se
  // recuerdan y no se atienden.
  //
  // Se acomoda al pintar y no en un efecto: con el efecto, la mesa nueva se
  // pintaba primero un instante con el carrito de la anterior.
  const [delCarrito, setDelCarrito] = useState(null);
  const [copiasViejas, setCopiasViejas] = useState([]);
  if (delCarrito?.mesaId !== mesaId || delCarrito?.mesa !== mesaActual) {
    const misma = delCarrito?.mesaId === mesaId;
    setDelCarrito({ mesaId, mesa: mesaActual });
    if (!misma) setCopiasViejas([]);
    if (!isMesa) {
      setCarrito([]);
    } else {
      const guardados = (mesaActual?.orden_actual?.items || []).map((item) => ({
        ...item,
        precio: safePriceString(item?.precio),
        cantidad: safeNumber(item?.cantidad, 1),
        cantidad_enviada: safeNumber(item?.cantidad_enviada, 0),
      }));
      if (!misma) setCarrito(guardados);
      else if (!copiasViejas.includes(firmaDeLineas(guardados)))
        setCarrito((prev) => fusionarConGuardado(guardados, prev));
    }
  }

  // La mesa que quedó ocupada en $0 (H46).
  const sePuedeLiberar =
    esDeSalon &&
    puedeLiberar(
      mesaActual,
      rondasVivasDeMesa(comandas_activas, mesaActual?.id),
    );

  // ── LA CARTA VIGENTE (09-oct) ─────────────────────────────────────────────
  // Con las franjas encendidas, la caja enseña sólo lo que se vende en esta
  // mitad del día y con su precio (lib/Cartas.js). El reloj se refresca cada
  // medio minuto para que a las 2:00 cambie sola, sin recargar. El precio que
  // se COBRA no sale de aquí sino del instante del toque (agregarAlCarrito).
  const [ahoraCarta, setAhoraCarta] = useState(() => horaBase());
  useEffect(() => {
    const t = setInterval(() => setAhoraCarta(horaBase()), 30000);
    return () => clearInterval(t);
  }, []);
  const franjaCarta = franjaDeCarta(configuracion, ahoraCarta, turnos);

  // ── VENDER DE LA OTRA CARTA (10-oct) ──────────────────────────────────────
  // AZUL a veces vende un jugo de la mañana en la tarde, o una cerveza en la
  // mañana. Un botón junto a las categorías enseña también la otra carta, con
  // cada producto marcado. Se guarda EN QUÉ franja se abrió y no un sí/no:
  // así se apaga solo cuando cambia la carta, y nadie se queda con todo
  // revuelto toda la tarde por un jugo que pidieron a las 2:30.
  // El precio es el de siempre (`conPrecioDeCarta` con la franja vigente): un
  // producto «sólo en la mañana» no tiene precio de tarde.
  const [otraCartaEn, setOtraCartaEn] = useState(null);
  const verOtraCarta = franjaCarta != null && otraCartaEn === franjaCarta;
  const otraCarta = nombreDeOtraCarta(franjaCarta);
  const hayOtraCarta = (recetas || []).some((r) => !seVendeEn(r, franjaCarta));
  const menuList = (recetas || []).filter(
    (r) => verOtraCarta || seVendeEn(r, franjaCarta),
  );
  const {
    pestanas,
    activa: categoriaActiva,
    enPantalla,
  } = acomodarMenu({
    menu: menuList,
    filas: filasDeOrden,
    franja: franjaCarta,
    orden: ordenCatalogo,
    inicial: configuracion?.pos_categoria_inicial,
    elegida: categoriaTocada,
  });
  const productosFiltrados = busqueda.trim()
    ? filtrarPorBusqueda(menuList, busqueda)
    : enPantalla;

  // Las DOS conectividades. Aquí sólo interesa la local: sin hub no hay papel,
  // pero la venta se registra igual y sincroniza por su cuenta.
  const { local, comprobandoLocal } = useConectividad();

  /**
   * Qué decirle al mesero cuando el papel no sale.
   *
   * Los mensajes que había mentían en el caso más común. «La comanda quedó en
   * la cola de impresión» es falso si el teléfono está fuera de rango: no quedó
   * en ninguna cola, el POST ni siquiera salió del aparato. Y «revisa la
   * impresora» manda a mirar un aparato que está perfectamente — el que se
   * movió fue el teléfono.
   *
   * La diferencia importa porque cada mensaje pide una acción distinta: uno
   * dice «espera», otro «ve a ver la impresora» y el correcto dice «acércate».
   */
  const avisoDeImpresion = (
    queNoSalio,
    { resultado = null, yaQuedo = 'La venta sí quedó registrada.' } = {},
  ) => {
    // ── EL TERCER CASO, AÑADIDO EL 18-AGO ─────────────────────────────────
    // El hub contestó bien y AUN ASÍ tiró el documento, por id ya impreso.
    // `imprimir()` devuelve `ok: true` ahí —y hace bien, un reenvío por wifi
    // no es un fallo— así que este aviso ni siquiera se estaba enseñando. Y
    // cuando se enseñe, «quedó en la cola» sería mentira: no quedó en ninguna.
    // Es un problema nuestro, no de la red ni del aparato, y por eso manda a
    // soporte y no a mirar la impresora.
    if (resultado?.ok && resultado?.estado === 'duplicado') {
      return `${queNoSalio} no salió: el hub ya tenía ese documento y lo descartó. Avisa a soporte.`;
    }
    const motivo = motivoSinImpresion({ local, comprobandoLocal });
    return motivo
      ? `${motivo}: ${queNoSalio} no se imprimió. ${yaQuedo}`
      : `${queNoSalio} quedó en la cola de impresión.`;
  };

  const ivaRaw = safeNumber(getIva?.(), 0.16);
  const preciosIncluyenIva = configuracion?.precios_incluyen_iva ?? true;

  // El descuento de línea viaja al motor: es el motor quien decide cómo afecta
  // a la base gravable, no la pantalla.
  const lineasCarrito = carrito.map((i) => ({
    precio: getPrecio(i),
    cantidad: safeNumber(i?.cantidad, 0),
    descuento: i?.descuento ?? null,
  }));
  const {
    subtotal,
    iva: totalIva,
    total: granTotal,
  } = calcularVenta({
    items: lineasCarrito,
    ivaRate: ivaRaw,
    preciosIncluyenIva,
  });

  /**
   * El total de una cuenta ya impresa.
   *
   * Sale del mismo motor que todo lo demás. Guardar el total junto al folio
   * habría sido más rápido y sería el principio de la segunda fuente de
   * verdad: si alguien edita una línea, el número guardado se queda viejo.
   */
  const totalDeCuenta = (folio) =>
    calcularVenta({
      items: lineasDeCuenta(carrito, folio).map((i) => ({
        precio: getPrecio(i),
        cantidad: safeNumber(i?.cantidad, 0),
        descuento: i?.descuento ?? null,
      })),
      ivaRate: ivaRaw,
      preciosIncluyenIva,
    }).total;

  // ─── ACCIONES DEL CARRITO ────────────────────────────────────────────────
  // Aquí había un contador +/− de comensales en la cabecera del carrito. Se
  // quitó en la 0.3.3: cada toque reescribía la mesa, el carrito se rehacía
  // desde lo guardado y **se borraba lo que el mesero no había mandado**
  // (medido en campo por Chris el 19-nov). Y el número ya se pide donde sirve,
  // al pedir la cuenta (ver `handlePedirCuenta`).

  // PAQUETE CON ELECCIONES: el mesero elige 1 opción por grupo antes de que
  // el combo entre al carrito. { paquete, seleccion: {grupo: recetaId} } | null
  const [modalElecciones, setModalElecciones] = useState(null);

  // MODIFICADORES Y NOTA: «¿cómo lo quiere?». Se abre solo cuando el platillo
  // tiene grupos atados; para poner una nota suelta se abre a mano desde la
  // línea del carrito (ver `abrirNotaDeLinea`).
  //
  // Por qué NO se abre para todo: si cada producto pidiera confirmación, un
  // refresco costaría dos toques en vez de uno y el POS dejaría de servir en
  // una barra con cola. Los grupos obligatorios sí lo justifican — son la única
  // forma de que «obligatorio» signifique algo, porque una vez que la línea
  // entró al carrito ya no se puede exigir nada.
  //
  // { producto, seleccion, nota, lineaId } | null   (lineaId ⇒ editando)
  const [modalMods, setModalMods] = useState(null);

  const gruposDelModal = useMemo(
    () =>
      modalMods ? gruposDeProducto(modalMods.producto, modificadores) : [],
    [modalMods, modificadores],
  );

  const agregarAlCarrito = (delMenu) => {
    if (bloqueadoPorCuenta()) return;
    // El precio de la carta se fija AHORA, con la hora del toque: una mesa del
    // desayuno que pide otra agua a las 2:10 la paga con precio de la tarde.
    const producto = conPrecioDeCarta(
      delMenu,
      franjaDeCarta(configuracion, horaBase(), turnos),
    );
    // Una línea de tarde lleva su propio id: si no, la segunda agua se
    // fundiría con la de la mañana y saldría al precio de aquélla.
    const sufijo = sufijoDeCarta(producto);
    // Paquete con grupos "elige 1 de N" → primero se resuelven las elecciones.
    if (esPaquete(producto) && tieneElecciones(producto)) {
      setModalElecciones({ paquete: producto, seleccion: {} });
      return;
    }
    // Platillo con modificadores → «¿cómo lo quiere?» antes de entrar.
    if (necesitaEleccion(producto, modificadores)) {
      setModalMods({ producto, seleccion: {}, nota: '', lineaId: null });
      return;
    }
    const productoSanitizado = {
      ...producto,
      ...(sufijo
        ? { id: `${producto.id}${sufijo}`, receta_id: producto.id }
        : {}),
      precio: getPrecio(producto),
      cantidad_enviada: 0,
      // PAQUETE: insumos expandidos AL VUELO desde las recetas componentes
      // vivas (nunca desnormalizados). El item viaja con el shape que el
      // motor de stock y el gate de sustituciones ya entienden.
      ...(esPaquete(producto)
        ? { insumos: expandirInsumosPaquete(producto, recetas) }
        : {}),
    };
    // Se suma a la línea de su mismo precio: si el dueño lo subió con la mesa
    // abierta, lo pedido antes se queda como estaba (H57).
    setCarrito((prev) => sumarAlCarrito(prev, productoSanitizado));
  };

  const confirmarElecciones = () => {
    if (!modalElecciones) return;
    const { paquete, seleccion } = modalElecciones;
    const grupos = gruposDeEleccion(paquete);
    if (grupos.some((g) => seleccion[g.grupo] == null)) return;

    // Componentes RESUELTOS (fijos + elegidos): con ellos se expande el
    // inventario y el KDS pinta el desglose real de ESTE combo.
    const resueltos = resolverComponentesPaquete(paquete, seleccion);
    const insumos = expandirInsumosPaquete(
      { ...paquete, componentes: resueltos },
      recetas,
    );
    // Línea de carrito por COMBINACIÓN: dos combos con elecciones distintas
    // son líneas distintas (id compuesto estable = paqueteId + elecciones).
    const firma = grupos
      .map((g) => `${g.grupo}=${seleccion[g.grupo]}`)
      .join('|');
    const lineId = `${paquete.id}:${firma}${sufijoDeCarta(paquete)}`;

    const item = {
      ...paquete,
      id: lineId,
      receta_id: paquete.id,
      componentes: resueltos,
      elecciones: seleccion,
      insumos,
      precio: getPrecio(paquete),
      cantidad_enviada: 0,
    };
    setCarrito((prev) => sumarAlCarrito(prev, item));
    setModalElecciones(null);
  };

  /**
   * Abre el mismo cuadro para una línea que YA está en el carrito — es la vía
   * para poner una nota a un producto sin grupos («sin hielo»), y para
   * corregirse.
   *
   * ── LO QUE SE BLOQUEA, Y LO QUE NO ────────────────────────────────────────
   * Reescribir la nota de unas unidades que ya están en la plancha no cambia
   * el papel que el cocinero tiene en la mano: la pantalla diría una cosa y la
   * cocina estaría haciendo otra. Eso sigue prohibido.
   *
   * Lo que ANTES estaba mal era el alcance. La guarda miraba
   * `cantidad_enviada > 0` y con eso frenaba la línea entera, aunque sólo una
   * parte hubiera salido — y ése es el caso normal: mandas una pizza, más
   * tarde tocas Pizza otra vez (se funde en la misma línea, «2x, Enviado 1») y
   * quieres que la segunda lleve «sin cebolla». Quedabas atrapado: la única
   * vía para la nota era esta línea, y esta línea estaba cerrada.
   *
   * Ahora se abre mientras quede algo sin enviar, y al confirmar la línea SE
   * PARTE (ver `confirmarModificadores`). Sólo cuando no queda nada libre se
   * frena, y el aviso dice qué hacer en vez de sólo decir que no.
   */
  const abrirNotaDeLinea = (item) => {
    if (bloqueadoPorCuenta()) return;
    const enviadas = safeNumber(item.cantidad_enviada, 0);
    const libres = safeNumber(item.cantidad, 0) - enviadas;
    if (libres <= 0) {
      showToast(
        enviadas > 0
          ? 'Todas esas unidades ya están en cocina. Agrega otra con el + y ponle la nota a ésa.'
          : 'Esa línea no tiene unidades a las que ponerles nota.',
        'error',
      );
      return;
    }
    setModalMods({
      producto: item,
      seleccion: item.seleccion_mods || {},
      // La nota arranca en blanco cuando la línea se va a partir: lo que se
      // está anotando son las unidades NUEVAS, no las que ya salieron, y
      // heredar el texto de las viejas invita a creer que se está corrigiendo
      // aquéllas.
      nota: enviadas > 0 ? '' : item.nota || '',
      lineaId: item.id,
      // Cuántas unidades se van a mover. La lee el cuadro para avisar.
      libres: enviadas > 0 ? libres : 0,
    });
  };

  const confirmarModificadores = () => {
    if (!modalMods) return;
    const { producto, seleccion, nota, lineaId } = modalMods;
    if (!seleccionCompleta(gruposDelModal, seleccion)) return;

    const notaLimpia = String(nota || '').trim();
    const elegidas = opcionesElegidas(gruposDelModal, seleccion);
    // El id de línea lleva DENTRO la selección y la nota. Sin eso, una
    // hamburguesa término medio y otra bien cocida se fundirían en «2x
    // Hamburguesa» y la cocina sacaría dos iguales; el mesero no se entera
    // hasta que el cliente devuelve el plato.
    const lineId =
      firmaDeLinea(producto.receta_id ?? producto.id, seleccion, notaLimpia) +
      sufijoDeCarta(producto);

    // Lo que las opciones le hacen a la línea: el precio de los extras y sus
    // insumos. Se parte SIEMPRE de la base: si el cuadro se reabrió sobre una
    // línea que ya tenía extras, `producto` es esa línea (ver `baseDeLinea`).
    const { precioBase, insumos: insumosBase } = baseDeLinea(
      producto,
      getPrecio(producto),
    );
    const conOpciones = lineaConOpciones({
      precioBase,
      insumos: insumosBase,
      elegidas,
    });

    const base = {
      ...producto,
      id: lineId,
      receta_id: producto.receta_id ?? producto.id,
      // `precio_venta` TAMBIÉN se pisa, y no es redundante: `getPrecio()` lo
      // lee ANTES que `precio`, y la línea lo hereda del catálogo por el
      // spread. Con sólo `precio`, el cobro, la pre-cuenta y el trigger del
      // servidor volverían al precio de lista y el extra saldría gratis, sin
      // error. El precio de catálogo queda en `precio_base`.
      precio: conOpciones.precio,
      precio_venta: conOpciones.precio,
      precio_base: conOpciones.precio_base,
      precio_extras: conOpciones.precio_extras,
      insumos: conOpciones.insumos,
      insumos_base: insumosBase,
      nota: notaLimpia,
      // La selección cruda se guarda para poder reabrir el cuadro tal y como
      // se dejó; `modificadores` es la forma aplanada que leen la comanda, el
      // KDS y el ticket.
      seleccion_mods: seleccion,
      modificadores: elegidas,
    };

    // El reparto vive en `lib/Modificadores.js` y tiene sus propias pruebas:
    // es aritmética sobre el carrito —cuántas unidades se mueven a la nota
    // nueva y cuántas se quedan en cocina— y un error aquí se cobra en la
    // cuenta del cliente, no en la pantalla.
    setCarrito((prev) => repartirPorNota(prev, { lineaId, lineId, base }));
    setModalMods(null);
  };

  /**
   * Una línea que ya salió en una cuenta impresa no se puede tocar.
   *
   * El cliente tiene ese papel en la mano: cambiarle la cantidad haría que el
   * cobro dijera una cosa y el papel otra, sin que nada diera error. Para eso
   * está `deshacerCuenta` — devolver el grupo al carrito común es explícito y
   * deja la mesa en un estado que se entiende.
   */
  const rechazarSiFacturada = (item) => {
    if (!estaFacturada(item)) return false;
    showToast(
      `Eso ya salió en la cuenta ${item[CAMPO_FOLIO]}. Deshaz esa cuenta para cambiarlo.`,
      'error',
    );
    return true;
  };

  const modificarCantidad = (id, delta) => {
    if (bloqueadoPorCuenta()) return;
    const linea = carrito.find((i) => i.id === id);
    if (rechazarSiFacturada(linea)) return;
    // El "+" sobre una línea con el precio de antes abre otra al de hoy.
    const alDeHoy =
      delta > 0 && linea
        ? lineaAlPrecioDeHoy(linea, { recetas, modificadores })
        : null;
    if (alDeHoy) {
      setCarrito((prev) => sumarAlCarrito(prev, alDeHoy));
      showToast(
        `${linea.nombre} cambió de precio: se agregó aparte, a ${formatoDinero(alDeHoy.precio)}.`,
        'info',
      );
      return;
    }
    setCarrito((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          const nuevaCantidad = safeNumber(item.cantidad, 0) + delta;
          if (nuevaCantidad < (item.cantidad_enviada || 0)) {
            // El aviso decía «Cancélalo con perfil de Gerente», y ese camino no
            // existe: nada quita de la cuenta lo ya enviado. Lo que se hace hoy
            // en el local es que el gerente lo deje en cortesía (descuento de
            // línea, con su PIN). Se dice eso hasta que exista cancelar de
            // verdad (censo del 21-oct, §3.1).
            showToast(
              `Ya hay ${item.cantidad_enviada} en preparación y no se puede quitar de la cuenta. Si el cliente ya no lo quiere, el gerente puede dejarlo en Cortesía con el botón % de la línea.`,
              'error',
            );
            return item;
          }
          return nuevaCantidad > 0
            ? { ...item, cantidad: nuevaCantidad }
            : item;
        }
        return item;
      }),
    );
  };

  // ── DESCUENTO POR PRODUCTO ───────────────────────────────────────────────
  // Se guarda EN la línea del carrito, así viaja solo a la comanda, al ticket
  // y a la venta sin que nadie tenga que acordarse de propagarlo.
  const [lineaDescuento, setLineaDescuento] = useState(null);

  // ── EL DESCUENTO DE UNA LÍNEA SE GUARDA EN LA MESA AL APLICARLO (0.3.3) ──
  // Hasta la 0.3.2 sólo cambiaba el carrito en pantalla. La mesa se escribía
  // al mandar a producción, al imprimir o al cobrar una parte; una cortesía a
  // una línea YA ENVIADA no tenía nada que mandar, y al salir de la pantalla y
  // volver, el carrito se rehacía desde la mesa sin ella. Auditoría ya la
  // tenía registrada: el gerente vio $0, quedó escrito que se regaló, y el
  // cliente pagó $183.70 (H3, medido en AZUL el 17-nov). Chris, 17-nov: se
  // guarda al aplicarla, porque «pueden hacer la cortesía antes, durante y
  // después de que se entregó el producto».
  //
  // Se toca SÓLO esa línea de la mesa más reciente del almacén, no el carrito
  // entero: lo que aquí no se ha mandado no tiene por qué aparecer en la mesa
  // para los demás aparatos sin que cocina lo sepa. Una línea que todavía no
  // está guardada se guarda con su descuento cuando se mande.
  // ── LO ENTREGADO SE GUARDA EN LA LÍNEA (0.3.7) ───────────────────────────
  // Al entregar una ronda, sus unidades se marcan en las líneas de la mesa
  // guardada, por el mismo camino que el descuento: sólo esas líneas, por la
  // cola, y los demás aparatos lo reciben al fusionar con lo guardado. Ver
  // `lib/Entregas.js`, que explica por qué se guarda y no se deduce.
  const marcarRondaEntregada = (comanda) =>
    guardarLineasEnMesa((items) => marcarEntregada(items, comanda));

  const idDeMesa = mesaActual?.id;
  const estadosDeLinea = useMemo(
    () =>
      estadoDeLineas(
        carrito,
        isMesa ? rondasVivasDeMesa(comandas_activas, idDeMesa) : [],
      ),
    [carrito, isMesa, comandas_activas, idDeMesa],
  );

  const guardarLineasEnMesa = (cambiar) => {
    if (!isMesa) return;
    const mesa = (useAppStore.getState().mesas || []).find(
      (m) => String(m.id) === String(mesaId),
    );
    const guardados = mesa?.orden_actual?.items;
    if (!Array.isArray(guardados) || guardados.length === 0) return;
    const nuevos = cambiar(guardados);
    if (nuevos === guardados) return;
    const { subtotal: sub, total } = calcularVenta({
      items: nuevos.map((i) => ({
        precio: getPrecio(i),
        cantidad: safeNumber(i?.cantidad, 0),
        descuento: i?.descuento ?? null,
      })),
      ivaRate: ivaRaw,
      preciosIncluyenIva,
    });
    const mesaActualizada = {
      ...mesa,
      orden_actual: {
        ...mesa.orden_actual,
        items: nuevos,
        subtotal: sub,
        total,
      },
    };
    enqueueAction('mesas', 'upsert', mesaActualizada);
    useAppStore.setState((prev) => ({
      mesas: prev.mesas.map((m) =>
        String(m.id) === String(mesaId) ? mesaActualizada : m,
      ),
    }));
  };

  // ── LO QUE MANDÓ UN APARATO ATRASADO (0.3.17) ────────────────────────────
  // Confirmar es operativo: un toque. Quitarlo saca de la cuenta algo que ya
  // salió de cocina, así que lleva motivo y PIN, como cancelar una ronda.
  const confirmarDeEstaMesa = (item) => {
    const confirmar = (items) => confirmarLinea(items, item.id);
    setCarrito((prev) => confirmar(prev));
    guardarLineasEnMesa(confirmar);
    registrarAuditoria?.({
      accion: 'RONDA_ATRASADA_CONFIRMADA',
      modulo: 'POS',
      nivel: 'info',
      usuario: user?.nombre ?? 'Sistema',
      detalles: `${item.cantidad}x ${item.nombre} sí es de ${mesaActual?.nombre}.`,
    });
  };

  const [quitarAjena, setQuitarAjena] = useState(null);
  const confirmarQuitarAjena = async () => {
    const { item, motivo, pin } = quitarAjena;
    if (motivo.trim().length < 5) {
      showToast('Escribe el motivo (al menos 5 letras).', 'error');
      return;
    }
    const quien = await autorizar({ pin, flag: 'autoriza_descuentos' });
    if (!quien) {
      setQuitarAjena((q) => q && { ...q, pin: '' });
      showToast('PIN sin permiso para quitarlo.', 'error');
      return;
    }
    const quitar = (items) =>
      items.filter((i) => String(i.id) !== String(item.id));
    setCarrito((prev) => quitar(prev));
    guardarLineasEnMesa(quitar);
    registrarAuditoria?.({
      accion: 'RONDA_ATRASADA_QUITADA',
      modulo: 'POS',
      nivel: 'warning',
      usuario: quien.nombre,
      detalles: `${item.cantidad}x ${item.nombre} no era de ${mesaActual?.nombre}. Motivo: ${motivo.trim()}`,
    });
    setQuitarAjena(null);
  };

  /**
   * @param {string|number} id
   * @param {object} descuento
   * @param {number?} unidades  a cuántas de la línea; menos que todas la parte
   */
  const aplicarDescuentoLinea = (id, descuento, unidades = null) => {
    const linea = carrito.find((i) => i.id === id);
    if (!linea) return;
    const cantidad = safeNumber(linea.cantidad, 0);
    const parcial = unidades != null && unidades < cantidad;
    // Un solo id para la parte nueva, el mismo en pantalla y en la mesa: si
    // cada lado inventara el suyo, al fusionarse no se reconocerían.
    const idParte = parcial ? idDeParte(linea.id) : null;
    const aplicar = (items) =>
      aplicarDescuentoEnLineas(items, id, descuento, unidades, idParte);
    setCarrito((prev) => aplicar(prev));
    guardarLineasEnMesa(aplicar);
    // Auditoría: un descuento sin rastro de quién y sobre qué es justo lo que
    // convierte una promoción en una fuga.
    registrarAuditoria?.({
      accion: 'DESCUENTO_PRODUCTO',
      modulo: 'POS',
      nivel: 'warning',
      detalles: `${linea.nombre ?? id}${parcial ? ` (${unidades} de ${cantidad})` : ''}: ${etiquetaDescuento(descuento)} · autorizó ${descuento?.autorizadoPor ?? '—'}`,
    });
  };

  // Quitar también se guarda y también deja rastro. Hasta la 0.3.2 no hacía
  // ninguna de las dos: una cortesía se podía quitar sin que nadie lo supiera.
  const quitarDescuentoLinea = (id) => {
    const linea = carrito.find((i) => i.id === id);
    const quitar = (items) => quitarDescuentoEnLineas(items, id);
    setCarrito((prev) => quitar(prev));
    guardarLineasEnMesa(quitar);
    registrarAuditoria?.({
      accion: 'DESCUENTO_PRODUCTO_QUITADO',
      modulo: 'POS',
      nivel: 'warning',
      detalles: `${linea?.nombre ?? id}: se quitó ${etiquetaDescuento(linea?.descuento)}`,
    });
  };

  const removerDelCarrito = (id) => {
    if (bloqueadoPorCuenta()) return;
    const itemEnCarrito = carrito.find((i) => i.id === id);
    if (rechazarSiFacturada(itemEnCarrito)) return;
    if (itemEnCarrito && (itemEnCarrito.cantidad_enviada || 0) > 0) {
      showToast(
        'No puedes eliminar un platillo que ya está en la cocina.',
        'error',
      );
      return;
    }
    setCarrito((prev) => prev.filter((item) => item.id !== id));
  };

  // ─── COMANDAS Y PAGOS ────────────────────────────────────────────────────
  // Envía el delta a producción: crea comanda KDS, DESCUENTA stock (al cocinar),
  // marca el carrito como enviado y deja la mesa ocupada.
  const ejecutarProduccion = (deltaCarrito, subs) => {
    // PAQUETES: se expanden en un item por componente, cada uno enrutado a la
    // estación de SU receta (café → Barra, chilaquiles → Cocina).
    const itemsParaCocina = construirItemsComanda(
      deltaCarrito,
      recetas,
      configuracion?.enrutamiento,
      subs,
      configuracion?.enrutamiento_platillos,
    );

    const nuevaComanda = {
      // Ver `lib/IdVenta.js`: con `CMD-${Date.now()}`, dos meseros mandando a
      // la misma estación en el mismo milisegundo daban el mismo `id` de
      // documento y el hub descartaba la segunda comanda como si fuera un
      // reenvío. Cocina no se enteraba, y nada fallaba.
      id: siguienteIdComanda({ nombreLocal: configuracion?.nombre_empresa }),
      restaurante_id: useAuthStore.getState().restauranteId, // RLS
      folio: siguienteFolio({
        serie: SERIE_COMANDA,
        nombreLocal: configuracion?.nombre_empresa,
      }),
      mesa: mesaActual.nombre,
      mesa_id: mesaActual.id,
      mesero: user?.nombre ?? 'Sistema',
      mandada_por: claveDePersona(persona),
      fecha_hora: horaBase().toISOString(),
      items: itemsParaCocina,
      estado: 'preparando',
    };
    // Una ronda por estación (0.3.8, la purga por estación): la de la barra
    // se purga sin tocar la de la cocina. Comparten folio; la primera conserva
    // el id, que es el que usa el stock de abajo. Ver `lib/Estaciones.js`.
    const partes = partirPorEstacion(nuevaComanda, () =>
      siguienteIdComanda({ nombreLocal: configuracion?.nombre_empresa }),
    );
    partes.forEach((parte) => registrarComandaKDS(parte));

    // IMPRESIÓN (fase 3): una comanda por estación, sin precios. No se espera
    // (`void`) y no se encadena al flujo: la impresora es el periférico más
    // frágil del local y no puede retrasar el envío a cocina, que ya viajó por
    // el KDS. Si falla, el aviso es informativo y el trabajo queda en la cola
    // del hub, visible en /hub.
    //
    // Y desde el 11-ago sólo sale si hace falta: con pantallas de KDS, la
    // comanda que SÍ llegó a la nube ya se está viendo, y el papel sobraba.
    // `Promise.resolve(...)` y no `.then()` directo. Esta es una ruta
    // «fire and forget» dentro del cobro: si `enqueueAction` devolviera algo que
    // no es una promesa —una versión anterior, o un doble simulado en una
    // prueba— el `.then` reventaría el manejador del clic y se llevaría por
    // delante el cobro entero. La impresión de una comanda no puede tumbar una
    // venta; es la misma regla que hace que la impresora nunca bloquee.
    partes.forEach(
      (parte) =>
        void Promise.resolve(enqueueAction('comandas', 'insert', parte)).then(
          (idTarea) => imprimirComandaSiHaceFalta(parte, idTarea),
        ),
    );

    // Inventario: se descuenta AL PRODUCIR (no al cobrar). Solo el delta.
    //
    // El id de la comanda va como ORIGEN, y no es opcional: la RPC lo usa como
    // clave de idempotencia. Sin él, un reintento de la cola tras un timeout
    // post-commit descontaría el mismo platillo dos veces, sin dar error.
    descontarStockVenta(deltaCarrito, subs, nuevaComanda.id);

    const carritoMarcado = carrito.map((item) => ({
      ...item,
      cantidad_enviada: item.cantidad,
    }));
    // ── SE CONSERVA LO QUE YA HABÍA EN LA ORDEN ─────────────────────────────
    // Antes esto se armaba desde cero —`{ items, subtotal, total }`— y **se
    // llevaba por delante el folio reservado**. La secuencia que lo destapa es
    // corriente: pedir cuenta (acuña folio), reabrir, agregar algo, mandarlo a
    // cocina, cobrar. Al cobrar ya no había folio que reutilizar, así que se
    // acuñaba otro y el cliente se quedaba con un papel citando un número que
    // ninguna venta iba a tener. Encontrado el 17-ago persiguiendo el hueco
    // `AZULHN-V-000004`, que primero se atribuyó al teléfono que murió.
    //
    // El hueco importa por lo que significa fuera de aquí: `Folio.js` separó las
    // series de venta y comanda precisamente para no dejar huecos, porque un
    // hueco en una serie de ventas es la primera señal que busca un auditor.
    const mesaActualizada = {
      ...mesaActual,
      estado: 'ocupada',
      orden_actual: {
        // La cuenta nace con la primera ronda (0.3.17).
        ...conCuenta(mesaActual?.orden_actual, { usuario: user?.nombre }),
        items: carritoMarcado,
        subtotal,
        total: granTotal,
      },
    };
    enqueueAction('mesas', 'upsert', mesaActualizada);
    useAppStore.setState((prev) => ({
      mesas: prev.mesas.map((m) =>
        m.id === mesaActual.id ? mesaActualizada : m,
      ),
    }));

    setSubsVenta({});
    setGateItems([]);
    setGateContext('cobro');
    showToast('Comanda enviada a producción', 'success');
    navigate('/mesas');
  };

  // MOSTRADOR DE QUIEN NO COBRA (0.3.22): el pedido se va a la caja por cobrar.
  // A cocina no va nada todavía: la comanda nace al cobrar, como siempre en
  // Mostrador. El inventario se corrobora allá por lo mismo.
  const mandarALaCaja = () => {
    if (isMesa || carrito.length === 0 || !hayCajaParaCobrar()) return;
    const pedido = pedidoDeMostrador({
      items: carrito,
      subtotal,
      total: granTotal,
      usuario: persona?.nombre || user?.nombre,
    });
    enqueueAction('mesas', 'upsert', pedido);
    useAppStore.setState((prev) => ({
      mesas: [...(prev.mesas || []), pedido],
    }));
    setCarrito([]);
    setSubsVenta({});
    setCarritoAbierto(false);
    showToast('El pedido ya está en la caja', 'success');
  };

  // MESA: al mandar A PRODUCCIÓN se corrobora inventario y se descuenta el stock
  // del DELTA (solo lo nuevo de esta ronda). El insumo se consume al cocinar.
  const mandarAProduccion = () => {
    // Delta: lo aún no enviado, preservando la estructura del item para que el
    // motor de stock expanda recetas → insumos por id.
    const deltaCarrito = carrito
      .filter((item) => item.cantidad > (item.cantidad_enviada || 0))
      .map((item) => ({
        ...item,
        cantidad: item.cantidad - (item.cantidad_enviada || 0),
      }));

    if (deltaCarrito.length === 0) {
      showToast('No hay productos nuevos para enviar', 'info');
      return;
    }

    // Corroborar inventario del delta. Si falta algo → gate de sustituciones.
    const problemas = verificarStock(deltaCarrito, productos, subsVenta);
    if (problemas.length > 0) {
      setGateItems(deltaCarrito);
      setGateContext('produccion');
      setMostrarGateStock(true);
      return;
    }
    ejecutarProduccion(deltaCarrito, subsVenta);
  };

  // Lo nuevo no se manda a una cuenta que ya no es la de esta mesa: se queda en
  // pantalla, y volver a tocar el botón lo manda a la que sí es. La respuesta
  // puede tardar hasta 3 segundos y en ese rato la mesa puede cambiar, así que
  // se manda con lo que haya al volver y no con lo que había al tocar.
  const [mandando, setMandando] = useState(false);
  const ultimoMandar = useRef(null);
  useEffect(() => {
    ultimoMandar.current = mandarAProduccion;
  });
  const handleGuardarEnMesa = async () => {
    if (mandando || bloqueadoPorCuenta()) return;
    if (!isMesa || carrito.length === 0) return;
    setMandando(true);
    try {
      if (await avisarSiVaAtrasado()) return;
    } finally {
      setMandando(false);
    }
    ultimoMandar.current();
  };

  const onConfirmarGateStock = (subs) => {
    setSubsVenta(subs);
    setMostrarGateStock(false);
    if (gateContext === 'produccion') {
      ejecutarProduccion(gateItems, subs);
    } else {
      setShowModalCobro(true);
    }
  };

  /**
   * Los datos del papel de la cuenta, en un solo sitio.
   *
   * Lo usan `handlePedirCuenta` y `reimprimirCuenta`, y por eso no está escrito
   * dos veces: es una lista de campos, y las listas de campos escritas dos veces
   * son las que se separan sin dar error. La lección es de `construirItemsComanda`
   * —armaba el item campo a campo y se comía en silencio todo dato nuevo—, y
   * aquí el síntoma sería una copia a la que le falta algo que el original sí
   * llevaba, que es peor todavía porque parece un problema de impresora.
   *
   * Se leen los valores VIVOS del carrito y no `orden_actual`, y es correcto:
   * mientras la cuenta está cerrada no se puede agregar ni quitar
   * —`rechazarSiCuentaCerrada` lo impide en todas las acciones—, así que lo que
   * hay en pantalla es exactamente lo que se imprimió. Y `orden_actual` no
   * guarda el IVA, así que reconstruirlo desde ahí obligaría a recalcularlo,
   * que es justo el segundo motor de dinero que este proyecto evita.
   */
  const datosDeLaCuenta = ({ comensales = null } = {}) => ({
    items: carrito,
    subtotal,
    iva: totalIva,
    descuento: 0,
    total: granTotal,
    mesa_id: mesaActual?.id,
    mesa_nombre: mesaActual?.nombre,
    // El parámetro existe por un detalle de React, no por capricho: cuando el
    // número se acaba de teclear en el cuadro, `mesaActual` todavía es el de
    // este render y devolvería el valor viejo. Quien lo tiene fresco lo pasa;
    // la reimpresión no lo pasa y lee el guardado, que para entonces ya está.
    comensales: safeNumber(comensales ?? mesaActual?.comensales_reales, 0),
    usuario: user?.nombre ?? 'Mesero',
    fecha: horaBase().toISOString(),
  });

  /**
   * @param {object}  opciones
   * @param {number?} opciones.comensales  Número recién tecleado en el cuadro.
   *   Va como parámetro y no leído del estado porque el `setState` que lo
   *   guarda no ha llegado a este render todavía.
   */
  const handlePedirCuenta = ({ comensales = null, seleccion = null } = {}) => {
    if (!isMesa || carrito.length === 0 || faltaConfirmar()) return;

    // ── CUÁNTA GENTE HAY EN LA MESA, ANTES DE IMPRIMIR ────────────────────
    // Decisión de Chris (21-ago). Es el único dato de la mesa que NO se puede
    // reconstruir después: cerrada la cuenta, nadie sabe si aquellos 900 pesos
    // fueron de dos personas o de seis, y sin eso el consumo por comensal —que
    // es la cifra con la que se decide un menú y un precio— no existe.
    //
    // Se pide aquí y no al abrir la mesa: al sentar a la gente el número
    // todavía cambia (llegan dos, se suman cuatro), y un dato que se toma
    // pronto y nadie corrige es peor que uno que se toma tarde. Al pedir la
    // cuenta ya no cambia, y el mesero está mirando la mesa.
    //
    // Y NO se pide al mandar a cocina: frenar el servicio por un dato de
    // reporte sería cambiar un problema de reportes por uno de operación.
    //
    // ── Y SE PIDE SIEMPRE, AUNQUE YA HAYA UN NÚMERO (0.3.3) ────────────────
    // Hasta la 0.3.2 el cuadro sólo salía con el número en 0, y un traspaso o
    // el contador de la cabecera lo dejaban puesto. Chris, 19-nov: lo que vale
    // es cuántos llegaron de verdad. Una reservación dice ocho y llegan cinco,
    // o no llega nadie; al juntar mesas alguien avisa cuántos serán, y no
    // siempre se cumple. Así que el cuadro sale cada vez con el número que
    // haya ya puesto, y confirmarlo es un toque.
    const comensalesCuenta = safeNumber(comensales, 0);
    if (comensales == null || comensalesCuenta < 1) {
      // ── LA SELECCIÓN VIAJA CON EL CUADRO ────────────────────────────────
      // Este `return` corta la petición para preguntar cuánta gente hay, y el
      // cuadro vuelve a llamar a `handlePedirCuenta`. Si la selección no viaja
      // con él, la segunda llamada llega sin ella, `esParcial` sale `false` y
      // se imprime **la mesa entera** en vez de las unidades que el mesero
      // eligió. Sin excepción y sin log: el papel sale perfecto, sólo que con
      // el total de todos.
      //
      // Y pasaba SIEMPRE la primera vez de cada servicio, porque al cobrar la
      // mesa se libera con `comensales_reales: 0`: el contador vuelve a cero
      // con cada gente nueva. Encontrado en campo el 31-ago —se separaron dos
      // pizzas de $376 y el papel salió por los $904 de la mesa—.
      const yaPuestos = safeNumber(mesaActual?.comensales_reales, 0);
      setModalComensales({
        valor: yaPuestos > 0 ? String(yaPuestos) : '',
        seleccion,
      });
      return;
    }

    // ── EL FOLIO NACE AQUÍ CUANDO LA CUENTA ES EL DOCUMENTO FINAL ───────────
    // Si el papel que se lleva a la mesa es el ticket, tiene que llevar folio, y
    // el folio tiene que existir antes de imprimirlo. Se guarda en la mesa para
    // que el cobro use EL MISMO: reimprimir o reabrir no puede cambiar el número
    // de una cuenta que el cliente ya tiene en la mano.
    const flujo = configuracion?.flujo_cuenta || 'precuenta_y_ticket';
    const esTicketFinal = flujo === 'ticket_final';

    // ── EL FOLIO, Y SI ES NUEVO O REUSADO ──────────────────────────────────
    // Reabrir o reimprimir NO cambia el número: el cliente ya tiene ese papel
    // en la mano. Sólo la primera vez se acuña, y esa distinción es la que
    // decide si hay que anotar una reserva nueva o no.
    // ── LA CUENTA PARCIAL (§F) ──────────────────────────────────────────────
    // Tres de ocho se van antes y pagan lo suyo. Se elige AQUÍ y no en el
    // cobro porque decide qué papel se imprime, y ese papel es el documento.
    //
    // Sólo con `ticket_final`: en el flujo de dos papeles la pre-cuenta no
    // lleva número, así que no habría nada que conciliar y partirla sería
    // repartir papeles sin folio que luego nadie puede casar con una venta.
    const esParcial = esTicketFinal && haySeleccion(carrito, seleccion || {});

    const folioPrevio = mesaActual?.orden_actual?.folio || null;
    // Una parcial NUNCA reusa el folio de otra: cada grupo se lleva su papel
    // con su número, y dos papeles distintos con el mismo folio no se pueden
    // conciliar contra dos ventas distintas.
    const folioCuenta = esTicketFinal
      ? (esParcial ? null : folioPrevio) ||
        siguienteFolio({
          serie: SERIE_VENTA,
          nombreLocal: configuracion?.nombre_empresa,
        })
      : null;
    const folioReciénAcuñado =
      esTicketFinal && (esParcial || !folioPrevio) && !!folioCuenta;

    // El carrito se parte ANTES de imprimir: lo que se marca con el folio es
    // exactamente lo que va al papel. Ver `lib/CuentasParciales.js` sobre por
    // qué el folio vive en la línea y no en una lista aparte.
    const separado = esParcial
      ? separarCuenta(carrito, seleccion, folioCuenta)
      : { carrito, parte: [] };
    const carritoTrasCuenta = separado.carrito;
    const itemsDeLaCuenta = esParcial ? separado.parte : carrito;

    // Las cifras de la parte pasan por el motor, nunca por un prorrateo del
    // total: un porcentaje redondea distinto que la suma de sus líneas, y el
    // papel acabaría diciendo un peso más o menos que el cobro.
    const fiscalCuenta = esParcial
      ? calcularVenta({
          items: itemsDeLaCuenta.map((i) => ({
            precio: getPrecio(i),
            cantidad: safeNumber(i?.cantidad, 0),
            descuento: i?.descuento ?? null,
          })),
          ivaRate: ivaRaw,
          preciosIncluyenIva,
        })
      : { subtotal, iva: totalIva, total: granTotal };

    // ── POR QUÉ SE CUENTAN LAS IMPRESIONES ──────────────────────────────────
    // El id del documento sale del folio, y el folio NO cambia al reabrir —eso
    // es correcto y el cliente tiene ese número en la mano—. Pero el hub
    // descarta por id ya impreso (`hub/cola.rs`), así que la segunda cuenta de
    // la misma mesa llegaba con el id de la primera y se tiraba **en silencio**:
    // `Recibo::Duplicado` no es un error para el hub, la promesa volvía con
    // `ok`, y el mesero pulsaba sin obtener papel ni aviso. Encontrado en AZUL
    // el 15-ago, y es justo el caso en que hace falta un papel nuevo: se reabre
    // para agregar algo, y el total cambia.
    //
    // El contador va en la orden y no en un `Date.now()` a propósito. Con el
    // reloj, un POST duplicado por la LAN sería otro id y saldrían dos papeles
    // por una sola pulsación, que es lo que el deduplicado existe para evitar.
    // Con el contador, dos pulsaciones distintas dan documentos distintos y la
    // misma pulsación repetida da el mismo: cada uno protege de lo suyo.
    const impresionesPrevias = safeNumber(
      mesaActual?.orden_actual?.impresiones,
      0,
    );
    const impresionActual = impresionesPrevias + 1;

    // Si queda gente por facturar, la mesa NO se cierra: los que siguen
    // sentados pueden pedir otra ronda. Sólo cuando ya no queda nada sin
    // facturar la mesa pasa a `por_cobrar`, que es lo que bloquea la edición.
    const mesaSigueAbierta = esParcial && quedaPorFacturar(carritoTrasCuenta);

    const mesaActualizada = {
      ...mesaActual,
      estado: mesaSigueAbierta ? 'ocupada' : 'por_cobrar',
      // Se persiste junto con el resto del cambio de estado. Guardarlo en su
      // propio `enqueueAction` haría dos escrituras sobre la misma fila y la
      // segunda pisaría a la primera si llegaran desordenadas.
      comensales_reales: comensalesCuenta,
      orden_actual: {
        ...conCuenta(mesaActual?.orden_actual, { usuario: user?.nombre }),
        // El carrito ENTERO, con las líneas ya marcadas con su folio dentro.
        // No hay una lista de cuentas aparte: sería una segunda fuente de
        // verdad sobre las mismas unidades, y en cuanto una se editara sin la
        // otra el papel y el cobro dejarían de coincidir sin dar error.
        items: carritoTrasCuenta,
        subtotal,
        total: granTotal,
        impresiones: impresionActual,
        // El folio «de la mesa» sólo tiene sentido cuando la cuenta es una.
        // Con parciales, cada línea lleva el suyo y la mesa no tiene uno.
        ...(folioCuenta && !esParcial ? { folio: folioCuenta } : {}),
      },
    };
    enqueueAction('mesas', 'upsert', mesaActualizada);
    useAppStore.setState((prev) => ({
      mesas: prev.mesas.map((m) =>
        m.id === mesaActual.id ? mesaActualizada : m,
      ),
    }));

    // ── LA RESERVA DEL FOLIO, QUE TIENE QUE SOBREVIVIR A ESTE APARATO ──────
    // Hasta el 22-ago el número reservado vivía SÓLO en `mesa.orden_actual`,
    // o sea en el almacenamiento de este teléfono. Si el teléfono muere entre
    // imprimir y cobrar, la reserva muere con él: el cliente se queda con un
    // papel citando un número que ninguna venta va a llevar. Pasó en AZUL el
    // 17-ago, y no es sólo un hueco en la serie —eso ya sería malo— es un
    // documento en la calle que no corresponde a nada.
    //
    // `folios_reservados` está en `TABLAS_RESPALDADAS`, así que esta línea es
    // todo lo que hace falta: la cola la manda a Supabase y el hub se queda
    // con su copia. Al adoptar un aparato caído, la reserva vuelve.
    //
    // Sólo en la PRIMERA impresión. Reimprimir reusa el mismo folio —el
    // cliente ya tiene ese papel— y anotar la reserva otra vez sería anotar
    // dos veces el mismo hecho.
    if (folioReciénAcuñado) {
      const reserva = reservaDeFolio(folioCuenta, {
        mesaId: mesaActual?.id,
        mesaNombre: mesaActual?.nombre,
        cuentaId: mesaActualizada.orden_actual.cuenta_id,
        dispositivo: nombreDeEsteDispositivo(),
        usuario: user?.nombre ?? 'Mesero',
        // El total de ESTE papel. Con una parcial, reservar el total de la
        // mesa haría que «cuentas impresas sin cobrar» dijera de más y el
        // hueco documentado dejara de cuadrar contra la venta.
        total: fiscalCuenta.total,
      });
      if (reserva)
        enqueueAction('folios_reservados', 'insert', {
          ...reserva,
          restaurante_id: useAuthStore.getState().restauranteId, // RLS
        });
    }

    // ── EL PAPEL PARA LA MESA ────────────────────────────────────────────
    // Hasta ahora «Pedir Cuenta» sólo cambiaba el estado y avisaba a caja: el
    // mesero se quedaba sin nada que dejar en la mesa, que es justamente lo que
    // el cliente espera cuando pide la cuenta.
    //
    // No se espera al resultado ni se bloquea el flujo. La regla de la fase de
    // impresión es que la impresora nunca detiene la operación: la mesa ya
    // quedó marcada como `por_cobrar` arriba, y eso —que es lo que sostiene el
    // cobro— no depende de que haya papel.
    const datosCuenta = {
      ...datosDeLaCuenta({ comensales: comensalesCuenta }),
      // Con una parcial, el papel lleva SÓLO lo de este grupo y sus cifras.
      ...(esParcial
        ? {
            items: itemsDeLaCuenta,
            subtotal: fiscalCuenta.subtotal,
            iva: fiscalCuenta.iva,
            total: fiscalCuenta.total,
          }
        : {}),
    };

    // El carrito de pantalla se actualiza AQUÍ, después de haber construido el
    // papel: si se hiciera antes, `datosDeLaCuenta` leería el carrito ya
    // partido y el documento saldría con las líneas equivocadas.
    if (esParcial) setCarrito(carritoTrasCuenta);

    // Un papel o dos, según el local. Con `ticket_final` el que se lleva a la
    // mesa YA es el comprobante —lleva folio y no lleva método de pago, que es
    // opcional— y al cobrar no se imprime nada más.
    // `abrirCajon: false` EXPLÍCITO, y es lo más importante de esta línea.
    // `construirTicket` decide el pulso por el método de pago, y aquí todavía no
    // hay pago: sin este `false` el cajón se abriría cada vez que una mesa pide
    // la cuenta —varias veces por turno y por mesa— dejando el dinero expuesto
    // sin nadie delante. Es exactamente lo que la pre-cuenta evitaba, y al
    // reusar el ticket había que volver a decirlo.
    const enviar = esTicketFinal
      ? enviarTicket({ ...datosCuenta, folio: folioCuenta }, configuracion, {
          abrirCajon: false,
          // Distingue esta impresión de la anterior de la MISMA cuenta. Sólo
          // cambia el id del documento: el papel sale idéntico, sin aviso de
          // copia. Ver `construirTicket`.
          copia: impresionActual,
        })
      : enviarPreCuenta(datosCuenta, configuracion);

    enviar.then((r) => {
      // Sólo se avisa si falló, y sin tono de error: no imprimir la cuenta no
      // rompe nada, sólo obliga a dictarla.
      //
      // `salioPapel` y no `r.ok`: el hub contesta `ok: true` también cuando
      // descarta el documento por id repetido, que es EXACTAMENTE el fallo 2
      // del 15-ago. Con `r.ok` a secas, ese caso no avisaba de nada — el
      // mesero pulsaba, no salía papel, y la pantalla se quedaba callada.
      //
      // Y el texto sale de `avisoDeImpresion`, que ya distingue «el teléfono
      // se salió de rango» de «la impresora». El que había aquí mandaba
      // siempre a revisar la impresora, que es justo lo que ese helper existe
      // para no hacer.
      if (!salioPapel(r)) {
        showToast(
          avisoDeImpresion('La cuenta', {
            resultado: r,
            yaQuedo: 'La mesa sí quedó marcada para cobrar.',
          }),
          'info',
        );
      }
    });

    // ── EL FOLIO IMPRESO QUEDA REGISTRADO, AUNQUE LA CUENTA NO SE COBRE ─────
    // Pedir la cuenta acuña un folio y lo reserva en `mesa.orden_actual`, que
    // vive en el aparato hasta que la cola lo sincroniza. Si el aparato muere
    // antes —o si la cuenta acaba no cobrándose— esa reserva se pierde y queda
    // un HUECO en la serie de ventas: el cliente tiene un papel citando un
    // número que ninguna venta va a llevar. Pasó en AZUL el 17-ago con
    // `AZULHN-V-000004`.
    //
    // `Folio.js` separó las series de venta y comanda precisamente para no
    // dejar huecos, «porque un hueco en una serie de ventas es exactamente la
    // señal que un auditor busca». Esto no impide el hueco —para eso haría
    // falta que la reserva sobreviva al aparato, y eso es una decisión de
    // sincronización aparte— pero sí lo deja EXPLICADO: queda dicho qué folio
    // se imprimió, en qué mesa y por cuánto.
    //
    // Y la auditoría ya sí sobrevive al aparato: entró en el respaldo hoy.
    if (folioCuenta) {
      registrarAuditoria?.({
        fecha: horaBase().toISOString(),
        usuario: user?.nombre ?? 'Mesero',
        accion: 'CUENTA_IMPRESA',
        modulo: 'POS',
        nivel: 'info',
        detalles:
          `Folio ${folioCuenta} impreso para ${mesaActual?.nombre ?? mesaActual?.id}. ` +
          `Total: $${granTotal}. Impresión ${impresionActual}.`,
      });
    }

    showToast('Cuenta solicitada. Notificando a caja...', 'info');
    setTimeout(() => {
      navigate('/mesas');
    }, 1500);
  };

  /**
   * Otra copia de la cuenta que ya se entregó, sin reabrirla.
   *
   * ── EL HUECO QUE CIERRA ─────────────────────────────────────────────────
   * Con `ticket_final`, en cuanto la cuenta se imprime la mesa pasa a
   * `por_cobrar`, `cuentaCerrada` se pone en `true` y **«Pedir Cuenta» se
   * apaga**. Correcto para lo que ese bloqueo protege —que nadie agregue a una
   * cuenta ya entregada— pero dejaba sin salida el caso más común de todos: al
   * cliente se le cayó el papel, o quiere revisarlo otra vez.
   *
   * La única salida era **reabrir**, que pide PIN de encargado y significa otra
   * cosa —«el cliente pidió algo más»—. Usar una operación privilegiada para
   * pedir una fotocopia es la clase de fricción que enseña a la gente a reabrir
   * cuentas por costumbre, y entonces el bloqueo deja de proteger nada.
   *
   * Sin PIN a propósito: esto no mueve dinero ni cambia el estado de la mesa.
   * Es el mismo papel otra vez, y queda en auditoría con `CUENTA_IMPRESA`, que
   * es más rastro del que deja hoy reabrir y volver a imprimir.
   *
   * ── LO ÚNICO DELICADO ───────────────────────────────────────────────────
   * El contador. `sufijoCopia` no pone sufijo a la copia 1 y `hub/cola.rs`
   * descarta por id ya impreso SIN dar error, así que sin subir `impresiones`
   * el segundo papel no saldría y nadie se enteraría. Es exactamente el fallo
   * 2 del 15-ago, y este botón lo pisaría otra vez si no contara.
   *
   * La hora del papel SÍ cambia: es la de esta impresión, no la de la primera.
   * Es lo honesto —este papel se imprimió ahora— y el folio es lo que dice que
   * las dos son la misma cuenta.
   */
  const reimprimirCuenta = async () => {
    const folioCuenta = mesaActual?.orden_actual?.folio;
    if (!folioCuenta || reimprimiendoCuenta) return;

    setReimprimiendoCuenta(true);
    const impresionActual =
      safeNumber(mesaActual?.orden_actual?.impresiones, 0) + 1;

    try {
      const r = await enviarTicket(
        { ...datosDeLaCuenta(), folio: folioCuenta },
        configuracion,
        {
          // Una copia no mueve dinero. Ver `handlePedirCuenta`: sin este
          // `false` explícito el cajón se abriría por el método de pago.
          abrirCajon: false,
          copia: impresionActual,
        },
      );

      // `salioPapel` y no `r.ok`: el hub contesta `ok: true` también cuando
      // DESCARTA el documento por id repetido, y ése es justo el desenlace
      // contra el que existe el contador.
      if (!salioPapel(r)) {
        showToast(
          r?.estado === 'duplicado'
            ? 'El hub descartó esta copia como repetida y no salió papel. Avisa a soporte.'
            : 'No se pudo imprimir la copia. Revisa la impresora.',
          'error',
        );
        return;
      }

      // El contador sube DESPUÉS del papel. Al revés, una impresora apagada
      // gastaría números y el siguiente intento saltaría a `::c3` sin que
      // hubiera existido nunca una `::c2`.
      const mesaActualizada = {
        ...mesaActual,
        orden_actual: {
          ...mesaActual.orden_actual,
          impresiones: impresionActual,
        },
      };
      enqueueAction('mesas', 'upsert', mesaActualizada);
      useAppStore.setState((prev) => ({
        mesas: prev.mesas.map((m) =>
          m.id === mesaActual.id ? mesaActualizada : m,
        ),
      }));

      registrarAuditoria?.({
        fecha: horaBase().toISOString(),
        usuario: user?.nombre ?? 'Mesero',
        accion: 'CUENTA_IMPRESA',
        modulo: 'POS',
        nivel: 'info',
        detalles:
          `Folio ${folioCuenta} impreso para ${mesaActual?.nombre ?? mesaActual?.id}. ` +
          `Total: $${granTotal}. Impresión ${impresionActual}.`,
      });

      showToast(`Copia ${impresionActual} de la cuenta.`, 'success');
    } finally {
      setReimprimiendoCuenta(false);
    }
  };

  const handleProcesarVenta = async (datosPago) => {
    // La última puerta: entre abrir el cobro y confirmarlo, alguien pudo
    // cerrar la caja en otro aparato. Lo capturado en el cuadro se queda.
    if (!hayCajaParaCobrar()) return;
    setIsProcessing(true);
    // Otro aparato pudo cobrarla mientras éste no se enteraba (H42).
    if (await avisarSiVaAtrasado({ alCobrar: true })) {
      setShowModalCobro(false);
      setCuentaACobrar(null);
      setIsProcessing(false);
      return;
    }
    // Una mesa abierta en la 0.3.16 recibe aquí su cuenta.
    const cuentaCobrada = isMesa
      ? conCuenta(mesaActual?.orden_actual, { usuario: user?.nombre })
      : null;
    // ── COBRAR UNA CUENTA YA IMPRESA (§F) ─────────────────────────────────
    // Cuando se cobra una parcial, lo que se cobra NO se vuelve a elegir: es
    // exactamente lo que dice el papel que el cliente tiene en la mano. Por
    // eso `divisionBloqueada` esconde la división por platillos en el modal, y
    // por eso aquí las líneas se leen por folio y no por selección.
    const folioDeLaCuenta = cuentaACobrar || null;
    const isParcial = !folioDeLaCuenta && datosPago?.isCobroParcial;
    let itemsTicket = folioDeLaCuenta
      ? lineasDeCuenta(carrito, folioDeLaCuenta)
      : carrito;
    let carritoRestante = folioDeLaCuenta
      ? trasCobrarCuenta(carrito, folioDeLaCuenta)
      : [];

    if (isParcial) {
      itemsTicket = [];
      carrito.forEach((item) => {
        const cantPagada = datosPago.seleccion[item.id] || 0;
        if (cantPagada > 0) itemsTicket.push({ ...item, cantidad: cantPagada });

        const queda = loQueQuedaTrasPagar(item, cantPagada);
        if (queda) carritoRestante.push(queda);
      });
    }

    const lineasTicket = itemsTicket.map((i) => ({
      precio: getPrecio(i),
      cantidad: safeNumber(i?.cantidad, 0),
      // El descuento de producto viaja al cobro: si no, la venta se timbraría
      // por el precio de lista y el cliente pagaría el descuento que se le
      // acababa de conceder.
      descuento: i?.descuento ?? null,
    }));
    const fiscalTicket = calcularVenta({
      items: lineasTicket,
      ivaRate: ivaRaw,
      preciosIncluyenIva,
      propinaMonto: safeNumber(datosPago?.propina, 0),
      // Descuento autorizado en ModalCobro (% ya normalizado): el motor
      // reduce la base gravable y recalcula el IVA sobre la base neta.
      descuentoPct: safeNumber(datosPago?.descuentoPct, 0),
    });
    const subtotalTicket = fiscalTicket.subtotal;
    const ivaTicket = fiscalTicket.iva;
    const granTotalTicket = fiscalTicket.total;

    // ── LO QUE SE QUEDA EN LA CAJA, NO LO QUE SE ENTREGÓ (0.3.3) ────────────
    // Hasta la 0.3.2 aquí se sumaban los pagos tal como se tecleaban, y una
    // cuenta de $75 pagada con $100 quedaba con `efectivo = 100`. El corte
    // suma ese campo, así que esperaba en el cajón el cambio que se le había
    // devuelto al cliente: medido en campo el 17-nov, $285 de más en cuatro
    // ventas. El cálculo vive en `lib/Pago.js`, donde se prueba sin pantalla.
    const pagosDetalle = datosPago?.pagosDetalle || [];
    const montos = montosDeVenta(pagosDetalle, datosPago?.cambio);

    const turnoActivo =
      (turnos || []).find((t) => t.estado === 'abierto') || null;

    // ── EL INSTANTE DEL COBRO, UNA SOLA VEZ ─────────────────────────────────
    // `fecha` y `franja` tienen que salir del MISMO reloj. Con dos `new Date()`
    // separados, una venta cobrada a las 15:59:59.999 podría guardarse con
    // fecha de la mañana y franja de la tarde, y ese desacuerdo no daría error:
    // aparecería como un peso descuadrado entre dos reportes, un día al año.
    const cobradoEn = horaBase();

    const nuevaVentaBD = {
      // Clave primaria con carril de dispositivo, no el reloj pelado. Ver
      // `lib/IdVenta.js`: `Date.now()` lo comparten todos los teléfonos, así
      // que dos cobros simultáneos daban dos ventas distintas con la misma
      // clave. Con el respaldo del hub por delante eso dejaría de ser un 23505
      // ruidoso para convertirse en un descarte silencioso por deduplicado.
      id: siguienteIdVenta({ nombreLocal: configuracion?.nombre_empresa }),
      restaurante_id: useAuthStore.getState().restauranteId,
      turno_id: turnoActivo?.id ?? null,
      // Consecutivo por dispositivo, no un trozo del reloj. Ver `lib/Folio.js`:
      // el anterior —los últimos 5 dígitos de `Date.now()`— daba la vuelta cada
      // 100 segundos, así que dos ventas del mismo servicio podían compartir
      // folio (~18 % con 200 tickets) y además la serie no ordenaba.
      // El folio de la cuenta si ya se imprimió una (flujo `ticket_final`): el
      // cliente tiene ese número en la mano y la venta tiene que llevar el
      // mismo. Sólo se emite uno nuevo si no había.
      // Con una cuenta parcial, el número es el de ESE papel — el que tiene
      // delante quien está pagando—, no el de la mesa.
      folio:
        folioDeLaCuenta ||
        mesaActual?.orden_actual?.folio ||
        siguienteFolio({
          serie: SERIE_VENTA,
          nombreLocal: configuracion?.nombre_empresa,
        }),
      items: itemsTicket,
      subtotal: subtotalTicket,
      iva: ivaTicket,
      descuento: fiscalTicket.descuento,
      total: granTotalTicket,
      // Por los MÉTODOS usados, no por cuántos pagos hubo: dos billetes eran
      // «mixto» y Reportes contaba lo mixto aparte. Una cuenta de $0 es
      // `cortesia`: no entró dinero y el cajón no tiene por qué abrirse.
      metodo_pago: metodoDePago(pagosDetalle, granTotalTicket),
      efectivo: montos.efectivo,
      tarjeta: montos.tarjeta,
      transferencia: montos.transferencia,
      usuario: user?.nombre ?? 'Sistema',
      fecha: cobradoEn.toISOString(),
      // ── LA FRANJA VA POR EL COBRO, NO POR LA APERTURA DE LA MESA ─────────
      // Una mesa abierta a las 15:50 y cobrada a las 16:10 cuenta como
      // vespertino, y no es configurable: el corte Z cuadra contra el efectivo
      // del cajón, así que si el billete entró en la tarde y la venta contara
      // para la mañana, **los arqueos de las dos franjas salen mal a la vez**.
      // A quién se le acredita el trabajo es otra pregunta, y se contesta en el
      // reporte filtrando por hora de apertura. Ver `docs/DISENO_TURNOS.md` §1.3.
      //
      // Con `franjas_activas = false` esto es `null` — o sea, todos los locales
      // de hoy siguen exactamente igual.
      franja: franjaAlEscribir(configuracion, cobradoEn, turnos),
      propina: fiscalTicket.propina,
      // ── CUÁNTAS VECES HA SALIDO ESTE TICKET EN PAPEL ────────────────────
      // Nace en 1 porque abajo se imprime, y en 0 cuando NO se imprime nada
      // —flujo de un solo papel en mesa, donde el comprobante salió al pedir
      // la cuenta—. La condición es la misma que decide el papel; ver
      // `yaSeImprimioLaCuenta` unas líneas más abajo.
      //
      // El número importa porque entra en el id del documento al reimprimir
      // desde Reportes: `sufijoCopia` no pone sufijo a la copia 1, y
      // `hub/cola.rs` descarta por id ya impreso SIN dar error. Arrancar en 0
      // una venta cuyo ticket sí salió haría que su primera reimpresión
      // pidiera el id del original y el hub la tirara en silencio.
      copias_impresas:
        esDeSalon && (configuracion?.flujo_cuenta || '') === 'ticket_final'
          ? 0
          : 1,
      mesa: esDeSalon ? mesaActual.id : null,
      ...cuentaDeVenta(
        isMesa ? { ...mesaActual, orden_actual: cuentaCobrada } : null,
        {
          folioParcial: folioDeLaCuenta,
        },
      ),
      // CRM: asociación opcional hecha en ModalCobro (null = mostrador).
      cliente_id: datosPago?.clienteId ?? null,
    };

    const ventaVisual = {
      ...nuevaVentaBD,
      iva: ivaTicket,
      cambio_entregado: montos.cambio,
      // Sólo para el papel: con cuánto pagó el cliente. No va a la base.
      efectivo_recibido: montos.efectivo_recibido,
      mesa_nombre: esDeSalon ? mesaActual.nombre : 'Directa',
      _quedaGente:
        (isParcial || !!folioDeLaCuenta) && carritoRestante.length > 0,
    };

    enqueueAction('ventas', 'insert', nuevaVentaBD);
    useAppStore.setState((prev) => ({
      ventas: [...(prev.ventas || []), nuevaVentaBD],
    }));

    // VENTA DIRECTA → KDS: en mostrador no hubo "mandar a producción", así que
    // la comanda nace AQUÍ al cobrar (cocina/barra preparan lo ya pagado).
    // Con paquetes expandidos por componente y enrutados a su estación.
    if (!esDeSalon && itemsTicket.length > 0) {
      const comandaDirecta = {
        id: siguienteIdComanda({ nombreLocal: configuracion?.nombre_empresa }),
        restaurante_id: useAuthStore.getState().restauranteId, // RLS
        folio: nuevaVentaBD.folio,
        mesa: 'Mostrador',
        mesa_id: null,
        // Quien tomó el pedido, no quien lo cobró: es a quien le preguntan.
        mesero:
          (esPedidoMostrador && cuentaCobrada.abierta_por) ||
          (user?.nombre ?? 'Sistema'),
        mandada_por: claveDePersona(persona),
        fecha_hora: horaBase().toISOString(),
        items: construirItemsComanda(
          itemsTicket,
          recetas,
          configuracion?.enrutamiento,
          subsVenta,
          configuracion?.enrutamiento_platillos,
        ),
        estado: 'preparando',
      };
      // Una por estación, como en la mesa (0.3.8).
      partirPorEstacion(comandaDirecta, () =>
        siguienteIdComanda({ nombreLocal: configuracion?.nombre_empresa }),
      ).forEach((parte) => {
        registrarComandaKDS(parte);
        void Promise.resolve(enqueueAction('comandas', 'insert', parte)).then(
          (idTarea) => imprimirComandaSiHaceFalta(parte, idTarea),
        );
      });
    }

    // TICKET DE COBRO. También sin esperar: el dinero ya entró y la venta ya
    // está en Dexie. Un fallo de impresión no puede revertir un cobro ni dejar
    // al cajero mirando una rueda mientras el cliente espera.
    // El ticket tampoco espera, pero ahora sí avisa: antes fallaba en silencio
    // y el cajero se quedaba mirando la impresora sin saber por qué.
    //
    // ── EL SEGUNDO PAPEL, CUANDO NO TOCA ────────────────────────────────────
    // Con `ticket_final` el comprobante ya salió al pedir la cuenta y lo tiene
    // el cliente en la mano: imprimir otro es el duplicado que este cambio vino
    // a quitar. En mostrador NO aplica —ahí no hay «pedir cuenta», así que el
    // ticket del cobro es el único papel que existe.
    const yaSeImprimioLaCuenta =
      esDeSalon && (configuracion?.flujo_cuenta || '') === 'ticket_final';

    // ── EL CAJÓN, CUANDO NO HAY TICKET QUE LO LLEVE ─────────────────────────
    // El pulso viaja DENTRO del ticket (`construirTicket` lo decide por el
    // método de pago). Con el flujo de un solo papel no se imprime ninguno al
    // cobrar, así que sin esto el cajón NO SE ABRIRÍA NUNCA — un fallo que
    // introdujo el propio cambio de un papel y que sólo se ve con dinero en la
    // mano.
    //
    // Se dispara SÓLO en ese caso: cuando sí hay ticket, él lleva el pulso y
    // mandar otro sería un segundo golpe al solenoide sin ganar nada.
    //
    // Fuera de la cola a propósito: un pulso reintentado abriría el cajón
    // cuando la impresora vuelva, con dinero dentro y nadie delante. Si falla,
    // el cajero tiene una llave. Ver `abrirCajon` en lib/Hub.js.
    if (
      yaSeImprimioLaCuenta &&
      (nuevaVentaBD.metodo_pago === 'efectivo' ||
        nuevaVentaBD.metodo_pago === 'mixto')
    ) {
      // ── Y QUEDA REGISTRADO ────────────────────────────────────────────
      // Hasta el 04-sep esto era `void abrirCajon()` a secas: el cajón se
      // abría en cada venta en efectivo y NO se escribía nada en Auditoría.
      // Ninguna apertura dejaba nombre, ni con llave ni sin ella — y mientras
      // eso fuera cierto, quitar la llave de la caja no era una decisión que
      // se pudiera tomar. Ver `docs/DISENO_ARQUEO_Y_CAJON.md`.
      //
      // El pulso sigue fuera de la cola y el registro va por ella: son las dos
      // piezas que tiran en direcciones opuestas, y `lib/Cajon.js` las
      // mantiene separadas.
      void abrirCajonConRegistro({
        motivo: MOTIVOS.VENTA,
        // Quien está en el turno de este aparato, igual que el resto de la
        // pantalla: se lee del store, no de una variable que aquí no existe.
        usuario:
          useSessionStore.getState().empleadoActivo?.nombre ||
          user?.nombre ||
          'Cajero',
        folio: nuevaVentaBD.folio,
        abrir: abrirCajon,
        registrar: registrarAuditoria,
      });
    }

    if (!yaSeImprimioLaCuenta)
      void enviarTicket(ventaVisual, configuracion).then((r) => {
        // `salioPapel` y no `r.ok`: ver `avisoDeImpresion`. Un descarte por id
        // repetido vuelve con `ok: true` y sin papel.
        if (!salioPapel(r))
          showToast(avisoDeImpresion('El ticket', { resultado: r }), 'info');
      });
    // CRM: acumular visita/gasto/puntos DESPUÉS de encolar la venta (la cola
    // es FIFO: la fila de ventas ya existirá cuando la RPC corra en el server).
    if (nuevaVentaBD.cliente_id) {
      registrarVisitaCliente(
        nuevaVentaBD.id,
        nuevaVentaBD.cliente_id,
        granTotalTicket,
      );
      // Lealtad: canje elegido en ModalCobro. canje_id derivado del id de la
      // venta → idempotente por diseño (ledger crm_canjes) y rastreable.
      if (datosPago?.canje?.puntos > 0) {
        canjearPuntosCliente(
          nuevaVentaBD.id,
          nuevaVentaBD.cliente_id,
          datosPago.canje.puntos,
          datosPago.canje.nombre,
        );
        registrarAuditoria({
          fecha: horaBase().toISOString(),
          usuario: user?.nombre || 'Sistema',
          accion: 'CANJE_RECOMPENSA',
          modulo: 'POS',
          nivel: 'info',
          detalles: `Folio ${nuevaVentaBD.folio}: canje "${datosPago.canje.nombre}" (−${datosPago.canje.puntos} pts${
            Number(datosPago.canje.monto) > 0
              ? `, descuento $${datosPago.canje.monto}`
              : ''
          }) del cliente ${datosPago?.clienteNombre || nuevaVentaBD.cliente_id}.`,
        });
      }
    }
    // Inventario: en MESA ya se descontó al mandar a producción. Solo la VENTA
    // DIRECTA descuenta aquí (se vende, se corrobora y luego se prepara).
    if (!esDeSalon) {
      // Aquí el origen es la venta: en mostrador no hay comanda previa.
      descontarStockVenta(itemsTicket, subsVenta, nuevaVentaBD.id);
    }

    registrarAuditoria({
      fecha: horaBase().toISOString(),
      usuario: user?.nombre || 'Sistema',
      accion: 'COBRO_TICKET',
      modulo: 'POS',
      nivel: fiscalTicket.descuento > 0 ? 'warning' : 'info',
      detalles: `Folio ${nuevaVentaBD.folio} cobrado. Total: $${granTotalTicket}${
        fiscalTicket.descuento > 0
          ? ` | Descuento: $${fiscalTicket.descuento} autorizado por ${datosPago?.descuentoAutorizadoPor || 'sesión de gestión'}`
          : ''
      }`,
    });

    if (esPedidoMostrador) {
      sacarPedido(mesaActual);
      setCarrito([]);
    } else if (isMesa) {
      if (ventaVisual._quedaGente) {
        const mesaActualizada = {
          ...mesaActual,
          estado: 'ocupada',
          orden_actual: {
            // Todo lo que ya llevaba la cuenta, y este cobro sumado a los que
            // conoce. El folio impreso sólo si no se lo llevó esta venta.
            ...conCobro(cuentaCobrada, nuevaVentaBD),
            items: carritoRestante,
            // Con cortesías y descuentos (H63): el mapa enseñaba de más.
            ...totalesDeOrden(carritoRestante, {
              ivaRate: ivaRaw,
              preciosIncluyenIva,
            }),
          },
        };
        enqueueAction('mesas', 'upsert', mesaActualizada);
        useAppStore.setState((prev) => ({
          mesas: prev.mesas.map((m) =>
            m.id === mesaActual.id ? mesaActualizada : m,
          ),
        }));
        setCarrito(carritoRestante);
      } else {
        const mesaLiberada = soltarCuenta({
          ...mesaActual,
          orden_actual: cuentaCobrada,
        });
        enqueueAction('mesas', 'upsert', mesaLiberada);

        // Cerrar las comandas activas de esta mesa al cobrar: salen de la fila
        // del KDS y del panel de rondas (estado 'completada').
        const comandasMesa = (
          useAppStore.getState().comandas_activas || []
        ).filter(
          (c) =>
            String(c.mesa_id) === String(mesaActual.id) &&
            !['completada', 'cancelada'].includes(c.estado),
        );
        comandasMesa.forEach((c) => {
          enqueueAction('comandas', 'upsert', { ...c, estado: 'completada' });
        });

        // Si era una mesa principal de un grupo, liberar también las satélites.
        const satelites = (useAppStore.getState().mesas || []).filter(
          (m) => String(m.mesa_principal_id) === String(mesaActual.id),
        );
        satelites.forEach((s) => {
          enqueueAction('mesas', 'upsert', soltarCuenta(s));
        });

        useAppStore.setState((prev) => ({
          mesas: prev.mesas.map((m) => {
            if (String(m.id) === String(mesaActual.id)) return mesaLiberada;
            if (String(m.mesa_principal_id) === String(mesaActual.id))
              return soltarCuenta(m);
            return m;
          }),
          comandas_activas: prev.comandas_activas
            .map((c) =>
              String(c.mesa_id) === String(mesaActual.id) && !rondaTerminada(c)
                ? { ...c, estado: 'completada' }
                : c,
            )
            // De esta mesa sólo queda lo cancelado que alguien no ha visto.
            .filter(
              (c) =>
                String(c.mesa_id) !== String(mesaActual.id) ||
                hayAvisoDeCancelacion(c),
            ),
        }));
        setCarrito([]);
      }
    } else {
      setCarrito([]);
    }

    setShowModalCobro(false);
    setSubsVenta({});
    setIsProcessing(false);
    setTicketGenerado(ventaVisual);
  };

  /**
   * El botón «Imprimir» del ticket que se enseña recién cobrada la venta.
   *
   * ── LO QUE HACÍA ANTES ──────────────────────────────────────────────────
   * `window.print()` a secas, dentro de `TicketImpresion`. En el navegador eso
   * saca el modal por la impresora del sistema en A4; en la caja —Tauri sobre
   * WebView2— es una de dos: o no hace nada, o abre un diálogo de Windows para
   * mandar el ticket a una hoja tamaño carta. Ninguna de las dos es lo que
   * quiere quien lo pulsa, que es papel térmico como el que acaba de salir.
   *
   * ── POR QUÉ CUENTA COPIAS ───────────────────────────────────────────────
   * Porque el ticket original ya salió al cobrar. Éste es, por definición, la
   * copia 2, y `hub/cola.rs` descarta por id repetido SIN dar error. Sin subir
   * `copias_impresas` el papel no saldría y el sistema diría que sí. Hermano
   * exacto del botón de reimpresión de Reportes; comparten razón y forma.
   */
  const reimprimirTicketRecien = async () => {
    const venta = ticketGenerado;
    if (!venta || reimprimiendoTicket) return;

    setReimprimiendoTicket(true);
    const copia = safeNumber(venta.copias_impresas, 1) + 1;

    try {
      const r = await enviarTicket(venta, configuracion, {
        copia,
        // Una copia no mueve dinero: el cajón ya se abrió al cobrar.
        abrirCajon: false,
      });

      if (!salioPapel(r)) {
        showToast(
          r?.estado === 'duplicado'
            ? 'El hub descartó esta copia como repetida y no salió papel. Avisa a soporte.'
            : 'No se pudo imprimir la copia. Revisa la impresora.',
          'error',
        );
        return;
      }

      // El contador sube DESPUÉS del papel, y se sube en los tres sitios donde
      // vive esta venta: el modal abierto, la lista en memoria y la cola de
      // sincronización. Dejar fuera el modal haría que el segundo clic pidiera
      // otra vez la copia 2 y el hub la descartara en silencio.
      const actualizada = { ...venta, copias_impresas: copia };
      setTicketGenerado(actualizada);
      // ── SUBE LA FILA DE LA BASE, NO LA DEL PAPEL (H29, 25-nov) ──────────
      // `venta` es el ticket de pantalla (`ventaVisual`): lleva el cambio, lo
      // recibido y el nombre de la mesa, que sólo existen para imprimirse. Si
      // viajan, PostgREST rechaza la fila entera (PGRST204) y queda «1 cambio
      // sin sincronizar» permanente. Se quitan aquí y no se manda sólo el
      // contador: la cola sube un update como upsert y reemplaza la copia
      // local, así que necesita la fila completa.
      const {
        cambio_entregado,
        efectivo_recibido,
        mesa_nombre,
        _quedaGente,
        ...fila
      } = actualizada;
      enqueueAction('ventas', 'update', fila);
      useAppStore.setState((prev) => ({
        ventas: (prev.ventas || []).map((x) =>
          String(x.id) === String(venta.id)
            ? { ...x, copias_impresas: copia }
            : x,
        ),
      }));

      registrarAuditoria?.({
        fecha: horaBase().toISOString(),
        usuario: user?.nombre ?? 'Sistema',
        accion: 'REIMPRESION_TICKET',
        modulo: 'POS',
        nivel: 'info',
        detalles:
          `Folio ${venta.folio} reimpreso desde el ticket de cobro. ` +
          `Impresión ${copia}.`,
      });

      showToast(`Copia ${copia} del folio ${venta.folio}.`, 'success');
    } finally {
      setReimprimiendoTicket(false);
    }
  };

  const handleCerrarTicket = () => {
    const quedaGente = ticketGenerado?._quedaGente;
    setTicketGenerado(null);
    // La venta terminó: en teléfono la hoja del carrito no debe quedarse arriba
    // tapando el catálogo con una lista ya vacía.
    setCarritoAbierto(false);
    if (quedaGente)
      showToast(
        'Ticket individual cobrado. La mesa sigue abierta para el resto.',
        'success',
      );
    // Por la dirección y no por la mesa: el pedido de Mostrador ya se borró.
    else if (mesaId) navigate('/mesas');
    else showToast('¡Venta de mostrador cerrada!', 'success');
  };

  // ─── ATAJOS DEL POS (Proyecto D · tanda 3) ───────────────────────────────
  // Teclas de función, que es la convención de los POS de restaurante: un
  // cajero con oficio ya las tiene en los dedos y NUNCA chocan con escribir.
  //
  // Los atajos no se saltan ninguna regla: llaman a los MISMOS handlers que
  // los botones, así que heredan sus gates (carrito vacío, mesero que no
  // cobra en mesa, aviso de rondas sin entregar, gate de inventario). Un atajo
  // que esquive una validación es un bug de caja, no una comodidad.
  const hayModalAbierto =
    showModalCobro ||
    mostrarGateStock ||
    modalRondasPendientes ||
    !!modalElecciones ||
    !!modalMods ||
    !!lineaDescuento ||
    quitandoPedido ||
    // `modalParcial` faltaba, y no era sólo cosa de Escape: sin estar aquí,
    // TODOS los atajos del POS seguían vivos con el cuadro abierto. Elegir
    // unidades mientras `+` y `−` mueven el carrito de debajo es un descuadre
    // esperando a pasar. Encontrado el 31-ago.
    modalParcial !== null ||
    !!ticketGenerado;

  const hayCarrito = carrito.length > 0;
  // El +/− actúa sobre la ÚLTIMA línea agregada: es la que el cajero acaba de
  // tocar y la que quiere corregir. Sin esto haría falta un cursor de carrito,
  // que en una pantalla táctil no aporta.
  const ultimaLinea = carrito[carrito.length - 1];

  useAtajos(
    'pos',
    {
      f9: {
        descripcion: puedeCobrarAqui || isMesa ? 'Cobrar' : 'Mandar a la caja',
        accion: () => {
          if (!hayCarrito || isProcessing) return;
          if (puedeCobrarAqui) intentarCobrar();
          else if (!isMesa) mandarALaCaja();
        },
      },
      f2: {
        descripcion: 'Mandar a producción',
        accion: () => {
          if (!esDeSalon || !hayCarrito) return;
          handleGuardarEnMesa();
        },
      },
      f4: {
        descripcion: 'Pedir la cuenta',
        accion: () => {
          if (!esDeSalon || !hayCarrito) return;
          handlePedirCuenta();
        },
      },
      '+': {
        descripcion: 'Sumar 1 al último platillo',
        accion: () => ultimaLinea && modificarCantidad(ultimaLinea.id, 1),
      },
      '-': {
        descripcion: 'Restar 1 al último platillo',
        accion: () => ultimaLinea && modificarCantidad(ultimaLinea.id, -1),
      },
      escape: { descripcion: 'Salir del punto de venta', accion: salirDelPos },
    },
    // Con un modal encima, las teclas de acción se apagan: pulsar F9 sobre el
    // cuadro de cobro no puede volver a lanzar el cobro.
    { titulo: 'Punto de venta', activo: !hayModalAbierto },
  );

  // Scope de mayor precedencia mientras hay modal: Escape cierra lo que esté
  // abierto en vez de sacarte del POS.
  useAtajos(
    'pos-modal',
    {
      escape: {
        descripcion: 'Cerrar este cuadro',
        accion: () => {
          if (ticketGenerado) return handleCerrarTicket();
          if (modalMods) return setModalMods(null);
          if (modalElecciones) return setModalElecciones(null);
          if (mostrarGateStock) return setMostrarGateStock(false);
          if (modalRondasPendientes) return setModalRondasPendientes(false);
          if (showModalCobro) return setShowModalCobro(false);
          if (quitandoPedido) return setQuitandoPedido(false);
        },
      },
    },
    { titulo: 'Cuadro abierto', activo: hayModalAbierto },
  );

  // ── LA MESA DE OTRA ZONA (0.3.8, D7) ──────────────────────────────────────
  // El mapa ya no deja abrirla, pero `/pos?mesa=` se puede teclear o venir de
  // un enlace viejo, y aquí se corta. Se decide AL ENTRAR a la mesa y no en
  // cada pintada: si el gerente le pasa la zona a otro mientras el mesero
  // captura, lo capturado no se tira; que lo mande y salga. Por eso el «sí»
  // se recuerda hasta cambiar de mesa (estado derivado, el patrón de React
  // para ajustar estado cuando cambia una entrada).
  const turnoAbiertoPos = (turnos || []).find((t) => t.estado === 'abierto');
  const asignacionesPos = asignacionesVigentes({
    turnoAbierto: turnoAbiertoPos,
    configuracion,
  });
  const tocableAhora =
    !esDeSalon ||
    puedeTocarMesa({
      mesa: mesaActual,
      persona,
      cap: capPos,
      asignaciones: asignacionesPos,
      asistencias,
    });
  const [mesaAdmitida, setMesaAdmitida] = useState(null);
  if (isMesa && tocableAhora && mesaAdmitida !== mesaId) {
    setMesaAdmitida(mesaId);
  }
  const mesaAjena = isMesa && !tocableAhora && mesaAdmitida !== mesaId;
  if (mesaAjena) {
    const idDueno = asignacionesPos[zonaDe(mesaActual)];
    const dueno = (staff || []).find((s) => String(s.id) === String(idDueno));
    return (
      <div className="h-screen flex items-center justify-center bg-ops-panel-2 p-6 text-ops-ink">
        <div className="max-w-sm w-full bg-ops-panel border border-ops-border rounded-ui p-6 text-center space-y-4">
          <p className="text-lg font-black">
            {mesaActual.nombre} no es de tu zona
          </p>
          <p className="text-sm text-ops-muted">
            Es de {dueno ? dueno.nombre.split(' ')[0] : 'otro mesero'} (
            {zonaDe(mesaActual)}).
          </p>
          <OpsButton onClick={() => navigate('/mesas')}>
            Volver a mesas
          </OpsButton>
        </div>
      </div>
    );
  }

  // El rótulo de la hoja del carrito en el teléfono. «Mesa 11» y no «11» a
  // secas; si la mesa ya se llama «Mesa algo», no se repite la palabra.
  const nombreMesa = String(mesaActual?.nombre ?? '').trim();
  // Botones de la línea del carrito: en el teléfono, 44 px (H31 y H5).
  const tamBoton = acoplado ? 'w-8 h-8' : 'w-11 h-11';
  const tamIcono = acoplado ? 'w-10 h-10' : 'w-11 h-11';
  const tituloCarrito = !esDeSalon
    ? nombreMesa || 'Mostrador'
    : /^mesa\b/i.test(nombreMesa)
      ? nombreMesa
      : `Mesa ${nombreMesa}`;

  // ── EN EL TELÉFONO, LO QUE CRECE NO EMPUJA LOS BOTONES ───────────────────
  // La hoja mide lo que mide la pantalla. Las rondas y las cuentas impresas
  // eran bloques fijos junto a los botones: con dos rondas "Pedir Cuenta" y
  // "Cerrar Mesa y Cobrar" ya quedaban abajo de la pantalla, sin forma de
  // llegar a ellos (Chris, 25-dic, barrida de la 0.3.17). Ahora todo eso se
  // desliza junto con la comanda, y el total y los botones no se mueven. En la
  // caja, donde el carrito es columna, queda como estaba.
  const avisosDeCuenta = esDeSalon && (
    <>
      {/* La cuenta ya está en la mesa: se dice, y se ofrece la salida.
          Un botón que simplemente no responde se lee como una app rota;
          un aviso con su llave al lado se lee como una regla. */}
      {cuentaCerrada && (
        <div className="mb-3 p-3 rounded-ui border-2 border-ops-warn bg-ops-warn/10">
          <p className="text-xs font-black text-ops-ink mb-2">
            Cuenta impresa y entregada
            {mesaActual?.orden_actual?.folio
              ? ` · ${mesaActual.orden_actual.folio}`
              : ''}
          </p>
          <p className="text-[11px] font-bold text-ops-muted mb-3">
            No se puede agregar hasta cobrarla. Si el cliente pidió algo más,
            reábrela. Si sólo quiere el papel otra vez, imprímele una copia.
          </p>
          {/* Las dos salidas, y en este orden. Reabrir es la que
                cambia algo —pide PIN y desbloquea la cuenta—; la copia
                no mueve nada. Sin ella, «se me cayó el papel» obligaba
                a reabrir, y una operación privilegiada usada por
                costumbre deja de proteger lo que protege. */}
          <div className="flex flex-wrap gap-2">
            <OpsButton tamano="sm" onClick={intentarReabrir}>
              Reabrir cuenta
            </OpsButton>
            <OpsButton
              tamano="sm"
              icono={ReceiptText}
              onClick={reimprimirCuenta}
              disabled={reimprimiendoCuenta || !mesaActual?.orden_actual?.folio}
            >
              Imprimir copia
            </OpsButton>
          </div>
        </div>
      )}

      {/* ── CUENTAS YA IMPRESAS DE ESTA MESA (§F) ────────────────
            Se derivan del carrito: cada línea lleva su folio. No hay
            una lista guardada aparte, que sería una segunda versión de
            lo mismo y acabaría discrepando. */}
      {foliosDelCarrito(carrito).map((folio) => (
        <div
          key={folio}
          className="mb-3 p-3 rounded-ui border-2 border-ops-accent/40 bg-ops-accent/5"
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-xs font-black text-ops-ink">Cuenta {folio}</p>
            <p className="text-sm font-black text-ops-ink">
              {totalDeCuenta(folio).toLocaleString('es-MX', {
                style: 'currency',
                currency: 'MXN',
              })}
            </p>
          </div>
          <p className="text-[11px] font-bold text-ops-muted mb-2">
            {lineasDeCuenta(carrito, folio).length} renglón(es) impresos. Se
            cobra exactamente lo que dice ese papel.
          </p>
          <div className="flex flex-wrap gap-2">
            {puedeCobrarAqui && (
              <OpsButton
                tamano="sm"
                variante="cobro"
                icono={CreditCard}
                onClick={() => cobrarCuenta(folio)}
                disabled={isProcessing}
              >
                Cobrar esta
              </OpsButton>
            )}
            <OpsButton
              tamano="sm"
              onClick={() => deshacerCuentaParcial(folio)}
              disabled={isProcessing}
            >
              Deshacer
            </OpsButton>
          </div>
        </div>
      ))}

      {/* Dividir sólo tiene sentido con `ticket_final`: en el flujo
            de dos papeles la pre-cuenta no lleva número, así que no
            habría nada que conciliar. */}
      {(configuracion?.flujo_cuenta || '') === 'ticket_final' &&
        quedaPorFacturar(carrito) && (
          <OpsButton
            tamano="sm"
            icono={ReceiptText}
            onClick={abrirParcial}
            disabled={carrito.length === 0}
            className="w-full mb-3"
          >
            Separar cuenta
          </OpsButton>
        )}
    </>
  );

  const rondasDeLaMesa = esDeSalon && (
    <PanelRondas
      mesaId={mesaActual.id}
      onRondaEntregada={marcarRondaEntregada}
      cuentaImpresa={
        mesaActual.estado === 'por_cobrar' ||
        !!mesaActual.orden_actual?.folio ||
        foliosDelCarrito(carrito).length > 0
      }
      onRegresar={(salen) => {
        const vieja = firmaDeLineas(mesaActual.orden_actual?.items);
        setCopiasViejas((l) => [...l, vieja]);
        setCarrito((prev) => regresarAlCarrito(prev, salen));
      }}
    />
  );

  return (
    // `h-full` y no `h-screen`: el aviso de cobro repetido va encima, y con el
    // alto de la ventana el botón de cobrar quedaba fuera de la pantalla.
    <div className="h-full flex bg-ops-panel-2 font-sans overflow-hidden text-ops-ink transition-colors duration-lenta">
      {/* ─── PANEL IZQUIERDO: MENÚ DE PRODUCTOS ───
          Se lleva TODA la altura, también en teléfono. Antes se repartía
          `h-[50vh]` con el carrito, y en un teléfono de 844 px eso dejaba al
          catálogo —descontando cabecera y categorías— sitio para una fila y
          media de productos. El mesero se pasaba el turno desplazando. */}
      <div className="flex-1 min-w-0 flex flex-col h-full lg:border-r border-ops-border bg-ops-panel-2 transition-colors duration-lenta">
        <div className="bg-ops-panel p-5 border-b border-ops-border flex items-center justify-between shadow-sm z-10 transition-colors duration-lenta">
          <div className="flex items-center gap-2 lg:gap-4 min-w-0 lg:shrink-0">
            <button
              onClick={salirDelPos}
              className="p-2 shrink-0 hover:bg-ops-panel-2 dark:hover:bg-ops-border rounded-ui text-ops-muted hover:text-ops-ink dark:hover:text-ops-ink transition-colors"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div className="min-w-0">
              {/* Pantalla completa: aquí no hay encabezado de arriba, así que
                  la carta la dice el propio POS, con su nombre real debajo. */}
              <h1 className="text-xl font-black font-syne text-ops-ink whitespace-nowrap">
                {CARTA_POS.nombre}
              </h1>
              <p className="text-xs font-bold text-ops-muted uppercase tracking-[0.06em] truncate">
                {CARTA_POS.modulo} · {productosFiltrados.length}{' '}
                {productosFiltrados.length === 1 ? 'platillo' : 'platillos'}
              </p>
            </div>
            <BotonAyuda familia="ops" />
          </div>

          {/* Atajos a la vista: en un turno nadie abre la ayuda, pero de tanto
              verlos aquí se aprenden. Salen del registro vivo, no de una lista
              escrita a mano. */}
          <div className="flex items-center gap-3 min-w-0 shrink-0 lg:shrink pl-3 lg:pl-6">
            <HintsAtajos
              scope="pos"
              className="hidden xl:flex text-ops-muted"
            />
            {/* Pantalla completa: aquí no hay barra de arriba, así que el aviso
                de lo que subió a la nube va en el encabezado propio (0.3.4). */}
            <AvisoSincronizado familia="ops" compacto={!acoplado} />
          </div>
        </div>

        {/* ── EL BUSCADOR (0.3.3, Chris 19-nov) ──────────────────────────
            Sólo se activa tocándolo: ninguna tecla del turno lo abre sola, y
            con el foco aquí los atajos del POS (F2, F4, F9, +, −, Escape) no
            disparan. Filtra mientras se escribe, en todas las categorías; Enter
            no agrega nada, para que nada entre al carrito sin mirarlo. La
            lógica está en lib/BusquedaPos.js. */}
        <div className="bg-ops-panel px-4 pt-3 shrink-0 transition-colors duration-lenta">
          <div className="flex items-center gap-2 bg-ops-panel-2 border-2 border-ops-border rounded-ui px-3 focus-within:border-ops-accent">
            <Search className="w-5 h-5 text-ops-muted shrink-0" />
            <input
              type="search"
              aria-label="Buscar producto"
              placeholder="Buscar producto o código"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
                if (e.key === 'Escape') setBusqueda('');
              }}
              className="sin-cruz-nativa w-full min-h-11 bg-transparent py-2 font-bold text-ops-ink outline-none placeholder:text-ops-muted"
            />
            {busqueda && (
              <button
                type="button"
                aria-label="Borrar búsqueda"
                onClick={() => setBusqueda('')}
                className="w-11 h-11 -mr-2 flex items-center justify-center text-ops-muted hover:text-ops-ink shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        <div className="bg-ops-panel px-4 py-3 border-b border-ops-border flex items-center gap-3 shrink-0 transition-colors duration-lenta">
          <div className="flex-1 min-w-0 flex gap-3 overflow-x-auto custom-scrollbar">
            {pestanas.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoriaTocada(cat)}
                aria-pressed={categoriaActiva === cat}
                className={`px-5 py-2.5 rounded-ui font-black text-sm whitespace-nowrap transition-all border ${
                  categoriaActiva === cat
                    ? 'bg-ops-danger text-ops-danger-fg shadow-lg shadow-ops-danger/30 border-ops-danger'
                    : 'bg-ops-panel-2 text-ops-muted border-transparent hover:border-ops-border dark:hover:border-ops-border hover:text-ops-ink dark:hover:text-ops-ink'
                }`}
              >
                {cat}
              </button>
            ))}
            {hayOtraCarta && (
              <button
                type="button"
                aria-pressed={verOtraCarta}
                onClick={() =>
                  setOtraCartaEn(verOtraCarta ? null : franjaCarta)
                }
                className={`ml-auto px-5 py-2.5 rounded-ui font-black text-sm whitespace-nowrap transition-all border border-dashed ${
                  verOtraCarta
                    ? 'bg-ops-accent/15 text-ops-ink border-ops-accent'
                    : 'bg-ops-panel-2 text-ops-muted border-ops-border hover:text-ops-ink'
                }`}
              >
                {verOtraCarta
                  ? `Ocultar carta de la ${otraCarta}`
                  : `Carta de la ${otraCarta}`}
              </button>
            )}
          </div>
          {/* El mismo selector que Mesas (G11). Fuera de la fila que se
              desliza: dentro quedaría al final y nadie lo vería. */}
          <div
            role="group"
            aria-label="Orden de los productos"
            className="flex bg-ops-panel-2 p-1 rounded-ui border border-ops-border shrink-0"
          >
            {[
              ['ventas', 'Ventas', TrendingUp],
              ['alfabetico', 'A-Z', ArrowDownAZ],
            ].map(([id, texto, Icono]) => (
              <button
                key={id}
                type="button"
                aria-pressed={ordenCatalogo === id}
                aria-label={texto}
                title={
                  id === 'ventas'
                    ? 'Lo que más se vende primero'
                    : 'Orden alfabético'
                }
                onClick={() => {
                  setOrdenCatalogo(id);
                  guardarOrdenElegido(id);
                }}
                className={`min-w-10 min-h-10 px-2.5 rounded-ui font-bold text-xs flex items-center justify-center gap-1.5 transition-all ${
                  ordenCatalogo === id
                    ? 'bg-ops-accent text-ops-accent-fg shadow-sm'
                    : 'text-ops-muted hover:text-ops-ink'
                }`}
              >
                <Icono className="w-4 h-4" />
                <span className="hidden sm:inline">{texto}</span>
              </button>
            ))}
          </div>
        </div>

        {/* El hueco de abajo en estrecho es para la barra flotante del
            carrito: sin él, el último producto queda debajo y no se puede
            tocar — y es justo el que acabas de añadir al menú. */}
        <div className="flex-1 overflow-y-auto p-5 pb-24 lg:pb-5 custom-scrollbar bg-ops-panel-2 transition-colors duration-lenta">
          {/* Dos tamaños de tarjeta, por el ancho (Chris, 31-dic). En el
              teléfono manda que quepan muchos: sin icono. En computadora
              sobra sitio y la tarjeta es la grande, con su icono de 64 px; en
              un monitor ancho caben más columnas, no tarjetas más anchas. */}
          <div
            className={`grid ${
              acoplado
                ? 'grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-4'
                : 'grid-cols-[repeat(auto-fill,minmax(max(7rem,calc((100%-3rem)/5)),1fr))] gap-3'
            }`}
          >
            {productosFiltrados.map((prod) => (
              <button
                key={prod.id}
                onClick={() => agregarAlCarrito(prod)}
                className={`bg-ops-panel border-2 border-ops-border rounded-ui-lg flex flex-col items-center justify-center text-center hover:border-ops-accent dark:hover:border-ops-accent hover:shadow-lg hover:-translate-y-1 transition-all group ${
                  acoplado ? 'p-5 gap-3' : 'px-2.5 py-3 min-h-[72px]'
                }`}
              >
                {acoplado && (
                  <div className="w-16 h-16 shrink-0 bg-ops-panel-2 rounded-full flex items-center justify-center group-hover:bg-ops-accent/10 dark:group-hover:bg-ops-accent/20 transition-colors">
                    <Utensils className="w-6 h-6 text-ops-muted group-hover:text-ops-accent transition-colors" />
                  </div>
                )}
                <div>
                  <p className="font-black text-ops-ink text-sm leading-tight line-clamp-2">
                    {prod.nombre}
                  </p>
                  {!seVendeEn(prod, franjaCarta) && (
                    <p className="text-[10px] font-black uppercase tracking-widest text-ops-muted mt-1">
                      Carta de la {otraCarta}
                    </p>
                  )}
                  <p
                    className={`text-ops-ok font-black ${
                      acoplado ? 'mt-2 text-lg' : 'mt-1 text-base'
                    }`}
                  >
                    {formatoDinero(
                      getPrecio(conPrecioDeCarta(prod, franjaCarta)),
                    )}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ─── PANEL DERECHO: TICKET / CARRITO ───
          Columna fija en tablet y escritorio; hoja desde abajo en teléfono,
          con una barra flotante que ya enseña cuántas líneas van y por cuánto.
          El contenido es el mismo árbol en los dos casos. */}
      <PanelAcoplable
        abierto={carritoAbierto}
        onAbrir={() => setCarritoAbierto(true)}
        onCerrar={() => setCarritoAbierto(false)}
        // ── EN EL TELÉFONO, EL NOMBRE VA EN LA FILA DE LA ✕ (0.3.4) ─────────
        // La hoja ya gasta una fila sólo con el botón de cerrar, y debajo el
        // carrito ponía un bloque de dos renglones («COMANDA PARA» / «11»).
        // Chris, 25-nov: en el teléfono hay que aprovechar todo el espacio.
        // Así que el nombre sube a esa fila y el bloque se esconde en el
        // teléfono; en caja y tablet, donde el carrito es columna y no hoja,
        // queda igual.
        titulo={tituloCarrito}
        etiquetaAbrir={isMesa ? 'Ver comanda' : 'Ver carrito'}
        resumen={`${formatoDinero(granTotal)}`}
        insignia={carrito.reduce((n, i) => n + (Number(i.cantidad) || 0), 0)}
        // Con el carrito vacío no hay nada que ver: la barra sólo taparía
        // productos. Aparece en cuanto entra la primera línea.
        disparador={carrito.length > 0}
      >
        {/* En el teléfono el nombre ya va en la fila de la ✕ (arriba,
            `titulo`): este bloque sólo existe donde el carrito es columna.

            ── UN RENGLÓN, NO DOS (0.3.7) ────────────────────────────────────
            Hasta la 0.3.6 era «COMANDA PARA» encima de «11». La etiqueta no
            decía nada que el gorro no dijera ya, y costaba un renglón y un
            relleno de 24 px en la columna que más se mira de la caja. Chris,
            28-nov: siempre optimizar el espacio. Ahora dice lo mismo que la
            hoja del teléfono, «Mesa 11», y en el mismo renglón que el gorro. */}
        {acoplado && (
          <div
            className={`px-5 py-3 flex items-center gap-3 border-b border-ops-border text-ops-ink transition-colors duration-lenta ${isMesa ? 'bg-ops-danger/5' : 'bg-ops-panel-2'}`}
          >
            {isMesa ? (
              <ChefHat className="w-6 h-6 text-ops-danger shrink-0" />
            ) : (
              <ShoppingCart className="w-6 h-6 text-ops-accent shrink-0" />
            )}
            <h2 className="text-xl font-black font-syne tracking-tight leading-none truncate">
              {tituloCarrito}
            </h2>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5 space-y-3 custom-scrollbar bg-ops-panel-2/50 transition-colors duration-lenta">
          {!acoplado && avisosDeCuenta}
          {carrito.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-ops-muted">
              <ReceiptText className="w-20 h-20 mb-6 opacity-30" />
              <p className="font-black text-center text-lg font-syne uppercase tracking-widest opacity-50">
                Comanda Vacía
              </p>
              <p className="font-bold text-center mt-2 text-sm">
                Selecciona productos del menú
              </p>
              {sePuedeLiberar && (
                <OpsButton
                  className="mt-6"
                  onClick={async () => {
                    if (await liberarMesa(mesaActual.id)) navigate('/mesas');
                  }}
                >
                  Liberar mesa
                </OpsButton>
              )}
            </div>
          ) : (
            carrito.map((item) => (
              // ── UN SOLO ACOMODO, EN CAJA Y EN TELÉFONO (0.3.7) ──────────────
              // Arriba el nombre y, en su mismo renglón a la derecha, el
              // importe; debajo, lo elegido, la nota y el estado; y al final
              // los botones. Hasta la 0.3.6 la caja ponía los botones junto
              // al nombre y le dejaba unos 150 px: «Botellín de / agua» en dos
              // renglones y el precio en un tercero. El teléfono ya bajaba los
              // botones (H31); ahora los dos hacen lo mismo, y la tarjeta mide
              // casi lo mismo que antes porque el nombre ya no se parte.
              <div
                key={item.id}
                className="bg-ops-panel border border-ops-border p-4 rounded-ui flex flex-col gap-3 hover:border-ops-accent/30 transition-colors"
              >
                <div className="min-w-0">
                  {(() => {
                    // El importe que se muestra es el NETO: si el cajero ve el
                    // precio de lista junto a un badge de descuento, tiene que
                    // hacer la resta mentalmente y ahí es donde se equivoca.
                    const linea = importeDeLinea({
                      precio: getPrecio(item),
                      cantidad: safeNumber(item.cantidad, 0),
                      descuento: item.descuento,
                    });
                    return (
                      <>
                        <div className="flex items-baseline justify-between gap-3">
                          <h4 className="flex-1 min-w-0 font-black text-ops-ink text-sm leading-tight break-words">
                            {item.nombre}
                          </h4>
                          <p
                            data-testid="importe-de-linea"
                            className="shrink-0 text-ops-ok font-black text-sm tabular-nums"
                          >
                            {formatoDinero(linea.neto)}
                          </p>
                        </div>
                        {linea.descuento > 0 && (
                          <div className="mt-1 flex items-baseline justify-end gap-2 flex-wrap">
                            <span className="text-[10px] font-black uppercase tracking-widest text-ops-warn bg-ops-warn/10 border border-ops-warn/30 px-2 py-0.5 rounded-ui">
                              {etiquetaDescuento(item.descuento)}
                            </span>
                            <span className="text-[11px] text-ops-muted line-through tabular-nums">
                              {formatoDinero(linea.bruto)}
                            </span>
                          </div>
                        )}
                      </>
                    );
                  })()}
                  {/* Lo elegido y la nota se ven SIEMPRE en el carrito, no
                      escondidos tras un icono. Es lo que el mesero repite en
                      voz alta para confirmar con el cliente antes de mandar. */}
                  {(item.modificadores || []).length > 0 && (
                    <ul className="mt-1.5 space-y-0.5">
                      {item.modificadores.map((m) => (
                        <li
                          key={`${m.grupo_id}-${m.id_opcion}`}
                          className="text-[11px] font-bold text-ops-muted leading-tight"
                        >
                          · {m.nombre}
                        </li>
                      ))}
                    </ul>
                  )}
                  {item.nota && (
                    <p className="mt-1.5 text-[11px] font-bold text-ops-accent leading-tight break-words">
                      📝 {item.nota}
                    </p>
                  )}
                  {/* Qué pasó con lo enviado: entregado, listo y en cocina
                      (0.3.7). Ver `EstadoDeLinea` y `lib/Entregas.js`. */}
                  <EstadoDeLinea
                    estado={estadosDeLinea.get(String(item.id))}
                    className="mt-2"
                  />
                  {item.por_confirmar && (
                    <div className="mt-3 p-3 rounded-ui border-2 border-ops-warn bg-ops-warn/10">
                      <p className="text-xs font-bold text-ops-ink mb-2">
                        Lo mandó un aparato sin conexión. ¿Es de esta mesa?
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <OpsButton
                          tamano="sm"
                          onClick={() => confirmarDeEstaMesa(item)}
                        >
                          Sí es de esta mesa
                        </OpsButton>
                        <OpsButton
                          tamano="sm"
                          onClick={() =>
                            setQuitarAjena({ item, motivo: '', pin: '' })
                          }
                        >
                          No es
                        </OpsButton>
                      </div>
                    </div>
                  )}
                </div>

                {/* ── LOS BOTONES DE LA LÍNEA (H31, 0.3.5; 0.3.7) ────────────
                    Su propio renglón, en el teléfono y en la caja. En el
                    teléfono crecen a 44 px, lo que promete index.css (H5); en
                    la caja, con ratón, se quedan en su tamaño. */}
                <div
                  data-testid="acciones-de-linea"
                  className="flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-1 bg-ops-panel-2 border border-ops-border p-1 rounded-ui shrink-0 h-fit">
                    <button
                      onClick={() => modificarCantidad(item.id, -1)}
                      aria-label="Quitar uno"
                      className={`${tamBoton} bg-ops-panel text-ops-ink rounded-ui flex items-center justify-center active:scale-95 hover:bg-ops-panel-2 dark:hover:bg-ops-border transition-colors shadow-sm dark:shadow-none`}
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span
                      className={`${acoplado ? 'w-8' : 'w-10'} text-center font-black text-ops-ink`}
                    >
                      {safeNumber(item.cantidad, 0)}
                    </span>
                    <button
                      onClick={() => modificarCantidad(item.id, 1)}
                      aria-label="Agregar uno"
                      className={`${tamBoton} bg-ops-panel text-ops-ink rounded-ui flex items-center justify-center active:scale-95 hover:bg-ops-panel-2 dark:hover:bg-ops-border transition-colors shadow-sm dark:shadow-none`}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => abrirNotaDeLinea(item)}
                      title="Cómo lo quiere / nota para cocina"
                      className={`${tamIcono} flex items-center justify-center rounded-ui transition-colors ${
                        item.nota || (item.modificadores || []).length > 0
                          ? 'text-ops-accent bg-ops-accent/10'
                          : 'text-ops-muted hover:bg-ops-panel-2'
                      }`}
                    >
                      <StickyNote className="w-5 h-5" />
                    </button>

                    <button
                      onClick={() => setLineaDescuento(item)}
                      title="Descuento a este producto"
                      className={`${tamIcono} flex items-center justify-center rounded-ui transition-colors ${
                        item.descuento
                          ? 'text-ops-warn bg-ops-warn/10'
                          : 'text-ops-muted hover:bg-ops-panel-2'
                      }`}
                    >
                      <Percent className="w-5 h-5" />
                    </button>

                    <button
                      onClick={() => removerDelCarrito(item.id)}
                      aria-label="Quitar de la comanda"
                      title="Quitar de la comanda"
                      className={`${tamIcono} flex items-center justify-center text-ops-danger/80 hover:bg-ops-danger/10 dark:hover:bg-ops-danger/20 hover:text-ops-danger dark:hover:text-ops-danger rounded-ui transition-colors shrink-0`}
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
          {!acoplado && esDeSalon && (
            <div className="-mx-5 border-t border-ops-border">
              {rondasDeLaMesa}
            </div>
          )}
        </div>

        {/* Panel de Rondas: estado dinámico de las comandas enviadas a producción */}
        {esDeSalon && acoplado && (
          <div className="border-t border-ops-border bg-ops-panel max-h-[40dvh] overflow-y-auto custom-scrollbar shrink-0">
            {rondasDeLaMesa}
          </div>
        )}

        <div
          className={`${acoplado ? 'p-6' : 'px-5 py-4'} shrink-0 bg-ops-panel border-t border-ops-border transition-colors duration-lenta`}
        >
          {acoplado ? (
            <div className="space-y-3 mb-6">
              <div className="flex justify-between text-ops-muted font-bold text-sm">
                <span>Subtotal</span>
                <span>{formatoDinero(subtotal)}</span>
              </div>
              <div className="flex justify-between text-ops-muted font-bold text-sm">
                <span>IVA ({ivaRaw * 100}%)</span>
                <span>{formatoDinero(totalIva)}</span>
              </div>
              <div className="flex justify-between text-ops-ink font-black text-3xl pt-4 border-t border-ops-border border-dashed">
                <span>Total</span>
                <span className="text-ops-ok">{formatoDinero(granTotal)}</span>
              </div>
            </div>
          ) : (
            <div className="mb-3">
              <p className="flex justify-between text-ops-muted font-bold text-xs">
                <span>Subtotal {formatoDinero(subtotal)}</span>
                <span>
                  IVA ({ivaRaw * 100}%) {formatoDinero(totalIva)}
                </span>
              </p>
              <p className="flex justify-between text-ops-ink font-black text-2xl">
                <span>Total</span>
                <span className="text-ops-ok">{formatoDinero(granTotal)}</span>
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3">
            {esDeSalon && (
              <>
                {acoplado && avisosDeCuenta}

                <div className="grid grid-cols-2 gap-3">
                  <OpsButton
                    tamano="lg"
                    icono={ChefHat}
                    tecla="F2"
                    onClick={handleGuardarEnMesa}
                    disabled={carrito.length === 0 || cuentaCerrada || mandando}
                    className="w-full"
                  >
                    A Producción
                  </OpsButton>

                  <OpsButton
                    tamano="lg"
                    icono={BellRing}
                    tecla="F4"
                    onClick={handlePedirCuenta}
                    disabled={carrito.length === 0 || cuentaCerrada}
                    className="w-full"
                  >
                    Pedir Cuenta
                  </OpsButton>
                </div>
              </>
            )}

            {puedeCobrarAqui && (
              <OpsButton
                // El botón más importante de la app: alto, con la tecla que
                // dispara lo MISMO (F9) impresa encima.
                tamano="lg"
                variante={esDeSalon ? 'cobro' : 'exito'}
                icono={CreditCard}
                tecla="F9"
                onClick={intentarCobrar}
                disabled={carrito.length === 0 || isProcessing}
                className="w-full py-5 text-lg"
              >
                {isProcessing
                  ? 'Procesando…'
                  : esDeSalon
                    ? 'Cerrar Mesa y Cobrar'
                    : 'Cobrar Ticket'}
              </OpsButton>
            )}
            {!puedeCobrarAqui && !isMesa && (
              <OpsButton
                tamano="lg"
                variante="exito"
                icono={Send}
                tecla="F9"
                onClick={mandarALaCaja}
                disabled={carrito.length === 0}
                className="w-full py-5 text-lg"
              >
                Mandar a la caja
              </OpsButton>
            )}
            {puedeCobrarAqui && esPedidoMostrador && (
              <OpsButton
                icono={Trash2}
                onClick={() => setQuitandoPedido(true)}
                disabled={isProcessing}
                className="w-full"
              >
                Quitar pedido
              </OpsButton>
            )}
          </div>
        </div>
      </PanelAcoplable>

      {/* MODAL: descuento por producto */}
      {lineaDescuento && (
        <DescuentoLineaModal
          item={lineaDescuento}
          rolSesion={user?.rol || user?.puesto}
          nombreSesion={user?.nombre}
          rolesPermisos={roles_permisos}
          onAplicar={(d, unidades) =>
            aplicarDescuentoLinea(lineaDescuento.id, d, unidades)
          }
          onQuitar={() => quitarDescuentoLinea(lineaDescuento.id)}
          onCerrar={() => setLineaDescuento(null)}
        />
      )}

      {/* MODAL: ¿cuántas personas? — se abre cada vez que se pide la cuenta,
          con el número que ya hubiera puesto. No se puede cerrar sin
          contestar (no hay onClose que siga adelante): es un candado, no un
          recordatorio. Cancelar deja la mesa como estaba, sin imprimir y sin
          marcarla por cobrar. */}
      {modalComensales && (
        <OpsModal
          titulo="¿Cuántas personas?"
          icono={Users}
          ancho="max-w-xs"
          onClose={() => setModalComensales(null)}
          pie={
            <>
              <OpsButton
                className="flex-1"
                onClick={() => setModalComensales(null)}
              >
                Cancelar
              </OpsButton>
              <OpsButton
                variante="cobro"
                className="flex-1"
                disabled={safeNumber(modalComensales.valor, 0) < 1}
                onClick={() => {
                  const n = safeNumber(modalComensales.valor, 0);
                  if (n < 1) return;
                  const seleccion = modalComensales.seleccion ?? null;
                  setModalComensales(null);
                  // El número viaja como parámetro: el `setState` de la mesa
                  // que hace `handlePedirCuenta` no ha ocurrido todavía. Y la
                  // selección viaja de vuelta por lo mismo: se guardó al abrir
                  // este cuadro porque sin ella se imprimiría la mesa entera.
                  handlePedirCuenta({ comensales: n, seleccion });
                }}
              >
                Imprimir cuenta
              </OpsButton>
            </>
          }
        >
          <p className="text-ops-muted font-bold text-sm mb-4">
            Cuenta a la gente sentada en {mesaActual?.nombre}. Es el único dato
            de la mesa que ya no se puede averiguar después de cobrar.
          </p>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            autoFocus
            value={modalComensales.valor}
            onChange={(e) =>
              // Se conserva el resto del estado —la selección—: reconstruir el
              // objeto con sólo `valor` la borraba al teclear el primer dígito.
              setModalComensales((prev) => ({
                ...prev,
                valor: e.target.value.replace(/[^0-9]/g, ''),
              }))
            }
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              const n = safeNumber(modalComensales.valor, 0);
              if (n < 1) return;
              const seleccion = modalComensales.seleccion ?? null;
              setModalComensales(null);
              handlePedirCuenta({ comensales: n, seleccion });
            }}
            className="w-full text-center text-4xl font-black font-syne bg-ops-bg border-2 border-ops-border rounded-ui py-4 text-ops-ink focus:border-ops-accent outline-none"
            placeholder="0"
          />
        </OpsModal>
      )}

      {/* MODAL: rondas sin entregar (aviso antes de cobrar) */}
      {modalRondasPendientes && (
        <OpsModal
          titulo="Hay comida sin entregar"
          icono={BellRing}
          ancho="max-w-sm"
          onClose={() => setModalRondasPendientes(false)}
          pie={
            <>
              <OpsButton
                className="flex-1"
                onClick={() => setModalRondasPendientes(false)}
              >
                Esperar la entrega
              </OpsButton>
              <OpsButton
                variante="cobro"
                className="flex-1"
                onClick={continuarCobro}
              >
                Cobrar igual
              </OpsButton>
            </>
          }
        >
          <p className="text-ops-muted font-bold text-sm">
            Esta mesa tiene rondas en producción o listas que aún no se
            entregan. Si cobras ahora, el cliente paga algo que todavía no
            recibió.
          </p>
        </OpsModal>
      )}

      {quitandoPedido && (
        <OpsModal
          titulo="¿Quitar este pedido?"
          icono={Trash2}
          ancho="max-w-sm"
          onClose={() => setQuitandoPedido(false)}
          pie={
            <>
              <OpsButton
                className="flex-1"
                onClick={() => setQuitandoPedido(false)}
              >
                Volver
              </OpsButton>
              <OpsButton
                variante="peligro"
                className="flex-1"
                onClick={quitarPedido}
              >
                Quitar
              </OpsButton>
            </>
          }
        >
          <p className="text-ops-muted font-bold text-sm">
            No se ha cobrado ni mandado a cocina. Queda anotado en Auditoría.
          </p>
        </OpsModal>
      )}

      {/* PIN para reabrir una cuenta ya entregada. Modal propio: window.confirm
          está vetado, y esto además pide un dato. */}
      {pidiendoReapertura && (
        <OpsModal
          titulo="Reabrir la cuenta"
          icono={ReceiptText}
          ancho="max-w-sm"
          onClose={() => setPidiendoReapertura(false)}
          pie={
            <>
              <OpsButton
                className="flex-1"
                onClick={() => setPidiendoReapertura(false)}
              >
                Cancelar
              </OpsButton>
              <OpsButton
                variante="cobro"
                className="flex-1"
                disabled={pinReapertura.length < 4}
                onClick={confirmarReapertura}
              >
                Reabrir
              </OpsButton>
            </>
          }
        >
          <p className="text-ops-muted font-bold text-sm mb-1">
            El cliente ya tiene la cuenta
            {mesaActual?.orden_actual?.folio
              ? ` ${mesaActual.orden_actual.folio}`
              : ''}
            . Reabrirla queda registrado.
          </p>
          <p className="text-ops-muted font-bold text-xs mb-4">
            PIN de quien autoriza (encargado, gerente o capitán):
          </p>
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            maxLength={6}
            value={pinReapertura}
            onChange={(e) => {
              setPinReapertura(e.target.value.replace(/\D/g, ''));
              setPinReaperturaError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && pinReapertura.length >= 4)
                confirmarReapertura();
            }}
            className="w-full text-center text-3xl tracking-[0.4em] font-black bg-ops-panel-2 dark:bg-ops-bg border-2 border-ops-border rounded-ui py-3 text-ops-ink"
            placeholder="••••••"
          />
          {pinReaperturaError && (
            <p className="text-ops-danger text-xs font-black mt-2">
              {pinReaperturaError}
            </p>
          )}
        </OpsModal>
      )}

      {/* MODAL: elecciones del paquete ("elige 1 de N" por grupo) */}
      {modalElecciones && (
        <div className="fixed inset-0 velo z-[120] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-ops-panel rounded-ui-lg w-full max-w-md shadow-2xl border-2 border-ops-border animate-in zoom-in-95 flex flex-col max-h-[90dvh]">
            <div className="px-5 py-4 border-b-2 border-ops-border flex justify-between items-center gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="bg-ops-accent/10 p-2 rounded-ui shrink-0">
                  <Package className="w-5 h-5 text-ops-accent" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-black font-syne text-lg sm:text-xl text-ops-ink leading-tight break-words">
                    {modalElecciones.paquete.nombre}
                  </h3>
                  <p className="text-xs font-bold text-ops-muted mt-1">
                    Arma el paquete
                  </p>
                </div>
              </div>
              <button
                onClick={() => setModalElecciones(null)}
                aria-label="Cerrar"
                className="w-11 h-11 -mr-2 flex items-center justify-center rounded-ui text-ops-muted hover:text-ops-ink hover:bg-ops-panel-2 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-5">
              {(modalElecciones.paquete.componentes || [])
                .filter((c) => !Array.isArray(c?.opciones))
                .map((c) => (
                  <p
                    key={c.recetaId}
                    className="text-xs font-black text-ops-muted"
                  >
                    ✓ Incluye {Number(c.cantidad) || 1}x {c.nombre}
                  </p>
                ))}
              {gruposDeEleccion(modalElecciones.paquete).map((g) => (
                <div key={g.grupo}>
                  <p className="text-[10px] font-black uppercase tracking-widest text-ops-accent mb-2">
                    {g.grupo} · elige 1
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {g.opciones.map((op) => {
                      const activa =
                        String(modalElecciones.seleccion[g.grupo] ?? '') ===
                        String(op.recetaId);
                      return (
                        <button
                          key={op.recetaId}
                          onClick={() =>
                            setModalElecciones((prev) => ({
                              ...prev,
                              seleccion: {
                                ...prev.seleccion,
                                [g.grupo]: op.recetaId,
                              },
                            }))
                          }
                          className={`px-4 py-3 rounded-ui font-black text-sm border-2 text-left transition-all active:scale-95 ${
                            activa
                              ? 'border-ops-accent bg-ops-accent/10 text-ops-accent shadow-sm'
                              : 'border-ops-border bg-ops-panel-2 text-ops-muted hover:border-ops-border'
                          }`}
                        >
                          {op.nombre}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-4 border-t-2 border-ops-border">
              <button
                onClick={confirmarElecciones}
                disabled={gruposDeEleccion(modalElecciones.paquete).some(
                  (g) => modalElecciones.seleccion[g.grupo] == null,
                )}
                className="w-full bg-ops-accent text-ops-accent-fg py-4 rounded-ui font-black uppercase tracking-widest shadow-lg disabled:bg-ops-panel-2 disabled:dark:bg-ops-border disabled:text-ops-muted disabled:shadow-none active:scale-95 transition-all"
              >
                Agregar al pedido · $
                {(Number(modalElecciones.paquete.precio_venta) || 0).toFixed(0)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: «¿cómo lo quiere?» — modificadores del platillo + nota libre.
          Nada de lo que se elige aquí suma precio ni descuenta inventario
          todavía; es deliberado y está explicado en lib/Modificadores.js. */}
      {modalMods && (
        <div className="fixed inset-0 velo z-[120] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-ops-panel rounded-ui-lg w-full max-w-md shadow-2xl border-2 border-ops-border animate-in zoom-in-95 flex flex-col max-h-[90dvh]">
            <div className="px-5 py-4 border-b-2 border-ops-border flex justify-between items-center gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="bg-ops-accent/10 p-2 rounded-ui shrink-0">
                  <SlidersHorizontal className="w-5 h-5 text-ops-accent" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-black font-syne text-lg sm:text-xl text-ops-ink leading-tight break-words">
                    {modalMods.producto.nombre}
                  </h3>
                  <p className="text-xs font-bold text-ops-muted mt-1">
                    ¿Cómo lo quiere?
                  </p>
                </div>
              </div>
              <button
                onClick={() => setModalMods(null)}
                aria-label="Cerrar"
                className="w-11 h-11 -mr-2 flex items-center justify-center rounded-ui text-ops-muted hover:text-ops-ink hover:bg-ops-panel-2 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-5">
              {/* ── EL AVISO DE QUE LA LÍNEA SE VA A PARTIR ──────────────────
                  Sin esto, el mesero teclea la nota creyendo que se la pone a
                  las tres pizzas y sólo se la lleva la que no ha salido. El
                  reparto es el correcto —lo que está en la plancha no se
                  reescribe—, pero tiene que verlo ANTES de escribir, no
                  descubrirlo en el carrito después. */}
              {safeNumber(modalMods.libres, 0) > 0 && (
                <div className="rounded-ui border-2 border-ops-warn/40 bg-ops-warn/10 px-4 py-3">
                  <p className="text-[11px] font-black uppercase tracking-widest text-ops-warn">
                    Esta nota va sólo a lo que no ha salido
                  </p>
                  <p className="text-xs font-bold text-ops-ink mt-1 leading-snug">
                    {safeNumber(modalMods.libres, 0)} sin enviar se separan con
                    esta nota. Lo que ya está en cocina se queda como está: el
                    papel del cocinero no cambia.
                  </p>
                </div>
              )}
              {gruposDelModal.map((g) => {
                const marcadas = (modalMods.seleccion[String(g.id)] || []).map(
                  String,
                );
                return (
                  <div key={g.id}>
                    <p className="text-[10px] font-black uppercase tracking-widest text-ops-accent">
                      {g.nombre}
                      {g.obligatorio && ' *'}
                    </p>
                    {/* La regla se escribe con la MISMA función que usa el
                        catálogo, para que lo prometido al configurar sea
                        literalmente lo que se lee al vender. */}
                    <p className="text-[11px] text-ops-muted mb-2">
                      {textoDeReglas(g)}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {g.opciones.map((op) => {
                        const activa = marcadas.includes(String(op.id_opcion));
                        return (
                          <button
                            key={op.id_opcion}
                            onClick={() =>
                              setModalMods((prev) => ({
                                ...prev,
                                seleccion: alternar(
                                  g,
                                  prev.seleccion,
                                  op.id_opcion,
                                ),
                              }))
                            }
                            className={`px-4 py-3 rounded-ui font-black text-sm border-2 text-left transition-all active:scale-95 ${
                              activa
                                ? 'border-ops-accent bg-ops-accent/10 text-ops-accent shadow-sm'
                                : 'border-ops-border bg-ops-panel-2 text-ops-muted hover:border-ops-border'
                            }`}
                          >
                            {op.nombre}
                            {/* El mesero tiene que poder decirle al cliente
                                cuánto cuesta el extra antes de cobrárselo. */}
                            {Number(op.precio_extra) > 0 && (
                              <span className="block text-[11px] font-bold opacity-80">
                                +{formatoDinero(Number(op.precio_extra))}
                              </span>
                            )}
                          </button>
                        );
                      })}
                      {g.opciones.length === 0 && (
                        <p className="col-span-2 text-[11px] text-ops-muted italic">
                          Este grupo no tiene opciones configuradas.
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}

              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-ops-muted mb-2 flex items-center gap-1.5">
                  <StickyNote className="w-3.5 h-3.5" /> Nota para cocina
                </p>
                <textarea
                  value={modalMods.nota}
                  onChange={(e) =>
                    setModalMods((prev) => ({ ...prev, nota: e.target.value }))
                  }
                  rows={2}
                  maxLength={120}
                  placeholder="Sin cebolla, salsa aparte…"
                  className="w-full bg-ops-panel-2 border-2 border-ops-border text-ops-ink font-bold px-3 py-2.5 rounded-ui outline-none focus:border-ops-accent text-sm resize-none transition-colors"
                />
                <p className="text-[10px] text-ops-muted mt-1">
                  Se imprime en la comanda y se ve en la pantalla de cocina.
                </p>
              </div>
            </div>

            <div className="px-5 py-4 border-t-2 border-ops-border">
              {/* Un botón apagado sin decir POR QUÉ es una pantalla que no se
                  puede usar: se nombra el grupo que falta. */}
              {faltantes(gruposDelModal, modalMods.seleccion).length > 0 && (
                <p className="text-[11px] font-bold text-ops-warn mb-3 text-center">
                  Falta elegir:{' '}
                  {faltantes(gruposDelModal, modalMods.seleccion).join(', ')}
                </p>
              )}
              <button
                onClick={confirmarModificadores}
                disabled={
                  !seleccionCompleta(gruposDelModal, modalMods.seleccion)
                }
                className="w-full bg-ops-accent text-ops-accent-fg py-4 rounded-ui font-black uppercase tracking-widest shadow-lg disabled:bg-ops-panel-2 disabled:dark:bg-ops-border disabled:text-ops-muted disabled:shadow-none active:scale-95 transition-all"
              >
                {modalMods.lineaId ? 'Guardar cambios' : 'Agregar al pedido'}
              </button>
            </div>
          </div>
        </div>
      )}

      {mostrarGateStock && (
        <ConfirmacionStockModal
          carrito={gateContext === 'produccion' ? gateItems : carrito}
          productos={productos}
          contexto={gateContext}
          onConfirmar={onConfirmarGateStock}
          onCancel={() => setMostrarGateStock(false)}
        />
      )}
      {avisoAtraso && (
        <OpsModal
          onClose={() => setAvisoAtraso('')}
          ancho="max-w-sm"
          titulo="La cuenta cambió"
          pie={
            <OpsButton
              tamano="lg"
              className="flex-1"
              onClick={() => setAvisoAtraso('')}
            >
              Entendido
            </OpsButton>
          }
        >
          <p className="text-sm font-bold text-ops-ink">{avisoAtraso}</p>
          {carrito.some(
            (i) =>
              safeNumber(i.cantidad, 0) > safeNumber(i.cantidad_enviada, 0),
          ) && (
            <p className="mt-3 text-sm font-bold text-ops-muted">
              Lo que no has mandado sigue aquí. Si es de quien está sentado
              ahora, mándalo otra vez.
            </p>
          )}
        </OpsModal>
      )}

      {quitarAjena && (
        <OpsModal
          onClose={() => setQuitarAjena(null)}
          ancho="max-w-sm"
          titulo="Quitar de esta cuenta"
          pie={
            <OpsButton
              tamano="lg"
              className="flex-1"
              onClick={confirmarQuitarAjena}
            >
              Quitar
            </OpsButton>
          }
        >
          <p className="text-sm font-bold text-ops-ink mb-3">
            {quitarAjena.item.cantidad}x {quitarAjena.item.nombre}
          </p>
          <input
            aria-label="Motivo"
            placeholder="Por qué no es de esta mesa"
            value={quitarAjena.motivo}
            onChange={(e) =>
              setQuitarAjena((q) => ({ ...q, motivo: e.target.value }))
            }
            className="w-full mb-3 bg-ops-panel border-2 border-ops-field text-ops-ink font-bold px-4 py-3 rounded-ui outline-none"
          />
          <input
            aria-label="PIN de quien autoriza"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            placeholder="PIN de quien autoriza"
            value={quitarAjena.pin}
            onChange={(e) =>
              setQuitarAjena((q) => ({ ...q, pin: e.target.value }))
            }
            className="w-full bg-ops-panel border-2 border-ops-field text-ops-ink font-bold px-4 py-3 rounded-ui outline-none"
          />
        </OpsModal>
      )}

      {showModalCobro && (
        <ModalCobro
          total={cuentaACobrar ? totalDeCuenta(cuentaACobrar) : granTotal}
          comensales={
            esDeSalon ? safeNumber(mesaActual?.comensales_reales, 1) : 1
          }
          carrito={
            cuentaACobrar ? lineasDeCuenta(carrito, cuentaACobrar) : carrito
          }
          // La división por platillos se esconde: lo que se cobra ya está
          // decidido y escrito en el papel que el cliente tiene delante.
          // Preguntar otra vez abriría la puerta a cobrar algo distinto de lo
          // que dice la cuenta, y nadie se enteraría hasta cuadrar la caja.
          // Mostrador se cobra completo: de lo que quedara no habría cuenta.
          divisionBloqueada={!!cuentaACobrar || esPedidoMostrador}
          onClose={() => {
            setShowModalCobro(false);
            setCuentaACobrar(null);
          }}
          onProcesarPago={handleProcesarVenta}
        />
      )}

      {/* ── ELEGIR QUÉ SE LLEVA ESTE GRUPO (§F) ────────────────────────────
          Se eligen UNIDADES, no renglones: en una mesa nadie pide en líneas
          separadas por grupo. Hay «4 cervezas» y se van dos personas con una
          cada una. */}
      {modalParcial !== null && (
        <div className="fixed inset-0 velo z-50 flex items-center justify-center p-4">
          <div className="bg-ops-panel border-2 border-ops-border rounded-ui-lg shadow-2xl w-full max-w-lg max-h-[90dvh] flex flex-col">
            <div className="px-5 py-4 border-b-2 border-ops-border">
              <p className="text-lg sm:text-xl leading-tight font-black font-syne text-ops-ink">
                ¿Qué se lleva este grupo?
              </p>
              <p className="text-sm font-bold text-ops-muted mt-1">
                Sale un papel con su propio folio. Lo que elijas aquí es lo que
                se cobrará después: en el cobro ya no se vuelve a preguntar.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-2">
              {pendientes(carrito).map((linea) => {
                const elegidas = safeNumber(modalParcial[linea.id], 0);
                return (
                  <div
                    key={linea.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-ui bg-ops-panel-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-black text-ops-ink truncate">
                        {linea.nombre}
                      </p>
                      <p className="text-[11px] font-bold text-ops-muted">
                        {linea.cantidad} en la mesa
                        {safeNumber(linea.cantidad_enviada, 0) > 0
                          ? ` · ${linea.cantidad_enviada} en cocina`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        aria-label={`Quitar una unidad de ${linea.nombre}`}
                        onClick={() => cambiarUnidadesParcial(linea, -1)}
                        disabled={elegidas === 0}
                        className="w-11 h-11 rounded-ui bg-ops-panel border-2 border-ops-border font-black text-ops-ink disabled:opacity-40"
                      >
                        −
                      </button>
                      <span className="w-8 text-center font-black text-ops-ink">
                        {elegidas}
                      </span>
                      <button
                        type="button"
                        aria-label={`Sumar una unidad de ${linea.nombre}`}
                        onClick={() => cambiarUnidadesParcial(linea, 1)}
                        disabled={elegidas >= safeNumber(linea.cantidad, 0)}
                        className="w-11 h-11 rounded-ui bg-ops-panel border-2 border-ops-border font-black text-ops-ink disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-4 border-t-2 border-ops-border flex gap-3">
              <OpsButton
                tamano="lg"
                onClick={() => setModalParcial(null)}
                className="flex-1"
              >
                Cancelar
              </OpsButton>
              <OpsButton
                tamano="lg"
                variante="cobro"
                icono={ReceiptText}
                onClick={confirmarParcial}
                disabled={!haySeleccion(carrito, modalParcial)}
                className="flex-1"
              >
                Imprimir su cuenta
              </OpsButton>
            </div>
          </div>
        </div>
      )}

      {ticketGenerado && (
        <TicketImpresion
          venta={ticketGenerado}
          onClose={handleCerrarTicket}
          onImprimir={reimprimirTicketRecien}
          imprimiendo={reimprimiendoTicket}
        />
      )}
    </div>
  );
}
