import { nuevoUuid } from '../../lib/Uuid';
import { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../../store/useAppStore';
import { useSyncStore } from '../../store/useSyncStore';
import { useSessionStore } from '../../store/useSessionStore';
import { useAuthStore } from '../auth/useAuthStore';
import { totalesDeOrden } from '../../lib/Fiscal';
import {
  puedeLiberar,
  puedeRecibirTraspaso,
  puedeTraspasar,
  tieneConsumo,
} from '../../lib/OrdenMesa';
import { mesasDelSalon, pedidosDeMostrador } from '../../lib/Mostrador';
import { formatoDinero } from '../../lib/Dinero';
import { conCuenta, soltarCuenta } from '../../lib/Cuenta';
import {
  asignacionesVigentes,
  puedeTocarMesa,
  pasarZonas,
  regresarZonas,
  ordenarPorZonaPropia,
  zonaDe,
  alinearZonas,
  claveDeZona,
  otrasEscrituras,
} from '../../lib/Zonas';
import { usePermisos } from '../../hooks/usePermisos';
import { useLiberarMesa } from '../../hooks/useLiberarMesa';
import {
  estadoDeLineas,
  rondasVivasDeMesa,
  bloqueoDeTraspaso,
  entregadas,
  TEXTO_BLOQUEO_TRASPASO,
} from '../../lib/Entregas';
import EstadoDeLinea from './EstadoDeLinea';
import { useAtajos } from '../../hooks/useAtajos';
import { useAcoplado } from '../../hooks/useAcoplado';
import { useCierreConEscape } from '../../hooks/useCierreConEscape';
import PanelAcoplable from '../../components/PanelAcoplable';
import InspectorMesa from './components/InspectorMesa';
import { ModalRecado } from './Recados';
import PedidosDeMostrador from './PedidosDeMostrador';
import {
  OpsHeader,
  OpsTabs,
  OpsButton,
  OpsEmpty,
  OpsModal,
} from '../../components/ui';
import {
  Users,
  CreditCard,
  Utensils,
  Plus,
  Edit2,
  LayoutGrid,
  X,
  MapPin,
  ArrowRightLeft,
  UserCheck,
  CheckSquare,
  Square,
  ArrowDownAZ,
  TrendingUp,
  Link2,
  Unlink2,
  BellRing,
  BookMarked,
  Clock,
  Search,
} from 'lucide-react';
import { rondaLista } from '../../lib/Rondas';
import { horaBase, horaBaseMs } from '../../lib/Reloj';
import { mesaDeAyer } from '../../lib/CierreAutomatico';

// id de cliente: estable online/offline, sin colisión de secuencia (mesas.id es uuid).
const nuevoId = () => nuevoUuid();

// ¿La mesa tiene una comanda TOTALMENTE lista esperando ser entregada?
// (todos los items listos en KDS, y la comanda aún no entregada/cerrada).
const mesaConRondaLista = (comandasActivas, mesaId) =>
  rondasVivasDeMesa(comandasActivas, mesaId).some(rondaLista);

// Quién hace el movimiento, para Auditoría: el empleado que entró con su PIN
// y, si no hay, el usuario de la sesión. Se lee al momento de actuar, no al
// montar: en la caja el PIN cambia de mano sin que la pantalla se desmonte.
const quienActua = () =>
  useSessionStore.getState().empleadoActivo?.nombre ||
  useAuthStore.getState().user?.nombre ||
  'Sin identificar';

export default function MesasScreen() {
  const {
    mesas: todasLasMesas,
    staff,
    clientes,
    configuracion,
    comandas_activas,
    turnos,
    asistencias,
    showToast,
    guardarZonasDelTurno,
  } = useAppStore();
  // El pedido de Mostrador que espera en la caja no es una mesa del salón: aquí
  // se separa una sola vez y ninguna cuenta de abajo tiene que acordarse.
  const mesas = useMemo(() => mesasDelSalon(todasLasMesas), [todasLasMesas]);
  const pedidos = useMemo(
    () => pedidosDeMostrador(todasLasMesas),
    [todasLasMesas],
  );
  const { persona, cap, flag } = usePermisos();
  const { enqueueAction } = useSyncStore();
  const liberarMesa = useLiberarMesa();
  const navigate = useNavigate();

  const [filtroZona, setFiltroZona] = useState('Todas');
  const [ordenamiento, setOrdenamiento] = useState('alfabetico'); // 'alfabetico' | 'consumo'

  const [modalMesa, setModalMesa] = useState({ show: false, mesa: null });
  const [modalTraspaso, setModalTraspaso] = useState({
    show: false,
    mesaOrigen: null,
  });
  const [modalMeseros, setModalMeseros] = useState(false);
  const [modalJuntar, setModalJuntar] = useState(false);
  const [seleccionJuntar, setSeleccionJuntar] = useState([]); // ids de mesas a juntar

  const [formDataMesa, setFormDataMesa] = useState({
    nombre: '',
    capacidad: 4,
    zona: 'Salón Principal',
  });
  // La zona se escribió distinto de otra que ya existe (H73): las maneras de
  // escribirla entre las que hay que elegir, o null.
  const [zonasParecidas, setZonasParecidas] = useState(null);
  const [formTraspaso, setFormTraspaso] = useState({
    mesaDestinoId: '',
    itemsSeleccionados: [],
  });

  // Tasa de IVA y modo precio desde config (consistente con el motor fiscal de Sprint 2).
  const ivaRate = Number(configuracion?.iva ?? 0.16);
  const preciosIncluyenIva = configuracion?.precios_incluyen_iva ?? true;

  // La misma cuenta que el POS, con el descuento de cada línea. Hasta la 0.3.15
  // había aquí una copia que lo ignoraba: tras traspasar, una cortesía volvía a
  // sumar en el total guardado de las dos mesas (H44).
  const totalDeItems = (items = []) =>
    totalesDeOrden(items, { ivaRate, preciosIncluyenIva });

  // Mapa zona → mesero asignado: la del turno abierto (0.3.8), o la de
  // arranque de Configuración. Ver `lib/Zonas.js`.
  const turnoAbierto = (turnos || []).find((t) => t.estado === 'abierto');
  const asignacionesZona = asignacionesVigentes({
    turnoAbierto,
    configuracion,
  });
  const zonasPrestadas = turnoAbierto?.zonas_prestadas || {};

  // ¿Puede quien opera abrir y comandar esta mesa? El mesero (con
  // `limita_a_su_zona`) sólo las de sus zonas, las de zonas sin mesero y las
  // de un mesero que no está trabajando (D7). Los demás, todas.
  const esTocable = (mesa) =>
    puedeTocarMesa({
      mesa,
      persona,
      cap,
      asignaciones: asignacionesZona,
      asistencias,
    });
  const esDeMiZona = (mesa) =>
    !!persona &&
    String(asignacionesZona[zonaDe(mesa)] ?? '') === String(persona.id);
  // La mesa ajena no se abre, pero se le puede pasar recado a su mesero
  // (D7 y D8): el toque abre el cuadro del recado, con el aviso de quién es.
  const [recado, setRecado] = useState(null); // { mesa, aviso }
  const avisarAjena = (mesa) => {
    const dueno = meseroDeZona(zonaDe(mesa));
    setRecado({
      mesa,
      aviso: `${mesa.nombre} es de ${dueno ? dueno.nombre.split(' ')[0] : 'otra zona'} (${zonaDe(mesa)}).`,
    });
  };
  // «Pasar recado» en el inspector: sólo si la mesa tiene un mesero que no
  // es quien opera.
  const tieneOtroMesero = (mesa) => {
    const dueno = mesa ? meseroDeZona(zonaDe(mesa)) : null;
    return (
      !!dueno &&
      !(persona?.esEmpleado === true && String(dueno.id) === String(persona.id))
    );
  };
  const meseroDeZona = (zona) => {
    const id = asignacionesZona[zona];
    if (!id) return null;
    return (staff || []).find((s) => String(s.id) === String(id)) || null;
  };

  // ── AGRUPACIÓN DE MESAS ───────────────────────────────────────────────────
  // Satélites de una principal (mesas con mesa_principal_id === principal.id).
  const satelitesDe = (principalId) =>
    (mesas || []).filter(
      (m) => String(m.mesa_principal_id) === String(principalId),
    );

  // Capacidad combinada: la propia + la de todas sus satélites.
  const capacidadCombinada = (mesa) =>
    Number(mesa.capacidad || 0) +
    satelitesDe(mesa.id).reduce((acc, s) => acc + Number(s.capacidad || 0), 0);

  // Mesas libres y NO agrupadas, candidatas a juntarse.
  const mesasLibres = useMemo(
    () =>
      (mesas || []).filter(
        (m) =>
          m.estado === 'libre' && m.mesa_principal_id == null && esTocable(m),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- esTocable lee lo de abajo
    [mesas, asignacionesZona, asistencias, persona, cap],
  );

  const toggleSeleccionJuntar = (id) =>
    setSeleccionJuntar((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  // La principal = primera por orden natural entre las seleccionadas.
  const principalDeSeleccion = useMemo(() => {
    const elegidas = (mesas || []).filter((m) =>
      seleccionJuntar.includes(m.id),
    );
    if (elegidas.length === 0) return null;
    return [...elegidas].sort((a, b) =>
      a.nombre.localeCompare(b.nombre, undefined, { numeric: true }),
    )[0];
  }, [mesas, seleccionJuntar]);

  // Sólo se juntan mesas de la misma área (H9): dos lejanas comparten cuenta
  // pero no mesero, y el mapa las enseñaba en el área equivocada. "Salon 1" y
  // "Salón 1" son la misma (H73). La primera que se elige pone el área.
  const areaAlJuntar = principalDeSeleccion && zonaDe(principalDeSeleccion);
  const esDeOtraArea = (mesa) =>
    !!areaAlJuntar && claveDeZona(zonaDe(mesa)) !== claveDeZona(areaAlJuntar);

  const ejecutarJuntar = () => {
    if (seleccionJuntar.length < 2)
      return showToast('Selecciona al menos 2 mesas para juntar', 'error');

    const principal = principalDeSeleccion;
    const satelites = (mesas || []).filter(
      (m) =>
        seleccionJuntar.includes(m.id) && String(m.id) !== String(principal.id),
    );

    // La principal pasa a ocupada (lista para recibir la cuenta del grupo).
    const payloadPrincipal = { ...principal, estado: 'ocupada' };
    enqueueAction('mesas', 'upsert', payloadPrincipal);

    // Satélites → estado 'agrupada', apuntando a la principal.
    const payloadsSatelites = satelites.map((s) => ({
      ...s,
      estado: 'agrupada',
      mesa_principal_id: principal.id,
    }));
    payloadsSatelites.forEach((p) => enqueueAction('mesas', 'upsert', p));

    useAppStore.setState((prev) => ({
      mesas: prev.mesas.map((m) => {
        if (String(m.id) === String(principal.id)) return payloadPrincipal;
        const sat = payloadsSatelites.find(
          (p) => String(p.id) === String(m.id),
        );
        return sat || m;
      }),
    }));

    // Juntar sólo une mesas LIBRES (`mesasLibres`): no mueve cuentas ni dinero.
    // El rastro queda porque cambia en qué mesa cae el consumo que venga.
    useAppStore.getState().registrarAuditoria?.({
      fecha: horaBase().toISOString(),
      usuario: quienActua(),
      accion: 'MESAS_JUNTADAS',
      modulo: 'Mesas',
      nivel: 'info',
      detalles: `${principal.nombre} junto con ${satelites
        .map((s) => s.nombre)
        .join(', ')}.`,
    });

    showToast(
      `${satelites.length + 1} mesas unidas a ${principal.nombre} (cap. ${
        Number(principal.capacidad || 0) +
        satelites.reduce((a, s) => a + Number(s.capacidad || 0), 0)
      })`,
      'success',
    );
    setModalJuntar(false);
    setSeleccionJuntar([]);
  };

  // Las otras vuelven a libres; la cuenta se queda en la principal, con todo lo
  // pedido y su papel si ya se imprimió. Si no se había pedido nada, tampoco la
  // principal tiene por qué seguir ocupada.
  const separarMesas = (principal) => {
    const satelites = satelitesDe(principal?.id);
    if (!satelites.length) return;
    const vacia =
      !tieneConsumo(principal.orden_actual) &&
      rondasVivasDeMesa(comandas_activas, principal.id).length === 0;
    const ids = satelites.map((s) => s.id);
    const campos = { estado: 'libre', mesa_principal_id: null };
    enqueueAction('mesas', 'patch', { filtro: { ids }, campos });
    const libre = vacia ? soltarCuenta(principal) : null;
    if (libre) enqueueAction('mesas', 'upsert', libre);
    useAppStore.setState((prev) => ({
      mesas: prev.mesas.map((m) =>
        ids.includes(m.id)
          ? { ...m, ...campos }
          : libre && m.id === libre.id
            ? libre
            : m,
      ),
    }));
    const nombres = satelites.map((s) => s.nombre).join(', ');
    useAppStore.getState().registrarAuditoria?.({
      fecha: horaBase().toISOString(),
      usuario: quienActua(),
      accion: 'MESAS_SEPARADAS',
      modulo: 'Mesas',
      nivel: 'info',
      detalles: `${principal.nombre} se separó de ${nombres}.${
        vacia ? '' : ` La cuenta se queda en ${principal.nombre}.`
      }`,
    });
    showToast(`${nombres}: libre${ids.length > 1 ? 's' : ''} otra vez`, 'info');
  };
  const sePuedeSeparar = (mesa) =>
    !!mesa && esTocable(mesa) && satelitesDe(mesa.id).length > 0;

  const zonasUnicas = useMemo(() => {
    const zonas = (mesas || [])
      .map((m) => m.zona || 'Sin Área')
      .filter(Boolean);
    return ['Todas', ...new Set(zonas)];
  }, [mesas]);

  const zonasReales = useMemo(
    () => [
      ...new Set(
        (mesas || []).map((m) => m.zona || 'Sin Área').filter(Boolean),
      ),
    ],
    [mesas],
  );

  const mesasFiltradasYOrdenadas = useMemo(() => {
    const filtradas = (mesas || [])
      // Las satélites NO se muestran sueltas: viven bajo su principal.
      .filter((m) => m.mesa_principal_id == null)
      .filter(
        (m) => filtroZona === 'Todas' || (m.zona || 'Sin Área') === filtroZona,
      );
    const ordenadas =
      ordenamiento === 'consumo'
        ? // Mayor consumo actual primero (total de la cuenta abierta).
          [...filtradas].sort(
            (a, b) =>
              (b.orden_actual?.total || 0) - (a.orden_actual?.total || 0),
          )
        : // Alfabético natural (Mesa 2 antes que Mesa 10).
          [...filtradas].sort((a, b) =>
            a.nombre.localeCompare(b.nombre, undefined, { numeric: true }),
          );
    // El mesero ve lo suyo arriba (D7, 0.3.8).
    return cap?.limita_a_su_zona === true
      ? ordenarPorZonaPropia(ordenadas, esDeMiZona)
      : ordenadas;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- esDeMiZona lee lo de abajo
  }, [mesas, filtroZona, ordenamiento, asignacionesZona, persona, cap]);

  const metricas = useMemo(
    () => ({
      total: mesas?.length || 0,
      libres: (mesas || []).filter((m) => m.estado === 'libre').length,
      ocupadas: (mesas || []).filter((m) => m.estado === 'ocupada').length,
      porCobrar: (mesas || []).filter((m) => m.estado === 'por_cobrar').length,
      reservadas: (mesas || []).filter((m) => m.estado === 'reservada').length,
    }),
    [mesas],
  );

  // Solo meseros (no todo el staff) para asignación de zonas.
  const meserosDisponibles = useMemo(
    () =>
      (staff || []).filter((s) => {
        if (s.activo === false) return false;
        const rol = (s.rol || s.puesto || '').toLowerCase();
        return rol.includes('mesero') || rol === '' || rol.includes('capit');
      }),
    [staff],
  );

  const abrirModalMesa = (mesa = null) => {
    setZonasParecidas(null);
    setModalMesa({ show: true, mesa });
    setFormDataMesa({
      nombre: mesa?.nombre || `Mesa ${(mesas?.length || 0) + 1}`,
      capacidad: mesa?.capacidad || 4,
      zona:
        mesa?.zona || (filtroZona !== 'Todas' ? filtroZona : 'Salón Principal'),
    });
  };

  const guardarMesa = (e) => {
    e.preventDefault();
    if (!formDataMesa.nombre.trim() || !formDataMesa.zona.trim())
      return showToast('Nombre y Zona obligatorios', 'error');

    // Se pregunta y no se corrige solo: ganaría la que se escribió primero, y
    // en AZUL la primera era la que no llevaba acento (Chris, 28-dic).
    const zona = formDataMesa.zona.trim();
    const otras = otrasEscrituras(
      zona,
      (mesas || []).filter((m) => String(m.id) !== String(modalMesa.mesa?.id)),
    );
    if (otras.length) return setZonasParecidas([...otras, { zona }]);
    guardarMesaEn(zona);
  };

  const guardarMesaEn = (zona) => {
    // Al editar viaja sólo lo que tiene el cuadro (H74). Hasta la 0.3.19 iba la
    // fila entera como estaba al abrirlo, y lo que el mesero había mandado
    // mientras tanto desaparecía de la cuenta.
    const id = modalMesa.mesa ? modalMesa.mesa.id : nuevoId();
    const campos = {
      nombre: formDataMesa.nombre.trim(),
      capacidad: Number(formDataMesa.capacidad),
      zona,
    };
    const nueva = {
      id,
      ...campos,
      estado: 'libre',
      comensales_reales: 0,
    };

    // Las demás que la escriben de otra manera se cambian con ella, y también
    // sólo en su zona.
    const deLaMisma = (m) =>
      String(m.id) !== String(id) &&
      zonaDe(m) !== zona &&
      claveDeZona(zonaDe(m)) === claveDeZona(zona);
    const porCambiar = (mesas || []).filter(deLaMisma);

    if (modalMesa.mesa) {
      enqueueAction('mesas', 'patch', { filtro: { id }, campos });
    } else {
      enqueueAction('mesas', 'upsert', nueva);
    }
    if (porCambiar.length) {
      enqueueAction('mesas', 'patch', {
        filtro: { ids: porCambiar.map((m) => m.id) },
        campos: { zona },
      });
    }
    useAppStore.setState((prev) => {
      const conZona = prev.mesas.map((m) =>
        deLaMisma(m) ? { ...m, zona } : m,
      );
      return {
        mesas: modalMesa.mesa
          ? conZona.map((m) =>
              String(m.id) === String(id) ? { ...m, ...campos } : m,
            )
          : [...conZona, nueva],
      };
    });

    // El mesero va guardado por el nombre de la zona: si cambió, lo sigue. Con
    // la caja cerrada lo hace el turno al abrir (`asignacionesParaTurnoNuevo`).
    if (turnoAbierto) {
      const alineadas = alinearZonas({
        asignaciones: asignacionesZona,
        prestadas: zonasPrestadas,
        zonas: mesasDelSalon(useAppStore.getState().mesas).map(zonaDe),
      });
      if (alineadas.cambio) {
        guardarZonasDelTurno({
          asignaciones: alineadas.asignaciones,
          prestadas: alineadas.prestadas,
          usuario: quienActua(),
          detalle: `La zona ahora se escribe "${zona}"; la sigue llevando su mesero.`,
        });
      }
    }
    if (filtroZona !== zona && claveDeZona(filtroZona) === claveDeZona(zona)) {
      setFiltroZona(zona);
    }

    showToast(
      `Mesa ${modalMesa.mesa ? 'actualizada' : 'creada'} exitosamente`,
      'success',
    );
    setModalMesa({ show: false, mesa: null });
  };

  // ── ASIGNACIÓN DE MESEROS POR ZONA ──────────────────────────────────────
  // Desde la 0.3.8 se guarda en el turno abierto (D6): ver
  // `guardarZonasDelTurno`. Sólo para quien tiene `asigna_zonas`.
  const nombreDe = (id) =>
    (staff || []).find((s) => String(s.id) === String(id))?.nombre || '—';
  const asignarMeseroAZona = (zona, meseroId) => {
    if (!flag('asigna_zonas')) return;
    const nuevasAsignaciones = { ...asignacionesZona };
    const nuevasPrestadas = { ...zonasPrestadas };
    if (!meseroId) delete nuevasAsignaciones[zona];
    else nuevasAsignaciones[zona] = meseroId;
    // Asignarla a mano la deja de prestar: el nuevo es su mesero.
    delete nuevasPrestadas[zona];
    guardarZonasDelTurno({
      asignaciones: nuevasAsignaciones,
      prestadas: nuevasPrestadas,
      usuario: quienActua(),
      detalle: `${zona}: ${meseroId ? nombreDe(meseroId) : 'sin asignar'}.`,
    });
  };

  // «Diego se va a comer: sus zonas a Juan» (Chris, 04-dic): un toque, y otro
  // para regresárselas.
  const [pasarDe, setPasarDe] = useState(null); // id de quien se va
  const pasarZonasA = (aId) => {
    const r = pasarZonas({
      asignaciones: asignacionesZona,
      prestadas: zonasPrestadas,
      deId: pasarDe,
      aId,
    });
    setPasarDe(null);
    if (!r.pasadas.length) return;
    guardarZonasDelTurno({
      asignaciones: r.asignaciones,
      prestadas: r.prestadas,
      usuario: quienActua(),
      detalle: `Las zonas de ${nombreDe(pasarDe)} (${r.pasadas.join(', ')}) pasan a ${nombreDe(aId)}.`,
    });
    showToast(`${r.pasadas.join(', ')}: ahora con ${nombreDe(aId)}`, 'success');
  };
  const regresarZonasA = (duenoId) => {
    const r = regresarZonas({
      asignaciones: asignacionesZona,
      prestadas: zonasPrestadas,
      duenoId,
    });
    if (!r.regresadas.length) return;
    guardarZonasDelTurno({
      asignaciones: r.asignaciones,
      prestadas: r.prestadas,
      usuario: quienActua(),
      detalle: `${nombreDe(duenoId)} vuelve: recupera ${r.regresadas.join(', ')}.`,
    });
    showToast(
      `${nombreDe(duenoId)} recupera ${r.regresadas.join(', ')}`,
      'success',
    );
  };
  // Quién lleva zonas ahora y a quién se le deben regresar.
  const conZonas = [...new Set(Object.values(asignacionesZona).map(String))];
  const conZonasPrestadas = [
    ...new Set(Object.values(zonasPrestadas).map(String)),
  ];

  // ── TRASPASO DE CUENTAS ─────────────────────────────────────────────────
  const abrirModalTraspaso = (mesa) => {
    // La tecla T llega aquí con cualquier mesa seleccionada; la tarjeta y el
    // inspector ya esconden el botón, pero la regla se cumple aquí también.
    if (!puedeTraspasar(mesa)) {
      return showToast(
        mesa?.estado === 'por_cobrar'
          ? 'La cuenta ya se imprimió: reábrela con PIN en La Caja para traspasar'
          : 'No hay nada que traspasar en esta mesa',
        'error',
      );
    }
    setModalTraspaso({ show: true, mesaOrigen: mesa });
    setDestinoOcupado(null);
    setFormTraspaso({ mesaDestinoId: '', itemsSeleccionados: [] });
  };

  // ── LO ENVIADO Y SIN ENTREGAR NO SE TRASPASA (Chris, 30-nov; 0.3.7) ───────
  // Lo que salió a producción y no se ha entregado —en cocina o ya listo— se
  // queda en su mesa. Ver `bloqueoDeTraspaso` en `lib/Entregas.js`: la ronda
  // es de la mesa donde se pidió. Lo que no se mandó y lo ya entregado sí se
  // mueve.
  const estadosTraspaso = useMemo(() => {
    const origen = modalTraspaso.mesaOrigen;
    if (!origen) return new Map();
    return estadoDeLineas(
      origen.orden_actual?.items || [],
      rondasVivasDeMesa(comandas_activas, origen.id),
    );
  }, [modalTraspaso.mesaOrigen, comandas_activas]);

  const bloqueoDeItem = (item) =>
    bloqueoDeTraspaso(estadosTraspaso.get(String(item?.id)));

  // Las líneas que no se pueden mover, dichas por nombre: «Pizza (sigue en
  // cocina)».
  const describirBloqueadas = (items) =>
    items
      .filter((it) => bloqueoDeItem(it))
      .map(
        (it) => `${it.nombre} (${TEXTO_BLOQUEO_TRASPASO[bloqueoDeItem(it)]})`,
      )
      .join(', ');

  const toggleItemTraspaso = (itemIdx) => {
    const item = modalTraspaso.mesaOrigen?.orden_actual?.items?.[itemIdx];
    if (bloqueoDeItem(item)) return;
    setFormTraspaso((prev) => {
      const seleccionados = prev.itemsSeleccionados.includes(itemIdx)
        ? prev.itemsSeleccionados.filter((idx) => idx !== itemIdx)
        : [...prev.itemsSeleccionados, itemIdx];
      return { ...prev, itemsSeleccionados: seleccionados };
    });
  };

  const seleccionarTodoTraspaso = () => {
    const items = modalTraspaso.mesaOrigen?.orden_actual?.items || [];
    // «Todo» es la mesa entera: si una sola línea no se puede mover, no se
    // mueve nada, y se dice cuál y qué le falta (Chris, 30-nov).
    const bloqueadas = describirBloqueadas(items);
    if (bloqueadas) {
      showToast(
        `No se puede traspasar la mesa entera: ${bloqueadas}.`,
        'error',
      );
      return;
    }
    const todos = items.map((_, idx) => idx);
    setFormTraspaso((prev) => ({
      ...prev,
      itemsSeleccionados:
        prev.itemsSeleccionados.length === todos.length ? [] : todos,
    }));
  };

  // Juntar la cuenta con la de otra gente siempre se pregunta (Chris, 28-dic).
  const [destinoOcupado, setDestinoOcupado] = useState(null);

  const ejecutarTraspaso = ({ confirmado = false } = {}) => {
    const { mesaOrigen } = modalTraspaso;
    const { mesaDestinoId, itemsSeleccionados } = formTraspaso;

    if (!mesaDestinoId)
      return showToast('Selecciona una mesa destino', 'error');
    if (itemsSeleccionados.length === 0)
      return showToast('Selecciona al menos un producto', 'error');

    const destino = mesas.find((m) => String(m.id) === String(mesaDestinoId));
    if (!destino) return showToast('Mesa destino no encontrada', 'error');
    if (!puedeRecibirTraspaso(destino))
      return showToast(
        `${destino.nombre} ya tiene la cuenta impresa: reábrela con PIN en La Caja para traspasarle`,
        'error',
      );

    const itemsOriginales = mesaOrigen.orden_actual?.items || [];
    const itemsParaMover = itemsOriginales.filter((_, idx) =>
      itemsSeleccionados.includes(idx),
    );
    // La misma regla, otra vez: el cuadro ya no deja elegirlas, pero entre
    // abrirlo y ejecutar pudo llegar una ronda nueva por realtime.
    const bloqueadas = describirBloqueadas(itemsParaMover);
    if (bloqueadas)
      return showToast(`No se puede traspasar: ${bloqueadas}.`, 'error');
    if (destino.estado === 'ocupada' && !confirmado)
      return setDestinoOcupado(destino);
    const itemsRestantes = itemsOriginales.filter(
      (_, idx) => !itemsSeleccionados.includes(idx),
    );

    // Totales vía motor fiscal (sin doble IVA).
    const vaTodo = itemsRestantes.length === 0;
    const payloadOrigen = vaTodo
      ? soltarCuenta(mesaOrigen)
      : {
          ...mesaOrigen,
          orden_actual: {
            // Lo que se queda es la misma cuenta, con su folio.
            ...conCuenta(mesaOrigen.orden_actual, { usuario: quienActua() }),
            items: itemsRestantes,
            ...totalDeItems(itemsRestantes),
          },
        };

    // ── CON QUÉ CUENTA SE QUEDA EL DESTINO (D5, 0.3.17) ───────────────────
    // La suya si ya tiene. Si estaba libre y se mueve todo, la cuenta se muda
    // completa: es la misma gente en otra mesa, con su papel y su hora de
    // llegada. Si se mueve una parte, estrena.
    const seMuda = vaTodo && !destino.orden_actual?.items?.length;
    const nuevosItemsDestino = [
      ...(destino.orden_actual?.items || []),
      ...itemsParaMover,
    ];
    const payloadDestino = {
      ...destino,
      estado: 'ocupada',
      comensales_reales: seMuda
        ? mesaOrigen.comensales_reales || 1
        : Math.max(destino.comensales_reales || 1, 1),
      orden_actual: {
        ...conCuenta(seMuda ? mesaOrigen.orden_actual : destino.orden_actual, {
          usuario: quienActua(),
        }),
        items: nuevosItemsDestino,
        ...totalDeItems(nuevosItemsDestino),
      },
    };

    enqueueAction('mesas', 'upsert', payloadOrigen);
    enqueueAction('mesas', 'upsert', payloadDestino);

    // ── LAS RONDAS YA NO SE MUEVEN (0.3.7) ────────────────────────────────
    // Hasta la 0.3.6, si una línea movida tenía algo enviado, se mudaban a la
    // mesa destino TODAS las rondas vivas del origen, también las de las
    // líneas que se quedaban. Ahora lo enviado y sin entregar no se traspasa
    // (arriba), así que entre lo que se mueve no hay ninguna ronda viva: las
    // de lo entregado ya terminaron, y lo no mandado no tiene.

    useAppStore.setState((prev) => ({
      mesas: prev.mesas.map((m) =>
        String(m.id) === String(payloadOrigen.id)
          ? payloadOrigen
          : String(m.id) === String(payloadDestino.id)
            ? payloadDestino
            : m,
      ),
    }));

    // ── EL RASTRO ─────────────────────────────────────────────────────────────
    // Un traspaso mueve consumo de una cuenta a otra, incluido lo que ya está en
    // cocina. Hasta el 26-oct no dejaba nada: si al cobrar faltaba o sobraba un
    // platillo, no había forma de saber que se había movido, ni quién.
    const folioOrigen = mesaOrigen.orden_actual?.folio;
    const lineas = itemsParaMover
      .map((it) => {
        // Lo enviado que se mueve ya está entregado: es lo único que la
        // regla deja pasar.
        const servidas = entregadas(it);
        return `${it.cantidad}x ${it.nombre}${servidas > 0 ? ` (${servidas} entregada${servidas !== 1 ? 's' : ''})` : ''}`;
      })
      .join(', ');
    useAppStore.getState().registrarAuditoria?.({
      fecha: horaBase().toISOString(),
      usuario: quienActua(),
      accion: 'TRASPASO_MESA',
      modulo: 'Mesas',
      nivel: 'warning',
      detalles:
        `De ${mesaOrigen.nombre}${folioOrigen ? ` (folio ${folioOrigen})` : ''}` +
        ` a ${destino.nombre}: ${lineas}.` +
        (itemsRestantes.length === 0
          ? ` ${mesaOrigen.nombre} queda libre.`
          : ''),
    });

    showToast('Traspaso completado con éxito', 'success');
    setDestinoOcupado(null);
    setModalTraspaso({ show: false, mesaOrigen: null });
  };

  // ── RESERVA DE MESA ────────────────────────────────────────────────────────
  // Solo tiene sentido reservar mesas LIBRES; liberar regresa a 'libre'.
  // Reservar abre un modal con el nombre (cliente del CRM o texto libre) y
  // hora estimada opcional — informativo, sin bloqueos de agenda. La reserva
  // viaja en mesas.reserva (jsonb) y se propaga por realtime.
  const [modalReservar, setModalReservar] = useState(null); // mesa | null
  const [reservaForm, setReservaForm] = useState({
    nombre: '',
    clienteId: null,
    hora: '',
  });
  const [reservaBusqueda, setReservaBusqueda] = useState('');

  const clientesReservaMatch = useMemo(() => {
    const term = reservaBusqueda.trim().toLowerCase();
    if (term.length < 2) return [];
    return (clientes || [])
      .filter((c) => c.activo !== false)
      .filter(
        (c) =>
          (c.nombre || '').toLowerCase().includes(term) ||
          (c.telefono || '').toLowerCase().includes(term),
      )
      .slice(0, 5);
  }, [clientes, reservaBusqueda]);

  const toggleReserva = (mesa) => {
    const esReservada = mesa.estado === 'reservada';
    if (esReservada) {
      // Liberar: directo, sin modal, limpiando la reserva.
      const mesaActualizada = { ...mesa, estado: 'libre', reserva: null };
      enqueueAction('mesas', 'upsert', mesaActualizada);
      useAppStore.setState((prev) => ({
        mesas: prev.mesas.map((m) =>
          String(m.id) === String(mesa.id) ? mesaActualizada : m,
        ),
      }));
      showToast(`${mesa.nombre} liberada`, 'info');
      return;
    }
    if (mesa.estado !== 'libre') {
      showToast('Solo se pueden reservar mesas libres.', 'error');
      return;
    }
    setReservaForm({ nombre: '', clienteId: null, hora: '' });
    setReservaBusqueda('');
    setModalReservar(mesa);
  };

  const confirmarReserva = () => {
    const mesa = modalReservar;
    if (!mesa) return;
    const nombre = reservaForm.nombre.trim();
    const mesaActualizada = {
      ...mesa,
      estado: 'reservada',
      reserva: {
        nombre: nombre || null,
        cliente_id: reservaForm.clienteId ?? null,
        hora: reservaForm.hora || null,
      },
    };
    enqueueAction('mesas', 'upsert', mesaActualizada);
    useAppStore.setState((prev) => ({
      mesas: prev.mesas.map((m) =>
        String(m.id) === String(mesa.id) ? mesaActualizada : m,
      ),
    }));
    setModalReservar(null);
    showToast(
      `${mesa.nombre} reservada${nombre ? ` para ${nombre}` : ''}`,
      'info',
    );
  };

  // Click en una mesa reservada: no se comanda sin ocuparla antes. Modal
  // propio de la app (window.confirm es del navegador y rompe la experiencia).
  const [modalReserva, setModalReserva] = useState(null); // mesa | null

  const handleClickMesa = (mesa) => {
    if (!esTocable(mesa)) return avisarAjena(mesa);
    if (mesa.estado === 'reservada') {
      setModalReserva(mesa);
      return;
    }
    navigate(`/pos?mesa=${mesa.id}`);
  };

  const confirmarOcuparReservada = () => {
    const mesa = modalReserva;
    if (!mesa) return;
    const mesaLiberada = { ...mesa, estado: 'libre', reserva: null };
    enqueueAction('mesas', 'upsert', mesaLiberada);
    useAppStore.setState((prev) => ({
      mesas: prev.mesas.map((m) =>
        String(m.id) === String(mesa.id) ? mesaLiberada : m,
      ),
    }));
    setModalReserva(null);
    navigate(`/pos?mesa=${mesa.id}`);
  };

  // ── ESCAPE CIERRA EL CUADRO DE ENCIMA ────────────────────────────────────
  //
  // Los seis cuadros de esta pantalla se pintan con un `div` suelto y no con
  // `OpsModal`, así que no heredan nada: el hook se les pone a mano. Sin esto,
  // Escape con un cuadro abierto llegaba a los atajos de la pantalla —que lo
  // usan para SALIR—, así que en vez de cerrar el cuadro te sacaba del mapa de
  // mesas con la operación a medias.
  //
  // Cada uno cierra EXACTAMENTE como cierra su propio botón de cancelar. El de
  // juntar mesas además vacía la selección: si Escape no la vaciara, volver a
  // abrirlo enseñaría mesas marcadas de la vez anterior.
  useCierreConEscape(() => {
    setModalJuntar(false);
    setSeleccionJuntar([]);
  }, modalJuntar);
  useCierreConEscape(() => setModalMeseros(false), modalMeseros);
  useCierreConEscape(
    () => setModalTraspaso({ show: false, mesaOrigen: null }),
    modalTraspaso.show,
  );
  useCierreConEscape(
    () => setModalMesa({ show: false, mesa: null }),
    modalMesa.show,
  );
  useCierreConEscape(() => setModalReservar(null), !!modalReservar);
  useCierreConEscape(() => setModalReserva(null), !!modalReserva);

  // ─── SELECCIÓN POR TECLADO (Proyecto D · tanda 3) ────────────────────────
  // El mapa no tenía "mesa seleccionada": el clic mandaba directo al POS. Sin
  // un cursor, teclas como R (reservar) o T (traspasar) no tendrían sobre qué
  // actuar. Esto es además la base del inspector contextual de la tanda 4.
  //
  // La selección es DERIVADA, no un espejo en estado: si la mesa se filtra o
  // desaparece, el cursor cae solo en la primera. Un useEffect que "corrigiera"
  // el id sería un render en cascada y un bug en cuanto llegue un realtime.
  const gridRef = useRef(null);
  const [mesaSelId, setMesaSelId] = useState(null);

  // La distinción importa: `mesaElegida` es lo que el usuario señaló de verdad;
  // `mesaSeleccionada` añade el respaldo a la primera de la lista. El respaldo
  // es bueno para la columna acoplada —así no arranca vacía— y para las flechas
  // —así hay desde dónde moverse—, pero no puede decidir nada que el usuario
  // no haya pedido. La hoja se abre sólo con `mesaElegida`.
  const mesaElegida =
    mesasFiltradasYOrdenadas.find((m) => String(m.id) === String(mesaSelId)) ||
    null;
  const mesaSeleccionada = mesaElegida || mesasFiltradasYOrdenadas[0] || null;

  // Figura: ¿cabe el inspector como columna al lado del mapa? Ver `useAcoplado`.
  const acoplado = useAcoplado();

  // Sólo se mira en estrecho. En acoplado la columna está siempre puesta y este
  // estado no existe para nadie.
  const [hojaMesa, setHojaMesa] = useState(false);

  // La hoja enseña LA MESA QUE SE TOCÓ, nunca el respaldo. Si un realtime, un
  // cambio de zona o un traspaso saca esa mesa de la lista con la hoja arriba,
  // el respaldo la cambiaría por otra sin avisar y el dedo, que ya iba camino
  // de «Cobrar», cobraría la mesa equivocada. Al derivar la visibilidad de que
  // la mesa siga existiendo, la hoja se cae sola — y sin un `useEffect` que
  // corrija estado, que es lo que prohíbe `set-state-in-effect`.
  const hojaVisible = hojaMesa && !!mesaElegida;
  const mesaDelPanel = acoplado ? mesaSeleccionada : mesaElegida;

  // Toda acción lanzada DESDE la hoja la cierra primero. Los modales viven en
  // z-[100] y la hoja en z-40, así que sin esto el modal de traspaso salía
  // encima de la hoja y al cerrarlo aparecía la hoja debajo, que nadie pidió.
  // Ocupada en $0, sin nada en camino (H46).
  const sePuedeLiberar = (mesa) =>
    !!mesa &&
    esTocable(mesa) &&
    puedeLiberar(mesa, rondasVivasDeMesa(comandas_activas, mesa.id));

  const desdeInspector = (accion) => () => {
    setHojaMesa(false);
    if (mesaDelPanel) accion(mesaDelPanel);
  };

  // Columnas REALES del grid: es responsive (1→5 según breakpoint) y las
  // flechas verticales tienen que saltar una fila de verdad, no un número fijo.
  const columnasDelGrid = () => {
    const cols = gridRef.current
      ? getComputedStyle(gridRef.current).gridTemplateColumns.split(' ').length
      : 1;
    return Math.max(1, cols);
  };

  const moverSeleccion = (delta) => {
    const lista = mesasFiltradasYOrdenadas;
    if (!lista.length) return;
    const actual = lista.findIndex(
      (m) => String(m.id) === String(mesaSeleccionada?.id),
    );
    const siguiente = Math.min(
      lista.length - 1,
      Math.max(0, (actual < 0 ? 0 : actual) + delta),
    );
    const mesa = lista[siguiente];
    setMesaSelId(mesa.id);
    gridRef.current
      ?.querySelector(`[data-mesa-id="${mesa.id}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  };

  // Reloj de minuto: sin él, "45 min abierta" se quedaría congelado en lo que
  // valiera al montar la pantalla. Un mapa de piso que miente con el tiempo es
  // peor que uno que no lo muestra.
  const [ahora, setAhora] = useState(() => horaBaseMs());
  useEffect(() => {
    const id = setInterval(() => setAhora(horaBaseMs()), 60000);
    return () => clearInterval(id);
  }, []);

  // ── DATOS DERIVADOS PARA EL INSPECTOR (tanda 4) ───────────────────────────
  // La mesa NO guarda "hora de apertura": el estado pasa a 'ocupada' sin sello
  // de tiempo. El dato honesto que sí existe es la primera comanda activa de la
  // mesa, así que el reloj se cuenta desde ahí (y si no hay comandas, no se
  // inventa un tiempo).
  const infoMesaSel = useMemo(() => {
    const m = mesaSeleccionada;
    if (!m) return { minutosAbierta: null, rondas: 0 };
    const suyas = (comandas_activas || []).filter(
      (c) =>
        String(c.mesa_id) === String(m.id) &&
        !['entregada', 'completada', 'cancelada'].includes(c.estado),
    );
    const primera = suyas
      .map((c) => new Date(c.fecha_hora || 0).getTime())
      .filter((t) => Number.isFinite(t) && t > 0)
      .sort((a, b) => a - b)[0];
    return {
      minutosAbierta: primera
        ? Math.max(0, Math.floor((ahora - primera) / 60000))
        : null,
      rondas: suyas.length,
    };
  }, [mesaSeleccionada, comandas_activas, ahora]);

  // ── ATAJOS DEL MAPA DE MESAS ──────────────────────────────────────────────
  // Todo lo que un capitán de piso hace cien veces por turno. Llaman a los
  // mismos handlers que los botones, así que arrastran sus reglas: una mesa
  // reservada sigue pidiendo confirmación antes de ocuparse, etc.
  const hayModalEnMesas =
    modalMesa.show ||
    modalTraspaso.show ||
    modalMeseros ||
    modalJuntar ||
    !!modalReservar ||
    !!modalReserva;

  const sel = mesaSeleccionada;
  useAtajos(
    'mesas',
    {
      arrowright: {
        descripcion: 'Mover la selección',
        accion: () => moverSeleccion(1),
      },
      arrowleft: { accion: () => moverSeleccion(-1) },
      arrowdown: { accion: () => moverSeleccion(columnasDelGrid()) },
      arrowup: { accion: () => moverSeleccion(-columnasDelGrid()) },
      enter: {
        // La etiqueta cambia con el estado: sobre una mesa que pidió la cuenta,
        // Enter ES cobrar. Prometer "abrir" ahí sería mentir en el hint.
        descripcion:
          sel?.estado === 'por_cobrar' ? 'Cobrar la mesa' : 'Abrir la mesa',
        accion: () => sel && handleClickMesa(sel),
      },
      r: {
        descripcion:
          sel?.estado === 'reservada' ? 'Liberar la reserva' : 'Reservar',
        accion: () => sel && toggleReserva(sel),
      },
      t: {
        descripcion: 'Traspasar la cuenta',
        accion: () => sel && abrirModalTraspaso(sel),
      },
      l: {
        descripcion: 'Liberar la mesa sin consumo',
        accion: () => sePuedeLiberar(sel) && liberarMesa(sel.id),
      },
      // Sólo con un grupo a la vista: la lista de teclas ya es larga.
      ...(sePuedeSeparar(sel) && {
        s: { descripcion: 'Separar mesas', accion: () => separarMesas(sel) },
      }),
      j: {
        descripcion: 'Juntar mesas',
        accion: () => {
          setModalJuntar(true);
          setSeleccionJuntar([]);
        },
      },
      e: {
        descripcion: 'Editar la mesa',
        accion: () => sel && abrirModalMesa(sel),
      },
    },
    { titulo: 'Mapa de mesas', activo: !hayModalEnMesas },
  );

  const getEstadoUI = (estado) => {
    if (estado === 'ocupada')
      return {
        color:
          'bg-ops-danger/10 border-ops-danger/30 text-ops-danger shadow-[0_0_15px_rgba(255,95,64,0.15)]',
        icon: <Users className="w-5 h-5" />,
      };
    if (estado === 'reservada')
      return {
        color:
          'bg-ops-accent/10 border-ops-accent/30 text-ops-accent shadow-[0_0_15px_rgba(139,92,246,0.15)]',
        icon: <BookMarked className="w-5 h-5" />,
      };
    if (estado === 'por_cobrar')
      return {
        color:
          'bg-ops-warn/10 border-ops-warn/30 text-ops-warn shadow-[0_0_15px_rgba(255,178,36,0.15)] animate-pulse',
        icon: <CreditCard className="w-5 h-5" />,
      };
    return {
      color: 'bg-ops-ok/10 border-ops-ok/30 text-ops-ok',
      icon: <Utensils className="w-5 h-5" />,
    };
  };

  return (
    // (Proyecto D · tanda 4 · roadmap 3.10) Mapa + INSPECTOR contextual.
    //
    // Antes el inspector se caía por debajo de 1280 px y ya está: en tablet y
    // teléfono el mapa era todo lo que había. El razonamiento era «ahí el mapa
    // necesita todo el ancho», que es cierto para la COLUMNA y falso para el
    // inspector — no desaparece la necesidad de ver qué lleva la mesa, sólo el
    // sitio donde ponerla al lado. Y quien más la necesita es justamente el
    // mesero con la tablet en la mano, que no puede ir a mirarlo a la caja.
    //
    // Ahora no se cae: cambia de figura. Columna con sitio, hoja sin él.
    <div className="h-full flex min-h-0 text-ops-ink transition-colors">
      {/* `p-3` sin ancho. Los 24 px por lado de `p-6` son 48 de 390, y en esta
          pantalla el ancho no es decoración: decide cuántas mesas caben por
          fila. Con el riel fuera y este padding, el mapa pasa de 286 px útiles
          a ~366. */}
      <div className="flex-1 min-w-0 p-3 lg:p-8 h-full animate-in fade-in duration-media flex flex-col min-h-0">
        {/* ─── HEADER & KPI'S ─── */}
        <OpsHeader
          icono={LayoutGrid}
          titulo="Mapa Operativo"
          subtitulo="Control de piso y cuentas"
          scopeAtajos="mesas"
          acciones={
            <>
              {/* Contadores: cifra grande, etiqueta pequeña — se leen de un
                vistazo desde la barra, que es cuando se consultan.

                `leading-tight` en la cifra y no `leading-none` heredado del
                contenedor. Syne 800 tiene glifos más altos que su caja em, así
                que con `line-height: 1` el «0» y el «1» salían recortados por
                arriba y por abajo. Se veía en pantalla y es de esos fallos que
                uno lee como «la fuente se ve rara» sin llegar a la causa.

                El `leading-none` se queda en la ETIQUETA, que es de 10 px en la
                fuente de UI y ahí no recorta nada: lo que se buscaba con él era
                pegar la etiqueta a la cifra, y eso se conserva. */}
              <div className="flex items-center gap-2 bg-ops-panel px-2 py-1.5 rounded-ui border-2 border-ops-border shadow-sm">
                <div className="px-3 flex flex-col">
                  <span className="text-[10px] font-black uppercase text-ops-muted leading-none">
                    Libres
                  </span>
                  <span className="text-xl font-black font-syne text-ops-ok tabular-nums leading-tight">
                    {metricas.libres}
                  </span>
                </div>
                <div className="w-px h-8 bg-ops-panel-2 dark:bg-ops-border" />
                <div className="px-3 flex flex-col">
                  <span className="text-[10px] font-black uppercase text-ops-muted leading-none">
                    Ocupadas
                  </span>
                  <span className="text-xl font-black font-syne text-ops-danger tabular-nums leading-tight">
                    {metricas.ocupadas}
                  </span>
                </div>
              </div>

              <OpsButton
                icono={Link2}
                tecla="J"
                onClick={() => {
                  setModalJuntar(true);
                  setSeleccionJuntar([]);
                }}
                title="Juntar mesas"
                className="px-3"
              />
              {flag('asigna_zonas') && (
                <OpsButton
                  icono={UserCheck}
                  onClick={() => setModalMeseros(true)}
                  title="Asignar meseros por zona"
                  className="px-3"
                />
              )}
              <OpsButton
                variante="primario"
                icono={Plus}
                onClick={() => abrirModalMesa()}
              >
                Mesa
              </OpsButton>
            </>
          }
        />

        {/* ─── CONTROLES: ZONAS + ORDEN ─── */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6 shrink-0">
          <OpsTabs
            className="flex-1"
            valor={filtroZona}
            onChange={setFiltroZona}
            opciones={zonasUnicas.map((zona) => ({
              id: zona,
              label: zona,
              icono: zona !== 'Todas' ? MapPin : undefined,
              // Quién atiende la zona, en la propia pestaña: el mesero no tiene
              // que abrir el modal de asignaciones para saber si le toca.
              nota:
                zona !== 'Todas'
                  ? meseroDeZona(zona)?.nombre.split(' ')[0]
                  : undefined,
            }))}
          />

          {/* Toggle de ordenamiento */}
          <div className="flex bg-ops-panel p-1.5 rounded-ui border-2 border-ops-border shrink-0 h-fit">
            <button
              onClick={() => setOrdenamiento('alfabetico')}
              className={`px-3 py-1.5 rounded-ui font-bold text-xs flex items-center gap-1.5 transition-all ${ordenamiento === 'alfabetico' ? 'bg-ops-accent text-ops-accent-fg shadow-sm' : 'text-ops-muted hover:text-ops-ink dark:hover:text-ops-ink'}`}
              title="Orden alfabético"
            >
              <ArrowDownAZ className="w-4 h-4" /> A-Z
            </button>
            <button
              onClick={() => setOrdenamiento('consumo')}
              className={`px-3 py-1.5 rounded-ui font-bold text-xs flex items-center gap-1.5 transition-all ${ordenamiento === 'consumo' ? 'bg-ops-accent text-ops-accent-fg shadow-sm' : 'text-ops-muted hover:text-ops-ink dark:hover:text-ops-ink'}`}
              title="Mayor consumo primero"
            >
              <TrendingUp className="w-4 h-4" /> Consumo
            </button>
          </div>
        </div>

        <PedidosDeMostrador
          pedidos={pedidos}
          cobra={flag('cobra')}
          onAbrir={(p) => navigate(`/pos?mesa=${p.id}`)}
        />

        {/* ─── GRID DE MESAS ─── */}
        {/* El `pt-3 pl-2` es lo que impide que se corte la tarjeta
            seleccionada, y no el `gap` del grid —que ya es de 12 a 20 px y
            separa tarjetas ENTRE SÍ, no la tarjeta del borde del contenedor,
            que es donde ocurre el recorte—. La seleccionada lleva `ring-4
            ring-offset-2`: 2 px de hueco + 4 de anillo = 6 px pintados POR
            FUERA de su caja en los cuatro lados. Este contenedor tenía margen a
            la derecha y abajo y NADA arriba ni a la izquierda, así que
            `overflow-y-auto` recortaba el anillo de la primera fila y de la
            primera columna.
            Arriba hace falta más que a los lados y por eso no es un `p-2`
            parejo: la tarjeta además lleva `-translate-y-1`, que la sube 4 px,
            así que su borde superior llega a 6 + 4 = 10 px — `pt-2` (8 px) se
            quedaría dos cortos, que es justo el tipo de casi-arreglo que hace
            creer que el diagnóstico estaba mal. */}
        <div className="flex-1 overflow-y-auto custom-scrollbar pt-3 pl-2 pr-2 pb-10">
          {/* Dos vacíos DISTINTOS, no uno genérico: "no hay nada" y "tu filtro no
            encontró nada" son problemas diferentes y tienen salidas diferentes.
            El primero necesita crear una mesa; el segundo, quitar el filtro.
            Un solo mensaje para ambos obliga al usuario a adivinar cuál es. */}
          {mesasFiltradasYOrdenadas.length === 0 ? (
            (mesas || []).length === 0 ? (
              <OpsEmpty
                icono={LayoutGrid}
                titulo="Aún no hay mesas"
                descripcion="El mapa es el punto de partida del servicio: crea las mesas de tu salón para empezar a tomar órdenes."
                accion={
                  <OpsButton
                    variante="primario"
                    icono={Plus}
                    onClick={() => abrirModalMesa()}
                  >
                    Crear la primera mesa
                  </OpsButton>
                }
              />
            ) : (
              <OpsEmpty
                icono={LayoutGrid}
                titulo={`Sin mesas en ${filtroZona}`}
                descripcion="Hay mesas en el restaurante, pero ninguna en esta área."
                accion={
                  <OpsButton onClick={() => setFiltroZona('Todas')}>
                    Ver todas las áreas
                  </OpsButton>
                }
              />
            )
          ) : (
            <div
              ref={gridRef}
              // `auto-fill` + `minmax`, no una lista de puntos de corte.
              //
              // Aquí llegaron a convivir CINCO (`sm`/`md`/`lg`/`xl`/`2xl`), y
              // aun así el caso que importaba salía mal: a 390 px daban UNA
              // columna con tarjetas de ~200 px de alto, o sea dos mesas por
              // pantalla. Un mapa de piso que no enseña el piso no es un mapa,
              // es una lista — y con veinte mesas son diez pantallazos para ver
              // quién pidió la cuenta.
              //
              // Con `auto-fill` no hay tramos que mantener: se declara el ancho
              // MÍNIMO que una tarjeta necesita para ser legible y el navegador
              // mete las que quepan. Sale solo en el teléfono, en la tablet, con
              // el inspector acoplado quitando 300 px y en el monitor del dueño,
              // sin que ninguno de esos casos esté escrito en ningún sitio.
              //
              // 150 px es el mínimo real, no un número redondo: por debajo, la
              // píldora de zona («SALON 1») deja de caber en una línea.
              //
              // El primer intento puso 160 y NO llegó a dar dos columnas: lo
              // calculé contra ~342 px útiles y los reales eran 286, porque no
              // conté el riel del chasis (56) ni el `p-6` (48). 160×2 + 12 de
              // hueco pide 332 y no cabía por 46 px. Con el riel fuera y el
              // padding a `p-3` quedan ~366, y 150 entra con holgura para que
              // no vuelva a decidirse en el filo.
              //
              // La lección, que es la que importa: la densidad de una rejilla no
              // se calcula contra el ancho de la pantalla sino contra el que
              // deja el chasis.
              //
              // La navegación por flechas sigue funcionando: `columnasDelGrid`
              // lee `gridTemplateColumns` ya resuelto por el navegador, que con
              // `auto-fill` devuelve la lista de pistas REALES en píxeles.
              style={{
                // 160 con el inspector acoplado: a 2560 px las pistas de 150
                // partían «Terraza» a media palabra por 3 px. En el teléfono
                // se queda en 150, que con 160 a 360 px saldría una columna.
                gridTemplateColumns: `repeat(auto-fill, minmax(${acoplado ? 160 : 150}px, 1fr))`,
              }}
              className="grid gap-3 lg:gap-5"
            >
              {mesasFiltradasYOrdenadas.map((mesa) => {
                const ui = getEstadoUI(mesa.estado);
                const mesero = meseroDeZona(mesa.zona);
                const tocable = esTocable(mesa);
                const sats = satelitesDe(mesa.id);
                const estaAgrupada = sats.length > 0;
                const capMostrar = estaAgrupada
                  ? capacidadCombinada(mesa)
                  : mesa.capacidad;
                const rondaLista = mesaConRondaLista(comandas_activas, mesa.id);
                const seleccionada =
                  String(mesa.id) === String(mesaSeleccionada?.id);
                return (
                  <div
                    key={mesa.id}
                    data-mesa-id={mesa.id}
                    className="relative group flex flex-col"
                  >
                    <button
                      // El clic también mueve el cursor: ratón y teclado comparten
                      // la misma selección en vez de pelearse por ella.
                      //
                      // Y a partir de ahí la figura decide (roadmap 3.10). Con
                      // el inspector acoplado el clic ya enseña la mesa en la
                      // columna de al lado, así que puede permitirse llevar al
                      // POS de un paso. Sin columna no enseña nada: el toque
                      // abre la hoja, y de la hoja se entra al POS.
                      //
                      // Cuesta un toque más en la acción más frecuente y aun
                      // así compensa: un toque errado en un teléfono cambia de
                      // pantalla entera y hay que volver, mientras que una hoja
                      // se descarta tirando hacia abajo. En una tarjeta de 190
                      // px que el pulgar tapa a medias, los toques errados no
                      // son el caso raro.
                      onClick={() => {
                        // La mesa ajena ni se abre (D7, 0.3.8).
                        if (!tocable) return avisarAjena(mesa);
                        setMesaSelId(mesa.id);
                        if (acoplado) handleClickMesa(mesa);
                        else setHojaMesa(true);
                      }}
                      aria-disabled={!tocable || undefined}
                      className={`${tocable ? '' : 'opacity-45 grayscale'} flex-1 flex flex-col bg-ops-panel border-2 rounded-ui-lg p-3 lg:p-4 text-left transition-all hover:-translate-y-1 shadow-sm ${ui.color} ${estaAgrupada ? 'ring-2 ring-ops-ok/40' : ''} ${rondaLista ? 'ring-2 ring-ops-ok shadow-[0_0_20px_rgba(16,185,129,0.25)]' : ''} ${seleccionada ? 'ring-4 ring-ops-accent ring-offset-2 ring-offset-slate-50 dark:ring-offset-ui-obsidiana -translate-y-1' : ''}`}
                    >
                      {rondaLista && (
                        <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-10">
                          <span className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest text-ops-ok-fg bg-ops-ok dark:text-ops-bg px-2.5 py-1 rounded-full shadow-lg animate-pulse whitespace-nowrap">
                            <BellRing className="w-3 h-3" /> Lista para entregar
                          </span>
                        </div>
                      )}
                      {/* ── JERARQUÍA INVERTIDA RESPECTO A LO ANTERIOR ────────
                          Antes el importe iba arriba, grande y en el color del
                          estado, y el nombre de la mesa quedaba debajo al mismo
                          cuerpo pero en tinta normal. A igualdad de tamaño gana
                          el que tiene color, así que lo primero que se leía de
                          cada tarjeta era «$488».

                          En un mapa de piso la primera pregunta es QUÉ MESA ES
                          —el mesero busca la 11, no busca los $488— y el importe
                          es el dato de apoyo. Así que el identificador manda y
                          el importe pasa a subtítulo. Es además lo que pedía la
                          spec: «número gigante en Syne, debajo el importe».

                          Y de paso resuelve el ancho: con las dos cifras en
                          filas separadas, ninguna tiene que competir por sitio
                          en una tarjeta de 160 px. */}
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="p-1.5 rounded-ui bg-white/50 dark:bg-ops-bg/30 backdrop-blur-sm shadow-inner shrink-0">
                          {ui.icon}
                        </div>
                        <span className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1 opacity-80 shrink-0">
                          <Users className="w-3 h-3" />
                          {mesa.estado === 'libre'
                            ? capMostrar
                            : `${mesa.comensales_reales}/${capMostrar}`}
                        </span>
                      </div>
                      <div className="mt-auto min-w-0">
                        {/* Dos renglones y no `truncate`: Syne es tan ancha que
                            a 30 px la tarjeta sólo enseñaba «Me…», y todas las
                            mesas se leían igual. */}
                        <h3
                          title={mesa.nombre}
                          className="text-xl font-black font-syne text-ops-ink leading-tight line-clamp-2 break-words"
                        >
                          {mesa.nombre}
                        </h3>
                        {mesa.estado !== 'libre' && (
                          <p className="text-base font-black font-syne tabular-nums leading-tight">
                            $
                            {(mesa.orden_actual?.total || 0).toLocaleString(
                              'es-MX',
                              {
                                minimumFractionDigits: 0,
                                maximumFractionDigits: 2,
                              },
                            )}
                          </p>
                        )}
                        <div className="flex flex-col gap-1 mt-2">
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="text-[9px] font-black uppercase tracking-widest text-ops-accent bg-ops-accent/10 border border-ops-accent/30 px-2 py-0.5 rounded-ui">
                              {mesa.zona || 'Sin Área'}
                            </span>
                            {mesaDeAyer(mesa, turnoAbierto) && (
                              <span className="text-[9px] font-black uppercase tracking-widest text-ops-danger bg-ops-danger/10 border border-ops-danger/30 px-2 py-0.5 rounded-ui">
                                De ayer
                              </span>
                            )}
                            {estaAgrupada && (
                              <span className="text-[9px] font-black uppercase tracking-widest text-ops-ok bg-ops-ok/10 border border-ops-ok/30 px-2 py-0.5 rounded-ui flex items-center gap-1">
                                <Link2 className="w-3 h-3" /> +{sats.length}
                              </span>
                            )}
                          </div>
                          {estaAgrupada && (
                            <span className="text-[9px] font-bold text-ops-ok">
                              Unida con: {sats.map((s) => s.nombre).join(', ')}
                            </span>
                          )}
                          {mesero && (
                            <span className="text-[9px] font-bold text-ops-muted flex items-center gap-1 mt-0.5">
                              <UserCheck className="w-3 h-3" /> {mesero.nombre}
                            </span>
                          )}
                          {mesa.estado === 'reservada' &&
                            mesa.reserva?.nombre && (
                              <span className="text-[9px] font-black text-ops-accent flex items-center gap-1 mt-0.5">
                                <BookMarked className="w-3 h-3" />{' '}
                                {mesa.reserva.nombre}
                                {mesa.reserva.hora
                                  ? ` · ${mesa.reserva.hora}`
                                  : ''}
                              </span>
                            )}
                        </div>
                      </div>
                    </button>

                    {/* ── ATAJOS DE RATÓN, Y SÓLO DE RATÓN ──────────────────
                        `opacity-0 group-hover` es un atajo para quien tiene
                        cursor: aparecen al pasar por encima y no roban sitio
                        el resto del tiempo. Con el dedo NO EXISTE «pasar por
                        encima», así que en un teléfono estos tres botones eran
                        superficie invisible e inalcanzable — editar, reservar y
                        traspasar sencillamente no estaban.
                        (El `focus-within` los rescataba con el tabulador, pero
                        eso no le sirve a nadie que use el dedo.)

                        La salida no es hacerlos visibles en táctil: son tres
                        botones de 40 px encima de una tarjeta de 160, y
                        competirían con el toque principal en el sitio exacto
                        donde cae el pulgar. Las tres acciones YA existen en el
                        inspector —con sus atajos y sus mismas reglas— y en
                        estrecho el inspector se abre tocando la tarjeta. Una
                        implementación por acción, dos formas de llegar según lo
                        que tengas en la mano.

                        Por eso se ocultan del todo en puntero grueso: dejar
                        montada una superficie que no se puede tocar sólo sirve
                        para que un día alguien la arregle a medias.

                        `.solo-raton` está en `index.css`, al lado de la regla
                        de las barras de desplazamiento: la pregunta «¿hay
                        ratón?» se contesta en un sitio, como el ancho se
                        contesta en `useAcoplado`. */}
                    <div className="solo-raton flex absolute top-2 right-2 flex-col gap-2 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          abrirModalMesa(mesa);
                        }}
                        className="p-2.5 bg-white dark:bg-ops-bg text-ops-muted hover:text-ops-accent border border-ops-border rounded-full shadow-xl"
                        title="Editar Mesa"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      {(mesa.estado === 'libre' ||
                        mesa.estado === 'reservada') && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleReserva(mesa);
                          }}
                          className={`p-2.5 rounded-full shadow-xl border transition-colors ${
                            mesa.estado === 'reservada'
                              ? 'bg-ops-accent text-ops-accent-fg border-ops-accent/50'
                              : 'bg-white dark:bg-ops-bg text-ops-muted hover:text-ops-accent dark:hover:text-ops-accent border-ops-border'
                          }`}
                          title={
                            mesa.estado === 'reservada'
                              ? 'Liberar reserva'
                              : 'Reservar mesa'
                          }
                        >
                          <BookMarked className="w-4 h-4" />
                        </button>
                      )}
                      {puedeTraspasar(mesa) && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            abrirModalTraspaso(mesa);
                          }}
                          className="p-2.5 bg-ops-danger text-ops-danger-fg border border-ops-danger/50 rounded-full shadow-xl"
                          title="Traspasar Artículos"
                        >
                          <ArrowRightLeft className="w-4 h-4" />
                        </button>
                      )}
                      {sePuedeSeparar(mesa) && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            separarMesas(mesa);
                          }}
                          className="p-2.5 bg-white dark:bg-ops-bg text-ops-muted hover:text-ops-accent border border-ops-border rounded-full shadow-xl"
                          title="Separar mesas"
                        >
                          <Unlink2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ─── INSPECTOR CONTEXTUAL ───
          Columna acoplada a la derecha con sitio; hoja desde abajo sin él. El
          mismo primitivo que el carrito del POS y el mismo árbol de contenido
          en las dos figuras.

          Sin barra flotante, y ahí se separa del carrito. El carrito no tiene
          representación ninguna en el catálogo, así que la barra es su única
          forma de decir «llevas 4 líneas, $380». Aquí cada mesa ya enseña su
          total en su propia tarjeta, y la tarjeta ES el disparador: una barra
          repetiría un dato que está a la vista y taparía la última fila del
          mapa a cambio de nada. */}
      <PanelAcoplable
        abierto={hojaVisible}
        onAbrir={() => setHojaMesa(true)}
        onCerrar={() => setHojaMesa(false)}
        disparador={false}
        // Sin `titulo`: el inspector abre con el nombre de la mesa a cuerpo 24
        // y su estado al lado. Repetirlo aquí arriba daría el mismo nombre dos
        // veces en cinco centímetros.
        etiquetaAbrir="Ver mesa"
        // 300 px es lo que pide la maqueta de tablet. A 1024 deja al mapa 700 y
        // pico, que es donde el grid baja a 3 columnas.
        anchoAcoplado="lg:w-[300px] xl:w-[340px]"
      >
        <InspectorMesa
          mesa={mesaDelPanel}
          mesero={mesaDelPanel ? meseroDeZona(zonaDe(mesaDelPanel)) : null}
          capacidad={mesaDelPanel ? capacidadCombinada(mesaDelPanel) : 0}
          minutosAbierta={infoMesaSel.minutosAbierta}
          rondasEnProduccion={infoMesaSel.rondas}
          rondaLista={
            mesaDelPanel
              ? mesaConRondaLista(comandas_activas, mesaDelPanel.id)
              : false
          }
          // Los callbacks son los MISMOS que usan las tarjetas y los atajos: una
          // sola implementación por acción, tres formas de invocarla.
          onAbrir={desdeInspector(handleClickMesa)}
          onReservar={desdeInspector(toggleReserva)}
          onTraspasar={desdeInspector(abrirModalTraspaso)}
          onJuntar={() => {
            setHojaMesa(false);
            setModalJuntar(true);
            setSeleccionJuntar([]);
          }}
          onEditar={desdeInspector(abrirModalMesa)}
          onLiberar={
            sePuedeLiberar(mesaDelPanel)
              ? desdeInspector((m) => liberarMesa(m.id))
              : undefined
          }
          onSeparar={
            sePuedeSeparar(mesaDelPanel)
              ? desdeInspector(separarMesas)
              : undefined
          }
          onRecado={
            tieneOtroMesero(mesaDelPanel)
              ? desdeInspector((m) => setRecado({ mesa: m }))
              : undefined
          }
        />
      </PanelAcoplable>

      {recado && (
        <ModalRecado
          mesa={recado.mesa}
          aviso={recado.aviso}
          onCerrar={() => setRecado(null)}
        />
      )}

      {/* ─── MODAL: JUNTAR MESAS ─── */}
      {modalJuntar && (
        <div className="fixed inset-0 bg-ops-ink/60 dark:bg-ops-bg/80 backdrop-blur-md z-[100] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-ops-panel rounded-ui-lg border-2 border-ops-border p-6 max-w-2xl w-full shadow-2xl animate-in zoom-in-95 flex flex-col max-h-[90dvh]">
            <div className="flex justify-between items-center mb-2 border-b-2 border-ops-border pb-4 shrink-0">
              <h2 className="text-xl font-black font-syne text-ops-ink flex items-center gap-2">
                <Link2 className="w-5 h-5 text-ops-ok" /> Juntar Mesas
              </h2>
              <button
                onClick={() => {
                  setModalJuntar(false);
                  setSeleccionJuntar([]);
                }}
                className="text-ops-muted hover:text-ops-danger p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs font-bold text-ops-muted mb-4 shrink-0">
              Selecciona 2 o más mesas{' '}
              <span className="text-ops-ok">libres</span> para una reservación
              de grupo. Comparten una sola cuenta.
            </p>

            {/* Aviso de cuál será la principal */}
            {seleccionJuntar.length >= 2 && principalDeSeleccion && (
              <div className="mb-4 p-3 bg-ops-ok/10 border-2 border-ops-ok/30 rounded-ui flex items-center gap-3 shrink-0">
                <Link2 className="w-5 h-5 text-ops-ok shrink-0" />
                <p className="text-sm font-bold text-ops-ok">
                  Mesa principal:{' '}
                  <span className="font-black">
                    {principalDeSeleccion.nombre}
                  </span>{' '}
                  · Capacidad total:{' '}
                  {(mesas || [])
                    .filter((m) => seleccionJuntar.includes(m.id))
                    .reduce((acc, m) => acc + Number(m.capacidad || 0), 0)}{' '}
                  personas
                </p>
              </div>
            )}

            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2">
              {mesasLibres.length < 2 ? (
                <p className="text-center text-ops-muted font-bold py-8">
                  Necesitas al menos 2 mesas libres para juntar.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {mesasLibres.map((m) => {
                    const sel = seleccionJuntar.includes(m.id);
                    const lejos = !sel && esDeOtraArea(m);
                    return (
                      <button
                        key={m.id}
                        onClick={() => toggleSeleccionJuntar(m.id)}
                        disabled={lejos}
                        className={`p-4 rounded-ui border-2 text-left transition-all disabled:opacity-50 ${
                          sel
                            ? 'bg-ops-ok/10 border-ops-ok'
                            : 'bg-white dark:bg-ops-bg border-ops-border hover:border-ops-border dark:hover:border-ops-muted'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-black text-ops-ink">
                            {m.nombre}
                          </span>
                          {sel ? (
                            <CheckSquare className="w-4 h-4 text-ops-ok" />
                          ) : (
                            <Square className="w-4 h-4 text-ops-muted dark:text-ops-border" />
                          )}
                        </div>
                        <span className="text-[10px] font-black uppercase tracking-widest text-ops-muted">
                          {m.zona || 'Sin Área'} · Cap {m.capacidad}
                        </span>
                        {lejos && (
                          <span className="block text-[11px] font-bold text-ops-muted mt-1">
                            Es de otra área
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-6 border-t-2 border-ops-border flex gap-3 shrink-0">
              <button
                onClick={() => {
                  setModalJuntar(false);
                  setSeleccionJuntar([]);
                }}
                className="flex-1 py-4 bg-ops-panel-2 text-ops-muted font-bold rounded-ui border-2 border-transparent hover:border-ops-border dark:hover:border-ops-border transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={ejecutarJuntar}
                disabled={seleccionJuntar.length < 2}
                className="flex-1 py-4 bg-ops-ok hover:bg-[#00c98c] text-ops-bg font-black rounded-ui shadow-lg shadow-ops-ok/20 active:scale-95 transition-all disabled:opacity-50"
              >
                Juntar{' '}
                {seleccionJuntar.length >= 2
                  ? `(${seleccionJuntar.length})`
                  : ''}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: ASIGNAR MESEROS POR ZONA ─── */}
      {modalMeseros && (
        <div className="fixed inset-0 bg-ops-ink/60 dark:bg-ops-bg/80 backdrop-blur-md z-[100] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-ops-panel rounded-ui-lg border-2 border-ops-border p-6 max-w-lg w-full shadow-2xl animate-in zoom-in-95 flex flex-col max-h-[90dvh]">
            <div className="flex justify-between items-center mb-6 border-b-2 border-ops-border pb-4 shrink-0">
              <h2 className="text-xl font-black font-syne text-ops-ink flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-ops-accent" /> Meseros por
                Zona
              </h2>
              <button
                onClick={() => setModalMeseros(false)}
                className="text-ops-muted hover:text-ops-danger p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-3">
              {zonasReales.length === 0 ? (
                <p className="text-center text-ops-muted font-bold py-8">
                  Crea mesas con zonas primero.
                </p>
              ) : (
                zonasReales.map((zona) => (
                  <div
                    key={zona}
                    className="flex items-center gap-4 bg-ops-panel-2 border-2 border-ops-border p-4 rounded-ui"
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <MapPin className="w-4 h-4 text-ops-accent shrink-0" />
                      <span className="font-black text-ops-ink truncate">
                        {zona}
                      </span>
                    </div>
                    <select
                      aria-label={`Mesero de ${zona}`}
                      value={asignacionesZona[zona] || ''}
                      onChange={(e) => asignarMeseroAZona(zona, e.target.value)}
                      className="bg-ops-panel border-2 border-ops-field text-ops-ink font-bold px-3 py-2.5 rounded-ui outline-none focus:border-ops-accent text-sm shrink-0"
                    >
                      <option value="">Sin asignar</option>
                      {meserosDisponibles.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                ))
              )}
            </div>

            {/* ── SE VA A COMER (0.3.8) ─────────────────────────────────
                Un toque le pasa todas sus zonas a otro; al volver, otro
                toque se las regresa. Sólo con turno abierto: el préstamo es
                de este turno y no se hereda. */}
            {turnoAbierto &&
              (conZonas.length > 0 || conZonasPrestadas.length > 0) && (
                <div className="pt-4 mt-4 border-t-2 border-ops-border shrink-0 space-y-2">
                  <p className="text-xs font-black uppercase tracking-widest text-ops-muted">
                    Se va a comer
                  </p>
                  {conZonasPrestadas.map((id) => (
                    <button
                      key={`regresar-${id}`}
                      onClick={() => regresarZonasA(id)}
                      className="w-full py-2.5 rounded-ui border-2 border-ops-ok/50 text-ops-ok font-black"
                    >
                      {nombreDe(id)} volvió: regresarle sus zonas
                    </button>
                  ))}
                  {conZonas.map((id) =>
                    pasarDe === id ? (
                      <div key={`pasar-${id}`} className="flex flex-wrap gap-2">
                        <span className="text-sm font-bold text-ops-ink w-full">
                          Las zonas de {nombreDe(id)} pasan a:
                        </span>
                        {meserosDisponibles
                          .filter((m) => String(m.id) !== id)
                          .map((m) => (
                            <button
                              key={m.id}
                              onClick={() => pasarZonasA(m.id)}
                              className="px-3 py-2 rounded-ui bg-ops-accent text-ops-accent-fg font-black text-sm"
                            >
                              {m.nombre}
                            </button>
                          ))}
                        <button
                          onClick={() => setPasarDe(null)}
                          className="px-3 py-2 rounded-ui font-bold text-ops-muted text-sm"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        key={`pasar-${id}`}
                        onClick={() => setPasarDe(id)}
                        className="w-full py-2.5 rounded-ui border-2 border-ops-border text-ops-ink font-bold"
                      >
                        {nombreDe(id)} se va a comer
                      </button>
                    ),
                  )}
                </div>
              )}

            <div className="pt-6 border-t-2 border-ops-border shrink-0">
              <button
                onClick={() => setModalMeseros(false)}
                className="w-full py-4 bg-ops-accent text-ops-accent-fg font-black rounded-ui shadow-lg shadow-ops-accent/20 active:scale-95 transition-all"
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}

      {destinoOcupado && (
        <OpsModal
          titulo={`${destinoOcupado.nombre} ya está ocupada`}
          icono={ArrowRightLeft}
          ancho="max-w-sm"
          onClose={() => setDestinoOcupado(null)}
          pie={
            <>
              <OpsButton
                className="flex-1"
                onClick={() => setDestinoOcupado(null)}
              >
                Volver
              </OpsButton>
              <OpsButton
                variante="cobro"
                className="flex-1"
                onClick={() => ejecutarTraspaso({ confirmado: true })}
              >
                Traspasar ahí
              </OpsButton>
            </>
          }
        >
          <p className="text-ops-ink font-bold text-sm">
            Ya tiene gente y{' '}
            {formatoDinero(destinoOcupado.orden_actual?.total || 0)} en su
            cuenta. Lo que traspases se cobra junto con lo suyo.
          </p>
        </OpsModal>
      )}

      {/* ─── MODAL: TRASPASO DE CUENTAS ─── */}
      {modalTraspaso.show && (
        <div className="fixed inset-0 bg-ops-ink/60 dark:bg-ops-bg/80 backdrop-blur-md z-[100] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-ops-panel rounded-ui-lg border-2 border-ops-border p-6 max-w-2xl w-full shadow-2xl animate-in zoom-in-95 flex flex-col max-h-[90dvh]">
            <div className="flex justify-between items-center mb-6 border-b-2 border-ops-border pb-4 shrink-0">
              <h2 className="text-xl font-black font-syne text-ops-ink flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-ops-danger" /> Traspaso
                de Cuentas
              </h2>
              <button
                onClick={() =>
                  setModalTraspaso({ show: false, mesaOrigen: null })
                }
                className="text-ops-muted hover:text-ops-danger dark:hover:text-ops-ink p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-6">
              <div className="bg-ops-panel-2 border-2 border-ops-border p-5 rounded-ui">
                <label className="block text-[10px] font-black text-ops-muted uppercase tracking-widest mb-3">
                  Mover de{' '}
                  <span className="text-ops-danger">
                    {modalTraspaso.mesaOrigen?.nombre}
                  </span>{' '}
                  hacia:
                </label>
                <select
                  value={formTraspaso.mesaDestinoId}
                  onChange={(e) =>
                    setFormTraspaso({
                      ...formTraspaso,
                      mesaDestinoId: e.target.value,
                    })
                  }
                  className="w-full bg-ops-panel border-2 border-ops-field text-ops-ink font-bold px-4 py-3.5 rounded-ui outline-none focus:border-ops-danger dark:focus:border-ops-danger"
                >
                  <option value="">-- Selecciona Mesa Destino --</option>
                  {mesas
                    .filter(
                      (m) =>
                        String(m.id) !== String(modalTraspaso.mesaOrigen?.id) &&
                        // Ni el mesero traspasa a una mesa ajena (0.3.8).
                        esTocable(m),
                    )
                    .map((m) => (
                      <option
                        key={m.id}
                        value={m.id}
                        disabled={!puedeRecibirTraspaso(m)}
                      >
                        {m.nombre} ({m.zona || 'Sin Área'}){' '}
                        {m.estado === 'por_cobrar'
                          ? '- Cuenta impresa'
                          : m.estado !== 'libre'
                            ? '- Ocupada'
                            : ''}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <div className="flex justify-between items-end mb-3">
                  <label className="block text-[10px] font-black text-ops-muted uppercase tracking-widest">
                    Selecciona los productos a mover
                  </label>
                  <button
                    onClick={seleccionarTodoTraspaso}
                    className="text-[10px] font-black text-ops-accent uppercase hover:underline"
                  >
                    Seleccionar Todo
                  </button>
                </div>
                <div className="space-y-2">
                  {(modalTraspaso.mesaOrigen?.orden_actual?.items || []).map(
                    (item, idx) => {
                      const bloqueo = bloqueoDeItem(item);
                      return (
                        <div
                          key={idx}
                          data-testid="linea-traspaso"
                          aria-disabled={bloqueo ? 'true' : undefined}
                          onClick={() => toggleItemTraspaso(idx)}
                          className={`flex items-center gap-3 p-4 rounded-ui border-2 transition-colors ${
                            bloqueo
                              ? 'bg-ops-panel-2 border-ops-border text-ops-muted opacity-70 cursor-not-allowed'
                              : formTraspaso.itemsSeleccionados.includes(idx)
                                ? 'bg-ops-danger/10 border-ops-danger text-ops-ink cursor-pointer'
                                : 'bg-white dark:bg-ops-bg border-ops-border text-ops-muted hover:border-ops-border dark:hover:border-ops-muted cursor-pointer'
                          }`}
                        >
                          {formTraspaso.itemsSeleccionados.includes(idx) ? (
                            <CheckSquare className="w-5 h-5 text-ops-danger" />
                          ) : (
                            <Square className="w-5 h-5" />
                          )}
                          <div className="flex-1 min-w-0 font-bold text-sm">
                            {item.cantidad}x {item.nombre}
                            {/* El mismo chip que el carrito del POS, para que
                              las dos pantallas no se contradigan. */}
                            <EstadoDeLinea
                              estado={estadosTraspaso.get(String(item.id))}
                              className="mt-1.5"
                            />
                            {bloqueo && (
                              <p className="mt-1 text-[11px] font-bold text-ops-muted">
                                No se puede traspasar:{' '}
                                {TEXTO_BLOQUEO_TRASPASO[bloqueo]}.
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    },
                  )}
                </div>
              </div>
            </div>

            <div className="pt-6 border-t-2 border-ops-border flex gap-3 shrink-0">
              <button
                onClick={() =>
                  setModalTraspaso({ show: false, mesaOrigen: null })
                }
                className="flex-1 py-4 bg-ops-panel-2 text-ops-muted font-bold rounded-ui border-2 border-transparent hover:border-ops-border dark:hover:border-ops-border transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => ejecutarTraspaso()}
                className="flex-1 py-4 bg-ops-danger text-ops-danger-fg font-black rounded-ui shadow-lg shadow-ops-danger/20 transition-transform active:scale-95"
              >
                Ejecutar Traspaso
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: CREAR / EDITAR MESA ─── */}
      {modalMesa.show && (
        <div className="fixed inset-0 bg-ops-ink/60 dark:bg-ops-bg/80 backdrop-blur-md z-[100] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-ops-panel rounded-ui-lg border-2 border-ops-border p-6 max-w-md w-full shadow-2xl animate-in zoom-in-95">
            <div className="flex justify-between items-center mb-6 border-b-2 border-ops-border pb-4">
              <h2 className="text-xl font-black font-syne text-ops-ink flex items-center gap-2">
                <LayoutGrid className="w-5 h-5 text-ops-accent" />
                {modalMesa.mesa ? 'Editar Mesa y Área' : 'Añadir Nueva Mesa'}
              </h2>
              <button
                onClick={() => setModalMesa({ show: false, mesa: null })}
                className="text-ops-muted hover:text-ops-danger p-1 rounded-ui"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={guardarMesa} className="space-y-5">
              <div>
                <label className="block text-[10px] font-black text-ops-muted uppercase tracking-widest mb-2 pl-2">
                  Identificador
                </label>
                <input
                  type="text"
                  required
                  value={formDataMesa.nombre}
                  onChange={(e) =>
                    setFormDataMesa({ ...formDataMesa, nombre: e.target.value })
                  }
                  className="w-full bg-ops-panel-2 border-2 border-ops-field text-ops-ink font-bold px-4 py-3.5 rounded-ui outline-none focus:border-ops-accent"
                  placeholder="Ej: Mesa 1, VIP A..."
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-ops-muted uppercase tracking-widest mb-2 pl-2">
                    Capacidad
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={formDataMesa.capacidad}
                    onChange={(e) =>
                      setFormDataMesa({
                        ...formDataMesa,
                        capacidad: e.target.value,
                      })
                    }
                    className="w-full bg-ops-panel-2 border-2 border-ops-field text-ops-ink font-bold px-4 py-3.5 rounded-ui outline-none focus:border-ops-accent text-center"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-ops-muted uppercase tracking-widest mb-2 pl-2">
                    Zona / Área
                  </label>
                  <input
                    type="text"
                    list="zonas-list"
                    required
                    value={formDataMesa.zona}
                    onChange={(e) => {
                      setZonasParecidas(null);
                      setFormDataMesa({
                        ...formDataMesa,
                        zona: e.target.value,
                      });
                    }}
                    className="w-full bg-ops-panel-2 border-2 border-ops-field text-ops-ink font-bold px-4 py-3.5 rounded-ui outline-none focus:border-ops-accent"
                    placeholder="Ej: Terraza"
                  />
                  <datalist id="zonas-list">
                    {zonasUnicas
                      .filter((z) => z !== 'Todas')
                      .map((z) => (
                        <option key={z} value={z} />
                      ))}
                  </datalist>
                </div>
              </div>
              {zonasParecidas && (
                <div
                  role="alert"
                  className="bg-ops-panel-2 border-2 border-ops-accent rounded-ui p-4 space-y-3"
                >
                  <p className="text-sm font-bold text-ops-ink">
                    Ya existe "{zonasParecidas[0].zona}" (
                    {zonasParecidas[0].mesas}{' '}
                    {zonasParecidas[0].mesas === 1 ? 'mesa' : 'mesas'}). Es la
                    misma zona escrita distinto. ¿Cómo la dejamos?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {zonasParecidas.map(({ zona }) => (
                      <button
                        key={zona}
                        type="button"
                        onClick={() => guardarMesaEn(zona)}
                        className="flex-1 py-3 px-3 bg-ops-accent text-ops-accent-fg font-black rounded-ui active:scale-95 transition-all"
                      >
                        {zona}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-ops-muted">
                    Se cambia en todas sus mesas y conserva su mesero.
                  </p>
                </div>
              )}
              <div className="pt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setModalMesa({ show: false, mesa: null })}
                  className="flex-1 py-4 bg-ops-panel-2 text-ops-muted font-bold rounded-ui border-2 border-transparent hover:border-ops-border dark:hover:border-ops-border transition-colors"
                >
                  Cancelar
                </button>
                {!zonasParecidas && (
                  <button
                    type="submit"
                    className="flex-1 py-4 bg-ops-accent text-ops-accent-fg font-black rounded-ui shadow-lg shadow-ops-accent/20 active:scale-95 transition-all"
                  >
                    Guardar
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: reservar mesa (nombre CRM/texto libre + hora opcional) */}
      {modalReservar && (
        <div className="fixed inset-0 bg-ops-ink/60 dark:bg-ops-bg/80 backdrop-blur-md z-[110] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-ops-panel rounded-ui-lg p-8 max-w-sm w-full shadow-2xl border-2 border-ops-border animate-in zoom-in-95">
            <div className="w-16 h-16 bg-ops-accent/15 rounded-full flex items-center justify-center mx-auto mb-4">
              <BookMarked className="w-8 h-8 text-ops-accent" />
            </div>
            <h2 className="text-2xl font-black font-syne text-ops-ink mb-1 text-center">
              Reservar {modalReservar.nombre}
            </h2>
            <p className="text-ops-muted font-bold text-xs mb-5 text-center">
              ¿A nombre de quién? Busca en el CRM o escribe libre. Todo es
              opcional.
            </p>

            <div className="space-y-3">
              <div className="flex items-center bg-ops-panel-2 p-3 rounded-ui border border-ops-border">
                <Search className="w-4 h-4 text-ops-muted mx-2 shrink-0" />
                <input
                  type="text"
                  autoFocus
                  placeholder="Nombre o teléfono..."
                  value={
                    reservaForm.clienteId ? reservaForm.nombre : reservaBusqueda
                  }
                  onChange={(e) => {
                    setReservaBusqueda(e.target.value);
                    setReservaForm((p) => ({
                      ...p,
                      nombre: e.target.value,
                      clienteId: null,
                    }));
                  }}
                  className="w-full bg-transparent font-black text-ops-ink outline-none"
                />
                {reservaForm.clienteId && (
                  <button
                    onClick={() =>
                      setReservaForm((p) => ({
                        ...p,
                        nombre: '',
                        clienteId: null,
                      }))
                    }
                    className="p-1 text-ops-muted hover:text-ops-danger"
                    title="Quitar cliente"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              {!reservaForm.clienteId && clientesReservaMatch.length > 0 && (
                <div className="space-y-1.5">
                  {clientesReservaMatch.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setReservaForm((p) => ({
                          ...p,
                          nombre: c.nombre,
                          clienteId: c.id,
                        }));
                        setReservaBusqueda('');
                      }}
                      className="w-full flex justify-between items-center bg-ops-panel-2 hover:bg-ops-accent/10 dark:hover:bg-ops-accent/10 border border-ops-border rounded-ui px-4 py-2.5 transition-colors text-left"
                    >
                      <span className="font-black text-ops-ink truncate">
                        {c.nombre}
                      </span>
                      <span className="text-[10px] font-bold text-ops-muted shrink-0 ml-2">
                        {c.telefono || 'CRM'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-center bg-ops-panel-2 p-3 rounded-ui border border-ops-border">
                <Clock className="w-4 h-4 text-ops-muted mx-2 shrink-0" />
                <input
                  type="time"
                  value={reservaForm.hora}
                  onChange={(e) =>
                    setReservaForm((p) => ({ ...p, hora: e.target.value }))
                  }
                  className="w-full bg-transparent font-black text-ops-ink outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-3 mt-6">
              <button
                onClick={confirmarReserva}
                className="w-full bg-ops-accent text-ops-accent-fg py-4 rounded-ui font-black uppercase tracking-widest shadow-lg shadow-ops-accent/30 transition-transform active:scale-95"
              >
                Reservar
              </button>
              <button
                onClick={() => setModalReservar(null)}
                className="w-full bg-ops-panel-2 hover:bg-ops-panel-2 dark:hover:bg-ops-border text-ops-ink py-4 rounded-ui font-bold transition-colors"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ¿ocupar mesa reservada? */}
      {modalReserva && (
        <div className="fixed inset-0 bg-ops-ink/60 dark:bg-ops-bg/80 backdrop-blur-md z-[110] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-ops-panel rounded-ui-lg p-8 max-w-sm w-full shadow-2xl text-center border-2 border-ops-border animate-in zoom-in-95">
            <div className="w-20 h-20 bg-ops-accent/15 rounded-full flex items-center justify-center mx-auto mb-6">
              <BookMarked className="w-10 h-10 text-ops-accent" />
            </div>
            <h2 className="text-2xl font-black font-syne text-ops-ink mb-2">
              {modalReserva.nombre} está reservada
            </h2>
            {modalReserva.reserva?.nombre && (
              <p className="text-ops-accent font-black text-sm mb-2 flex items-center justify-center gap-2">
                <BookMarked className="w-4 h-4" />
                {modalReserva.reserva.nombre}
                {modalReserva.reserva.hora
                  ? ` · ${modalReserva.reserva.hora}`
                  : ''}
              </p>
            )}
            <p className="text-ops-muted font-bold text-sm mb-8">
              ¿Llegó el cliente? Al confirmar, la mesa se ocupa y podrás
              comandar.
            </p>
            <div className="flex flex-col gap-3">
              <button
                onClick={confirmarOcuparReservada}
                className="w-full bg-ops-accent text-ops-accent-fg py-4 rounded-ui font-black uppercase tracking-widest shadow-lg shadow-ops-accent/30 transition-transform active:scale-95"
              >
                Sí, ocupar y comandar
              </button>
              <button
                onClick={() => setModalReserva(null)}
                className="w-full bg-ops-panel-2 hover:bg-ops-panel-2 dark:hover:bg-ops-border text-ops-ink py-4 rounded-ui font-bold transition-colors"
              >
                Mantener reserva
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
