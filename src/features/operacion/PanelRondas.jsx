import { useState, useMemo, useEffect } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { guardarRondas, sacarDeRondas } from '../../store/rondas';
import { BotonesDestino, RecordatoriosDeCancelacion } from './Cancelaciones';
import { usePermisos } from '../../hooks/usePermisos';
import { OpsButton, OpsModal } from '../../components/ui';
import { autorizar } from '../../api/autorizar';
import {
  Clock,
  CheckCircle2,
  ChefHat,
  Coffee,
  UtensilsCrossed,
  Hand,
  Ban,
  Minus,
  Plus,
  Undo2,
} from 'lucide-react';
import { horaBase, horaBaseMs } from '../../lib/Reloj';
import {
  itemEstaListo,
  itemsVivos,
  llegoAEstacion,
  nombreDeMesa,
  quitarDeRonda,
  renglonesDeRonda,
  rondaLista,
  segundosDeGracia,
  sePuedeRegresar,
} from '../../lib/Rondas';

// ── Helpers de estado (compat con el modelo de item del KDS) ────────────────
const itemDestino = (it) => it?.destino || 'Cocina';

// Estado derivado de una comanda a partir de sus items + su estado guardado.
//  - 'entregada' / 'cancelada' vienen del campo estado (acciones del mesero).
//  - 'lista'      → todos los items listos en KDS (cocina + barra), aún sin entregar.
//  - 'preparando' → al menos un item pendiente.
const estadoComanda = (c) => {
  if (c.estado === 'entregada') return 'entregada';
  if (c.estado === 'cancelada') return 'cancelada';
  if (rondaLista(c)) return 'lista';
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

const segundosALaVista = (s) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * «Regresar» mientras dure el minuto; después, «Cancelar». Un solo hueco para
 * los dos: cambia solo, y nadie tiene que saber cuál toca.
 */
function SacarDeLaRonda({
  comanda,
  rondas,
  modo,
  cerrada,
  onRegresar,
  onCancelar,
}) {
  const [, repintar] = useState(0);
  const ahora = horaBaseMs();
  const quedan =
    !cerrada && sePuedeRegresar(comanda, rondas, modo, ahora)
      ? segundosDeGracia(comanda, modo, ahora)
      : 0;
  const corre = quedan > 0;
  useEffect(() => {
    if (!corre) return undefined;
    const i = setInterval(() => repintar((n) => n + 1), 500);
    return () => clearInterval(i);
  }, [corre]);

  if (corre) {
    // Mientras nadie la tiene (sin internet y sin papel) no hay cuenta atrás.
    const corriendo = llegoAEstacion(comanda, modo, ahora) !== null;
    return (
      <button
        onClick={() => onRegresar(comanda)}
        className="flex-1 px-3 py-2.5 rounded-ui font-black text-xs flex items-center justify-center gap-2 bg-ops-warn/10 text-ops-warn border-2 border-ops-warn/30 transition-all active:scale-95"
      >
        <Undo2 className="w-4 h-4 shrink-0" />
        <span>
          Regresar a la comanda
          {corriendo && (
            <span className="tabular-nums"> · {segundosALaVista(quedan)}</span>
          )}
        </span>
      </button>
    );
  }
  return (
    <button
      onClick={() => onCancelar(comanda)}
      aria-label="Cancelar ronda"
      title="Cancelar ronda"
      className="px-4 py-2.5 rounded-ui font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 bg-ops-danger/10 text-ops-danger border-2 border-ops-danger/30 hover:bg-ops-danger/15 dark:hover:bg-ops-danger/20 transition-all active:scale-95"
    >
      <Ban className="w-4 h-4" />
    </button>
  );
}

/**
 * Panel de rondas de servicio de una mesa.
 * Lee comandas_activas (camino A) y las filtra por mesa_id.
 *
 * `onRondaEntregada` (0.3.7): el POS marca lo entregado en las líneas de la
 * cuenta. La ronda sólo sabe de sí misma; la línea es del POS.
 *
 * `onRegresar` (0.3.21): el POS vuelve a poner esas unidades sin mandar en el
 * carrito, antes de que salgan de la cuenta guardada.
 *
 * Cancelar saca de la cuenta lo que la ronda nunca entregó, y como mueve
 * dinero lo autoriza el PIN de `autoriza_descuentos` (Chris, 30-nov y 23-oct).
 *
 * @param {boolean} p.cuentaImpresa  el cliente ya tiene el papel: nada se
 *   regresa sin PIN
 */
export default function PanelRondas({
  mesaId,
  cuentaImpresa = false,
  onRondaEntregada,
  onRegresar,
}) {
  const { comandas_activas, configuracion, showToast } = useAppStore();
  const { persona } = usePermisos();
  const modo = configuracion?.imprimir_comandas;
  const [porCancelar, setPorCancelar] = useState(null);

  const deLaMesa = useMemo(
    () =>
      (comandas_activas || []).filter(
        (c) => String(c.mesa_id) === String(mesaId),
      ),
    [comandas_activas, mesaId],
  );
  // Rondas activas de ESTA mesa (excluye completadas/canceladas; defensivo
  // ante el realtime que no expulsa terminadas de comandas_activas).
  const rondas = useMemo(() => {
    return deLaMesa
      .filter((c) => !['completada', 'cancelada'].includes(c.estado))
      .sort(
        (a, b) => new Date(a.fecha_hora || 0) - new Date(b.fecha_hora || 0),
      );
  }, [deLaMesa]);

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
    guardarRondas([actualizada]);
    onRondaEntregada?.(actualizada);
    showToast('Ronda entregada', 'success');
  };

  const anotar = ({ accion, comanda, detalles, nivel }) =>
    useAppStore.getState().registrarAuditoria?.({
      usuario: persona?.nombre || 'Sistema',
      accion,
      modulo: 'POS',
      nivel,
      detalles: `Ronda ${comanda.folio || comanda.id} de ${nombreDeMesa(comanda)}. ${detalles}`,
    });

  const regresar = (comanda) => {
    // La cuenta atrás se pinta cada medio segundo; quien decide es esto.
    if (cuentaImpresa || !sePuedeRegresar(comanda, rondas, modo)) {
      showToast('Ya pasó el minuto: hay que cancelarla con PIN.', 'info');
      return;
    }
    const { salen } = quitarDeRonda(comanda, rondas, null);
    onRegresar?.(salen);
    const r = sacarDeRondas([comanda], {
      motivo: 'Regresada a la comanda',
      quien: persona?.nombre || 'Sistema',
      regreso: true,
    });
    anotar({
      accion: 'RONDA_REGRESADA',
      comanda,
      detalles: `Regresó a la comanda: ${r.texto}.${r.sinInsumos ? SIN_INSUMOS : ''}`,
      nivel: 'info',
    });
    showToast('Regresó a la comanda, sin mandar', 'success');
  };

  const cancelar = ({ pedido, motivo, destino, autorizo }) => {
    const comanda = porCancelar;
    const r = sacarDeRondas([comanda], {
      pedido,
      destino,
      motivo: `${motivo} (autorizó ${autorizo})`,
      quien: autorizo,
    });
    setPorCancelar(null);
    if (!r.texto) {
      showToast('Esa ronda ya cambió: revísala otra vez.', 'info');
      return;
    }
    const salio = r.salio.map((x) => x.texto).join(', ');
    anotar({
      accion: 'CANCELACION_COMANDA',
      comanda,
      detalles:
        `Se canceló ${r.texto}; autorizó ${autorizo}. Motivo: ${motivo}. ` +
        `Destino: ${destino}.` +
        (salio ? ` Salió de la cuenta: ${salio}.` : '') +
        (r.sinInsumos ? SIN_INSUMOS : ''),
      nivel: 'warning',
    });
    showToast(`Cancelado: ${r.texto}`, 'success');
    r.impresas.forEach((mesa) =>
      showToast(
        `${mesa.nombre} tenía la cuenta impresa: reimprímela.`,
        'warning',
      ),
    );
  };

  const avisos = <RecordatoriosDeCancelacion rondas={deLaMesa} />;

  if (rondas.length === 0) {
    return (
      <div className="px-5 py-4 text-center space-y-3">
        {avisos}
        <p className="text-[10px] font-black uppercase tracking-widest text-ops-muted">
          Sin rondas en producción
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 px-5 py-4">
      {avisos}
      <p className="text-[10px] font-black uppercase tracking-widest text-ops-muted flex items-center gap-2">
        <ChefHat className="w-3.5 h-3.5" /> Rondas en producción (
        {rondas.length})
      </p>

      {rondas.map((comanda) => {
        const est = estadoComanda(comanda);
        const items = itemsVivos(comanda);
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
                <SacarDeLaRonda
                  comanda={comanda}
                  rondas={rondas}
                  modo={modo}
                  cerrada={cuentaImpresa}
                  onRegresar={regresar}
                  onCancelar={setPorCancelar}
                />
              </div>
            )}
          </div>
        );
      })}

      {porCancelar && (
        <ModalCancelar
          comanda={porCancelar}
          rondas={rondas}
          onCerrar={() => setPorCancelar(null)}
          onConfirmar={cancelar}
        />
      )}
    </div>
  );
}

const SIN_INSUMOS =
  ' La mandó un aparato con una versión anterior: el inventario no se movió.';

/** Qué se cancela, por qué, a dónde va y con el PIN de quién. */
function ModalCancelar({ comanda, rondas, onCerrar, onConfirmar }) {
  const renglones = renglonesDeRonda(comanda, rondas);
  const completa = Object.fromEntries(
    renglones.map((r) => [r.linea, r.unidades]),
  );
  // Con un solo platillo no hay nada que elegir.
  const [pedido, setPedido] = useState(() =>
    renglones.length === 1 && renglones[0].unidades === 1 ? completa : {},
  );
  const [motivo, setMotivo] = useState('');
  const [destino, setDestino] = useState(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const total = Object.values(pedido).reduce((a, n) => a + n, 0);
  const falta =
    total <= 0 || !motivo.trim() || !destino || pin.length < 4 || ocupado;
  const mover = (r, delta) =>
    setPedido((p) => ({
      ...p,
      [r.linea]: Math.max(0, Math.min(r.unidades, (p[r.linea] || 0) + delta)),
    }));

  const confirmar = async () => {
    if (falta) return;
    setOcupado(true);
    const quien = await autorizar({ pin, flag: 'autoriza_descuentos' });
    if (!quien) {
      setOcupado(false);
      setPin('');
      setError('PIN inválido o sin permiso para cancelar.');
      return;
    }
    onConfirmar({
      pedido,
      motivo: motivo.trim(),
      destino,
      autorizo: quien.nombre,
    });
  };

  return (
    <OpsModal
      titulo={`Cancelar de ${nombreDeMesa(comanda)}`}
      icono={Ban}
      ancho="max-w-md"
      onClose={onCerrar}
      pie={
        <>
          <OpsButton className="flex-1" onClick={onCerrar}>
            Volver
          </OpsButton>
          <OpsButton
            variante="peligro"
            className="flex-1"
            onClick={confirmar}
            disabled={falta}
          >
            Confirmar cancelación
          </OpsButton>
        </>
      }
    >
      <div className="flex justify-between items-center mb-2">
        <p className="text-sm font-bold text-ops-muted">¿Qué se cancela?</p>
        <button
          type="button"
          onClick={() => setPedido(completa)}
          className="text-xs font-black text-ops-accent underline py-1"
        >
          Toda la ronda
        </button>
      </div>
      <ul className="space-y-2 mb-3">
        {renglones.map((r) => {
          const n = pedido[r.linea] || 0;
          return (
            <li
              key={r.linea}
              className={`flex items-center gap-2 p-2 rounded-ui border-2 ${n > 0 ? 'border-ops-danger bg-ops-danger/10' : 'border-ops-border'}`}
            >
              <span className="flex-1 min-w-0 text-sm font-bold break-words">
                {r.nombre}
                {r.esPaquete && (
                  <span className="block text-xs text-ops-muted">
                    Paquete: se cancela completo
                  </span>
                )}
              </span>
              <button
                type="button"
                aria-label={`Uno menos de ${r.nombre}`}
                disabled={n <= 0}
                onClick={() => mover(r, -1)}
                className="w-11 h-11 rounded-ui border-2 border-ops-border flex items-center justify-center disabled:opacity-30"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-12 text-center text-sm font-black tabular-nums">
                {n} de {r.unidades}
              </span>
              <button
                type="button"
                aria-label={`Uno más de ${r.nombre}`}
                disabled={n >= r.unidades}
                onClick={() => mover(r, 1)}
                className="w-11 h-11 rounded-ui border-2 border-ops-border flex items-center justify-center disabled:opacity-30"
              >
                <Plus className="w-4 h-4" />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-xs font-bold text-ops-muted mb-4">
        Lo que canceles sale de la cuenta. Lo ya entregado se queda y se cobra.
      </p>

      <label className="block text-sm font-bold text-ops-muted">
        Motivo
        <textarea
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          rows={2}
          placeholder="Ej. Cliente se retiró, demora excesiva, error de captura..."
          className="mt-1.5 w-full px-3 py-2 bg-ops-panel-2 dark:bg-ops-bg border-2 border-ops-field rounded-ui font-bold text-sm text-ops-ink outline-none focus:border-ops-danger resize-none"
        />
      </label>

      <p className="text-sm font-bold text-ops-muted mt-3 mb-1.5">
        ¿A dónde va?
      </p>
      <BotonesDestino valor={destino} onChange={setDestino} />

      <label className="block text-sm font-bold text-ops-muted mt-3">
        PIN de quien autoriza
        <input
          type="password"
          inputMode="numeric"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          onKeyDown={(e) => e.key === 'Enter' && confirmar()}
          maxLength={6}
          placeholder="••••"
          className="mt-1.5 w-full text-center text-2xl tracking-[0.5em] font-black p-3 rounded-ui border-2 border-ops-field bg-ops-panel-2 dark:bg-ops-bg text-ops-ink"
        />
      </label>
      {error && (
        <p
          role="alert"
          className="text-xs font-black text-ops-danger mt-2 text-center"
        >
          {error}
        </p>
      )}
    </OpsModal>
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
