// src/components/AvisoSincronizado.jsx
//
// ── POR QUÉ NO ES UN TOAST ──────────────────────────────────────────────────
// Con conexión, la cola sube algo en casi cada toque. Hasta la 0.3.3 cada
// subida saltaba como notificación en medio de la pantalla («1 cambio
// sincronizado»), y en la barrida del 25-nov salía para todo. Chris: que sea
// una frase en la barra de arriba que se ilumine. Dice lo mismo, no tapa nada,
// y quien la busca la encuentra.
//
// ── CÓMO SE ILUMINA SIN ESTADO ──────────────────────────────────────────────
// La cola deja `ultimaSubida = { cantidad, en }`. El `key` cambia con `en`, así
// que React vuelve a montar la frase y la animación de `index.css`
// (`aviso-sync-brillo`) arranca de nuevo: brilla en el verde de «bien» de su
// familia y se apaga sola. Sin temporizador ni `setState` en un efecto.
//
// ── LO QUE NO ENSEÑA, A PROPÓSITO ───────────────────────────────────────────
// «Por subir». Cada cambio pasa por la cola un instante antes de subir, así que
// enseñarlo haría parpadear la barra en cada toque, que es justo lo que se
// quitó. Lo pendiente de verdad (sin internet, fallos) lo dicen los dos estados
// de abajo.
//
// ── ROJO Y ÁMBAR (H37, barrida del 01-dic) ──────────────────────────────────
// La barra de estado, que es donde se veía «N con error», sólo existe en la
// pantalla ancha. En el Redmi la nube seguía verde con cuatro ventas en la cola
// muerta, y nadie se enteró hasta mirar la caja. Ahora la nube cambia:
//   · roja con el número, si hay cambios con error (la cola muerta);
//   · ámbar con el número, si hay cambios esperando a que vuelva la red.
// El número se ve también en el teléfono: un icono de otro color solo no se
// distingue a la carrera. El error manda sobre la espera porque es lo único
// que pide que alguien haga algo; la espera se resuelve sola.
//
// Al tocarla abre el panel de conexión (0.3.20). La zona de toque es de 44 px
// aunque el dibujo mida 32.
import { CloudAlert, CloudCheck, CloudOff } from 'lucide-react';
import { useSyncStore } from '../store/useSyncStore';
import { useConexionStore } from '../store/useConexionStore';

const cambios = (n) => `${n} cambio${n === 1 ? '' : 's'}`;

function textoDeSubida(ultima) {
  if (!ultima) return 'Sincronizado';
  const n = Number(ultima.cantidad) || 0;
  return `${n} cambio${n === 1 ? '' : 's'} sincronizado${n === 1 ? '' : 's'}`;
}

/**
 * @param {'adm'|'ops'} familia  colores de administración u operación
 * @param {boolean}      compacto sólo el icono (teléfono); el texto queda para
 *                                el lector de pantalla y el `title`
 */
export default function AvisoSincronizado({
  familia = 'adm',
  compacto = false,
  className = '',
}) {
  const leida = useSyncStore((s) => s?.ultimaSubida ?? null);
  const abrirPanel = useConexionStore((s) => s.abrirPanel);
  const conError = Number(useSyncStore((s) => s?.deadTasks)) || 0;
  const esperando = Number(useSyncStore((s) => s?.esperandoRed)) || 0;
  // Sólo cuenta una subida bien formada: si alguien entrega otra cosa (un
  // simulacro del almacén que ignora el selector, por ejemplo), se queda en
  // «Sincronizado» en vez de pintar «undefined cambios».
  const ultima =
    leida && typeof leida.en === 'number' && Number(leida.cantidad) > 0
      ? leida
      : null;

  const ops = familia === 'ops';
  let estado, texto, numero, color, Icono;
  if (conError > 0) {
    estado = 'error';
    numero = conError;
    texto = `${cambios(conError)} con error`;
    color = ops ? 'text-ops-danger' : 'text-adm-danger';
    Icono = CloudAlert;
  } else if (esperando > 0) {
    estado = 'esperando';
    numero = esperando;
    texto = `${cambios(esperando)} esperando red`;
    color = ops ? 'text-ops-warn' : 'text-adm-warn';
    Icono = CloudOff;
  } else {
    estado = ultima ? 'subio' : 'inicio';
    numero = null;
    texto = textoDeSubida(ultima);
    color = ops ? 'text-ops-muted' : 'text-adm-muted';
    Icono = CloudCheck;
  }
  // Sólo brilla la subida; un aviso que pide atención no se apaga solo.
  const brilla = estado === 'subio';

  return (
    <button
      type="button"
      onClick={abrirPanel}
      key={brilla ? ultima.en : estado}
      data-aviso-sync={estado}
      title={texto}
      style={{
        '--brillo': ops ? 'var(--ops-ok)' : 'var(--adm-ok)',
      }}
      className={`inline-flex items-center gap-1.5 h-8 px-2 rounded-ui text-xs font-semibold whitespace-nowrap shrink-0 relative before:absolute before:-inset-y-1.5 before:-inset-x-1 before:content-[''] ${color} ${
        brilla ? 'aviso-sync-brillo' : ''
      } ${className}`}
    >
      <Icono className="w-4 h-4 shrink-0" aria-hidden="true" />
      {compacto && numero != null && (
        <span aria-hidden="true" className="tabular-nums">
          {numero}
        </span>
      )}
      <span className={compacto ? 'sr-only' : ''}>{texto}</span>
    </button>
  );
}
