// src/components/PilaAvisos.jsx
// ─────────────────────────────────────────────────────────────────────────────
// LA PILA DE AVISOS EN PANTALLA (0.3.5, H30)
//
// Pinta los avisos de `useAppStore().avisos`, el más nuevo arriba. La regla
// (cuántos, cuánto dura cada uno) está en lib/Avisos.js; aquí sólo dónde y
// cómo se ven:
//
//  - **En el teléfono, arriba, bajo la barra y a todo lo ancho.** Abajo
//    taparían «A Producción», «Pedir cuenta» y el cobro (Chris, 28-nov).
//  - **En la caja, arriba a la derecha**, como siempre.
//  - **No estorban al toque:** la pila deja pasar los dedos (`pointer-events`)
//    salvo en los avisos que esperan a que los cierren, que son los errores.
//    Una confirmación que tapa un botón medio segundo no debe comerse el toque.
// ─────────────────────────────────────────────────────────────────────────────
import { AlertTriangle, CheckCircle, Info, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useAcoplado } from '../hooks/useAcoplado';
import { tiempoDeAviso } from '../lib/Avisos';

// El título de cada tipo. El de error decía «Acción no permitida» para todo,
// también para «No se pudo abrir el turno»: el detalle va en el mensaje.
const ESTILOS = {
  error: {
    bg: 'bg-adm-danger text-adm-danger-fg',
    Icon: AlertTriangle,
    titulo: 'Error',
  },
  success: {
    bg: 'bg-adm-ok text-adm-bg',
    Icon: CheckCircle,
    titulo: 'Operación exitosa',
  },
  info: {
    bg: 'bg-adm-info text-adm-info-fg',
    Icon: Info,
    titulo: 'Información',
  },
  warning: {
    bg: 'bg-adm-warn text-adm-bg',
    Icon: AlertTriangle,
    titulo: 'Atención',
  },
};

export default function PilaAvisos() {
  const avisos = useAppStore((s) => s.avisos);
  const cerrarAviso = useAppStore((s) => s.cerrarAviso);
  const acoplado = useAcoplado();
  if (!avisos?.length) return null;

  return (
    <div
      className={`fixed z-[100] flex flex-col gap-2 pointer-events-none ${
        acoplado ? 'top-6 right-6 w-[360px]' : 'top-16 inset-x-3'
      }`}
      data-testid="pila-avisos"
    >
      {[...avisos].reverse().map((a) => {
        const e = ESTILOS[a.type] ?? ESTILOS.info;
        const seQueda = tiempoDeAviso(a.type) == null;
        return (
          <div
            key={a.id}
            role={
              a.type === 'error' || a.type === 'warning' ? 'alert' : 'status'
            }
            className={`px-5 py-3 rounded-ui shadow-2xl flex items-center gap-3 animate-in slide-in-from-top-4 fade-in duration-media ${e.bg} ${
              seQueda ? 'pointer-events-auto' : ''
            }`}
          >
            <e.Icon className="w-6 h-6 shrink-0" aria-hidden="true" />
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm">{e.titulo}</p>
              <p className="text-xs font-medium opacity-90 break-words">
                {a.msg}
              </p>
            </div>
            {seQueda && (
              <button
                type="button"
                onClick={() => cerrarAviso(a.id)}
                aria-label={`Cerrar el aviso: ${a.msg}`}
                className="w-11 h-11 -mr-2 shrink-0 flex items-center justify-center rounded-ui hover:bg-white/20 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
