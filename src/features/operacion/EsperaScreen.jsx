import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ShieldOff, LogOut, Clock, DoorOpen, LogIn } from 'lucide-react';
import { useSessionStore } from '../../store/useSessionStore';
import { useAppStore } from '../../store/useAppStore';
import { getCapacidades, tieneFlag } from '../../lib/Permisos';
import { horaBase, formatoLocal } from '../../lib/Reloj';
import { estaDentro } from '../../lib/Asistencias';
import AbrirTurnoModal from '../dashboard/AbrirTurnoModal';

// Quién puede ABRIR la caja desde /espera: flag 'abre_caja' (Proyecto L).
// Gestión hace bypass de TurnoRoute (no llega aquí), pero el flag la cubre por
// defensa. El resto del staff espera a que alguien con el flag abra el turno.
export default function EsperaScreen() {
  const { empleadoActivo, cerrarSesionEmpleado, getRutaInicial, faltaMarca } =
    useSessionStore();
  const { turnos, roles_permisos, asistencias, asistenciasCargadas } =
    useAppStore();
  const navigate = useNavigate();

  const [abriendo, setAbriendo] = useState(false);

  const rol = empleadoActivo?.rol || empleadoActivo?.puesto || '';
  const puedeAbrirCaja = tieneFlag(
    getCapacidades(rol, roles_permisos),
    'abre_caja',
  );

  // En cuanto se abra el turno, redirigir automáticamente.
  useEffect(() => {
    const turnoAbierto = (turnos || []).some((t) => t.estado === 'abierto');
    if (turnoAbierto) {
      navigate(getRutaInicial(), { replace: true });
    }
  }, [turnos, navigate, getRutaInicial]);

  // La entrada con la que esta persona está dentro (H54). Con ella la espera
  // le dice desde qué hora cuenta su día y le ofrece marcar la salida: quien
  // cierra la caja cae aquí y a veces ya se va.
  const entrada = empleadoActivo
    ? estaDentro(asistencias, empleadoActivo.id)
    : null;
  const horaDeEntrada = entrada
    ? formatoLocal(
        new Date(entrada.fecha_hora),
        { hour: '2-digit', minute: '2-digit' },
        { tipo: 'hora' },
      )
    : null;

  // La salida se marca en el reloj, con su PIN, y no aquí: así sigue valiendo
  // el candado de jornada y su autorización (diseño H54 §4).
  const handleMarcarSalida = () => navigate('/checador?marca=salida');

  const handleSalir = () => {
    cerrarSesionEmpleado();
    navigate('/checador', { replace: true });
  };

  // La pared (H54): sin entrada no se espera ni se abre la caja. Se decide
  // sólo con las marcas ya cargadas, nunca por ausencia.
  if (empleadoActivo && asistenciasCargadas && faltaMarca()) {
    return <Navigate to="/checador?falta=entrada" replace />;
  }

  return (
    <div className="min-h-screen bg-ops-panel-2 dark:bg-ops-bg flex flex-col items-center justify-center p-6 transition-colors duration-lenta relative">
      {/* Dot grid */}
      <div
        className="absolute inset-0 opacity-[0.03] dark:opacity-[0.05] pointer-events-none"
        style={{
          backgroundImage:
            'radial-gradient(circle at 2px 2px, currentColor 1px, transparent 0)',
          backgroundSize: '32px 32px',
        }}
      />

      <div className="relative z-10 max-w-md w-full text-center space-y-8">
        {/* Ícono animado */}
        <div className="flex justify-center">
          <div className="relative">
            <div className="w-32 h-32 bg-ops-warn/15 rounded-full flex items-center justify-center border-2 border-ops-warn/30">
              <ShieldOff className="w-16 h-16 text-ops-warn" />
            </div>
            {/* Pulso */}
            <div className="absolute inset-0 rounded-full border-2 border-ops-warn/30 animate-ping opacity-30" />
          </div>
        </div>

        {/* Saludo */}
        <div className="space-y-2">
          <p className="text-[10px] font-black text-ops-muted uppercase tracking-widest">
            Bienvenido
          </p>
          <h1 className="text-4xl font-black font-syne text-ops-ink">
            {empleadoActivo?.nombre || 'Empleado'}
          </h1>
          <span className="inline-block text-[10px] font-black uppercase tracking-widest px-3 py-1.5 bg-ops-accent/15 text-ops-accent rounded-full">
            {empleadoActivo?.rol || 'Operativo'}
          </span>
        </div>

        {/* Card de estado: panel activo (puede abrir caja) o espera pasiva */}
        {puedeAbrirCaja ? (
          <div className="bg-white dark:bg-ops-panel rounded-ui-lg border-2 border-ops-ok/30 p-8 shadow-xl space-y-5">
            <div className="flex items-center justify-center gap-3">
              <DoorOpen className="w-5 h-5 text-ops-ok" />
              <p className="text-sm font-black text-ops-ok uppercase tracking-widest">
                Abrir turno de caja
              </p>
            </div>
            <p className="text-ops-muted font-bold text-sm leading-relaxed">
              No hay una caja abierta. Cuenta el fondo y abre el turno para
              empezar a operar.
            </p>

            {/* El mismo cuadro del Panel (0.3.19). Aquí se tecleaba un total
                sin contarlo, y así se podía saltar el conteo de ayer. Al abrir,
                el efecto de arriba ve el turno y lleva a la ruta del rol. */}
            <button
              onClick={() => setAbriendo(true)}
              className="w-full bg-ops-ok text-ops-ok-fg font-black py-4 rounded-ui active:scale-95 transition-all shadow-lg shadow-ops-ok/30 flex items-center justify-center gap-2"
            >
              <DoorOpen className="w-5 h-5" /> Abrir caja
            </button>
          </div>
        ) : (
          <div className="bg-white dark:bg-ops-panel rounded-ui-lg border-2 border-ops-warn/30 p-8 shadow-xl space-y-4">
            <div className="flex items-center justify-center gap-3">
              <div className="w-3 h-3 rounded-full bg-ops-warn animate-pulse" />
              <p className="text-sm font-black text-ops-warn uppercase tracking-widest">
                Turno de caja cerrado
              </p>
            </div>
            <p className="text-ops-muted font-bold text-base leading-relaxed">
              {horaDeEntrada
                ? `Tu entrada quedó registrada a las ${horaDeEntrada}. `
                : ''}
              Tus pantallas se abren en cuanto el cajero o el gerente abra la
              caja.
            </p>
            <div className="flex items-center justify-center gap-2 text-ops-muted">
              <Clock className="w-4 h-4" />
              <span className="text-xs font-bold">
                Esperando apertura de caja...
              </span>
            </div>
          </div>
        )}

        {/* Reloj actual */}
        <p className="text-5xl font-black font-syne text-ops-muted dark:text-ops-border tabular-nums">
          {formatoLocal(
            horaBase(),
            {
              hour: '2-digit',
              minute: '2-digit',
            },
            { tipo: 'hora' },
          )}
        </p>

        {entrada && (
          <button
            onClick={handleMarcarSalida}
            className="flex items-center gap-2 mx-auto px-6 py-3 rounded-ui border-2 border-ops-border text-ops-ink font-bold hover:border-ops-accent transition-all active:scale-95"
          >
            <LogIn className="w-4 h-4 rotate-180" />
            Marcar mi salida
          </button>
        )}

        {/* Botón salir */}
        <button
          onClick={handleSalir}
          className="flex items-center gap-2 mx-auto px-6 py-3 rounded-ui border-2 border-ops-border text-ops-muted font-bold hover:border-ops-danger/30 dark:hover:border-ops-danger hover:text-ops-danger dark:hover:text-ops-danger transition-all active:scale-95"
        >
          <LogOut className="w-4 h-4" />
          No soy yo, volver al checador
        </button>
      </div>

      {abriendo && <AbrirTurnoModal onClose={() => setAbriendo(false)} />}
    </div>
  );
}
