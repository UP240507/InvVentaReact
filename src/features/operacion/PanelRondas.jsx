import { useState, useMemo, useEffect } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useCierreConEscape } from '../../hooks/useCierreConEscape';
import { useSyncStore } from '../../store/useSyncStore';
import { useAuthStore } from '../auth/useAuthStore';
import { autorizar } from '../../api/autorizar';
import {
  Clock,
  CheckCircle2,
  ChefHat,
  Coffee,
  UtensilsCrossed,
  Hand,
  Ban,
  X,
  AlertTriangle,
} from 'lucide-react';
import { horaBase, horaBaseMs } from '../../lib/Reloj';

// ── Helpers de estado (compat con el modelo de item del KDS) ────────────────
const itemEstaListo = (it) => it?.estado === 'listo' || it?.completado === true;
const itemDestino = (it) => it?.destino || 'Cocina';

// Estado derivado de una comanda a partir de sus items + su estado guardado.
//  - 'entregada' / 'cancelada' vienen del campo estado (acciones del mesero).
//  - 'lista'      → todos los items listos en KDS (cocina + barra), aún sin entregar.
//  - 'preparando' → al menos un item pendiente.
const estadoComanda = (c) => {
  if (c.estado === 'entregada') return 'entregada';
  if (c.estado === 'cancelada') return 'cancelada';
  const items = c.items || [];
  if (items.length > 0 && items.every(itemEstaListo)) return 'lista';
  return 'preparando';
};

const iconoEstacion = (nombre) => {
  const n = (nombre || '').toLowerCase();
  if (n.includes('barra') || n.includes('bar')) return Coffee;
  return UtensilsCrossed;
};

// Cronómetro por ronda (minutos desde que entró a producción).
const RondaTimer = ({ desde }) => {
  const [min, setMin] = useState(0);
  useEffect(() => {
    const calc = () =>
      setMin(
        Math.floor(
          (horaBaseMs() - new Date(desde || horaBaseMs()).getTime()) / 60000,
        ),
      );
    calc();
    const i = setInterval(calc, 10000);
    return () => clearInterval(i);
  }, [desde]);
  let cls = 'text-ops-ok';
  if (min >= 15) cls = 'text-ops-danger';
  else if (min >= 10) cls = 'text-ops-warn';
  return (
    <span
      className={`flex items-center gap-1 text-[10px] font-black uppercase tracking-widest ${cls}`}
    >
      <Clock className="w-3 h-3" /> {min} min
    </span>
  );
};

/**
 * Panel de rondas de servicio de una mesa.
 * Lee comandas_activas (camino A) y las filtra por mesa_id.
 * Permite: entregar (solo si lista) y cancelar (motivo obligatorio).
 *
 * `onRondaEntregada` (0.3.7): el POS marca lo entregado en las líneas de la
 * cuenta. La ronda sólo sabe de sí misma; la línea es del POS.
 *
 * `onRondaCancelada` (0.3.7): el POS saca de la cuenta lo que la ronda nunca
 * entregó y devuelve qué salió, para el rastro. Hasta la 0.3.6 cancelar sólo
 * cambiaba la ronda y la mesa la cobraba igual (H2). Chris, 30-nov: todo lo
 * que cancela algo de la cuenta lo saca, con su motivo; y como mueve dinero,
 * lo autoriza el PIN de `autoriza_descuentos`, el mismo candado que la
 * cortesía (decidido el 23-oct, `CENSO_21-OCT` §3.1).
 */
export default function PanelRondas({
  mesaId,
  onRondaEntregada,
  onRondaCancelada,
}) {
  const { comandas_activas, showToast } = useAppStore();
  const { enqueueAction } = useSyncStore();
  const { user } = useAuthStore();

  const [modalCancelar, setModalCancelar] = useState({
    show: false,
    comanda: null,
  });
  const [motivo, setMotivo] = useState('');
  const [pinCancelar, setPinCancelar] = useState('');
  const [errorCancelar, setErrorCancelar] = useState('');

  // Escape cierra el cuadro de encima. Se pinta con un `div` suelto, así que
  // no hereda el cierre de los componentes base.
  useCierreConEscape(
    () => setModalCancelar({ show: false, comanda: null }),
    modalCancelar.show,
  );

  // Rondas activas de ESTA mesa (excluye completadas/canceladas; defensivo
  // ante el realtime que no expulsa terminadas de comandas_activas).
  const rondas = useMemo(() => {
    return (comandas_activas || [])
      .filter((c) => String(c.mesa_id) === String(mesaId))
      .filter((c) => !['completada', 'cancelada'].includes(c.estado))
      .sort(
        (a, b) => new Date(a.fecha_hora || 0) - new Date(b.fecha_hora || 0),
      );
  }, [comandas_activas, mesaId]);

  const entregarRonda = (comanda) => {
    const est = estadoComanda(comanda);
    if (est !== 'lista') {
      showToast('Aún hay platillos en preparación en esta ronda', 'error');
      return;
    }
    const actualizada = {
      ...comanda,
      estado: 'entregada',
      entregada_en: horaBase().toISOString(),
    };
    enqueueAction('comandas', 'upsert', actualizada);
    useAppStore.setState((prev) => ({
      comandas_activas: prev.comandas_activas.map((c) =>
        String(c.id) === String(comanda.id) ? actualizada : c,
      ),
    }));
    onRondaEntregada?.(actualizada);
    showToast('Ronda entregada', 'success');
  };

  const abrirCancelar = (comanda) => {
    setModalCancelar({ show: true, comanda });
    setMotivo('');
    setPinCancelar('');
    setErrorCancelar('');
  };

  const confirmarCancelar = async () => {
    if (!motivo.trim()) {
      showToast('El motivo de cancelación es obligatorio', 'error');
      return;
    }
    const quien = await autorizar({
      pin: pinCancelar,
      flag: 'autoriza_descuentos',
    });
    if (!quien) {
      setPinCancelar('');
      setErrorCancelar('PIN inválido o sin permiso para cancelar.');
      return;
    }
    const comanda = modalCancelar.comanda;
    const actualizada = {
      ...comanda,
      estado: 'cancelada',
      motivo_cancelacion: `${motivo.trim()} (autorizó ${quien.nombre})`,
    };
    enqueueAction('comandas', 'upsert', actualizada);
    useAppStore.setState((prev) => ({
      comandas_activas: prev.comandas_activas.map((c) =>
        String(c.id) === String(comanda.id) ? actualizada : c,
      ),
    }));
    const quitadas = onRondaCancelada?.(actualizada) || [];
    // Auditoría: la cancelación mueve dinero, así que dice quién la pidió,
    // quién la autorizó y qué salió de la cuenta.
    useAppStore.getState().registrarAuditoria?.({
      usuario: user?.nombre || 'Sistema',
      accion: 'CANCELACION_COMANDA',
      modulo: 'POS',
      nivel: 'warning',
      detalles:
        `Ronda ${comanda.folio || comanda.id} cancelada; autorizó ${quien.nombre}. ` +
        `Motivo: ${motivo.trim()}.` +
        (quitadas.length
          ? ` Salió de la cuenta: ${quitadas.map((q) => `${q.unidades}x ${q.nombre}`).join(', ')}.`
          : ''),
    });
    showToast('Ronda cancelada', 'success');
    setModalCancelar({ show: false, comanda: null });
    setMotivo('');
  };

  if (rondas.length === 0) {
    return (
      <div className="px-5 py-4 text-center">
        <p className="text-[10px] font-black uppercase tracking-widest text-ops-muted">
          Sin rondas en producción
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 px-5 py-4">
      <p className="text-[10px] font-black uppercase tracking-widest text-ops-muted flex items-center gap-2">
        <ChefHat className="w-3.5 h-3.5" /> Rondas en producción (
        {rondas.length})
      </p>

      {rondas.map((comanda) => {
        const est = estadoComanda(comanda);
        const items = comanda.items || [];
        const esLista = est === 'lista';
        const esEntregada = est === 'entregada';

        const badge = esEntregada
          ? 'bg-ops-panel-2 text-ops-muted dark:bg-ops-bg border-ops-border'
          : esLista
            ? 'bg-ops-ok/10 text-ops-ok border-ops-ok/30'
            : 'bg-ops-warn/10 text-ops-warn border-ops-warn/30';

        const etiqueta = esEntregada
          ? 'Entregada'
          : esLista
            ? 'Lista para entregar'
            : 'En preparación';

        return (
          <div
            key={comanda.id}
            className={`border-2 rounded-ui overflow-hidden ${esEntregada ? 'border-ops-border opacity-70' : 'border-ops-border'}`}
          >
            <div className="flex items-center justify-between px-4 py-2.5 bg-ops-panel-2/60 dark:bg-ops-bg/40">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black text-ops-muted dark:text-ops-ink uppercase tracking-widest">
                  {comanda.folio || String(comanda.id).slice(-5)}
                </span>
                <span
                  className={`text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-ui border ${badge}`}
                >
                  {etiqueta}
                </span>
              </div>
              {!esEntregada && <RondaTimer desde={comanda.fecha_hora} />}
            </div>

            <div className="px-4 py-2.5 space-y-1.5">
              {items.map((it, idx) => {
                const Icon = iconoEstacion(itemDestino(it));
                const listo = itemEstaListo(it);
                return (
                  <div
                    key={it.id || idx}
                    className="flex items-center justify-between text-sm"
                  >
                    <span
                      className={`font-bold ${listo ? 'text-ops-ok' : 'text-ops-ink'}`}
                    >
                      <span className="text-ops-accent font-black mr-1.5">
                        {it.cantidad}x
                      </span>
                      {it.nombre}
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <Icon className="w-3 h-3 text-ops-muted" />
                      {listo ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-ops-ok" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-ops-warn" />
                      )}
                    </span>
                  </div>
                );
              })}
            </div>

            {!esEntregada && (
              <div className="flex gap-2 px-4 py-3 border-t-2 border-ops-border">
                <button
                  onClick={() => entregarRonda(comanda)}
                  disabled={!esLista}
                  className={`flex-1 py-2.5 rounded-ui font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all active:scale-95 ${
                    esLista
                      ? 'bg-ops-ok text-ops-ok-fg shadow-md'
                      : 'bg-ops-panel-2 dark:bg-ops-bg text-ops-muted cursor-not-allowed'
                  }`}
                >
                  <Hand className="w-4 h-4" /> Entregar
                </button>
                <button
                  onClick={() => abrirCancelar(comanda)}
                  aria-label="Cancelar ronda"
                  title="Cancelar ronda"
                  className="px-4 py-2.5 rounded-ui font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 bg-ops-danger/10 text-ops-danger border-2 border-ops-danger/30 hover:bg-ops-danger/15 dark:hover:bg-ops-danger/20 transition-all active:scale-95"
                >
                  <Ban className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        );
      })}

      {/* MODAL CANCELACIÓN (motivo obligatorio) */}
      {modalCancelar.show && (
        <div className="fixed inset-0 bg-ops-ink/60 dark:bg-ops-bg/80 backdrop-blur-md z-[120] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white dark:bg-ops-panel rounded-ui-lg border-2 border-ops-border p-6 max-w-md w-full shadow-2xl animate-in zoom-in-95">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-black font-syne text-ops-ink flex items-center gap-2">
                <Ban className="w-5 h-5 text-ops-danger" /> Cancelar ronda
              </h3>
              <button
                onClick={() => setModalCancelar({ show: false, comanda: null })}
                className="text-ops-muted hover:text-ops-danger p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Lo que pasa con la cuenta, dicho antes de pedir el PIN. Hasta
                la 0.3.6 decía que el consumo «puede cobrarse»: no lo sacaba. */}
            <div className="flex items-start gap-3 px-4 py-3 bg-ops-warn/10 border-2 border-ops-warn/30 rounded-ui mb-5">
              <AlertTriangle className="w-4 h-4 text-ops-warn shrink-0 mt-0.5" />
              <p className="text-xs font-bold text-ops-warn leading-snug">
                Lo que esta ronda no entregó <strong>sale de la cuenta</strong>.
                Lo ya entregado se queda y se cobra.
              </p>
            </div>

            <label className="block text-[10px] font-black text-ops-muted uppercase tracking-widest mb-2">
              Motivo de cancelación *
            </label>
            <textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={3}
              autoFocus
              placeholder="Ej. Cliente se retiró, demora excesiva, error de captura..."
              className="w-full px-4 py-3 bg-ops-panel-2 dark:bg-ops-bg border-2 border-ops-field rounded-ui font-bold text-sm text-ops-ink placeholder:text-ops-muted dark:placeholder:text-ops-muted/50 outline-none focus:border-ops-danger dark:focus:border-ops-danger resize-none transition-all"
            />

            <label className="block text-[10px] font-black text-ops-muted uppercase tracking-widest mt-4 mb-2">
              PIN de quien autoriza *
              <input
                type="password"
                inputMode="numeric"
                value={pinCancelar}
                onChange={(e) =>
                  setPinCancelar(e.target.value.replace(/\D/g, ''))
                }
                onKeyDown={(e) => e.key === 'Enter' && confirmarCancelar()}
                maxLength={6}
                placeholder="••••"
                className="mt-2 w-full text-center text-2xl tracking-[0.5em] font-black p-3 rounded-ui border-2 border-ops-field bg-ops-panel-2 dark:bg-ops-bg text-ops-ink"
              />
            </label>
            {errorCancelar && (
              <p
                role="alert"
                className="text-xs font-black text-ops-danger mt-2 text-center"
              >
                {errorCancelar}
              </p>
            )}

            <div className="flex gap-3 mt-5">
              <button
                onClick={() => setModalCancelar({ show: false, comanda: null })}
                className="flex-1 py-3.5 bg-ops-panel-2 dark:bg-ops-bg text-ops-muted font-bold rounded-ui border-2 border-transparent hover:border-ops-border dark:hover:border-ops-border transition-colors"
              >
                Volver
              </button>
              <button
                onClick={confirmarCancelar}
                disabled={!motivo.trim() || pinCancelar.length < 4}
                className="flex-1 py-3.5 bg-ops-danger text-ops-danger-fg font-black rounded-ui shadow-lg transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Confirmar cancelación
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Helper exportado para el POS: ¿esta mesa tiene rondas sin entregar?
// Úsalo para el aviso antes de cobrar.
export const hayRondasSinEntregar = (comandas_activas, mesaId) =>
  (comandas_activas || []).some(
    (c) =>
      String(c.mesa_id) === String(mesaId) &&
      !['completada', 'cancelada', 'entregada'].includes(c.estado),
  );
