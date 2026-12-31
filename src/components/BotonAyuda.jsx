// El botón «Ayuda». Con su palabra y no sólo el icono: un signo de
// interrogación suelto se adivina, y a Chris le molestan (31-dic). Va junto al
// nombre de la pantalla porque es la ayuda de ESA pantalla.
import { CircleHelp } from 'lucide-react';
import { useShellStore } from '../store/useShellStore';

const FAMILIA = {
  adm: {
    normal: 'bg-adm-panel text-adm-ink border-adm-field hover:border-adm-ink',
    abierta: 'bg-adm-cobro text-adm-cobro-fg border-transparent',
  },
  ops: {
    normal: 'bg-ops-panel text-ops-ink border-ops-field hover:border-ops-ink',
    abierta: 'bg-ops-accent text-ops-accent-fg border-transparent',
  },
};

export default function BotonAyuda({ familia = 'adm', className = '' }) {
  const abierta = useShellStore((s) => s.ayudaAbierta);
  const alternar = useShellStore((s) => s.alternarAyuda);
  const tono = FAMILIA[familia][abierta ? 'abierta' : 'normal'];
  return (
    <button
      type="button"
      onClick={alternar}
      aria-expanded={abierta}
      title="Cómo se usa esta pantalla (F1)"
      className={`h-10 px-3 shrink-0 inline-flex items-center gap-1.5 rounded-ui border font-figtree font-bold text-sm transition-colors ${tono} ${className}`}
    >
      <CircleHelp className="w-[18px] h-[18px] shrink-0" />
      Ayuda
    </button>
  );
}
