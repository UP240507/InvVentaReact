// La tarjeta del PIN operativo en Mi perfil (0.3.8, el salvavidas).
//
// Sólo para las cuentas que entran con contraseña (`elevado`): el dueño, el
// gerente y los cargos administrativos que pueden operar (D9). Con ese PIN
// entran a las pantallas de mesero, con las capacidades de su puesto.
//
// El PIN no se enseña una vez guardado: se ve «activo» y se cambia o se quita.
import { useState } from 'react';
import { Hash } from 'lucide-react';
import { guardarPinOperativo, PIN_OPERATIVO } from '../../api/pinOperativo';

export default function PinOperativo({ persona, activo, onGuardado }) {
  const [editando, setEditando] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const guardar = async (valor) => {
    setGuardando(true);
    setError('');
    const r = await guardarPinOperativo({ persona, pin: valor });
    setGuardando(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setEditando(false);
    setPin('');
    onGuardado?.(!!valor);
  };

  return (
    <div className="md:col-span-2 bg-white dark:bg-adm-panel border-2 border-adm-border p-6 rounded-ui-lg">
      <div className="flex items-center gap-4">
        <div className="bg-adm-accent/10 p-2.5 rounded-ui shrink-0">
          <Hash className="w-5 h-5 text-adm-accent" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-black text-adm-ink">PIN operativo</p>
          <p className="text-xs font-bold text-adm-muted">
            {/* El del dueño además firma (H93); el de un empleado, no. */}
            {persona?.esEmpleado
              ? 'Para entrar a tomar mesas con tu PIN, sin la administración y con los permisos de tu puesto.'
              : 'Con él firmas el corte, autorizas descuentos y entras a tomar mesas sin la administración.'}{' '}
            {activo ? 'Lo tienes activo.' : 'No tienes uno.'}
          </p>
        </div>
        {!editando && (
          <button
            type="button"
            onClick={() => setEditando(true)}
            className="px-4 py-2 rounded-ui border-2 border-adm-border font-bold text-adm-ink hover:border-adm-accent shrink-0"
          >
            {activo ? 'Cambiar' : 'Poner'}
          </button>
        )}
      </div>

      {editando && (
        <form
          className="mt-4 flex flex-wrap gap-3 items-start"
          onSubmit={(e) => {
            e.preventDefault();
            guardar(pin);
          }}
        >
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            aria-label="PIN operativo nuevo"
            placeholder="Seis dígitos"
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, ''));
              setError('');
            }}
            className="w-40 px-4 py-2.5 bg-adm-bg border-2 border-adm-field rounded-ui font-bold text-adm-ink outline-none focus:border-adm-accent tracking-[0.4em]"
          />
          <button
            type="submit"
            disabled={!PIN_OPERATIVO.test(pin) || guardando}
            className="px-4 py-2.5 rounded-ui bg-adm-accent text-adm-accent-fg font-black disabled:opacity-40"
          >
            {guardando ? 'Guardando…' : 'Guardar PIN'}
          </button>
          {activo && (
            <button
              type="button"
              disabled={guardando}
              onClick={() => guardar('')}
              className="px-4 py-2.5 rounded-ui border-2 border-adm-danger/40 text-adm-danger font-bold"
            >
              Quitar
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditando(false);
              setPin('');
              setError('');
            }}
            className="px-4 py-2.5 rounded-ui font-bold text-adm-muted"
          >
            Cancelar
          </button>
          {error && (
            <p
              role="alert"
              className="w-full text-sm font-bold text-adm-danger"
            >
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
