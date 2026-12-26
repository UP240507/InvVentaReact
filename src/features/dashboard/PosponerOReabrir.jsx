// Posponer el cierre automático (D4) o reabrir uno que ya pasó (D7). Los dos
// los hace la misma gente: quien tiene `pospone_cierre`. Si quien opera ya se
// identificó y puede, no se le pide PIN otra vez.
import { useState } from 'react';
import { Modal, Button, Field, Input } from '../../components/ui';
import { autorizar } from '../../api/autorizar';
import { useIdentificado } from '../../hooks/useIdentificado';

export default function PosponerOReabrir({
  titulo,
  texto,
  boton,
  conMotivo = false,
  capacidad = 'pospone_cierre',
  onHacer,
  onCerrar,
}) {
  const nombre = useIdentificado(capacidad);
  const [pin, setPin] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const listo =
    !enviando &&
    (nombre || pin !== '') &&
    (!conMotivo || motivo.trim().length >= 5);

  const enviar = async (e) => {
    e.preventDefault();
    if (!listo) return;
    setEnviando(true);
    setError('');
    const quien =
      nombre || (await autorizar({ pin, flag: capacidad }))?.nombre || null;
    if (!quien) {
      setPin('');
      setEnviando(false);
      return setError('Ese PIN no puede hacerlo.');
    }
    const hecho = await onHacer({ usuario: quien, motivo: motivo.trim() });
    setEnviando(false);
    if (hecho === false)
      return setError('No se pudo guardar. Intenta de nuevo.');
    onCerrar();
  };

  return (
    <Modal
      as="form"
      onSubmit={enviar}
      titulo={titulo}
      onClose={onCerrar}
      ancho="max-w-sm"
      pie={
        <>
          <Button variante="secundario" className="flex-1" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" className="flex-1" disabled={!listo}>
            {boton}
          </Button>
        </>
      }
    >
      <p className="text-sm text-adm-ink">{texto}</p>
      {conMotivo && (
        <Field label="Motivo">
          <Input
            aria-label="Motivo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Llegó más gente"
          />
        </Field>
      )}
      {!nombre && (
        <Field label="PIN">
          <Input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            aria-label="PIN de quien autoriza"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
      )}
      {error && (
        <p role="alert" className="text-sm font-bold text-adm-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
