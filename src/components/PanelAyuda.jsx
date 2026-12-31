// ─── LA AYUDA (Chris, 31-dic) ────────────────────────────────────────────────
// Los textos viven en `lib/Ayuda.js`; aquí sólo se pintan.
//
// ── DÓNDE SE ABRE, QUE ES LO QUE LA HACE SERVIR ─────────────────────────────
// Con ancho ocupa el lugar del menú, no encima de la pantalla: los pasos dicen
// «toca Traspasar cuenta», y ese botón tiene que estar a la vista mientras se
// leen. Los cuadros que se abren desde un paso se centran en lo que queda libre
// (`html[data-ayuda] .velo`, en index.css).
//
// En el teléfono es una hoja abajo, sin velo: arriba se sigue tocando la
// pantalla. No flota: la pantalla se acorta. Flotando, la última fila de mesas
// quedaba debajo y no había forma de subirla (flujo 28). Va por DEBAJO de las
// demás hojas (z-40), porque un paso puede abrir una, y de la barra «Ver
// comanda» (z-36), que es un paso.
//
// ── QUÉ RECUERDA ────────────────────────────────────────────────────────────
// La tarea abierta no se cierra al cambiar de pantalla: «Abrir una mesa»
// empieza en La Mesa y termina en La Caja.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Keyboard, Search, X } from 'lucide-react';
import { useShellStore } from '../store/useShellStore';
import { usePermisos } from '../hooks/usePermisos';
import { useAcoplado } from '../hooks/useAcoplado';
import { useCierreConEscape } from '../hooks/useCierreConEscape';
import { cartaDeRuta, tituloDeRuta } from '../lib/Navegacion';
import {
  ayudaDe,
  ayudaVisible,
  buscarAyuda,
  buscarTarea,
  porGrupo,
  textoDePaso,
} from '../lib/Ayuda';

const TONO = {
  ok: 'border-ops-ok',
  danger: 'border-ops-danger',
  warn: 'border-ops-warn',
  accent: 'border-ops-accent',
};

export default function PanelAyuda(props) {
  const abierta = useShellStore((s) => s.ayudaAbierta);
  // Cerrada se desmonta: nada de esto tiene por qué recalcularse en una caja
  // que lleva ocho horas abierta.
  return abierta ? <Panel {...props} /> : null;
}

function Panel({ onVerAtajos }) {
  const cerrar = useShellStore((s) => s.cerrarAyuda);
  const tareaId = useShellStore((s) => s.ayudaTarea);
  const verTarea = useShellStore((s) => s.verTareaDeAyuda);
  const { pathname } = useLocation();
  const { puedeVerRuta, flag } = usePermisos();
  const acoplado = useAcoplado();
  const [consulta, setConsulta] = useState('');

  useCierreConEscape(cerrar, true);

  useEffect(() => {
    if (!acoplado) return undefined;
    document.documentElement.dataset.ayuda = 'abierta';
    return () => {
      delete document.documentElement.dataset.ayuda;
    };
  }, [acoplado]);

  const visibles = ayudaVisible(puedeVerRuta, flag);
  const aqui = ayudaDe(visibles, pathname);
  const abierta = tareaId ? buscarTarea(visibles, tareaId) : null;
  const buscando = consulta.trim() !== '';
  const hallados = buscando ? buscarAyuda(visibles, consulta, pathname) : [];
  const nombreAqui =
    cartaDeRuta(pathname)?.nombre || tituloDeRuta(pathname) || '';
  const titulo = abierta?.pantalla.nombre || nombreAqui;

  const renglon = (tarea, pantalla) => (
    <li key={tarea.id}>
      <button
        type="button"
        onClick={() => verTarea(tarea.id)}
        className="w-full min-h-11 py-2 flex items-center justify-between gap-3 text-left font-semibold text-[15px] leading-snug hover:text-adm-accent transition-colors"
      >
        <span className="min-w-0">{tarea.titulo}</span>
        <span className="flex items-center gap-1 shrink-0 text-sm font-medium text-adm-muted">
          {pantalla}
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </span>
      </button>
    </li>
  );
  const lista = 'divide-y divide-adm-border';
  const rotulo = 'text-xs font-semibold text-adm-muted';

  return (
    <aside
      aria-label="Ayuda"
      data-figura={acoplado ? 'ayuda-acoplada' : 'ayuda-hoja'}
      className={`flex flex-col bg-adm-panel text-adm-ink font-figtree ${
        acoplado
          ? 'w-[360px] shrink-0 h-full border-r border-adm-border relative z-[160]'
          : `order-last w-full shrink-0 relative z-[35] ${
              // Leyendo un paso, arriba queda media pantalla para hacerlo.
              // Eligiendo no hay nada que tocar allá: la lista se ve casi toda.
              abierta ? 'h-[50dvh]' : 'h-[80dvh]'
            } rounded-t-[28px] border-t border-adm-border shadow-2xl overflow-hidden animate-in slide-in-from-bottom`
      }`}
    >
      <div className="h-14 shrink-0 pl-5 pr-2 flex items-center justify-between border-b border-adm-border">
        <h2 className="font-fraunces font-bold text-lg truncate">
          {titulo ? `Ayuda de ${titulo}` : 'Ayuda'}
        </h2>
        <button
          type="button"
          onClick={cerrar}
          aria-label="Cerrar la ayuda"
          className="w-11 h-11 grid place-items-center rounded-ui text-adm-muted hover:text-adm-ink"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {abierta ? (
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-5 pt-1 pb-6 max-lg:pb-24">
          <button
            type="button"
            onClick={() => verTarea(null)}
            className="min-h-11 -ml-1 inline-flex items-center gap-1 text-sm font-semibold text-adm-muted hover:text-adm-ink"
          >
            <ChevronLeft className="w-4 h-4" /> Toda la ayuda
          </button>
          <h3 className="font-fraunces font-bold text-xl leading-tight mt-1">
            {abierta.tarea.titulo}
          </h3>
          <ol className="mt-4 space-y-4">
            {abierta.tarea.pasos.map((paso, i) => (
              <li key={i} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="w-7 h-7 shrink-0 rounded-full bg-adm-cobro text-adm-cobro-fg grid place-items-center text-sm font-bold"
                >
                  {i + 1}
                </span>
                <span className="pt-0.5 font-medium leading-snug">
                  {textoDePaso(paso, acoplado)}
                </span>
              </li>
            ))}
          </ol>
          {abierta.tarea.nota && (
            <p className="mt-5 p-3.5 rounded-ui bg-adm-bg text-[15px] leading-snug">
              {abierta.tarea.nota}
            </p>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-5 pt-4 pb-6 max-lg:pb-24 space-y-5">
          <p className="text-[15px] leading-snug">
            {aqui
              ? aqui.para
              : 'Esta pantalla todavía no tiene sus pasos escritos. Aquí están los de las demás.'}
          </p>
          <label className="flex items-center gap-2 h-11 px-3 rounded-ui border border-adm-field focus-within:border-adm-accent">
            <Search className="w-4 h-4 shrink-0 text-adm-muted" />
            <input
              type="search"
              value={consulta}
              onChange={(e) => setConsulta(e.target.value)}
              aria-label="Buscar en toda la ayuda"
              placeholder="Buscar en toda la ayuda"
              className="sin-cruz-nativa flex-1 min-w-0 bg-transparent outline-none text-base placeholder:text-adm-muted"
            />
          </label>

          {buscando ? (
            hallados.length > 0 ? (
              <ul className={lista}>
                {hallados.map(({ tarea, pantalla }) =>
                  renglon(tarea, pantalla === aqui ? null : pantalla.nombre),
                )}
              </ul>
            ) : (
              <p className="text-[15px] text-adm-muted">
                No hay nada con esas palabras. Prueba con una sola, como mesa o
                cuenta.
              </p>
            )
          ) : (
            <>
              {(aqui ? porGrupo(aqui.tareas) : []).map((g) => (
                <section key={g.titulo}>
                  {g.titulo && <h3 className={rotulo}>{g.titulo}</h3>}
                  <ul className={lista}>
                    {g.tareas.map((t) => renglon(t, null))}
                  </ul>
                </section>
              ))}
              {!aqui &&
                visibles.map((p) => (
                  <section key={p.ruta}>
                    <h3 className={rotulo}>
                      {p.nombre} · {p.modulo}
                    </h3>
                    <ul className={lista}>
                      {p.tareas.map((t) => renglon(t, null))}
                    </ul>
                  </section>
                ))}
              {aqui?.colores && (
                <section>
                  <h3 className={rotulo}>Qué dicen los colores</h3>
                  <ul className="mt-2 grid grid-cols-2 gap-2 text-sm font-medium">
                    {aqui.colores.map((c) => (
                      <li key={c.texto} className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`w-3 h-3 border-2 ${TONO[c.tono]}`}
                        />
                        {c.texto}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {acoplado && (
                <button
                  type="button"
                  onClick={onVerAtajos}
                  className="min-h-11 inline-flex items-center gap-2 text-sm font-semibold text-adm-muted hover:text-adm-ink"
                >
                  <Keyboard className="w-4 h-4" /> Atajos del teclado
                </button>
              )}
            </>
          )}
        </div>
      )}
    </aside>
  );
}
