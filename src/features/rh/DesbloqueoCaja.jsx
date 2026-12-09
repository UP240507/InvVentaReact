// El candado de la caja: volver a la administración (0.3.8, diseño 04-dic §3).
//
// Cuando la sesión del PIN de alguien acaba en la caja, la caja no vuelve sola
// a la cuenta del dueño: se queda en el checador (ver `cajaBloqueada` en
// `useSessionStore`). Desde aquí sale con el PIN de alguien con `gestion` o con
// la contraseña de la cuenta del aparato, «para evitar intentos de cualquier
// cosa» (Chris, 04-dic).
//
// Un solo campo y no dos pestañas: el que teclea sabe si lo suyo es un PIN o
// una contraseña, y la caja también (sólo dígitos, de 4 a 6, es un PIN). La
// contraseña necesita red; el PIN no.
import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { OpsModal, OpsButton } from '../../components/ui/Ops';
import { comprobarDesbloqueo } from '../../api/desbloquearCaja';
import { useAppStore } from '../../store/useAppStore';
import { useSessionStore } from '../../store/useSessionStore';
import { horaBase } from '../../lib/Reloj';

const ES_PIN = /^\d{4,6}$/;

export default function DesbloqueoCaja({ onClose, onAbierta }) {
  const [valor, setValor] = useState('');
  const [error, setError] = useState('');
  const [probando, setProbando] = useState(false);

  const entrar = async (e) => {
    e?.preventDefault?.();
    if (probando) return;
    setProbando(true);
    setError('');
    const quien = await comprobarDesbloqueo(valor).catch(() => null);
    setProbando(false);
    if (!quien) {
      setValor('');
      setError(
        ES_PIN.test(valor.trim())
          ? 'PIN inválido o sin permiso de administración.'
          : 'Contraseña incorrecta, o sin red para comprobarla.',
      );
      return;
    }
    useSessionStore.getState().desbloquearCaja();
    useAppStore.getState().registrarAuditoria?.({
      fecha: horaBase().toISOString(),
      usuario: quien,
      accion: 'CAJA_DESBLOQUEADA',
      modulo: 'Caja',
      nivel: 'info',
      detalles: `${quien} abrió la administración en la caja.`,
    });
    onAbierta?.();
  };

  return (
    <OpsModal
      titulo="Administración"
      icono={ShieldCheck}
      onClose={onClose}
      ancho="max-w-sm"
      as="form"
      onSubmit={entrar}
      pie={
        <>
          <OpsButton className="flex-1" onClick={onClose}>
            Cancelar
          </OpsButton>
          <OpsButton
            type="submit"
            variante="primario"
            className="flex-1"
            disabled={!valor.trim() || probando}
          >
            {probando ? 'Comprobando…' : 'Entrar'}
          </OpsButton>
        </>
      }
    >
      <label className="block text-sm font-bold text-ops-muted mb-2">
        PIN de un encargado o contraseña del dueño
      </label>
      <input
        type="password"
        autoFocus
        autoComplete="off"
        aria-label="PIN o contraseña"
        value={valor}
        onChange={(e) => {
          setValor(e.target.value);
          setError('');
        }}
        className="w-full px-4 py-3 bg-ops-bg border-2 border-ops-border rounded-ui font-bold text-ops-ink outline-none focus:border-ops-accent"
      />
      {error && (
        <p role="alert" className="mt-2 text-sm font-bold text-ops-danger">
          {error}
        </p>
      )}
    </OpsModal>
  );
}
