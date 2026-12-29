import { useState } from 'react';
import { useSessionStore } from '../../store/useSessionStore';
import { useCierreConEscape } from '../../hooks/useCierreConEscape';
import { useAppStore } from '../../store/useAppStore';
import { useAuthStore } from '../../features/auth/useAuthStore';
import { Play, X, Wallet } from 'lucide-react';
import DesgloseEfectivo from './DesgloseEfectivo';
import { denominacionesDe, arqueoDeDesglose } from '../../lib/Arqueo';
import {
  turnoPorContar,
  turnoRecienContado,
  nombreDelTurno,
} from '../../lib/CierreAutomatico';
import { formatoDinero } from '../../lib/Dinero';

export default function AbrirTurnoModal({ onClose }) {
  // Escape cierra este cuadro. Se pinta con un `div` suelto, así que no hereda
  // el cierre de los componentes base.
  useCierreConEscape(onClose);

  const { empleadoActivo } = useSessionStore();
  const { abrirTurno, contarTurno, configuracion, turnos } = useAppStore();
  const { user } = useAuthStore();

  // ── EL DESGLOSE SUSTITUYE AL CAMPO DEL TOTAL ────────────────────────────
  // Antes esto era un `fondo` que alguien tecleaba: una afirmación sin nada
  // detrás. Ahora el total se DERIVA de un conteo que queda guardado. La regla
  // del diseño es que el desglose sustituye al campo, no se pone al lado: con
  // los dos, la gente teclea el total e inventa el desglose.
  //
  // ── PRIMERO LO DE AYER (D2, 0.3.19) ─────────────────────────────────────
  // Si el turno anterior se cerró solo y nadie contó, lo que hay en el cajón es
  // suyo: se cuenta entero antes de tocarlo. El fondo de hoy arranca igual a lo
  // contado; si se saca dinero, se baja y queda escrito cuánto.
  //
  // Lo que se contó en este cuadro no se vuelve a pedir (H75). El aviso del
  // cierre puede llegar después del conteo, todavía sin él: el cuadro regresaba
  // un instante a "Contar lo que hay" y el toque de "Iniciar Turno" guardaba el
  // fondo de hoy como el conteo de ayer.
  const [contadoAqui, setContadoAqui] = useState(null); // { id, monto }
  const sinContar = turnoPorContar(turnos);
  const pendiente = sinContar?.id === contadoAqui?.id ? null : sinContar;
  const contadoAyer = pendiente ? null : turnoRecienContado(turnos);
  const contadoAntes = contadoAyer
    ? Number(contadoAyer.efectivo_declarado) || 0
    : pendiente
      ? null
      : (contadoAqui?.monto ?? null);
  const [desglose, setDesglose] = useState(
    () => contadoAyer?.efectivo_desglose || {},
  );

  // `{}` es «conté y no había nada»; no haber contado es otra cosa. Sin esto,
  // abrir el cuadro y pulsar sin tocar nada guardaría un conteo de cero que
  // nadie hizo — justo el dato inventado que esto viene a quitar.
  const [conto, setConto] = useState(!!contadoAyer);
  const [ocupado, setOcupado] = useState(false);

  const denominaciones = denominacionesDe(configuracion);
  const { contado } = arqueoDeDesglose(desglose);

  // Responsable del turno, en cascada:
  //   1) empleadoActivo (futuro: cajero identificado por PIN)
  //   2) user logueado (hoy: el admin que opera el dispositivo, ej. "Chris")
  //   3) 'Sin identificar' — nunca el genérico "Usuario".
  const responsable =
    empleadoActivo?.nombre || user?.nombre || 'Sin identificar';

  const handleConfirmarApertura = async () => {
    if (!conto || ocupado) return;

    // Dos toques abrirían dos turnos, y el segundo cerraría el primero.
    setOcupado(true);
    if (pendiente) {
      // Se guarda ya: si se va la luz antes de abrir, el conteo no se pierde.
      // El mismo desglose se queda como fondo en el paso siguiente.
      const guardado = await contarTurno({
        turno: pendiente,
        usuario: responsable,
        desglose,
        contado,
      });
      if (guardado) setContadoAqui({ id: pendiente.id, monto: contado });
      setOcupado(false);
      return;
    }

    await abrirTurno({
      contadoAntes,
      usuario: responsable,
      // `fondo_inicial` se queda y pasa a ser CALCULADO: lo leen el corte Z,
      // los reportes y el cálculo de la diferencia.
      fondoCaja: contado,
      fondoDesglose: desglose,
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-[200] bg-adm-ink/60 dark:bg-adm-bg/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-white dark:bg-adm-panel rounded-ui-lg border border-adm-border shadow-2xl w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden animate-in zoom-in-95 transition-colors">
        <div className="px-8 py-6 border-b border-adm-border flex justify-between items-center bg-adm-bg">
          <div>
            <h2 className="text-2xl font-black font-syne text-adm-ink">
              {pendiente ? 'Contar lo que hay' : 'Abrir Turno'}
            </h2>
            <p className="text-sm font-bold text-adm-muted uppercase tracking-widest mt-1">
              {pendiente
                ? `Turno del ${nombreDelTurno(pendiente)}`
                : 'Apertura de Caja'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-adm-muted hover:bg-adm-chip dark:hover:bg-adm-border rounded-ui transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* ── EL CUADRO TIENE QUE CABER EN LA PANTALLA ──────────────────
            Contar por denominaciones son doce renglones donde antes habia una
            casilla. Con `overflow-hidden` y sin altura maxima, el panel crecia
            por debajo del borde de la pantalla y lo que quedaba fuera se
            RECORTABA: el PIN y el boton de confirmar dejaban de existir, no de
            verse. El cuerpo es lo que rueda; la cabecera, la firma y los
            botones se quedan donde se pueden alcanzar. */}
        <div className="flex-1 min-h-0 overflow-y-auto p-8 bg-white dark:bg-adm-panel space-y-6">
          <div className="flex items-center gap-4 p-4 bg-adm-ok/10 rounded-ui border border-adm-ok/30">
            <div className="w-12 h-12 bg-adm-ok/15 rounded-full flex items-center justify-center shrink-0">
              <Wallet className="w-6 h-6 text-adm-ok" />
            </div>
            <div>
              <p className="text-sm font-black text-adm-ok uppercase tracking-widest">
                Responsable
              </p>
              <p className="font-bold text-adm-ink">{responsable}</p>
            </div>
          </div>

          <div>
            <label className="text-[10px] font-black text-adm-info uppercase tracking-widest mb-1 block">
              {pendiente
                ? 'Todo el efectivo del cajón'
                : 'Fondo inicial de caja (Efectivo para cambios)'}
            </label>
            <p className="text-xs font-bold text-adm-muted mb-4">
              {pendiente
                ? 'Ese turno se cerró solo y nadie contó la caja. Cuenta todo lo que hay antes de sacar nada. En el paso siguiente pones el fondo de hoy.'
                : contadoAntes !== null
                  ? `Se contaron ${formatoDinero(contadoAntes)}. Si vas a sacar dinero, baja las piezas que saques: lo que quede es el fondo de hoy.`
                  : 'Cuenta lo que hay. Un fondo de $1,000 en un solo billete no puede dar cambio, y eso sólo se ve contando.'}
            </p>
            <DesgloseEfectivo
              denominaciones={denominaciones}
              valor={desglose}
              onChange={(d) => {
                setDesglose(d);
                setConto(true);
              }}
            />
          </div>
        </div>

        <div className="px-8 py-6 border-t border-adm-border bg-adm-bg flex gap-4">
          <button
            onClick={onClose}
            className="flex-1 py-4 rounded-ui font-bold text-adm-muted dark:text-adm-ink hover:bg-adm-chip dark:hover:bg-adm-border transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={handleConfirmarApertura}
            disabled={!conto || ocupado}
            className="flex-1 py-4 rounded-ui font-black text-adm-ok-fg bg-adm-ok dark:text-adm-bg shadow-lg shadow-adm-ok/30 transition-transform active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Play className="w-5 h-5 fill-current" />{' '}
            {pendiente ? 'Guardar conteo' : 'Iniciar Turno'}
          </button>
        </div>
      </div>
    </div>
  );
}
