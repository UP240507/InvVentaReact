// H52 (D4 y D5): las marcas del reloj cuya hora hay que revisar.
//
// Dos razones para estar aquí:
//   - `sin_verificar`: el aparato no tenía la hora de la base (abrió sin red
//     y nunca habló con ella), así que la marca lleva la hora del teléfono;
//   - `dudosa`: la base la recibió con una hora en el futuro.
//
// Quien lleva la nómina (gerente o dueño) la deja como está ("Está bien") o
// le corrige la hora. Es administrativo: PIN de gestión y motivo, y la base
// deja en Auditoría la hora de antes y la nueva (`ajustar_asistencia`). La
// marca no se puede cambiar por otro camino: la RLS ya no deja.
import { useMemo, useState } from 'react';
import { Clock, Check, Pencil } from 'lucide-react';
import { supabase } from '../../api/supabase';
import { autorizar } from '../../api/autorizar';
import { useAppStore } from '../../store/useAppStore';
import { useSyncStore } from '../../store/useSyncStore';
import { localDB } from '../../store/localDB';
import { porRevisar } from '../../lib/Marcas';
import {
  formatoLocal,
  partesDelLocal,
  instanteDelLocal,
} from '../../lib/Reloj';
import {
  Button,
  Chip,
  Field,
  Input,
  Textarea,
  Modal,
} from '../../components/ui';

const RAZON = {
  sin_verificar: 'Se marcó sin la hora de la base (aparato sin red)',
  dudosa: 'Llegó con una hora en el futuro',
};

const dos = (n) => String(n).padStart(2, '0');
// Para <input type="datetime-local">: la hora de pared del LOCAL.
function aCampoLocal(iso) {
  const p = partesDelLocal(iso);
  return p
    ? `${p.anio}-${dos(p.mes)}-${dos(p.dia)}T${dos(p.hora)}:${dos(p.minuto)}`
    : '';
}
function deCampoLocal(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v || '');
  return m ? instanteDelLocal(+m[1], +m[2], +m[3], +m[4], +m[5]) : null;
}

export default function MarcasPorRevisar({ empleadoId = null }) {
  const asistencias = useAppStore((s) => s.asistencias);
  const showToast = useAppStore((s) => s.showToast);
  const isOffline = useSyncStore((s) => s.isOffline);
  const lista = useMemo(
    () => porRevisar(asistencias, empleadoId),
    [asistencias, empleadoId],
  );
  // { marca, modo: 'bien' | 'ajustar' }
  const [abierta, setAbierta] = useState(null);
  const [hora, setHora] = useState('');
  const [motivo, setMotivo] = useState('');
  const [pin, setPin] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (lista.length === 0) return null;

  const abrir = (marca, modo) => {
    setAbierta({ marca, modo });
    setHora(aCampoLocal(marca.fecha_hora));
    setMotivo('');
    setPin('');
  };
  const cerrar = () => setAbierta(null);

  const confirmar = async () => {
    if (motivo.trim().length < 5) {
      return showToast('Escribe el motivo (al menos 5 letras).', 'error');
    }
    const nueva = abierta.modo === 'ajustar' ? deCampoLocal(hora) : null;
    if (abierta.modo === 'ajustar' && !nueva) {
      return showToast('Escribe la hora correcta.', 'error');
    }
    if (isOffline) {
      return showToast('Ajustar una marca necesita internet.', 'error');
    }
    setEnviando(true);
    try {
      const quien = await autorizar({ pin, flag: 'gestion' });
      if (!quien) {
        showToast('PIN sin permiso de gestión.', 'error');
        return;
      }
      const { data, error } = await supabase.rpc('ajustar_asistencia', {
        p_id: abierta.marca.id,
        p_fecha_hora: nueva ? nueva.toISOString() : null,
        p_motivo: `${motivo.trim()} (autorizó ${quien.nombre})`,
      });
      if (error) {
        showToast(error.message || 'No se pudo ajustar la marca.', 'error');
        return;
      }
      const fila = Array.isArray(data) ? data[0] : data;
      useAppStore.setState((prev) => ({
        asistencias: (prev.asistencias || []).map((a) =>
          String(a.id) === String(fila.id) ? { ...a, ...fila } : a,
        ),
      }));
      try {
        await localDB.asistencias?.put(fila);
      } catch {
        // La copia local se repone en la siguiente carga.
      }
      showToast('Marca revisada.', 'success');
      cerrar();
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section
      aria-label="Marcas por revisar"
      className="mb-6 rounded-ui border border-adm-border bg-adm-panel p-4"
    >
      <h2 className="flex items-center gap-2 font-bold text-adm-ink mb-1">
        <Clock className="w-4 h-4 text-adm-accent" /> Marcas por revisar
        <Chip tono="alerta">{lista.length}</Chip>
      </h2>
      <p className="text-xs text-adm-muted mb-3">
        Marcas del reloj cuya hora no salió de la base. Revísalas antes de
        generar la nómina.
      </p>
      <ul className="divide-y divide-adm-border">
        {lista.map((a) => (
          <li
            key={a.id}
            className="py-2 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="text-sm">
              <span className="font-bold">{a.empleado_nombre}</span>{' '}
              <span className="text-adm-muted">
                ({a.tipo}) {formatoLocal(a.fecha_hora)}
              </span>
              <span className="block text-xs text-adm-muted">
                {RAZON[a.hora_estado]}
                {a.recibido_en
                  ? `. Llegó a la base: ${formatoLocal(a.recibido_en)}`
                  : ''}
              </span>
            </div>
            <div className="flex gap-2">
              <Button
                variante="secundario"
                tamano="sm"
                icono={Check}
                onClick={() => abrir(a, 'bien')}
              >
                Está bien
              </Button>
              <Button
                variante="secundario"
                tamano="sm"
                icono={Pencil}
                onClick={() => abrir(a, 'ajustar')}
              >
                Ajustar hora
              </Button>
            </div>
          </li>
        ))}
      </ul>

      {abierta && (
        <Modal
          titulo={
            abierta.modo === 'ajustar'
              ? 'Ajustar la hora'
              : 'Dejar la marca como está'
          }
          onClose={cerrar}
          pie={
            <>
              <Button variante="secundario" onClick={cerrar}>
                Cancelar
              </Button>
              <Button onClick={confirmar} disabled={enviando}>
                {enviando ? 'Guardando...' : 'Confirmar'}
              </Button>
            </>
          }
        >
          <p className="text-sm">
            {abierta.marca.empleado_nombre} ({abierta.marca.tipo}),{' '}
            {formatoLocal(abierta.marca.fecha_hora)}
          </p>
          {abierta.modo === 'ajustar' && (
            <Field label="Hora correcta" requerido>
              <Input
                type="datetime-local"
                value={hora}
                onChange={(e) => setHora(e.target.value)}
              />
            </Field>
          )}
          <Field label="Motivo" requerido>
            <Textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={2}
            />
          </Field>
          <Field label="PIN de gestión" requerido>
            <Input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            />
          </Field>
        </Modal>
      )}
    </section>
  );
}
