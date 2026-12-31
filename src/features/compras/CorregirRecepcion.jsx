// El cuadro para corregir una recepción (C7, 0.3.22): lo que de verdad llegó y
// a cuánto, con motivo y PIN de un gerente. La entrada original no se borra.
import { useRef, useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { Modal, Button, Field, Input } from '../../components/ui';
import { corregirRecepcion } from '../../api/corregirRecepcion';
import { decimalesDeCosto } from '../../lib/Costos';
import { formatoDinero } from '../../lib/Dinero';
import { formatoCantidad } from '../../lib/Inventario';
import { nuevoUuid } from '../../lib/Uuid';
import { formatoLocal } from '../../lib/Reloj';

const numero = (t) => (String(t).trim() === '' ? NaN : Number(t));
const aCentavos = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const costoCorto = (n) =>
  `$${Number(n).toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: decimalesDeCosto(n),
  })}`;

export default function CorregirRecepcion({ orden, onCerrar }) {
  const { productos, showToast, ponerRecepcion } = useAppStore();
  const [filas, setFilas] = useState(() =>
    (orden.items || []).map((it) => ({
      cantidad: String(Number(it.cantidad) || 0),
      costo: String(Number(it.precio_unitario) || 0),
    })),
  );
  const [motivo, setMotivo] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  // El mismo id mientras se reintente lo mismo: si la base ya lo aplicó y lo
  // que se perdió fue la respuesta, contesta sin aplicarlo dos veces.
  const intento = useRef({});

  const items = orden.items || [];
  const insumoDe = (it) =>
    (productos || []).find((p) => String(p.id) === String(it.id_producto));
  const cambiar = (i, campo, valor) =>
    setFilas((l) => l.map((f, j) => (j === i ? { ...f, [campo]: valor } : f)));

  const importeAntes = (it) =>
    Number(it.total ?? Number(it.cantidad) * Number(it.precio_unitario)) || 0;
  const cambio = (f, it) =>
    numero(f.cantidad) !== (Number(it.cantidad) || 0) ||
    numero(f.costo) !== (Number(it.precio_unitario) || 0);
  const renglones = filas
    .map((f, i) => ({
      indice: i,
      cantidad: numero(f.cantidad),
      costo: numero(f.costo),
    }))
    .filter((_, i) => cambio(filas[i], items[i]));
  const bien = renglones.every(
    (r) => r.cantidad >= 0 && (r.costo > 0 || r.cantidad === 0),
  );

  // La misma cuenta que hace la base: el IVA conserva su proporción.
  const totalAntes = Number(orden.total) || 0;
  const subtotal = Number(orden.subtotal) || totalAntes;
  const subNuevo = renglones.reduce(
    (s, r) =>
      s + aCentavos(r.cantidad * r.costo) - importeAntes(items[r.indice]),
    subtotal,
  );
  const iva = Number(orden.iva) || 0;
  const totalNuevo =
    subNuevo + (Number(orden.subtotal) > 0 ? (subNuevo * iva) / subtotal : iva);

  const listo =
    renglones.length > 0 &&
    bien &&
    motivo.trim().length >= 5 &&
    pin !== '' &&
    !enviando;

  const enviar = async (e) => {
    e.preventDefault();
    if (!listo) return;
    setEnviando(true);
    setError('');
    const clave = JSON.stringify(renglones);
    if (intento.current.clave !== clave)
      intento.current = { clave, id: nuevoUuid() };
    const r = await corregirRecepcion({
      orden: orden.id,
      id: intento.current.id,
      renglones,
      motivo: motivo.trim(),
      pin,
    });
    setEnviando(false);
    setPin('');
    if (!r.ok) return setError(r.error);
    ponerRecepcion(r);
    showToast(
      `${orden.numero || orden.folio} corregida por ${r.por}.`,
      'success',
    );
    onCerrar();
  };

  return (
    <Modal
      as="form"
      onSubmit={enviar}
      titulo={`Corregir ${orden.numero || orden.folio}`}
      ancho="max-w-2xl"
      onClose={enviando ? undefined : onCerrar}
      cerrarConEscape={!enviando}
      pie={
        <>
          <Button
            variante="secundario"
            className="flex-1"
            disabled={enviando}
            onClick={onCerrar}
          >
            Cancelar
          </Button>
          <Button type="submit" className="flex-1" disabled={!listo}>
            {enviando ? 'Guardando...' : 'Corregir'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-adm-ink">
        Escribe lo que de verdad llegó y lo que costó. La entrada original se
        queda guardada; lo que ya se vendió no se recalcula.
      </p>
      <ul className="space-y-3">
        {items.map((it, i) => {
          const p = insumoDe(it);
          const nombre = p?.nombre || 'Insumo borrado';
          const unidad = p?.unidad || '';
          return (
            <li
              key={i}
              className="grid grid-cols-2 sm:grid-cols-[1fr_9rem_9rem] gap-3 items-end rounded-ui border border-adm-border bg-adm-bg p-3"
            >
              <div className="col-span-2 sm:col-span-1 min-w-0">
                <p className="font-bold text-adm-ink break-words">{nombre}</p>
                <p className="text-xs text-adm-muted">
                  Se capturó {formatoCantidad(it.cantidad, unidad)} a{' '}
                  {costoCorto(it.precio_unitario)}
                </p>
              </div>
              <Field label={`Llegaron${unidad ? ` (${unidad})` : ''}`}>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  aria-label={`Cantidad de ${nombre}`}
                  disabled={!p}
                  value={filas[i].cantidad}
                  onChange={(e) => cambiar(i, 'cantidad', e.target.value)}
                />
              </Field>
              <Field label={`Costo por ${unidad || 'unidad'}`}>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  aria-label={`Costo de ${nombre}`}
                  disabled={!p}
                  value={filas[i].costo}
                  onChange={(e) => cambiar(i, 'costo', e.target.value)}
                />
              </Field>
            </li>
          );
        })}
      </ul>
      <p className="text-sm font-bold text-adm-ink tabular-nums">
        Total: {formatoDinero(totalAntes)}
        {renglones.length > 0 && bien && (
          <> → {formatoDinero(aCentavos(totalNuevo))}</>
        )}
      </p>
      <Field label="Motivo">
        <Input
          aria-label="Motivo"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Qué se capturó mal"
        />
      </Field>
      <Field label="PIN de un gerente">
        <Input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          aria-label="PIN de un gerente"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
        />
      </Field>
      {error && (
        <p role="alert" className="text-sm font-bold text-adm-danger">
          {error}
        </p>
      )}
      {orden.correcciones?.length > 0 && (
        <div className="border-t border-adm-border pt-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-adm-muted mb-2">
            Correcciones anteriores
          </p>
          <ul className="space-y-2">
            {orden.correcciones.map((c) => (
              <li key={c.id} className="text-xs text-adm-muted">
                <span className="font-bold text-adm-ink">
                  {c.usuario},{' '}
                  {formatoLocal(c.fecha, {
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                  :
                </span>{' '}
                {c.motivo}. {formatoDinero(c.total_antes)} →{' '}
                {formatoDinero(c.total)}.{' '}
                {(c.renglones || [])
                  .map(
                    (r) =>
                      `${r.nombre}: ${formatoCantidad(r.cantidad_antes)} a ${costoCorto(r.costo_antes)} → ${formatoCantidad(r.cantidad)} a ${costoCorto(r.costo)}`,
                  )
                  .join('; ')}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
