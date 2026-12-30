// AvisosDeRonda.jsx — «Mesa 4 · Barra: listo», a quien mandó la ronda
// (0.3.21; diseño 28-dic §7).
//
// Vive en el marco de la app, así que sale en cualquier pantalla. Va en el
// flujo y no flotando: en el teléfono lo que flota abajo tapa «Pedir Cuenta» y
// «Cobrar» (H68), y el recordatorio se queda hasta que alguien lo contesta.
import { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Check } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { usePermisos } from '../../hooks/usePermisos';
import { sonarRondaLista } from '../../lib/Campana';
import { claveDePersona } from '../../lib/Permisos';
import { avisoDeListas, listasDe } from '../../lib/Rondas';
import { RecordatoriosDeCancelacion } from './Cancelaciones';

export default function AvisosDeRonda() {
  const { persona } = usePermisos();
  const comandas = useAppStore((s) => s.comandas_activas);
  const yo = claveDePersona(persona);
  const listas = useMemo(() => listasDe(comandas, yo), [comandas, yo]);
  const porConfirmar = useMemo(
    () =>
      (comandas || []).filter(
        (c) => yo && c.mandada_por === yo && c.cancelacion_por_confirmar,
      ),
    [comandas, yo],
  );

  // Lo que ya tocó. Si la estación la regresa y la vuelve a marcar, avisa otra
  // vez: por eso sólo se recuerdan las que siguen listas.
  const [vistas, setVistas] = useState([]);
  const ids = listas.map((c) => String(c.id)).join(',');
  const olvidar = vistas.filter((v) => !listas.some((c) => String(c.id) === v));
  if (olvidar.length > 0) setVistas(vistas.filter((v) => !olvidar.includes(v)));
  const antes = useRef({ yo, ids: null });
  useEffect(() => {
    const ahora = ids ? ids.split(',') : [];
    const { yo: quien, ids: previas } = antes.current;
    antes.current = { yo, ids: ahora };
    // Lo que ya estaba al abrir, o al entrar otra persona, se ve y no suena.
    if (previas === null || quien !== yo) return;
    if (ahora.some((id) => !previas.includes(id))) sonarRondaLista();
  }, [ids, yo]);

  const pendientes = listas.filter((c) => !vistas.includes(String(c.id)));
  if (pendientes.length === 0 && porConfirmar.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Avisos de tus rondas"
      className="shrink-0 p-2 space-y-2 bg-ops-panel-2 border-b-2 border-ops-border"
    >
      {pendientes.length > 0 && (
        // Uno solo aunque sean varias: tras un corte llegan juntas.
        <button
          onClick={() => setVistas(listas.map((c) => String(c.id)))}
          className="w-full flex items-center gap-3 p-3 rounded-ui border-2 border-ops-ok bg-ops-panel text-left"
        >
          <BellRing className="w-5 h-5 text-ops-ok shrink-0" />
          <span className="flex-1 min-w-0 text-sm font-black text-ops-ink">
            {avisoDeListas(pendientes)}
          </span>
          <Check className="w-5 h-5 text-ops-ok shrink-0" aria-hidden />
        </button>
      )}
      <RecordatoriosDeCancelacion rondas={porConfirmar} />
    </div>
  );
}
