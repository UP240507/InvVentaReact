// Recados.jsx — pasar un recado y recibirlo (0.3.8; diseño 04-dic §6).
//
// Dos piezas. `ModalRecado` lo pasa: cuatro mensajes fijos de un toque, más un
// texto libre opcional. `BandejaRecados` lo recibe: vive en el marco de la app
// (SidebarLayout), así que el mesero lo ve en cualquier pantalla, y suena al
// llegar uno nuevo.
//
// La lógica de a quién va y cuándo se escala está en `lib/Recados.js`.
import { useEffect, useRef, useState } from 'react';
import { MessageSquare, X, Check } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { usePermisos } from '../../hooks/usePermisos';
import { useCierreConEscape } from '../../hooks/useCierreConEscape';
import {
  TIPOS_RECADO,
  paraQuien,
  recadosParaMi,
  estaEscalado,
  escalaSeg,
  textoDeRecado,
} from '../../lib/Recados';
import { asignacionesVigentes, zonaDe } from '../../lib/Zonas';
import { desbloquear, sonarRecado } from '../../lib/Campana';
import { horaBaseMs } from '../../lib/Reloj';

// Un recado que esperó a que volviera el internet llega tarde: se dice cuánto.
const haceCuanto = (desde, ahora) => {
  const min = Math.floor((ahora - new Date(desde).getTime()) / 60_000);
  return min >= 1 ? ` · hace ${min} min` : '';
};

const nombreCorto = (p) => String(p?.nombre || '').trim() || 'Sistema';

/**
 * El cuadro para pasar un recado.
 *
 * @param {object}   p
 * @param {object}   p.mesa
 * @param {string}   [p.aviso]  la línea de arriba («Mesa 4 es de Diego…»)
 * @param {Function} p.onCerrar
 */
export function ModalRecado({ mesa, aviso, onCerrar }) {
  const { persona } = usePermisos();
  const pasarRecado = useAppStore((s) => s.pasarRecado);
  const showToast = useAppStore((s) => s.showToast);
  const turnos = useAppStore((s) => s.turnos);
  const configuracion = useAppStore((s) => s.configuracion);
  const asistencias = useAppStore((s) => s.asistencias);
  const staff = useAppStore((s) => s.staff);
  const [texto, setTexto] = useState('');
  useCierreConEscape(onCerrar, true);

  // Lo primero que se toca en el teléfono es este cuadro: aprovecharlo para
  // que el audio quede listo para cuando le pasen uno a este mesero.
  useEffect(() => {
    void desbloquear();
  }, []);

  const turnoAbierto = (turnos || []).find((t) => t.estado === 'abierto');
  const asignaciones = asignacionesVigentes({ turnoAbierto, configuracion });
  const para = paraQuien({ mesa, asignaciones, asistencias });
  const nombrePara = para
    ? (staff || []).find((s) => String(s.id) === String(para))?.nombre
    : null;

  const pasar = async (tipo) => {
    const nota = texto.trim();
    if (tipo === 'otro' && !nota) return;
    await pasarRecado({
      turno_id: turnoAbierto?.id ?? null,
      mesa_id: mesa.id,
      mesa_nombre: mesa.nombre,
      zona: zonaDe(mesa),
      tipo,
      texto: nota || null,
      de_nombre: nombreCorto(persona),
      para_id: para,
    });
    showToast?.(
      `Recado a ${nombrePara ? nombrePara.split(' ')[0] : 'quien atiende'}: ${mesa.nombre}`,
      'success',
    );
    onCerrar();
  };

  return (
    <div
      role="dialog"
      aria-label={`Pasar recado de ${mesa.nombre}`}
      className="fixed inset-0 velo z-[110] flex items-center justify-center p-4"
    >
      <div className="bg-ops-panel rounded-ui-lg border-2 border-ops-border p-5 max-w-sm w-full shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black font-syne text-ops-ink flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-ops-accent" /> Pasar recado
            </h2>
            {aviso && (
              <p className="text-sm text-ops-muted font-bold mt-1">{aviso}</p>
            )}
            <p className="text-xs text-ops-muted mt-1">
              Le llega a{' '}
              {nombrePara ? nombrePara : 'quien recibe los recados escalados'}.
            </p>
          </div>
          <button
            onClick={onCerrar}
            aria-label="Cerrar"
            className="w-11 h-11 -mr-2 -mt-2 shrink-0 flex items-center justify-center text-ops-muted hover:text-ops-ink"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value.slice(0, 200))}
          placeholder="Nota (opcional)"
          aria-label="Nota del recado"
          className="w-full bg-ops-panel-2 border-2 border-ops-field rounded-ui px-3 py-2.5 text-sm font-bold text-ops-ink outline-none focus:border-ops-accent"
        />

        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
          {TIPOS_RECADO.map((t) => (
            <button
              key={t.id}
              onClick={() => pasar(t.id)}
              className="py-3 rounded-ui bg-ops-accent text-ops-accent-fg font-black text-sm active:scale-95 transition-all"
            >
              {t.texto}
            </button>
          ))}
        </div>
        {texto.trim() && (
          <button
            onClick={() => pasar('otro')}
            className="w-full py-2.5 rounded-ui border-2 border-ops-border text-ops-ink font-bold text-sm"
          >
            Mandar sólo la nota
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Los recados que le tocan a quien opera, encima de cualquier pantalla.
 * Se vuelve a mirar cada cinco segundos: así un recado se escala solo aunque
 * nadie toque nada.
 */
export function BandejaRecados() {
  const { persona, cap } = usePermisos();
  const recados = useAppStore((s) => s.recados);
  const turnos = useAppStore((s) => s.turnos);
  const configuracion = useAppStore((s) => s.configuracion);
  const atenderRecado = useAppStore((s) => s.atenderRecado);
  const [ahora, setAhora] = useState(() => horaBaseMs());
  const vistos = useRef(null);

  useEffect(() => {
    const t = setInterval(() => setAhora(horaBaseMs()), 5000);
    return () => clearInterval(t);
  }, []);

  // El navegador no deja sonar sin un gesto: el primer toque en la app lo
  // habilita (ver `lib/Campana.js`).
  useEffect(() => {
    const alTocar = () => void desbloquear();
    window.addEventListener('pointerdown', alTocar, { once: true });
    return () => window.removeEventListener('pointerdown', alTocar);
  }, []);

  const turnoAbierto = (turnos || []).find((t) => t.estado === 'abierto');
  const segundos = escalaSeg(configuracion);
  const mios = recadosParaMi({
    recados,
    persona,
    cap,
    ahora,
    segundos,
    turnoId: turnoAbierto?.id,
  });

  // Suena cuando aparece uno que no estaba: uno nuevo, o uno que se acaba de
  // escalar hacia quien recibe escalados. Lo que ya estaba al montar no suena:
  // recargar la página no es un recado nuevo.
  const ids = mios.map((r) => r.id).join(',');
  useEffect(() => {
    const actuales = new Set(ids ? ids.split(',') : []);
    if (vistos.current) {
      const nuevo = [...actuales].some((id) => !vistos.current.has(id));
      if (nuevo) sonarRecado();
    }
    vistos.current = actuales;
  }, [ids]);

  if (mios.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Recados"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-80 z-[105] space-y-2"
    >
      {mios.map((r) => {
        const escalado =
          estaEscalado(r, ahora, segundos) &&
          String(r.para_id ?? '') !== String(persona?.id ?? '');
        return (
          <div
            key={r.id}
            className={`bg-ops-panel border-2 rounded-ui-lg p-3 shadow-2xl flex items-center gap-3 ${
              escalado ? 'border-ops-danger' : 'border-ops-accent'
            }`}
          >
            <MessageSquare
              className={`w-5 h-5 shrink-0 ${escalado ? 'text-ops-danger' : 'text-ops-accent'}`}
            />
            <div className="flex-1 min-w-0">
              <p className="font-black text-ops-ink text-sm truncate">
                {r.mesa_nombre}: {textoDeRecado(r)}
              </p>
              <p className="text-xs text-ops-muted truncate">
                De {r.de_nombre || 'alguien'}
                {haceCuanto(r.created_at, ahora)}
                {escalado ? ' · escalado' : ''}
              </p>
            </div>
            <button
              onClick={() => atenderRecado(r, nombreCorto(persona))}
              className="shrink-0 px-3 py-2 rounded-ui bg-ops-ok/15 text-ops-ok font-black text-xs flex items-center gap-1"
            >
              <Check className="w-4 h-4" /> Atendido
            </button>
          </div>
        );
      })}
    </div>
  );
}
