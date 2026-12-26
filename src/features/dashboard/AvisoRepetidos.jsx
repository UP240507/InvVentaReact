// El aviso rojo de los cobros repetidos sin revisar (H42, 0.3.17). Lo ve quien
// responde por la caja, en cualquier pantalla con menú, y dentro del corte.
import { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { repetidosPendientes } from '../../lib/Cuenta';
import { formatoDinero } from '../../lib/Dinero';
import RevisarRepetido from './RevisarRepetido';

export default function AvisoRepetidos({ turnoId = null }) {
  const { ventas } = useAppStore();
  const [abierto, setAbierto] = useState(null);
  const pendientes = useMemo(
    () =>
      repetidosPendientes(ventas).filter(
        (r) => turnoId == null || String(r.venta.turno_id) === String(turnoId),
      ),
    [ventas, turnoId],
  );
  if (pendientes.length === 0) return null;

  return (
    <div
      role="alert"
      className="px-5 py-3 bg-adm-danger/10 border-b border-adm-danger/30 space-y-2"
    >
      {pendientes.map((r) => (
        <div
          key={r.venta.id}
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <p className="flex items-center gap-2 text-sm font-bold text-adm-danger">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Cobro repetido de {formatoDinero(r.venta.total)} ({r.venta.folio}).
            Falta decir si entró dinero.
          </p>
          <button
            type="button"
            onClick={() => setAbierto(r)}
            className="px-4 py-2 rounded-ui bg-adm-danger text-adm-danger-fg text-sm font-black"
          >
            Revisar
          </button>
        </div>
      ))}
      {abierto && (
        <RevisarRepetido repetido={abierto} onCerrar={() => setAbierto(null)} />
      )}
    </div>
  );
}
