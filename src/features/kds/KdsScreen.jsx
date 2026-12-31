import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../../store/useAppStore';
import { useSessionStore } from '../../store/useSessionStore';
import { useAuthStore } from '../auth/useAuthStore';
import { useAtajos } from '../../hooks/useAtajos';
import { useAvisoKds } from '../../hooks/useAvisoKds';
import { puedeRecibirAvisos } from '../../lib/AvisoKds';
import {
  getRolEfectivo,
  getCapacidades,
  permisoDeMarcadoKds,
} from '../../lib/Permisos';
import { rutaDeEscape, escapeEsPerfil } from '../../lib/Escape';
import {
  OpsHeader,
  OpsTabs,
  OpsButton,
  OpsEmpty,
  OpsModal,
} from '../../components/ui';
import {
  ChefHat,
  ArrowLeft,
  Clock,
  Trash2,
  CheckSquare,
  Square,
  AlertTriangle,
  ShieldAlert,
  Moon,
  Sun,
  Coffee,
  UtensilsCrossed,
  CheckCheck,
  BellRing,
  X,
  UserCircle,
  Ban,
  PackageMinus,
} from 'lucide-react';
import { cartaDeRuta } from '../../lib/Navegacion';
import { useAcoplado } from '../../hooks/useAcoplado';
import BotonAyuda from '../../components/BotonAyuda';
import AvisoSincronizado from '../../components/AvisoSincronizado';
import { autorizar, autorizarPurga } from '../../api/autorizar';
import { estacionesDeRonda } from '../../lib/Estaciones';
import { horaBase, horaBaseMs } from '../../lib/Reloj';
import {
  hayAvisoDeCancelacion,
  itemEstaListo,
  itemsVivos,
  nombreDeMesa,
  preguntarSiEstaLista,
  rondaLista,
  rondaTerminada,
  unidadesCanceladas,
} from '../../lib/Rondas';
import {
  contestarCancelacion,
  guardarRondas,
  sacarDeRondas,
} from '../../store/rondas';
import { BotonesDestino } from '../operacion/Cancelaciones';
import SeTermino from './SeTermino';
import { insumosPorPieza } from '../../lib/Inventario';

const CARTA_KDS = cartaDeRuta('/kds');

// ── Helpers de modelo de item (compat hacia atrás) ──────────────────────────
const itemDestino = (item) => item?.destino || 'Cocina';
const itemNota = (item) => item?.nota || item?.notas || '';

const TicketTimer = ({ horaEntrada }) => {
  const [minutos, setMinutos] = useState(0);
  useEffect(() => {
    const calcular = () => {
      const diffMs =
        horaBaseMs() - new Date(horaEntrada || horaBaseMs()).getTime();
      // La ronda pudo salir de un aparato con el reloj unos segundos adelante.
      setMinutos(Math.max(0, Math.floor(diffMs / 60000)));
    };
    calcular();
    const interval = setInterval(calcular, 10000);
    return () => clearInterval(interval);
  }, [horaEntrada]);

  let colorClass = 'bg-ops-ok/10 text-ops-ok border border-ops-ok/30';
  if (minutos >= 15)
    colorClass =
      'bg-ops-danger/10 text-ops-danger border border-ops-danger/30 animate-pulse';
  else if (minutos >= 10)
    colorClass = 'bg-ops-warn/10 text-ops-warn border border-ops-warn/30';

  return (
    <div
      className={`shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-ui text-xs font-black uppercase tracking-widest ${colorClass} shadow-sm`}
    >
      <Clock className="w-3.5 h-3.5" />
      {minutos} min
    </div>
  );
};

// El aviso de que suena pero el sistema no avisará fuera de la pantalla. Se
// pinta en dos sitios —la fila de acciones en la caja, su propio renglón en el
// teléfono— y el texto es uno solo para que no se separen.
const textoSinAvisoDelSistema = (permiso) =>
  permiso === 'denied'
    ? 'Suena, pero sin aviso fuera de la pantalla: las notificaciones están bloqueadas en el sistema.'
    : 'Suena, pero esta versión no puede lanzar avisos del sistema. Hay que actualizar la caja.';

const iconoEstacion = (nombre) => {
  const n = (nombre || '').toLowerCase();
  if (n.includes('barra') || n.includes('bar')) return Coffee;
  return UtensilsCrossed;
};

const PURGA_VACIA = { ids: [], motivo: '', pin: '', destino: null };

export default function KdsScreen() {
  const acoplado = useAcoplado();
  const { comandas_activas, configuracion, productos, showToast } =
    useAppStore();
  const { user } = useAuthStore();
  const navigate = useNavigate();

  // ── LA SALIDA ────────────────────────────────────────────────────────────
  // El 12-ago un barista quedó encerrado aquí: `/kds` es pantalla completa —sin
  // riel— y este botón llamaba a `getRutaInicial()`, que para Chef y Barista ES
  // `/kds`. Navegaba a donde ya estaban.
  //
  // El destino ya NO se decide en esta pantalla. Lo calcula `lib/Escape.js`, que
  // se prueba contra todos los roles y contra roles inventados, incluidos los
  // que cada restaurante creará después. Aquí sólo se pregunta.
  const empleadoActivo = useSessionStore((s) => s.empleadoActivo);
  const roles_permisos = useAppStore((s) => s.roles_permisos);
  const capDeLaSesion = useMemo(
    () =>
      getCapacidades(getRolEfectivo(empleadoActivo || user), roles_permisos),
    [empleadoActivo, user, roles_permisos],
  );

  const destinoSalida = useMemo(
    () => rutaDeEscape({ cap: capDeLaSesion, rutaActual: '/kds' }),
    [capDeLaSesion],
  );
  const salidaEsPerfil = escapeEsPerfil(destinoSalida);

  const salirDelKds = () => navigate(destinoSalida);

  const estaciones = useMemo(
    () =>
      configuracion?.zonas_produccion?.length
        ? configuracion.zonas_produccion
        : ['Cocina', 'Barra'],
    [configuracion],
  );

  // Abre en la estación del puesto (0.3.21, G4). Las otras se ven igual.
  const [estacionElegida, setEstacionActiva] = useState(
    () =>
      estaciones.find((e) => capDeLaSesion?.estaciones?.includes(e)) ||
      estaciones[0] ||
      'Cocina',
  );
  // Si en Ajustes quitan la estación que se estaba viendo, se pasa a la primera.
  const estacionActiva = estaciones.includes(estacionElegida)
    ? estacionElegida
    : estaciones[0] || 'Cocina';

  // "Se terminó" (C8): lo que esta estación da de baja por pieza.
  const [verTerminados, setVerTerminados] = useState(false);
  const porPieza = useMemo(
    () => insumosPorPieza(productos, estacionActiva),
    [productos, estacionActiva],
  );

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  // La purga elige rondas (0.3.7): qué se va, por qué y con el PIN de quién.
  const [purga, setPurga] = useState(PURGA_VACIA);
  const [errorPurga, setErrorPurga] = useState('');
  const abrirPurga = () => {
    setPurga(PURGA_VACIA);
    setErrorPurga('');
    setShowConfirmModal(true);
  };

  // (Proyecto D · tanda 3) El claro/oscuro sale del store, no de una copia
  // local: esta pantalla mantenía su propio useState y alternar aquí dejaba
  // desincronizados el sidebar, PerfilScreen y el nuevo Ctrl+Shift+L.
  const isDarkMode = useAppStore((s) => s.temaGlobal) === 'dark';
  const toggleTheme = useAppStore((s) => s.toggleTemaGlobal);

  // ── Comandas visibles en esta estación ───────────────────────────────────
  // Reglas:
  //  - La comanda NO debe estar entregada/completada/cancelada (el mesero o el
  //    cobro la sacan; el KDS no la finaliza).
  //  - La estación solo ve comandas que aún tienen TRABAJO PENDIENTE para ella
  //    (al menos un item de su destino sin marcar listo). Cuando la estación
  //    termina sus items, la comanda se limpia de SU pestaña (pero sigue viva
  //    para el mesero hasta que la entregue).
  //  - Lo cancelado se queda, tachado, hasta que la estación toque «Visto»
  //    (0.3.21): si desapareciera, el cocinero lo seguiría preparando.
  const comandasDeEstacion = useMemo(() => {
    return (comandas_activas || [])
      .map((c) => {
        const avisa = c.cancelacion_por_ver && hayAvisoDeCancelacion(c);
        if (rondaTerminada(c) && !avisa) return null;
        const itemsEstacion = (c.items || []).filter(
          (it) =>
            itemDestino(it) === estacionActiva &&
            (Number(it.cantidad ?? 1) > 0 ||
              (avisa && unidadesCanceladas(it) > 0)),
        );
        const conTrabajo =
          !rondaTerminada(c) &&
          itemsVivos({ items: itemsEstacion }).some((it) => !itemEstaListo(it));
        const conAviso =
          avisa && itemsEstacion.some((it) => unidadesCanceladas(it) > 0);
        return conTrabajo || conAviso
          ? {
              ...c,
              _itemsEstacion: itemsEstacion,
              _conTrabajo: conTrabajo,
              _conAviso: conAviso,
            }
          : null;
      })
      .filter(Boolean)
      .sort(
        (a, b) => new Date(a.fecha_hora || 0) - new Date(b.fecha_hora || 0),
      );
  }, [comandas_activas, estacionActiva]);

  // Lo que esta estación ya terminó y nadie se ha llevado.
  const listasDeEstacion = useMemo(
    () =>
      (comandas_activas || [])
        .filter((c) => !rondaTerminada(c))
        .map((c) => ({
          ...c,
          _itemsEstacion: itemsVivos(c).filter(
            (it) => itemDestino(it) === estacionActiva,
          ),
        }))
        .filter(
          (c) =>
            c._itemsEstacion.length > 0 &&
            c._itemsEstacion.every(itemEstaListo),
        )
        .sort(
          (a, b) => new Date(a.fecha_hora || 0) - new Date(b.fecha_hora || 0),
        ),
    [comandas_activas, estacionActiva],
  );

  // ── Aviso de comanda nueva (sonido + notificación) ───────────────────────
  // Sólo a quien tiene el KDS de puesto: Chef y Barista. Un Gerente que entra a
  // mirar no debe llevarse un pitido por cada comanda. El detalle del criterio
  // está en lib/AvisoKds.js.
  const avisosParaMi = useMemo(() => {
    if (!empleadoActivo) return false; // sesión de dueño por correo
    return puedeRecibirAvisos(
      getCapacidades(getRolEfectivo(empleadoActivo), roles_permisos),
    );
  }, [empleadoActivo, roles_permisos]);

  const {
    pop: popAviso,
    descartarPop,
    activarAvisos,
    faltaActivar,
    permiso: permisoAvisos,
  } = useAvisoKds({
    comandas: useMemo(
      () => comandasDeEstacion.filter((c) => c._conTrabajo),
      [comandasDeEstacion],
    ),
    canceladas: useMemo(
      () => comandasDeEstacion.filter((c) => c._conAviso),
      [comandasDeEstacion],
    ),
    estacion: estacionActiva,
    activo: avisosParaMi,
  });

  // Conteo de items pendientes por estación (badges de las pestañas).
  const conteoPorEstacion = useMemo(() => {
    const m = {};
    estaciones.forEach((e) => (m[e] = 0));
    (comandas_activas || [])
      .filter((c) => !rondaTerminada(c))
      .forEach((c) => {
        itemsVivos(c).forEach((it) => {
          const d = itemDestino(it);
          if (m[d] != null && !itemEstaListo(it)) m[d] += 1;
        });
      });
    return m;
  }, [comandas_activas, estaciones]);

  // ── Persistir cambios de items en la comanda (offline-first) ─────────────
  // Detecta la transición a "totalmente lista" para avisar (toast local en KDS;
  // el aviso durable al mesero es el badge en el mapa de Mesas).
  const persistirComanda = (comandaActualizada, eraLista) => {
    guardarRondas([comandaActualizada]);
    if (!eraLista && rondaLista(comandaActualizada)) {
      showToast(
        `${comandaActualizada.mesa || 'Mostrador'}: lista para entregar`,
        'success',
      );
    }
  };

  // ── EL SEGURO POR ESTACIÓN (§7, decidido el 17-ago) ──────────────────────
  // Lo pidió Chris: que un barista no marque listo un platillo de cocina por
  // error, ni al revés; y que quien entra a supervisar entre a mirar. No es una
  // muralla de permisos —el que sabe el PIN entra en dos toques— es un seguro
  // contra el toque involuntario en una pantalla que se usa con las manos
  // ocupadas y veinte comandas encima.
  //
  // La regla vive en `lib/Permisos.js` y se prueba ahí. Aquí sólo se pregunta.
  // Y la respuesta trae MOTIVO, no un booleano: un botón que está y no responde
  // es el fallo del «Salir» del barista del 12-ago otra vez.
  //
  // `desbloqueado` es de sesión y a propósito: la escotilla existe para la noche
  // en que el KDS se atasca y el único en el local es el dueño. «Sólo lectura»
  // sin salida no es una regla, es una trampa. Y queda auditado quién la abrió,
  // que es más de lo que hay hoy.
  const [desbloqueado, setDesbloqueado] = useState(false);
  const [pinAbierto, setPinAbierto] = useState(false);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');

  const permisoDeMarcado = (estacionItem) =>
    desbloqueado
      ? { puede: true, motivo: 'ok' }
      : permisoDeMarcadoKds(capDeLaSesion, estacionItem);

  // Lo que se enseña arriba. Se calcula contra la estación que se está mirando:
  // es la que el usuario tiene delante y sobre la que va a tocar.
  const permisoAqui = permisoDeMarcado(estacionActiva);

  /**
   * Guarda única para las dos direcciones.
   *
   * Marcar listo y deshacer son el mismo botón (`estado: listo ? 'pendiente' :
   * 'listo'`), así que bloquear la acción bloquea las dos — y eso es lo que se
   * quiere: «no tocas esta estación» se le explica a un cocinero; «puedes
   * desmarcar pero no marcar», no.
   *
   * Devuelve `true` si hay que DETENERSE. Al detenerse abre el PIN en vez de no
   * hacer nada: el toque tiene que llevar a algún sitio.
   */
  const detenerSiNoPuede = (estacionItem) => {
    const { puede, motivo } = permisoDeMarcado(estacionItem);
    if (puede) return false;
    setPinError('');
    setPin('');
    setPinAbierto(true);
    if (motivo === 'otra_estacion') {
      showToast(`Ese platillo es de otra estación`, 'info');
    }
    return true;
  };

  const confirmarPin = async () => {
    const p = String(pin).trim();
    if (p.length < 4) return setPinError('PIN incompleto.');

    // Mismo patrón que reabrir una cuenta: el PIN de alguien con mando, no una
    // contraseña nueva que nadie va a recordar. `gestion` y no un flag propio
    // porque un flag nuevo llegaría en `false` a todo local que ya tenga sus
    // filas de permisos —`getCapacidades` reemplaza, no mezcla— y la escotilla
    // no se abriría para nadie. Ver `lib/Permisos.js`.
    const quien = await autorizar({ pin: p, flag: 'gestion' });
    if (!quien) {
      setPin('');
      return setPinError('PIN inválido o sin permiso.');
    }

    setDesbloqueado(true);
    setPinAbierto(false);
    useAppStore.getState().registrarAuditoria?.({
      fecha: horaBase().toISOString(),
      usuario: quien.nombre,
      accion: 'KDS_DESBLOQUEADO',
      modulo: 'KDS',
      nivel: 'info',
      detalles: `${quien.nombre} habilitó el marcado en el KDS (${estacionActiva}).`,
    });
    showToast(`Marcado habilitado por ${quien.nombre}`, 'success');
  };

  // ── EL SEGURO DE LOS MINUTOS (G6, 0.3.21) ────────────────────────────────
  // Un «listo» a los diez segundos casi siempre es un dedo de más, y manda al
  // mesero por un plato que no existe. Los minutos son de cada estación (se
  // editan en Ajustes) porque una cerveza sí está lista en treinta segundos.
  // Se pregunta una vez por comanda, sin PIN (Chris, 28-dic).
  const [pregunta, setPregunta] = useState(null);
  const [confirmadas, setConfirmadas] = useState([]);
  const conSeguro = (comanda, hacer) => {
    const minutos = confirmadas.includes(String(comanda.id))
      ? null
      : preguntarSiEstaLista(comanda, configuracion, estacionActiva);
    if (minutos === null) hacer();
    else setPregunta({ comanda, minutos, hacer });
  };
  const responderPregunta = (si) => {
    if (si) {
      setConfirmadas((l) => [...l, String(pregunta.comanda.id)]);
      pregunta.hacer();
    }
    setPregunta(null);
  };

  const buscarRonda = (id) =>
    (useAppStore.getState().comandas_activas || []).find(
      (c) => String(c.id) === String(id) && !rondaTerminada(c),
    );

  /** Pone un estado a los platillos vivos que elija `cuales`. */
  const ponerEstado = (comandaId, cuales, estado) => {
    // Se vuelve a leer: mientras el cuadro estaba abierto la ronda pudo cambiar.
    const comanda = buscarRonda(comandaId);
    if (!comanda) return;
    persistirComanda(
      {
        ...comanda,
        items: comanda.items.map((item) => {
          const { completado, ...resto } = item;
          return cuales(item) ? { ...resto, estado } : item;
        }),
      },
      rondaLista(comanda),
    );
  };

  // Marcar un item listo / pendiente. NO finaliza la comanda.
  const toggleItem = (comandaId, itemId) => {
    const comanda = buscarRonda(comandaId);
    const elItem = comanda?.items.find(
      (i) => String(i.id ?? i.nombre) === String(itemId),
    );
    // Lo cancelado ya no se marca.
    if (!elItem || itemsVivos({ items: [elItem] }).length === 0) return;
    if (detenerSiNoPuede(itemDestino(elItem))) return;
    const esEste = (i) => String(i.id ?? i.nombre) === String(itemId);
    if (itemEstaListo(elItem)) ponerEstado(comandaId, esEste, 'pendiente');
    else conSeguro(comanda, () => ponerEstado(comandaId, esEste, 'listo'));
  };

  // Marcar TODOS los items de esta estación como listos (conveniencia).
  // NO finaliza la comanda: el mesero es quien la entrega.
  const deEstaEstacion = (item) => itemDestino(item) === estacionActiva;
  const marcarEstacionLista = (comandaId) => {
    const comanda = buscarRonda(comandaId);
    // Marca todo lo de la estación que se está mirando, así que la guarda se
    // pregunta por esa misma estación.
    if (!comanda || detenerSiNoPuede(estacionActiva)) return;
    conSeguro(comanda, () => {
      ponerEstado(comandaId, deEstaEstacion, 'listo');
      showToast(`${estacionActiva}: items marcados listos`, 'info');
    });
  };

  // La tarjeta tiene un solo botón grande, y la tecla hace lo mismo: si ya no
  // queda nada que preparar, contesta la cancelación.
  const accionDeTarjeta = (orden) => {
    if (!orden) return;
    if (orden._conTrabajo) marcarEstacionLista(orden.id);
    else verCancelacion(orden);
  };
  const verCancelacion = ({ id }) => {
    if (detenerSiNoPuede(estacionActiva)) return;
    const comanda = (useAppStore.getState().comandas_activas || []).find(
      (c) => String(c.id) === String(id),
    );
    if (comanda) contestarCancelacion(comanda, 'cancelacion_por_ver');
  };

  const regresarAPendiente = (id) => {
    if (detenerSiNoPuede(estacionActiva)) return;
    ponerEstado(id, deEstaEstacion, 'pendiente');
  };

  // En Mostrador no hay mesero que la entregue: la entrega quien la preparó.
  const entregarMostrador = (id) => {
    if (detenerSiNoPuede(estacionActiva)) return;
    const comanda = buscarRonda(id);
    if (!comanda || !rondaLista(comanda)) return;
    guardarRondas([
      {
        ...comanda,
        estado: 'entregada',
        entregada_en: horaBase().toISOString(),
      },
    ]);
    const quien = empleadoActivo?.nombre || user?.nombre || 'Sistema';
    useAppStore.getState().registrarAuditoria?.({
      usuario: quien,
      accion: 'MOSTRADOR_ENTREGADO',
      modulo: 'KDS',
      nivel: 'info',
      detalles: `${quien} entregó en Mostrador la ronda ${comanda.folio || comanda.id} (${estacionActiva}).`,
    });
    showToast('Entregada en Mostrador', 'success');
  };

  // ── LA PURGA (0.3.7) ─────────────────────────────────────────────────────
  // Hasta la 0.3.6 «Purgar todo» cancelaba TODAS las rondas vivas, de todas
  // las estaciones, con un clic de quien estuviera delante, y dejaba lo
  // purgado en la cuenta: la mesa cobraba lo que la cocina tiró (H2). Chris,
  // 30-nov:
  //  - se elige qué se purga: no se purga la 12 por culpa de la 11;
  //  - todo lo que cancela algo de la cuenta lo saca, con su motivo;
  //  - lo autoriza el PIN de un encargado de área (`purga_kds`), no el mando;
  //  - si la mesa ya tenía la cuenta impresa, se resta igual y se avisa.
  // Desde la 0.3.21 dice a dónde fue lo purgado, igual que cancelar en La Caja.
  //
  // Desde la 0.3.8 se purga por estación (decisión A, 03-dic): la ronda se
  // parte al mandarla, aquí sólo salen las de la pestaña abierta, y el PIN
  // tiene que ser de alguien que purgue esa estación (`purga_estaciones`). En
  // la cocina, sólo el Chef. Ver `lib/Estaciones.js`.
  const rondasVivas = useMemo(
    () =>
      (comandas_activas || [])
        .filter((c) => !rondaTerminada(c))
        .filter((c) => estacionesDeRonda(c).includes(estacionActiva))
        .sort(
          (a, b) => new Date(a.fecha_hora || 0) - new Date(b.fecha_hora || 0),
        ),
    [comandas_activas, estacionActiva],
  );

  const alternarRondaPurga = (id) =>
    setPurga((p) => ({
      ...p,
      ids: p.ids.includes(id) ? p.ids.filter((x) => x !== id) : [...p.ids, id],
    }));

  const alternarTodasPurga = () =>
    setPurga((p) => ({
      ...p,
      ids:
        p.ids.length === rondasVivas.length
          ? []
          : rondasVivas.map((c) => String(c.id)),
    }));

  const ejecutarPurga = async () => {
    const elegidas = rondasVivas.filter((c) =>
      purga.ids.includes(String(c.id)),
    );
    const motivo = purga.motivo.trim();
    if (elegidas.length === 0) return setErrorPurga('Elige qué rondas purgar.');
    if (!motivo) return setErrorPurga('El motivo es obligatorio.');
    if (!purga.destino) return setErrorPurga('Di a dónde va lo purgado.');
    if (String(purga.pin).length < 4) return setErrorPurga('PIN incompleto.');

    const quien = await autorizarPurga({ pin: purga.pin, rondas: elegidas });
    if (!quien) {
      setPurga((p) => ({ ...p, pin: '' }));
      const estaciones = [...new Set(elegidas.flatMap(estacionesDeRonda))];
      return setErrorPurga(
        `PIN inválido o sin permiso para purgar ${estaciones.join(' y ')}.`,
      );
    }

    // Lo que nunca se entregó sale de la cuenta de su mesa, y sólo de esa.
    const { salio: salidas, impresas } = sacarDeRondas(elegidas, {
      motivo: `${motivo} (purgó ${quien.nombre})`,
      destino: purga.destino,
      quien: quien.nombre,
      enEstacion: true,
    });

    // ── EL RASTRO ──────────────────────────────────────────────────────────
    const rondas = elegidas
      .map((c) => `${c.mesa || 'Mostrador'}${c.folio ? ` (${c.folio})` : ''}`)
      .join(', ');
    const salio = salidas.map((x) => `${x.mesa}: ${x.texto}`).join('; ');
    useAppStore.getState().registrarAuditoria?.({
      fecha: horaBase().toISOString(),
      usuario: quien.nombre,
      accion: 'KDS_PURGADO',
      modulo: 'KDS',
      nivel: 'warning',
      detalles:
        `${quien.nombre} purgó ${elegidas.length} ronda(s): ${rondas}. ` +
        `Motivo: ${motivo}. Destino: ${purga.destino}.` +
        (salio ? ` Salió de la cuenta: ${salio}.` : ''),
    });

    showToast('Producción purgada', 'success');
    impresas.forEach((mesa) =>
      showToast(
        `${mesa.nombre} tenía la cuenta impresa: reimprímela.`,
        'warning',
      ),
    );
    setShowConfirmModal(false);
  };

  // ─── ATAJOS DEL KDS (Proyecto D · tanda 3) ───────────────────────────────
  // La cocina no usa ratón: hay grasa, prisa y a veces guantes. Los números
  // marcan lista la comanda N de la columna (en el mismo orden en que se ven,
  // que es por antigüedad) y las flechas cambian de estación.
  //
  // Solo 1..9: más allá el operador ya no cuenta de un vistazo y la tecla deja
  // de ser más rápida que el dedo.
  const atajosKds = {
    arrowleft: {
      descripcion: 'Estación anterior',
      accion: () => {
        const i = estaciones.indexOf(estacionActiva);
        setEstacionActiva(
          estaciones[(i - 1 + estaciones.length) % estaciones.length],
        );
      },
    },
    arrowright: {
      descripcion: 'Estación siguiente',
      accion: () => {
        const i = estaciones.indexOf(estacionActiva);
        setEstacionActiva(estaciones[(i + 1) % estaciones.length]);
      },
    },
    escape: { descripcion: 'Salir del monitor', accion: salirDelKds },
  };
  if (comandasDeEstacion.length > 0) {
    atajosKds['1'] = {
      descripcion: 'Marcar lista la comanda 1…9',
      accion: () => accionDeTarjeta(comandasDeEstacion[0]),
    };
    for (let n = 2; n <= Math.min(9, comandasDeEstacion.length); n++) {
      atajosKds[String(n)] = {
        // Sin descripción: se documenta una sola línea (la del '1') en vez de
        // nueve entradas que dicen lo mismo.
        accion: () => accionDeTarjeta(comandasDeEstacion[n - 1]),
      };
    }
  }

  useAtajos('kds', atajosKds, {
    titulo: 'Monitor de cocina',
    activo: !showConfirmModal && !pregunta && !pinAbierto && !verTerminados,
  });

  const EstacionIcon = iconoEstacion(estacionActiva);

  return (
    <div className="h-dvh bg-ops-panel-2 p-4 sm:p-6 md:p-8 text-ops-ink font-sans overflow-y-auto custom-scrollbar transition-colors duration-lenta relative z-0">
      <div
        className="fixed inset-0 opacity-[0.03] dark:opacity-[0.05] pointer-events-none -z-10"
        style={{
          backgroundImage:
            'radial-gradient(circle at 2px 2px, currentColor 1px, transparent 0)',
          backgroundSize: '24px 24px',
        }}
      ></div>

      {/* AVISO DE COMANDA NUEVA (dentro de la página) ─────────────────────
          Abajo y no arriba: en el KDS la parte alta es la que se mira, y un
          cartel encima del header taparía la pestaña de la estación justo
          cuando se necesita. `aria-live` para que un lector de pantalla lo
          anuncie sin robar el foco de las manos que están marcando items. */}
      {popAviso && (
        <div
          key={popAviso.id}
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-lg border-2 border-ops-accent bg-ops-panel px-5 py-4 shadow-2xl"
        >
          <BellRing className="w-6 h-6 text-ops-accent shrink-0" />
          <div>
            <p className="text-xs uppercase tracking-wider text-ops-ink-2">
              {popAviso.titulo || 'Comanda nueva'}
            </p>
            <p className="text-lg font-bold text-ops-ink">{popAviso.texto}</p>
          </div>
          <button
            type="button"
            onClick={descartarPop}
            aria-label="Cerrar aviso"
            className="ml-2 p-1 text-ops-ink-2 hover:text-ops-ink"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* HEADER
          ── EN EL TELÉFONO, UN RENGLÓN DE ÍCONOS (0.3.7) ──────────────────
          Hasta la 0.3.6 las acciones se acomodaban como cupieran: tres
          arriba, «Mi perfil» solo en otro renglón, y luego 24 px de relleno y
          24 de margen antes de las pestañas. Chris, 28-nov: queda fea la
          distribución. En el teléfono van sólo los íconos en una fila, y lo
          que pide al cocinero hacer algo —activar los avisos— sale de la fila
          a una franja propia, a todo el ancho, porque es lo único urgente. */}
      <div
        className={`border-b-2 border-ops-border relative z-10 ${acoplado ? 'pb-6 mb-6' : 'pb-3 mb-3'}`}
      >
        <OpsHeader
          className="mb-0"
          icono={ChefHat}
          // El gorro lleva a la salida (Chris, 12-ago). Es un extra de
          // escritorio: el bloque del título está oculto en teléfono, así que
          // el botón de abajo sigue siendo la salida de verdad.
          onIcono={salirDelKds}
          iconoTitulo={salidaEsPerfil ? 'Mi perfil' : 'Salir del monitor'}
          // Pantalla completa: la carta la dice el propio monitor.
          titulo={CARTA_KDS.nombre}
          subtitulo={`${CARTA_KDS.modulo} · ${comandasDeEstacion.length} pendiente${comandasDeEstacion.length !== 1 ? 's' : ''} en ${estacionActiva}`}
          scopeAtajos="kds"
          acciones={
            <>
              <BotonAyuda familia="ops" />
              {/* Pantalla completa: sin barra de arriba, el aviso de lo que
                  subió a la nube vive aquí (0.3.4). */}
              <AvisoSincronizado familia="ops" compacto={!acoplado} />
              {/* El navegador no deja sonar hasta que alguien toca la pantalla.
                  En vez de fallar callado —que es como no tener aviso— se pide
                  el toque a la vista. Desaparece en cuanto queda activado. */}
              {faltaActivar && acoplado && (
                <OpsButton
                  variante="primario"
                  icono={BellRing}
                  onClick={activarAvisos}
                >
                  Activar avisos
                </OpsButton>
              )}
              {/* Suena, pero el sistema no avisará si salen de la pantalla. Se
                  dice, porque el aviso al que se le confía «voy por un café»
                  es justo el que no está funcionando. */}
              {acoplado &&
                avisosParaMi &&
                !faltaActivar &&
                ['denied', 'unsupported'].includes(permisoAvisos) && (
                  <span className="self-center text-xs text-ops-ink-2 max-w-[15rem] leading-tight">
                    {textoSinAvisoDelSistema(permisoAvisos)}
                  </span>
                )}
              <OpsButton
                icono={isDarkMode ? Sun : Moon}
                onClick={toggleTheme}
                aria-label="Cambiar entre modo claro y oscuro"
                className="px-3"
              />
              {/* El texto sigue al destino. Para quien vive en el KDS —Chef,
                  Barista— este botón NO es «salir del programa»: es la puerta a
                  su perfil, que es de donde se cierra sesión. Llamarlo «Salir»
                  cuando lleva al perfil es mentir en pequeño, y este botón se
                  lee todos los días. */}
              {/* En el teléfono, sólo el ícono: el nombre queda en la
                  etiqueta accesible. */}
              <OpsButton
                icono={salidaEsPerfil ? UserCircle : ArrowLeft}
                onClick={salirDelKds}
                tecla="Esc"
                aria-label={salidaEsPerfil ? 'Mi perfil' : 'Salir'}
                className={acoplado ? '' : 'px-3'}
              >
                {acoplado ? (salidaEsPerfil ? 'Mi perfil' : 'Salir') : null}
              </OpsButton>
              {porPieza.length > 0 && (
                <OpsButton
                  icono={PackageMinus}
                  onClick={() => {
                    if (!detenerSiNoPuede(estacionActiva))
                      setVerTerminados(true);
                  }}
                  aria-label="Se terminó"
                  className={acoplado ? '' : 'px-3'}
                >
                  {acoplado ? 'Se terminó' : null}
                </OpsButton>
              )}
              {rondasVivas.length > 0 && (
                <OpsButton
                  variante="peligro"
                  icono={Trash2}
                  onClick={abrirPurga}
                >
                  Purgar
                </OpsButton>
              )}
            </>
          }
        />
      </div>

      {/* Lo que en la caja va en la fila de acciones, en el teléfono baja a
          su propio renglón: no cabe junto a los íconos y es lo que hay que
          leer o tocar. */}
      {!acoplado && faltaActivar && (
        <OpsButton
          variante="primario"
          icono={BellRing}
          onClick={activarAvisos}
          className="w-full mb-3 relative z-10"
        >
          Activar avisos
        </OpsButton>
      )}
      {!acoplado &&
        avisosParaMi &&
        !faltaActivar &&
        ['denied', 'unsupported'].includes(permisoAvisos) && (
          <p className="mb-3 relative z-10 text-xs text-ops-ink-2 leading-tight">
            {textoSinAvisoDelSistema(permisoAvisos)}
          </p>
        )}

      {/* PESTAÑAS POR ESTACIÓN
          En el teléfono se reparten el ancho: son dos o tres, y en la 0.3.6
          dejaban media fila vacía a la derecha. */}
      <OpsTabs
        className={`relative z-10 ${acoplado ? 'mb-8' : 'mb-4 [&>button]:flex-1 [&>button]:justify-center'}`}
        valor={estacionActiva}
        onChange={setEstacionActiva}
        opciones={estaciones.map((est) => ({
          id: est,
          label: est,
          icono: iconoEstacion(est),
          badge: conteoPorEstacion[est] || 0,
        }))}
      />

      {/* ── SE DICE QUE ESTÁS MIRANDO, NO SE DEJA ADIVINAR ────────────────
          Sin esto, la pantalla se ve igual que siempre y no responde, que es
          exactamente lo que no vale. Y lleva su salida al lado: «sólo lectura»
          sin escotilla deja el KDS bloqueado la noche que se atasca y el único
          en el local es el dueño. */}
      {!permisoAqui.puede && (
        <div className="relative z-10 mb-4 flex flex-wrap items-center justify-between gap-3 p-4 rounded-ui border-2 border-ops-warn bg-ops-warn/10">
          <div className="min-w-0">
            <p className="font-black text-sm text-ops-ink uppercase tracking-widest">
              {permisoAqui.motivo === 'otra_estacion'
                ? `Es de ${estacionActiva}: sólo mirar`
                : 'Estás mirando, no marcando'}
            </p>
            <p className="text-xs font-bold text-ops-muted mt-1">
              {permisoAqui.motivo === 'otra_estacion'
                ? 'Puedes verlo todo. Para marcar aquí hace falta el PIN de un encargado.'
                : 'Tu rol entra al KDS a supervisar. Con el PIN de un encargado se habilita el marcado.'}
            </p>
          </div>
          <OpsButton
            variante="cobro"
            onClick={() => {
              setPin('');
              setPinError('');
              setPinAbierto(true);
            }}
            className="shrink-0"
          >
            Desbloquear con PIN
          </OpsButton>
        </div>
      )}

      {/* GRID DE TICKETS DE LA ESTACIÓN ACTIVA */}
      <div className="relative z-10">
        {comandasDeEstacion.length === 0 ? (
          <OpsEmpty
            icono={EstacionIcon}
            titulo={`${estacionActiva} al día`}
            descripcion="Sin pendientes en esta estación."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 items-start">
            {comandasDeEstacion.map((orden, idx) => {
              const itemsEstacion = orden._itemsEstacion;
              // Número de tecla: solo hasta 9 (ver el comentario de atajosKds).
              const tecla = idx < 9 ? idx + 1 : null;
              return (
                <div
                  key={orden.id}
                  className="bg-ops-panel/95 backdrop-blur-md border-2 border-ops-border rounded-ui-lg overflow-hidden shadow-xl transition-all duration-media"
                >
                  <div className="p-5 flex justify-between items-start gap-3 border-b-2 border-ops-border bg-ops-panel-2">
                    <div className="min-w-0">
                      <h3 className="text-xl 2xl:text-2xl font-black text-ops-ink font-syne leading-tight flex items-center gap-2.5 break-words">
                        {tecla && (
                          <kbd
                            title={`Pulsa ${tecla} para marcar esta comanda lista`}
                            className="solo-raton text-sm font-black w-7 h-7 flex items-center justify-center rounded-ui bg-ops-accent/10 text-ops-accent border-2 border-ops-accent/30 shrink-0"
                          >
                            {tecla}
                          </kbd>
                        )}
                        {orden.mesa || 'Mostrador'}
                      </h3>
                      <p className="text-[10px] font-black text-ops-accent mt-2 uppercase tracking-widest">
                        {orden.mesero} •{' '}
                        {orden.folio || String(orden.id).slice(-5)}
                      </p>
                    </div>
                    <TicketTimer horaEntrada={orden.fecha_hora} />
                  </div>

                  <div className="p-3 space-y-2">
                    {itemsEstacion.map((item, idx) => {
                      const listo = itemEstaListo(item);
                      const itemId = item.id ?? item.nombre;
                      const nota = itemNota(item);
                      const canceladas = orden._conAviso
                        ? unidadesCanceladas(item)
                        : 0;
                      const fuera = Number(item.cantidad ?? 1) <= 0;
                      return (
                        <div
                          key={itemId || idx}
                          onClick={() => toggleItem(orden.id, itemId)}
                          /* Apagado, no invisible, y clicable: el toque abre la
                             escotilla en vez de no hacer nada. Un elemento con
                             su aspecto de siempre que no responde se lee como
                             una app rota. */
                          className={`flex gap-3 p-4 rounded-ui transition-all border-2 ${
                            permisoAqui.puede && !fuera
                              ? 'cursor-pointer'
                              : 'cursor-not-allowed opacity-60'
                          } ${
                            listo
                              ? 'bg-ops-panel-2 border-ops-border opacity-50 scale-[0.98]'
                              : 'bg-white dark:bg-ops-bg border-ops-border hover:border-ops-accent/30 dark:hover:border-ops-accent/50 shadow-sm'
                          }`}
                        >
                          <div className="mt-0.5">
                            {fuera ? (
                              <Ban className="w-6 h-6 text-ops-danger" />
                            ) : listo ? (
                              <CheckSquare className="w-6 h-6 text-ops-ok" />
                            ) : (
                              <Square className="w-6 h-6 text-ops-muted" />
                            )}
                          </div>
                          <div>
                            <p
                              className={`font-black text-lg leading-tight ${
                                fuera
                                  ? 'text-ops-danger line-through'
                                  : listo
                                    ? 'text-ops-ok line-through'
                                    : 'text-ops-ink'
                              }`}
                            >
                              <span
                                className={`mr-2 text-xl ${fuera ? '' : 'text-ops-accent'}`}
                              >
                                {fuera ? canceladas : item.cantidad}x
                              </span>
                              {item.nombre}
                            </p>
                            {canceladas > 0 && (
                              <p className="text-sm font-black text-ops-danger mt-1">
                                {fuera
                                  ? 'Cancelado: ya no lo prepares'
                                  : `Se ${canceladas === 1 ? 'canceló' : 'cancelaron'} ${canceladas}: ya no ${canceladas === 1 ? 'va' : 'van'}`}
                              </p>
                            )}
                            {Array.isArray(item.componentes) &&
                              item.componentes.filter(
                                (comp) => comp?.recetaId != null,
                              ).length > 0 && (
                                <p className="text-xs font-bold text-ops-muted mt-1">
                                  Incluye:{' '}
                                  {item.componentes
                                    .filter((comp) => comp?.recetaId != null)
                                    .map(
                                      (comp) =>
                                        `${Number(comp.cantidad) || 1}x ${comp.nombre || `#${comp.recetaId}`}`,
                                    )
                                    .join(' · ')}
                                </p>
                              )}
                            {/* Lo elegido en «¿cómo lo quiere?». Va MÁS
                                GRANDE que el desglose de un paquete y con
                                color: el término de la carne no es
                                información de contexto, es la instrucción.
                                Un cocinero mira esta tarjeta dos segundos
                                desde medio metro. */}
                            {Array.isArray(item.modificadores) &&
                              item.modificadores.length > 0 && (
                                <p className="text-sm font-black text-ops-accent mt-1.5 leading-tight">
                                  {item.modificadores
                                    .map((m) => m?.nombre)
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              )}
                            {nota && (
                              <p className="text-xs font-black text-ops-warn mt-2 bg-ops-warn/15 border border-ops-warn/30 px-3 py-1.5 rounded-ui inline-block">
                                📝 {nota}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="p-4 bg-ops-panel-2 border-t-2 border-ops-border space-y-2">
                    {orden._conAviso && (
                      <button
                        onClick={() => verCancelacion(orden)}
                        className="w-full py-4 rounded-ui font-black text-sm border-2 border-ops-danger text-ops-danger bg-ops-danger/10 active:scale-95 transition-all"
                      >
                        Visto, ya no se trabaja
                      </button>
                    )}
                    {orden._conTrabajo && (
                      <button
                        onClick={() => marcarEstacionLista(orden.id)}
                        className={`w-full py-4 rounded-ui font-black text-sm tracking-widest uppercase transition-all active:scale-95 shadow-md flex items-center justify-center gap-2 ${
                          permisoAqui.puede
                            ? 'bg-ops-ok dark:hover:bg-[#00c98c] text-ops-ok-fg shadow-ops-ok/30 dark:shadow-[0_0_20px_rgba(0,229,160,0.3)]'
                            : 'bg-ops-panel-2 text-ops-muted border-2 border-ops-border cursor-not-allowed'
                        }`}
                      >
                        <CheckCheck className="w-5 h-5" />{' '}
                        {permisoAqui.puede
                          ? `Marcar ${estacionActiva} lista`
                          : 'Desbloquear para marcar'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* LO TERMINADO Y SIN ENTREGAR (0.3.21). Al pie y a la vista: hasta la
          0.3.20 un «listo» de más no tenía vuelta, porque la comanda
          desaparecía de la pantalla. Se pega al pie porque la pantalla mide lo
          que el aparato y se desliza por dentro (`h-dvh`): con `min-h-screen`
          quedaba debajo de las tarjetas. */}
      {listasDeEstacion.length > 0 && (
        <section
          aria-label={`Listas en ${estacionActiva}`}
          className="sticky -bottom-4 sm:-bottom-6 md:-bottom-8 z-20 mt-6 -mx-4 sm:-mx-6 md:-mx-8 -mb-4 sm:-mb-6 md:-mb-8 px-4 sm:px-6 md:px-8 py-2 bg-ops-panel border-t-2 border-ops-ok"
        >
          <h2 className="text-sm font-black text-ops-ok mb-1">
            Listas ({listasDeEstacion.length})
          </h2>
          <ul className="flex gap-3 overflow-x-auto custom-scrollbar pb-1">
            {listasDeEstacion.map((c) => (
              <li
                key={c.id}
                className="shrink-0 max-w-[90vw] p-2 pl-3 rounded-ui border-2 border-ops-border bg-ops-panel-2 flex items-center gap-3"
              >
                <div className="min-w-0 max-w-56">
                  <p className="font-black text-ops-ink truncate">
                    {nombreDeMesa(c)}
                    {c.folio ? (
                      <span className="text-xs font-bold text-ops-muted">
                        {' '}
                        · {c.folio}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs font-bold text-ops-muted truncate">
                    {c._itemsEstacion
                      .map((it) => `${it.cantidad}x ${it.nombre}`)
                      .join(', ')}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {c.mesa_id == null ? (
                    <OpsButton
                      variante="cobro"
                      onClick={() => entregarMostrador(c.id)}
                    >
                      Entregar
                    </OpsButton>
                  ) : (
                    <p className="w-20 text-xs font-bold text-ops-ink leading-tight">
                      La entrega el mesero
                    </p>
                  )}
                  <OpsButton onClick={() => regresarAPendiente(c.id)}>
                    Regresar
                  </OpsButton>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <SeTermino
        abierto={verTerminados}
        onCerrar={() => setVerTerminados(false)}
        estacion={estacionActiva}
        insumos={porPieza}
        usuario={empleadoActivo?.nombre || user?.nombre || 'Sistema'}
      />

      {pregunta && (
        <OpsModal
          titulo="¿Ya está lista?"
          icono={Clock}
          ancho="max-w-sm"
          onClose={() => responderPregunta(false)}
          pie={
            <>
              {/* El foco arranca aquí: un Enter de más no confirma nada. */}
              <OpsButton
                autoFocus
                className="flex-1"
                onClick={() => responderPregunta(false)}
              >
                Todavía no
              </OpsButton>
              <OpsButton
                variante="cobro"
                className="flex-1"
                onClick={() => responderPregunta(true)}
              >
                Sí, ya está
              </OpsButton>
            </>
          }
        >
          <p className="text-base font-bold text-ops-ink">
            La comanda de {nombreDeMesa(pregunta.comanda)} llegó hace{' '}
            {pregunta.minutos === 0
              ? 'menos de 1 min'
              : `${pregunta.minutos} min`}
            .
          </p>
        </OpsModal>
      )}

      {/* MODAL DE PURGA (0.3.7): qué, por qué y con el PIN de quién. */}
      {showConfirmModal && (
        <OpsModal
          titulo="Purgar producción"
          icono={AlertTriangle}
          ancho="max-w-lg"
          onClose={() => setShowConfirmModal(false)}
          pie={
            <>
              <OpsButton
                className="flex-1"
                onClick={() => setShowConfirmModal(false)}
              >
                Volver
              </OpsButton>
              <OpsButton
                variante="peligro"
                className="flex-1"
                onClick={ejecutarPurga}
                disabled={
                  purga.ids.length === 0 ||
                  !purga.motivo.trim() ||
                  !purga.destino ||
                  purga.pin.length < 4
                }
              >
                Purgar ({purga.ids.length})
              </OpsButton>
            </>
          }
        >
          <p className="text-ops-muted font-bold text-sm mb-3">
            Lo que se purga sale de la cuenta de su mesa. Lo que ya se entregó
            se queda y se cobra.
          </p>
          <div className="flex justify-between items-end mb-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-ops-muted">
              Rondas en producción
            </span>
            <button
              type="button"
              onClick={alternarTodasPurga}
              className="text-[10px] font-black uppercase text-ops-accent hover:underline"
            >
              {purga.ids.length === rondasVivas.length
                ? 'Quitar todas'
                : 'Todas'}
            </button>
          </div>
          <div className="space-y-2 max-h-[35dvh] overflow-y-auto custom-scrollbar mb-4">
            {rondasVivas.map((c) => {
              const elegida = purga.ids.includes(String(c.id));
              return (
                <label
                  key={c.id}
                  data-testid="ronda-purga"
                  className={`flex items-start gap-3 p-3 rounded-ui border-2 cursor-pointer transition-colors ${
                    elegida
                      ? 'border-ops-danger bg-ops-danger/10'
                      : 'border-ops-border'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={elegida}
                    onChange={() => alternarRondaPurga(String(c.id))}
                    className="mt-1 accent-ops-danger"
                  />
                  <span className="min-w-0 text-sm">
                    <span className="font-black text-ops-ink">
                      {nombreDeMesa(c)}
                      {c.folio ? ` · ${c.folio}` : ''}
                    </span>
                    <span className="block text-xs font-bold text-ops-muted break-words">
                      {itemsVivos(c)
                        .map((it) => `${it.cantidad}x ${it.nombre}`)
                        .join(', ')}
                    </span>
                    {!c.mesa_id && (
                      <span className="block text-[11px] font-bold text-ops-warn">
                        Mostrador: ya se cobró; si hay que devolver, va por
                        caja.
                      </span>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-ops-muted mb-1.5">
            Motivo *
            <textarea
              value={purga.motivo}
              onChange={(e) =>
                setPurga((p) => ({ ...p, motivo: e.target.value }))
              }
              rows={2}
              placeholder="Ej. La mesa se fue, se atascó la impresora…"
              className="mt-1.5 w-full px-3 py-2 rounded-ui border-2 border-ops-field bg-ops-bg text-ops-ink text-sm font-bold normal-case tracking-normal resize-none outline-none focus:border-ops-danger"
            />
          </label>
          <p className="text-sm font-bold text-ops-muted mt-3 mb-1.5">
            ¿A dónde va?
          </p>
          <BotonesDestino
            valor={purga.destino}
            onChange={(destino) => setPurga((p) => ({ ...p, destino }))}
          />
          <label className="block text-[10px] font-black uppercase tracking-widest text-ops-muted mt-3">
            PIN del encargado de área
            <input
              type="password"
              inputMode="numeric"
              value={purga.pin}
              onChange={(e) =>
                setPurga((p) => ({
                  ...p,
                  pin: e.target.value.replace(/\D/g, ''),
                }))
              }
              onKeyDown={(e) => e.key === 'Enter' && ejecutarPurga()}
              maxLength={6}
              placeholder="••••"
              className="mt-1.5 w-full text-center text-2xl tracking-[0.5em] font-black p-3 rounded-ui border-2 border-ops-border bg-ops-bg text-ops-ink"
            />
          </label>
          {errorPurga && (
            <p
              role="alert"
              className="text-xs font-black text-ops-danger mt-2 text-center"
            >
              {errorPurga}
            </p>
          )}
        </OpsModal>
      )}

      {pinAbierto && (
        <OpsModal
          titulo="Habilitar el marcado"
          icono={ShieldAlert}
          ancho="max-w-sm"
          onClose={() => setPinAbierto(false)}
          pie={
            <>
              <OpsButton
                className="flex-1"
                onClick={() => setPinAbierto(false)}
              >
                Cancelar
              </OpsButton>
              <OpsButton
                variante="cobro"
                className="flex-1"
                onClick={confirmarPin}
              >
                Habilitar
              </OpsButton>
            </>
          }
        >
          <p className="text-ops-muted font-bold text-sm mb-3">
            El PIN de un encargado habilita el marcado en esta pantalla hasta
            que se cierre. Queda registrado quién lo hizo.
          </p>
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => e.key === 'Enter' && confirmarPin()}
            maxLength={6}
            placeholder="••••"
            className="w-full text-center text-2xl tracking-[0.5em] font-black p-3 rounded-ui border-2 border-ops-border bg-ops-bg text-ops-ink"
          />
          {pinError && (
            <p className="text-xs font-black text-ops-danger mt-2 text-center">
              {pinError}
            </p>
          )}
        </OpsModal>
      )}
    </div>
  );
}
