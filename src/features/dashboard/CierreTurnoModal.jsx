import { useEffect, useMemo, useState } from 'react';
import { useAppStore, parseUTC } from '../../store/useAppStore';
import { useCierreConEscape } from '../../hooks/useCierreConEscape';
import {
  calcularTotalesTurno,
  denominacionesDe,
  arqueoDelTurno,
  propinasPagadasDelTurno,
} from '../../lib/Arqueo';
import { repartosDelTurno } from '../../api/repartosDelTurno';
import { ventasDelTurno } from '../../api/ventasDelTurno';
import {
  ponerVentas as mezclarVentas,
  repetidosPendientes,
} from '../../lib/Cuenta';
import AvisoRepetidos from './AvisoRepetidos';
import DesgloseEfectivo from './DesgloseEfectivo';
import { mesasAbiertas as mesasQueBloquean } from '../../lib/Franjas';
import { abrirCajonConRegistro, MOTIVOS } from '../../lib/Cajon';
import { abrirCajon } from '../../lib/Hub';
import { useSessionStore } from '../../store/useSessionStore';
import { useCierreStore } from '../../store/useCierreStore';
import { useAuthStore } from '../../features/auth/useAuthStore';
import {
  X,
  AlertTriangle,
  CreditCard,
  Landmark,
  Coins,
  Receipt,
  CheckCircle2,
} from 'lucide-react';
import { formatoDinero } from '../../lib/Dinero';
import { autorizar } from '../../api/autorizar';
import { horaBase } from '../../lib/Reloj';

// El separador de miles no es adorno: con cuatro cifras, «$3302.50» se lee mal
// justo donde hay que compararlo con lo que se acaba de contar.
// `usuario`: quien se identificó con su PIN para llegar aquí, si la caja estaba
// en la pantalla del reloj (0.3.19). Sin él, quien está operando.
export default function CierreTurnoModal({ onClose, usuario = null }) {
  // Escape cierra este cuadro. Se pinta con un `div` suelto, así que no hereda
  // el cierre de los componentes base.
  useCierreConEscape(onClose);

  const {
    mesas,
    ventas,
    turnos,
    configuracion,
    cerrarTurno,
    ponerVentas,
    showToast,
    registrarAuditoria,
  } = useAppStore();
  const { empleadoActivo } = useSessionStore();
  const { user } = useAuthStore();

  const responsable =
    usuario || empleadoActivo?.nombre || user?.nombre || 'Sin identificar';

  // Abrirlo y cada toque dentro cuentan como movimiento: mientras alguien hace
  // el corte, el turno no se cierra solo. Uno olvidado abierto no lo detiene.
  const tocarCorte = useCierreStore((s) => s.tocarCorte);
  useEffect(() => tocarCorte(), [tocarCorte]);

  const [isSubmitting, setIsSubmitting] = useState(false);

  // ── EL CONTEO, NO LA CIFRA ──────────────────────────────────────────────
  // Antes esto era un `efectivoContado` que alguien tecleaba. Ver
  // `DesgloseEfectivo` y `docs/DISENO_ARQUEO_Y_CAJON.md` §4.
  const [desglose, setDesglose] = useState({});
  const [conto, setConto] = useState(false);

  // ── LA FIRMA VA AL FINAL, SOBRE LA CIFRA YA CONTADA ─────────────────────
  // Podría pedirse al empezar el cierre, y sería más cómodo. Pero entonces lo
  // que se autoriza es UNA CAJA ABIERTA: si el gerente se va mientras el cajero
  // cuenta, esa firma no dice nada del número. Cuando la caja no cuadre, el
  // documento que hace falta es una firma sobre UNA CANTIDAD.
  const [pin, setPin] = useState('');

  // ✅ FIX: turnoActivo viene de useAppStore (fuente única de verdad)
  const turnoActivo =
    (turnos || []).find((t) => t.estado === 'abierto') || null;

  // ── CON MESAS ABIERTAS NO HAY CORTE (10-oct) ────────────────────────────
  // Antes sólo avisaba. Ahora el primer corte del día puede ser el cambio de
  // turno (lib/Franjas.js, `franja_por_corte`): una mesa abierta quedaría con
  // lo pedido en la mañana y lo que pida después en la tarde, y su dinero en
  // el cajón equivocado. AZUL pidió que el sistema quede limpio.
  const mesasAbiertas = mesasQueBloquean(mesas);

  // D5: el desglose efectivo/tarjeta sale de cada venta (no del string metodo_pago).
  const metricas = useMemo(
    () => calcularTotalesTurno(ventas, turnoActivo, parseUTC),
    [ventas, turnoActivo],
  );

  // ── LAS VENTAS DE TODOS LOS APARATOS (H64) ──────────────────────────────
  // El corte sumaba lo que esta caja tenía en memoria, y lo cobrado en un
  // teléfono podía no estar. Se le pregunta a la base al abrir y otra vez al
  // firmar. `null` es "todavía no contesta".
  const [alDia, setAlDia] = useState(null);
  const turnoId = turnoActivo?.id;
  useEffect(() => {
    let vivo = true;
    ventasDelTurno(turnoId).then((r) => {
      if (!vivo) return;
      ponerVentas?.(r.filas);
      setAlDia(r.alDia);
    });
    return () => {
      vivo = false;
    };
  }, [turnoId, ponerVentas]);

  const sinRevisar = (lista) =>
    repetidosPendientes(lista).filter(
      (r) => String(r.venta.turno_id) === String(turnoId),
    ).length;
  const repetidos = sinRevisar(ventas);

  // Las propinas que la caja pagó en este turno salen del cajón (D8, 06-dic):
  // el esperado baja en lo pagado. Se buscan al abrir el cuadro.
  const [repartos, setRepartos] = useState([]);
  useEffect(() => {
    let vivo = true;
    repartosDelTurno(turnoActivo?.id).then((r) => {
      if (vivo) setRepartos(r);
    });
    return () => {
      vivo = false;
    };
  }, [turnoActivo?.id]);
  const propinasPagadas = propinasPagadasDelTurno(repartos, turnoActivo?.id);

  const esperadoCon = (m, pagadas) =>
    Math.round(
      ((turnoActivo?.fondo_inicial || 0) + (m?.efectivo || 0) - pagadas) * 100,
    ) / 100;
  const esperadoEnCaja = esperadoCon(metricas, propinasPagadas);

  // La diferencia sale del DESGLOSE, nunca de un número tecleado. Y mientras no
  // se haya contado es `null`, no cero: un cero diría que la caja cuadra, que
  // es justo lo que no se sabe.
  const arqueo = arqueoDelTurno({
    esperado: esperadoEnCaja,
    desglose: conto ? desglose : null,
  });
  const contado = arqueo.contado;
  const diferencia = arqueo.diferencia ?? 0;
  const denominaciones = denominacionesDe(configuracion);

  const handleConfirmarCierre = async () => {
    if (!turnoActivo || !conto || mesasAbiertas.length > 0) return;

    const firmante = await autorizar({ pin, flag: 'autoriza_arqueo' });
    if (!firmante) {
      setPin('');
      return showToast('Ese PIN no puede firmar el cierre.', 'error');
    }

    setIsSubmitting(true);

    // ── LA FIRMA ES SOBRE LO QUE HAY AHORA ──────────────────────────────
    // Contar la caja toma minutos y en ese rato se puede cobrar desde un
    // teléfono. Si algo del corte cambió, se enseña y se vuelve a firmar.
    const frescas = await ventasDelTurno(turnoId);
    const { ventas: todas } = mezclarVentas(
      useAppStore.getState(),
      frescas.filas,
    );
    const nuevas = calcularTotalesTurno(todas, turnoActivo, parseUTC);
    const cambio = [
      'efectivo',
      'tarjeta',
      'transferencia',
      'propinas',
      'totalVentas',
      'ticketsCount',
    ].some((k) => nuevas[k] !== metricas[k]);
    const seFueLaRed = alDia !== false && !frescas.alDia;
    if (cambio || seFueLaRed || sinRevisar(todas) > 0) {
      ponerVentas?.(frescas.filas);
      setAlDia(frescas.alDia);
      setPin('');
      setIsSubmitting(false);
      return showToast(
        sinRevisar(todas) > 0
          ? 'Hay un cobro repetido sin revisar. Resuélvelo para cerrar.'
          : cambio
            ? `Entraron ventas mientras contabas. Ahora el sistema espera ${formatoDinero(esperadoCon(nuevas, propinasPagadas))}. Revisa y firma otra vez.`
            : 'Se fue la conexión: pueden faltar ventas de otros aparatos. Si aun así quieres cerrar, firma otra vez.',
        'error',
      );
    }

    // ── EL CAJÓN NO PUEDE BLOQUEAR EL CIERRE ────────────────────────────
    // `abrirCajon` no reintenta y puede fallar: hub apagado, impresora sin
    // corriente. Si el cierre dependiera de él, un hub caído dejaría al local
    // sin poder cerrar la caja, y la solución de todos sería volver a dejar la
    // llave a mano — deshaciendo el diseño entero. Se registra que falló y se
    // sigue. Por eso NO se mira el resultado.
    await abrirCajonConRegistro({
      motivo: MOTIVOS.CIERRE_TURNO,
      usuario: firmante.nombre,
      abrir: abrirCajon,
      registrar: registrarAuditoria,
    });

    // ✅ Mandamos TODOS los datos financieros a tu store.
    // Responsable en cascada: PIN → logueado → 'Sin identificar' (nunca genérico).
    await cerrarTurno({
      usuario: responsable,
      ventasTotales: metricas?.totalVentas || 0,
      efectivo_esperado: esperadoEnCaja,
      efectivo_declarado: contado,
      diferencia: arqueo.diferencia,
      // El conteo del que sale ese declarado, y quién lo atestiguó.
      efectivo_desglose: desglose,
      arqueo_autorizado_por: firmante.nombre,
      // Sprint 4: desglose completo para que el corte quede en la BD.
      tarjeta_total: metricas?.tarjeta || 0,
      transferencia_total: metricas?.transferencia || 0,
      propinas_total: metricas?.propinas || 0,
      propinas_pagadas: propinasPagadas,
    });

    registrarAuditoria?.({
      fecha: horaBase().toISOString(),
      usuario: responsable,
      accion: 'ARQUEO_DECLARADO',
      modulo: 'CAJA',
      nivel: arqueo.diferencia === 0 ? 'info' : 'warning',
      detalles:
        `Turno ${turnoActivo.id}: esperado $${esperadoEnCaja.toFixed(2)}, ` +
        `contado $${contado.toFixed(2)} (${arqueo.piezas} piezas), ` +
        `diferencia $${(arqueo.diferencia ?? 0).toFixed(2)}. ` +
        `Firma: ${firmante.nombre}.`,
    });

    showToast(`Turno cerrado. Firmó ${firmante.nombre}.`, 'success');
    setIsSubmitting(false);
    onClose();
  };

  if (!turnoActivo) return null;

  return (
    <div
      onPointerDown={tocarCorte}
      onKeyDown={tocarCorte}
      className="fixed inset-0 z-[200] bg-adm-ink/60 dark:bg-adm-bg/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
    >
      <div className="bg-white dark:bg-adm-panel rounded-ui-lg border border-adm-border shadow-2xl w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden animate-in zoom-in-95 transition-colors">
        <div className="px-8 py-6 border-b border-adm-border flex justify-between items-center bg-adm-bg">
          <div>
            <h2 className="text-2xl font-black font-syne text-adm-ink">
              Corte de Caja
            </h2>
            <p className="text-sm font-bold text-adm-muted uppercase tracking-widest mt-1">
              {configuracion?.nombre_empresa || 'Restaurante'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-adm-muted hover:bg-adm-chip dark:hover:bg-adm-border rounded-ui transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {mesasAbiertas.length > 0 && (
          <div className="px-8 py-4 bg-adm-warn/10 border-b border-adm-warn/20 flex items-start gap-4">
            <AlertTriangle className="w-6 h-6 text-adm-warn shrink-0 mt-0.5" />
            <div>
              <h3 className="font-black text-adm-warn">
                No se puede hacer el corte: hay {mesasAbiertas.length}{' '}
                {mesasAbiertas.length === 1 ? 'mesa abierta' : 'mesas abiertas'}
              </h3>
              <p className="text-sm font-medium text-adm-warn">
                {mesasAbiertas
                  .map((m) => m.nombre || `Mesa ${m.id}`)
                  .join(', ')}
                . Cóbralas para que su dinero entre en este turno. Si alguna
                quedó en $0, libérala en Mesas.
              </p>
            </div>
          </div>
        )}

        <AvisoRepetidos turnoId={turnoActivo.id} />

        {alDia === false && (
          <p
            role="status"
            className="px-8 py-3 bg-adm-warn/10 border-b border-adm-warn/20 text-sm font-bold text-adm-warn"
          >
            Sin conexión: pueden faltar ventas de otros aparatos.
          </p>
        )}

        {/* ── EL CUADRO TIENE QUE CABER EN LA PANTALLA ──────────────────
            Contar por denominaciones son doce renglones donde antes habia una
            casilla. Con `overflow-hidden` y sin altura maxima, el panel crecia
            por debajo del borde de la pantalla y lo que quedaba fuera se
            RECORTABA: el PIN y el boton de confirmar dejaban de existir, no de
            verse. El cuerpo es lo que rueda; la cabecera, la firma y los
            botones se quedan donde se pueden alcanzar. */}
        <div className="flex-1 min-h-0 overflow-y-auto p-8 space-y-8 bg-white dark:bg-adm-panel">
          {/* ── POR QUE UNA COLUMNA Y NO DOS ─────────────────────────────
              Con el desglose, la columna del arqueo mide catorce renglones y
              la de medios digitales tres: en dos columnas quedaba media
              pantalla en blanco a la derecha, y el hueco crecia justo cuando
              mas hay que leer. Ahora cada bloque usa el ancho entero y es el
              propio desglose el que se reparte en dos. */}

          {/* ── ARQUEO ── Va primero porque es lo que hay que HACER; los
              medios digitales se leen, no se tocan. */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-adm-muted">
              Arqueo de Efectivo
            </h3>
            <div className="bg-adm-bg rounded-ui p-5 border border-adm-border space-y-5">
              <div
                className={`grid grid-cols-1 gap-3 ${
                  propinasPagadas > 0 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
                }`}
              >
                {[
                  {
                    label: 'Fondo inicial',
                    val: formatoDinero(turnoActivo.fondo_inicial || 0),
                    color: 'text-adm-ink',
                  },
                  {
                    label: 'Ingresos del turno',
                    val: `+ ${formatoDinero(metricas?.efectivo || 0)}`,
                    color: 'text-adm-ok',
                  },
                  ...(propinasPagadas > 0
                    ? [
                        {
                          label: 'Propinas pagadas',
                          val: `− ${formatoDinero(propinasPagadas)}`,
                          color: 'text-adm-danger',
                        },
                      ]
                    : []),
                  {
                    label: 'Sistema espera',
                    val: formatoDinero(esperadoEnCaja),
                    color: 'text-adm-ink',
                    fuerte: true,
                  },
                ].map(({ label, val, color, fuerte }) => (
                  <div
                    key={label}
                    className={`rounded-ui px-4 py-3 border ${
                      fuerte
                        ? 'bg-white dark:bg-adm-panel border-adm-border'
                        : 'border-transparent'
                    }`}
                  >
                    <p className="text-[10px] font-black text-adm-muted uppercase tracking-widest">
                      {label}
                    </p>
                    <p
                      className={`${fuerte ? 'text-xl font-black font-syne' : 'text-base font-bold'} ${color} tabular-nums`}
                    >
                      {val}
                    </p>
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-adm-border">
                <label className="text-[10px] font-black text-adm-info uppercase tracking-widest mb-3 block">
                  Cuenta el efectivo del cajón
                </label>
                <DesgloseEfectivo
                  denominaciones={denominaciones}
                  valor={desglose}
                  onChange={(d) => {
                    setDesglose(d);
                    setConto(true);
                  }}
                />
                {conto && (
                  <div
                    className={`mt-4 p-3 rounded-ui flex items-center justify-between border ${
                      diferencia === 0
                        ? 'bg-adm-ok/10 border-adm-ok/30 text-adm-ok'
                        : diferencia > 0
                          ? 'bg-adm-warn/10 border-adm-warn/30 text-adm-warn'
                          : 'bg-adm-danger/10 border-adm-danger/30 text-adm-danger'
                    }`}
                  >
                    <span className="text-xs font-black uppercase tracking-widest">
                      {diferencia === 0
                        ? 'Cuadre Perfecto'
                        : diferencia > 0
                          ? 'Sobrante'
                          : 'Faltante'}
                    </span>
                    <span className="font-black text-lg tabular-nums">
                      {formatoDinero(Math.abs(diferencia))}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ── MEDIOS DIGITALES ── */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-adm-muted">
              Medios Digitales
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  icon: CreditCard,
                  label: 'Tarjeta',
                  val: metricas?.tarjeta || 0,
                  tono: 'border-adm-border bg-adm-bg text-adm-ink',
                  iconoTono: 'text-adm-muted',
                },
                {
                  icon: Landmark,
                  label: 'Transferencia',
                  val: metricas?.transferencia || 0,
                  tono: 'border-adm-border bg-adm-bg text-adm-ink',
                  iconoTono: 'text-adm-muted',
                },
                {
                  icon: Coins,
                  label: 'Propinas',
                  val: metricas?.propinas || 0,
                  tono: 'border-adm-danger/20 bg-adm-danger/10 text-adm-danger',
                  iconoTono: 'text-adm-danger',
                },
              ].map(({ icon: Icon, label, val, tono, iconoTono }) => (
                <div key={label} className={`rounded-ui p-4 border ${tono}`}>
                  <span className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5">
                    <Icon className={`w-3.5 h-3.5 ${iconoTono}`} /> {label}
                  </span>
                  <p className="font-mono font-black text-lg mt-1 tabular-nums">
                    {formatoDinero(val)}
                  </p>
                </div>
              ))}
            </div>
            <div className="pt-4 flex items-center justify-between border-t border-adm-border">
              <div className="flex items-center gap-2 text-adm-muted">
                <Receipt className="w-5 h-5" />
                <span className="text-sm font-bold">
                  {metricas?.ticketsCount || 0} Tickets
                </span>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-black uppercase tracking-widest text-adm-muted">
                  Venta Total Neta
                </p>
                <p className="text-xl font-black text-adm-ink tabular-nums">
                  {formatoDinero(metricas?.totalVentas || 0)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* ── LA FIRMA, SOBRE LA CIFRA YA CONTADA ──────────────────────────
            Aparece cuando hay conteo, y no antes: lo que se firma es una
            CANTIDAD. Firmar al empezar autorizaría una caja abierta, y si el
            gerente se va mientras el cajero cuenta, esa firma no dice nada del
            número. */}
        {conto && (
          <div className="px-8 py-5 border-t border-adm-border bg-adm-info/5">
            <label className="text-[10px] font-black text-adm-info uppercase tracking-widest mb-2 block">
              PIN de quien autoriza el arqueo
            </label>
            <p className="text-xs font-bold text-adm-muted mb-3">
              Firma los <strong>{formatoDinero(contado)}</strong> contados y la
              diferencia de{' '}
              <strong>{formatoDinero(arqueo.diferencia ?? 0)}</strong>. Queda
              guardado quién firmó.
            </p>
            <input
              type="password"
              inputMode="numeric"
              aria-label="PIN de quien autoriza el arqueo"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="w-full px-4 py-3 bg-white dark:bg-adm-panel border-2 border-adm-info/30 focus:border-adm-info rounded-ui text-xl font-black text-adm-ink outline-none transition-colors"
            />
          </div>
        )}

        <div className="px-8 py-6 border-t border-adm-border bg-adm-bg flex gap-4">
          <button
            onClick={onClose}
            className="flex-1 py-4 rounded-ui font-bold text-adm-muted dark:text-adm-ink hover:bg-adm-chip dark:hover:bg-adm-border transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={handleConfirmarCierre}
            disabled={
              isSubmitting ||
              !conto ||
              pin === '' ||
              mesasAbiertas.length > 0 ||
              repetidos > 0 ||
              alDia === null
            }
            className="flex-1 py-4 rounded-ui font-black text-adm-danger-fg bg-adm-danger shadow-lg shadow-adm-danger/30 transition-transform active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <CheckCircle2 className="w-5 h-5" />
            {isSubmitting ? 'Procesando...' : 'Confirmar Cierre'}
          </button>
        </div>
      </div>
    </div>
  );
}
