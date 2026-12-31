// "Se terminó" (C8, 0.3.22): la botella o la bolsa que se acabó.
//
// Es de lo que no se descuenta por venta (salsas, agua mineral): se cuenta por
// pieza acabada. Sin PIN y sin motivo, porque lo hace quien tiene las manos
// ocupadas; a cambio se puede deshacer unos segundos.
import { useEffect, useRef, useState } from 'react';
import { Minus, PackageMinus, Plus, Undo2 } from 'lucide-react';
import { OpsButton, OpsModal } from '../../components/ui';
import { useSyncStore } from '../../store/useSyncStore';
import { formatoCantidad } from '../../lib/Inventario';
import { nuevoUuid } from '../../lib/Uuid';

const DESHACER_MS = 8000;

export default function SeTermino({
  abierto,
  onCerrar,
  estacion,
  insumos,
  usuario,
}) {
  const [elegido, setElegido] = useState(null); // { id, cantidad }
  const [hecha, setHecha] = useState(null); // la baja que se puede deshacer
  const reloj = useRef(null);
  useEffect(() => () => clearTimeout(reloj.current), []);

  const insumo = insumos.find((p) => String(p.id) === String(elegido?.id));
  const cerrar = () => {
    setElegido(null);
    onCerrar();
  };
  const cambiar = (n) =>
    setElegido((e) => ({ ...e, cantidad: Math.max(1, e.cantidad + n) }));

  const darDeBaja = () => {
    if (!insumo) return;
    const baja = {
      productoId: insumo.id,
      cantidad: elegido.cantidad,
      origen: `BAJA-${nuevoUuid()}`,
      estacion,
      usuario,
    };
    void useSyncStore.getState().darDeBajaInsumo(baja);
    setHecha({
      ...baja,
      texto: `${formatoCantidad(baja.cantidad, insumo.unidad)} de ${insumo.nombre}`,
    });
    clearTimeout(reloj.current);
    reloj.current = setTimeout(() => setHecha(null), DESHACER_MS);
    cerrar();
  };
  const deshacer = () => {
    clearTimeout(reloj.current);
    const { texto, ...baja } = hecha;
    void useSyncStore.getState().darDeBajaInsumo({ ...baja, deshacer: true });
    setHecha(null);
  };

  return (
    <>
      {abierto && (
        <OpsModal
          titulo={`Se terminó en ${estacion}`}
          icono={PackageMinus}
          ancho="max-w-md"
          onClose={cerrar}
          pie={
            <>
              <OpsButton className="flex-1" onClick={cerrar}>
                Volver
              </OpsButton>
              <OpsButton
                variante="primario"
                className="flex-1"
                disabled={!insumo}
                onClick={darDeBaja}
              >
                Dar de baja
              </OpsButton>
            </>
          }
        >
          <ul className="space-y-2">
            {insumos.map((p) => {
              const es = p === insumo;
              return (
                <li
                  key={p.id}
                  className={`flex items-center gap-2 rounded-ui border-2 ${es ? 'border-ops-accent bg-ops-accent/10' : 'border-ops-border'}`}
                >
                  <button
                    type="button"
                    aria-pressed={es}
                    onClick={() => setElegido({ id: p.id, cantidad: 1 })}
                    className="flex-1 min-w-0 min-h-12 px-4 py-3 text-left"
                  >
                    <span className="block font-black text-ops-ink">
                      {p.nombre}
                    </span>
                    <span className="block text-xs font-bold text-ops-muted">
                      Hay {formatoCantidad(p.stock, p.unidad)}
                    </span>
                  </button>
                  {es && (
                    <div className="flex items-center gap-2 pr-3 shrink-0">
                      <button
                        type="button"
                        aria-label="Uno menos"
                        disabled={elegido.cantidad <= 1}
                        onClick={() => cambiar(-1)}
                        className="w-11 h-11 grid place-items-center rounded-ui border-2 border-ops-border disabled:opacity-40"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-8 text-center text-lg font-black tabular-nums">
                        {elegido.cantidad}
                      </span>
                      <button
                        type="button"
                        aria-label="Uno más"
                        onClick={() => cambiar(1)}
                        className="w-11 h-11 grid place-items-center rounded-ui border-2 border-ops-border"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </OpsModal>
      )}

      {hecha && (
        <div
          role="status"
          className="fixed bottom-6 left-6 right-6 sm:right-auto z-50 flex items-center gap-4 rounded-ui border-2 border-ops-border bg-ops-panel px-5 py-3 shadow-2xl"
        >
          <p className="flex-1 text-sm font-bold text-ops-ink">
            Se dio de baja {hecha.texto}.
          </p>
          <OpsButton icono={Undo2} onClick={deshacer}>
            Deshacer
          </OpsButton>
        </div>
      )}
    </>
  );
}
