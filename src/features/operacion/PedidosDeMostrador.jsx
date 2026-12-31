// Los pedidos de Mostrador que un mesero mandó a la caja (0.3.22). Van aparte,
// arriba del mapa y sólo mientras haya alguno: no son mesas del salón. Ver
// `lib/Mostrador.js`.
import { ShoppingBag } from 'lucide-react';
import { formatoDinero } from '../../lib/Dinero';
import { formatoLocal } from '../../lib/Reloj';

export default function PedidosDeMostrador({ pedidos, cobra, onAbrir }) {
  if (!pedidos.length) return null;
  return (
    <section
      aria-label="Pedidos de Mostrador"
      className="mb-4 shrink-0 flex flex-wrap gap-2 max-h-40 overflow-y-auto custom-scrollbar"
    >
      {pedidos.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onAbrir(p)}
          // Quien no cobra lo ve para saber que sigue ahí, pero no lo abre.
          disabled={!cobra}
          className="flex items-center gap-3 px-4 py-3 rounded-ui border-2 border-ops-warn/40 bg-ops-warn/10 text-left enabled:hover:border-ops-warn"
        >
          <ShoppingBag className="w-5 h-5 text-ops-warn shrink-0" />
          <span className="min-w-0">
            <span className="block text-sm font-black text-ops-ink truncate">
              {p.nombre}
            </span>
            <span className="block text-xs font-bold text-ops-muted">
              {formatoDinero(p.orden_actual.total)} ·{' '}
              {formatoLocal(p.orden_actual.abierta_en, {
                hour: 'numeric',
                minute: '2-digit',
              })}{' '}
              · {cobra ? 'Por cobrar' : 'En la caja'}
            </span>
          </span>
        </button>
      ))}
    </section>
  );
}
