// El cuadro donde se decide un cobro repetido (H42, 0.3.17).
//
// Enseña los dos cobros juntos y pregunta por el dinero, no por el sistema:
// quien revisa sabe cuántos billetes entraron, no qué aparato iba atrasado.
import { useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { Modal, Button, Field, Input } from '../../components/ui';
import { formatoDinero } from '../../lib/Dinero';
import { formatoLocal } from '../../lib/Reloj';
import { corteFirmado } from '../../lib/CierreAutomatico';
import { resolverCobroRepetido } from '../../api/cobroRepetido';

const METODO = {
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
  mixto: 'Mixto',
  cortesia: 'Cortesía',
};

function Cobro({ venta, titulo }) {
  return (
    <div className="flex-1 min-w-0 rounded-ui border border-adm-border bg-adm-bg p-3">
      <p className="text-[10px] font-black uppercase tracking-widest text-adm-muted">
        {titulo}
      </p>
      <p className="text-lg font-black text-adm-ink tabular-nums">
        {formatoDinero(venta.total)}
      </p>
      <p className="text-xs font-bold text-adm-muted break-words">
        {venta.folio}
        <br />
        {venta.usuario},{' '}
        {formatoLocal(venta.fecha, { hour: 'numeric', minute: '2-digit' })}
        <br />
        {METODO[venta.metodo_pago] || venta.metodo_pago}
      </p>
    </div>
  );
}

export default function RevisarRepetido({ repetido, onCerrar }) {
  const { mesas, turnos, showToast, ponerVentas } = useAppStore();
  const { venta, otra } = repetido;
  const [eleccion, setEleccion] = useState(null); // 'dos' | id de la que no entró
  const [motivo, setMotivo] = useState('');
  const [clave, setClave] = useState('');
  const [soyDueno, setSoyDueno] = useState(false);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const nombreMesa = (mesas || []).find(
    (m) => String(m.id) === String(venta.mesa),
  )?.nombre;
  const turnoDe = (v) =>
    (turnos || []).find((t) => String(t.id) === String(v?.turno_id));
  const afectada =
    eleccion === 'dos' ||
    eleccion == null ||
    String(eleccion) === String(venta.id)
      ? venta
      : otra;
  // La base lo vuelve a comprobar; aquí sólo evita pedir un PIN que no sirve.
  // Un turno que se cerró solo no tiene corte hasta que se firma (D3, 0.3.19).
  const pideDueno = soyDueno || corteFirmado(turnoDe(afectada));

  // Primero cuál se queda: enseñando sólo el folio que se anula, "Sólo entró el
  // segundo" parecía apuntar al primero (Chris, barrida de la 0.3.17).
  const seQueda = (si, no) =>
    `Se queda ${si.folio} (${si.usuario}). Se anula ${no.folio} (${no.usuario}).`;
  const opciones = [
    ['dos', 'Entró dinero en los dos', 'Los dos se quedan en el corte.'],
    ...(otra
      ? [
          [venta.id, 'Sólo entró el primero', seQueda(otra, venta)],
          [otra.id, 'Sólo entró el segundo', seQueda(venta, otra)],
        ]
      : []),
  ];
  const listo =
    eleccion != null && motivo.trim().length >= 5 && clave !== '' && !enviando;

  const enviar = async (e) => {
    e.preventDefault();
    if (!listo) return;
    setEnviando(true);
    setError('');
    const r = await resolverCobroRepetido({
      venta: venta.id,
      anula: eleccion === 'dos' ? null : eleccion,
      motivo: motivo.trim(),
      ...(pideDueno ? { contrasena: clave } : { pin: clave }),
    });
    setEnviando(false);
    setClave('');
    if (!r.ok) {
      if (r.causa === 'dueno') setSoyDueno(true);
      setError(r.error);
      return;
    }
    ponerVentas(r.ventas);
    showToast(
      r.propina_repartida
        ? 'Resuelto. La propina de ese cobro ya se había repartido y no se tocó.'
        : 'Cobro repetido resuelto.',
      r.propina_repartida ? 'warning' : 'success',
    );
    onCerrar();
  };

  return (
    // Por encima del corte, que es desde donde más se abre.
    <div className="relative z-[210]">
      <Modal
        as="form"
        onSubmit={enviar}
        titulo={`Cobro repetido${nombreMesa ? ` en ${nombreMesa}` : ''}`}
        onClose={enviando ? undefined : onCerrar}
        cerrarConEscape={!enviando}
        pie={
          <>
            <Button
              type="button"
              variante="secundario"
              className="flex-1"
              disabled={enviando}
              onClick={onCerrar}
            >
              Cancelar
            </Button>
            <Button type="submit" className="flex-1" disabled={!listo}>
              {enviando ? 'Guardando...' : 'Guardar'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-adm-ink">
          Dos aparatos cobraron la misma cuenta sin saber uno del otro. ¿Cuánto
          dinero entró?
        </p>
        <div className="flex gap-3">
          {otra && <Cobro venta={otra} titulo="Primero" />}
          <Cobro venta={venta} titulo="Segundo" />
        </div>
        <fieldset className="space-y-2">
          <legend className="sr-only">¿Cuánto dinero entró?</legend>
          {opciones.map(([valor, texto, detalle]) => (
            <label
              key={valor}
              className="flex items-start gap-3 rounded-ui border border-adm-border p-3 cursor-pointer has-[:checked]:border-adm-accent"
            >
              <input
                type="radio"
                name="eleccion"
                className="mt-1"
                checked={eleccion === valor}
                onChange={() => setEleccion(valor)}
              />
              <span className="text-sm font-bold text-adm-ink">
                {texto}
                <span className="block text-xs font-normal text-adm-muted">
                  {detalle}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
        <Field label="Motivo">
          <Input
            aria-label="Motivo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Qué pasó"
          />
        </Field>
        <Field label={pideDueno ? 'Contraseña del dueño' : 'PIN de un gerente'}>
          <Input
            type="password"
            inputMode={pideDueno ? undefined : 'numeric'}
            autoComplete={pideDueno ? 'current-password' : 'off'}
            aria-label={
              pideDueno ? 'Contraseña del dueño' : 'PIN de un gerente'
            }
            value={clave}
            onChange={(e) => setClave(e.target.value)}
          />
        </Field>
        {!pideDueno && (
          <button
            type="button"
            className="text-xs font-bold text-adm-accent underline"
            onClick={() => {
              setSoyDueno(true);
              setClave('');
            }}
          >
            Soy el dueño: usar mi contraseña
          </button>
        )}
        {error && (
          <p role="alert" className="text-sm font-bold text-adm-danger">
            {error}
          </p>
        )}
      </Modal>
    </div>
  );
}
