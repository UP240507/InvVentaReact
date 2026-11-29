import { useState, useMemo } from 'react';
import {
  AlertTriangle,
  PackageX,
  TrendingDown,
  X,
  ArrowRightLeft,
} from 'lucide-react';
import { verificarStock, formatoCantidad } from '../../../lib/Inventario';
import { useCierreConEscape } from '../../../hooks/useCierreConEscape';

// Gate de inventario: lista insumos agotados / bajo mínimo, permite sustituir
// por otro producto con stock, o continuar de todas formas (sobreventa
// notificada — decisión de negocio).
//
// ── DE DÓNDE SE ABRE, Y POR QUÉ IMPORTA (0.3.7) ─────────────────────────────
// Se abre en dos momentos: al mandar una mesa a producción y al cobrar una
// venta de mostrador. Hasta la 0.3.6 decía lo mismo en los dos, y en los dos
// mentía un poco: «Cancelar venta» no cancelaba nada —cierra el aviso y el
// carrito sigue intacto— y al mandar a cocina el botón decía «Vender de todas
// formas» cuando nadie estaba vendiendo. `contexto` decide los textos. El de
// cobro sólo se abre desde mostrador (la mesa ya se revisó al mandar a
// producción, PosScreen), y ahí la pantalla habla de «carrito».
const TEXTOS = {
  produccion: {
    volver: 'Volver a la comanda',
    seguir: 'Mandar de todas formas',
    listo: 'Mandar a producción',
    resuelto: 'Todo listo. Ya se puede mandar a producción.',
  },
  cobro: {
    volver: 'Volver al carrito',
    seguir: 'Cobrar de todas formas',
    listo: 'Continuar al cobro',
    resuelto: 'Todo listo. Puedes continuar al cobro.',
  },
};
export default function ConfirmacionStockModal({
  carrito,
  productos,
  contexto = 'cobro',
  onConfirmar,
  onCancel,
}) {
  const textos = TEXTOS[contexto] ?? TEXTOS.cobro;
  // Escape CANCELA, nunca confirma: este cuadro avisa de que falta stock, y la
  // tecla de escape tiene que ser siempre la salida segura.
  useCierreConEscape(onCancel);

  const [subs, setSubs] = useState({});

  const problemas = useMemo(
    () => verificarStock(carrito, productos, subs),
    [carrito, productos, subs],
  );

  const opcionesSustituto = (requerido, excluirId) =>
    (productos || [])
      .filter(
        (p) =>
          String(p.id) !== String(excluirId) &&
          (Number(p.stock) || 0) >= requerido,
      )
      .sort((a, b) => (Number(b.stock) || 0) - (Number(a.stock) || 0));

  const setSustituto = (origId, subId) =>
    setSubs((prev) => {
      const next = { ...prev };
      if (subId) next[String(origId)] = Number(subId);
      else delete next[String(origId)];
      return next;
    });

  const hayAgotados = problemas.some((p) => p.severidad === 'agotado');
  const resuelto = problemas.length === 0;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-ops-ink/80 dark:bg-ops-bg/90 backdrop-blur-md animate-in fade-in">
      <div className="bg-white dark:bg-ops-panel rounded-ui-lg border-2 border-ops-border w-full max-w-2xl shadow-2xl flex flex-col max-h-[90dvh] animate-in zoom-in-95 duration-media">
        {/* HEADER
            ── EN EL TELÉFONO, SIN LA COLUMNA DEL ÍCONO (0.3.7) ─────────────
            Chris, 28-nov: queda mal distribuido. El ícono ocupaba una columna
            entera y al título le quedaban unos 150 px: «Revisión / de /
            inventario» en tres renglones. En el teléfono el ícono se va —la
            tarjeta de abajo ya lleva el suyo y el color— y el relleno baja. */}
        <div className="flex justify-between items-start gap-3 p-5 sm:p-8 pb-4 sm:pb-4 shrink-0">
          <div className="flex items-center gap-4 min-w-0">
            <div
              className={`hidden sm:block p-4 rounded-ui shrink-0 ${resuelto ? 'bg-ops-ok/10 text-ops-ok' : 'bg-ops-warn/10 text-ops-warn'}`}
            >
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-black font-syne text-ops-ink tracking-tight leading-tight">
                Revisión de inventario
              </h2>
              <p className="text-sm font-bold text-ops-muted mt-1">
                {resuelto
                  ? 'Sustituciones aplicadas: ya hay stock suficiente.'
                  : 'Algunos insumos no alcanzan para esta venta.'}
              </p>
            </div>
          </div>
          <button
            onClick={onCancel}
            aria-label={textos.volver}
            className="p-2 shrink-0 bg-ops-panel-2 dark:bg-ops-bg rounded-full text-ops-muted hover:text-ops-danger transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* LISTA DE PROBLEMAS */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-5 sm:px-8 pb-4 space-y-4">
          {resuelto && (
            <div className="p-6 bg-ops-ok/10 rounded-ui text-center font-bold text-ops-ok">
              {textos.resuelto}
            </div>
          )}
          {problemas.map((p) => {
            const agotado = p.severidad === 'agotado';
            const opciones = opcionesSustituto(p.requerido, p.productoId);
            return (
              // Fondo tenue y borde de color, como los demás avisos. Con el
              // fondo al 50 %, el renglón del stock —gris sobre rojo— casi no
              // se leía, y es justo el que dice cuánto falta.
              <div
                key={p.productoId}
                className={`p-4 sm:p-5 rounded-ui border-2 ${agotado ? 'border-ops-danger/40 bg-ops-danger/10' : 'border-ops-warn/40 bg-ops-warn/10'}`}
              >
                <div className="flex items-center justify-between gap-4 mb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {agotado ? (
                      <PackageX className="w-5 h-5 text-ops-danger shrink-0" />
                    ) : (
                      <TrendingDown className="w-5 h-5 text-ops-warn shrink-0" />
                    )}
                    <span className="font-black text-ops-ink truncate">
                      {p.nombre}
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-full shrink-0 ${agotado ? 'bg-ops-danger text-ops-danger-fg' : 'bg-ops-warn text-ops-danger-fg'}`}
                  >
                    {agotado ? 'Agotado' : 'Bajo mínimo'}
                  </span>
                </div>
                <p className="text-xs font-bold text-ops-muted mb-3">
                  Requiere {formatoCantidad(p.requerido, p.unidad)} · en stock{' '}
                  {formatoCantidad(p.stock, p.unidad)} · quedaría{' '}
                  <span className={agotado ? 'text-ops-danger' : ''}>
                    {formatoCantidad(p.resultante, p.unidad)}
                  </span>
                </p>
                {/* La etiqueta arriba y el desplegable a todo el ancho. En
                    la misma fila, «Sustituir por:» se partía en dos y el
                    desplegable, `flex-1` sin `min-w-0`, medía lo que su opción
                    más larga y se salía de la tarjeta. */}
                <label className="block text-xs font-black text-ops-muted dark:text-ops-ink">
                  <span className="flex items-center gap-2 mb-1.5">
                    <ArrowRightLeft className="w-4 h-4 shrink-0" /> Sustituir
                    por
                  </span>
                  <select
                    value={subs[String(p.productoId)] ?? ''}
                    onChange={(e) => setSustituto(p.productoId, e.target.value)}
                    className="block w-full min-w-0 bg-white dark:bg-ops-bg border-2 border-ops-field rounded-ui px-3 py-2 font-bold text-ops-ink outline-none focus:border-ops-danger"
                  >
                    <option value="">— mantener {p.nombre} —</option>
                    {opciones.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.nombre} ({formatoCantidad(o.stock, o.unidad)})
                      </option>
                    ))}
                  </select>
                </label>
                {opciones.length === 0 && (
                  <p className="text-[11px] font-bold text-ops-muted mt-2">
                    No hay otro producto con stock suficiente para sustituir.
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* FOOTER */}
        <div className="flex flex-col sm:flex-row gap-3 p-5 sm:p-8 pt-4 sm:pt-4 shrink-0 border-t border-ops-border">
          <button
            onClick={onCancel}
            className="flex-1 py-4 bg-ops-panel-2 dark:bg-ops-bg hover:bg-ops-panel-2 dark:hover:bg-ops-border text-ops-muted dark:text-ops-ink font-black rounded-ui transition-all"
          >
            {textos.volver}
          </button>
          <button
            onClick={() => onConfirmar(subs)}
            className={`flex-1 py-4 font-black rounded-ui shadow-lg transition-all active:scale-95 ${
              resuelto
                ? 'bg-ops-ok text-ops-ok-fg'
                : hayAgotados
                  ? 'bg-ops-danger text-ops-danger-fg'
                  : 'bg-ops-warn text-ops-danger-fg'
            }`}
          >
            {resuelto ? textos.listo : textos.seguir}
          </button>
        </div>
      </div>
    </div>
  );
}
