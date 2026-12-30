// Cancelaciones.jsx — las piezas que comparten La Caja y El Comal al cancelar
// algo ya mandado (0.3.21).
import { AlertTriangle } from 'lucide-react';
import { contestarCancelacion } from '../../store/rondas';
import { estacionesDeRonda } from '../../lib/Estaciones';
import {
  DESTINOS_DE_LO_CANCELADO,
  hayAvisoDeCancelacion,
  nombreDeMesa,
  textoDeCanceladas,
} from '../../lib/Rondas';

/** A dónde va lo que ya se preparó (G3). */
export function BotonesDestino({ valor, onChange }) {
  return (
    <div role="group" aria-label="¿A dónde va?" className="flex gap-2">
      {DESTINOS_DE_LO_CANCELADO.map((d) => (
        <button
          key={d.id}
          type="button"
          aria-pressed={valor === d.id}
          onClick={() => onChange(d.id)}
          className={`flex-1 py-2.5 px-2 rounded-ui border-2 text-xs font-black transition-colors ${
            valor === d.id
              ? 'border-ops-accent bg-ops-accent text-ops-accent-fg'
              : 'border-ops-border text-ops-ink'
          }`}
        >
          {d.texto}
        </button>
      ))}
    </div>
  );
}

/**
 * La comanda salió en papel y se canceló algo: la cocina pudo no ver el
 * segundo papel, así que el mesero va y lo confirma (Chris, 28-dic). Se queda
 * hasta que lo toque.
 */
export function RecordatoriosDeCancelacion({ rondas }) {
  const pendientes = (rondas || []).filter(
    (c) => c.cancelacion_por_confirmar && hayAvisoDeCancelacion(c),
  );
  return pendientes.map((c) => (
    <div
      key={c.id}
      className="flex items-center gap-3 p-3 rounded-ui border-2 border-ops-warn bg-ops-panel text-left"
    >
      <AlertTriangle className="w-5 h-5 text-ops-warn shrink-0" />
      <p className="flex-1 min-w-0 text-sm font-bold text-ops-ink">
        Ve a confirmar a {estacionesDeRonda(c).join(' y ')} que sí se canceló
        <span className="block text-xs text-ops-muted">
          {nombreDeMesa(c)}: {textoDeCanceladas(c)}
        </span>
      </p>
      <button
        onClick={() => contestarCancelacion(c, 'cancelacion_por_confirmar')}
        className="shrink-0 px-3 py-2.5 rounded-ui bg-ops-ok/15 text-ops-ok font-black text-xs"
      >
        Ya confirmé
      </button>
    </div>
  ));
}
