// La franja de conexión y su panel (0.3.20). En su propio renglón y no
// flotando: flotando tapaba "Pedir Cuenta" en el teléfono (H68).
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { RefreshCw, RotateCw, WifiOff } from 'lucide-react';
import { Modal, Button } from './ui';
import { useEstadoDeConexion } from '../hooks/useHayInternet';
import { usePermisos } from '../hooks/usePermisos';
import { useAppStore } from '../store/useAppStore';
import { useConexionStore } from '../store/useConexionStore';
import { useSyncStore } from '../store/useSyncStore';
import { ponerseAlDia } from '../store/ponerseAlDia';
import { comprobar, estadoDeConexion } from '../lib/Conexion';
import { formatoLocal } from '../lib/Reloj';
import { contestaLaCaja, recargar } from '../lib/Recargar';

const horaCorta = (ms) =>
  formatoLocal(new Date(ms), { hour: 'numeric', minute: '2-digit' });

export default function FranjaConexion() {
  const { estado, desde } = useEstadoDeConexion();
  const puesta = useConexionStore((s) => s.puesta);
  const panel = useConexionStore((s) => s.panel);
  const abrirPanel = useConexionStore((s) => s.abrirPanel);
  const porSubir = Number(useSyncStore((s) => s.pendingTasks)) || 0;

  const sinInternet = estado === 'sin_internet';
  const cola = porSubir > 0 ? ` · ${porSubir} por subir` : '';
  let texto = null;
  if (sinInternet)
    texto = `Sin internet desde las ${horaCorta(desde)} · puedes seguir trabajando${cola}`;
  else if (puesta === 'corriendo') texto = `Poniéndose al día${cola}`;
  else if (puesta === 'fallo')
    texto = 'No se pudo poner al día · Toca para reconectar';

  const Icono = sinInternet ? WifiOff : RefreshCw;
  return (
    <>
      {texto && (
        <button
          type="button"
          onClick={abrirPanel}
          data-franja-conexion={sinInternet ? 'sin_internet' : puesta}
          className="relative z-[45] w-full shrink-0 min-h-11 bg-adm-ink dark:bg-adm-panel text-adm-bg dark:text-adm-ink px-4 py-1.5 flex items-center justify-center gap-3 text-sm font-bold text-left"
        >
          <Icono
            className="w-4 h-4 text-adm-warn shrink-0"
            aria-hidden="true"
          />
          <span role="status">{texto}</span>
        </button>
      )}
      {panel && <PanelConexion sinInternet={sinInternet} porSubir={porSubir} />}
    </>
  );
}

function PanelConexion({ sinInternet, porSubir }) {
  const cerrar = useConexionStore((s) => s.cerrarPanel);
  const { persona } = usePermisos();
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [mensaje, setMensaje] = useState('');

  const anotar = (que) =>
    useAppStore.getState().registrarAuditoria({
      usuario: persona?.nombre,
      modulo: 'Conexión',
      nivel: 'info',
      ...que,
    });

  const reconectar = async () => {
    setOcupado(true);
    setMensaje('');
    // Estando sin internet hacen falta dos aciertos para darlo por vuelto.
    let hay = await comprobar();
    if (hay && estadoDeConexion().estado === 'sin_internet')
      hay = await comprobar();
    const listo = hay && (await ponerseAlDia());
    await anotar({
      accion: 'RECONEXION_MANUAL',
      detalles: listo
        ? 'Tocó Reconectar y quedó al día.'
        : `Tocó Reconectar y no se pudo: ${hay ? 'había internet' : 'sin internet'}.`,
    });
    setOcupado(false);
    if (listo) return cerrar();
    setFallo(hay);
    setMensaje(
      hay
        ? 'Hay internet, pero no se pudo poner al día.'
        : 'Todavía no hay internet. Se reconecta solo en cuanto vuelva.',
    );
  };

  const recargarSistema = async () => {
    setOcupado(true);
    setMensaje('');
    if (!(await contestaLaCaja())) {
      setOcupado(false);
      return setMensaje(
        'La caja no contesta: si recargas ahora, este aparato se queda sin la app. Acércate a la caja e intenta de nuevo.',
      );
    }
    await anotar({
      accion: 'RECARGA_MANUAL',
      detalles: `Recargó el sistema con ${porSubir} por subir.`,
    });
    recargar();
  };

  return (
    <Modal
      titulo="Conexión"
      onClose={cerrar}
      ancho="max-w-sm"
      pie={
        <>
          {fallo && !sinInternet && (
            <Button
              variante="secundario"
              className="flex-1"
              icono={RotateCw}
              disabled={ocupado}
              onClick={recargarSistema}
            >
              Recargar sistema
            </Button>
          )}
          <Button
            className="flex-1"
            icono={RefreshCw}
            disabled={ocupado}
            onClick={reconectar}
          >
            {ocupado ? 'Un momento…' : 'Reconectar'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-adm-ink">
        {sinInternet
          ? 'No hay internet. Puedes seguir trabajando: todo se guarda aquí y sube solo al volver.'
          : 'Hay internet.'}
      </p>
      <p className="text-sm text-adm-muted">
        {porSubir > 0
          ? `Falta subir ${porSubir === 1 ? '1 cambio' : `${porSubir} cambios`}. No se pierde nada, ni al recargar.`
          : 'No queda nada por subir.'}
      </p>
      {mensaje && (
        <p role="alert" className="text-sm font-bold text-adm-danger">
          {mensaje}
        </p>
      )}
    </Modal>
  );
}

/** El reloj y la espera van fuera del marco de la app. */
export function FranjaConexionSuelta() {
  const { pathname } = useLocation();
  if (!['/checador', '/espera'].includes(pathname)) return null;
  return <FranjaConexion />;
}
