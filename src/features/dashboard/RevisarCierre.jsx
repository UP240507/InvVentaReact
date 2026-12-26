// Contar y firmar un turno que se cerró solo (D2 y D3, 0.3.19).
//
// Son dos pasos porque casi siempre son dos personas: cuenta quien está en la
// caja y firma el gerente o el dueño, quizá horas después. Quien cuenta no ve
// cuánto debía haber: aquí cuenta uno solo y a otra hora, y con la cifra
// enfrente lo natural es buscar la que cuadra. La ve quien firma, después de su
// PIN. Si es la misma persona, cuenta, pone su PIN y firma de corrido.
import { useState } from 'react';
import { useAppStore, parseUTC } from '../../store/useAppStore';
import { Modal, Button, Field, Input } from '../../components/ui';
import {
  calcularTotalesTurno,
  denominacionesDe,
  arqueoDeDesglose,
  propinasPagadasDelTurno,
} from '../../lib/Arqueo';
import { repetidosPendientes } from '../../lib/Cuenta';
import { sePuedeContar, nombreDelTurno } from '../../lib/CierreAutomatico';
import { formatoDinero } from '../../lib/Dinero';
import { enTauri } from '../../lib/Hub';
import { ventasDelTurno } from '../../api/ventasDelTurno';
import { repartosDelTurno } from '../../api/repartosDelTurno';
import { autorizar } from '../../api/autorizar';
import { useIdentificado } from '../../hooks/useIdentificado';
import DesgloseEfectivo from './DesgloseEfectivo';
import BotonAbrirCajon from './BotonAbrirCajon';
import AvisoRepetidos from './AvisoRepetidos';

const r2 = (n) => Math.round(n * 100) / 100;

/** Las cifras del corte, con lo que hay en la base en este momento. */
async function calcularCorte(turno) {
  const [{ filas, alDia }, repartos] = await Promise.all([
    ventasDelTurno(turno.id),
    repartosDelTurno(turno.id),
  ]);
  useAppStore.getState().ponerVentas?.(filas);
  // Sólo las que dicen de qué turno son: para las viejas sin turno la suma va
  // por hora, y a un turno ya cerrado le contaría las de los siguientes.
  const suyas = (useAppStore.getState().ventas || []).filter(
    (v) => String(v.turno_id) === String(turno.id),
  );
  const m = calcularTotalesTurno(suyas, turno, parseUTC);
  const pagadas = propinasPagadasDelTurno(repartos, turno.id);
  const esperado = r2(Number(turno.fondo_inicial || 0) + m.efectivo - pagadas);
  return {
    alDia,
    corte: {
      ventas_totales: m.totalVentas,
      efectivo_esperado: esperado,
      diferencia: turno.contado_en
        ? r2(Number(turno.efectivo_declarado) - esperado)
        : null,
      tarjeta_total: m.tarjeta,
      transferencia_total: m.transferencia,
      propinas_total: m.propinas,
      propinas_pagadas: pagadas,
    },
  };
}

function Cifra({ etiqueta, valor, tono = 'text-adm-ink' }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-sm font-bold text-adm-muted">{etiqueta}</span>
      <span className={`font-black tabular-nums ${tono}`}>{valor}</span>
    </div>
  );
}

function Contar({ turno, onCerrar }) {
  const { configuracion, contarTurno } = useAppStore();
  const nombre = useIdentificado('abre_caja');
  const [desglose, setDesglose] = useState(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const guardar = async () => {
    setEnviando(true);
    setError('');
    const quien =
      nombre || (await autorizar({ pin, flag: 'abre_caja' }))?.nombre || null;
    if (!quien) {
      setPin('');
      setError('Ese PIN no puede contar la caja.');
    } else {
      await contarTurno({
        turno,
        usuario: quien,
        desglose,
        contado: arqueoDeDesglose(desglose).contado,
      });
    }
    setEnviando(false);
  };

  return (
    <Modal
      titulo={`Contar el turno del ${nombreDelTurno(turno)}`}
      onClose={onCerrar}
      ancho="max-w-2xl"
      pie={
        <>
          <Button variante="secundario" className="flex-1" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            className="flex-1"
            disabled={!desglose || enviando || (!nombre && pin === '')}
            onClick={guardar}
          >
            Guardar conteo
          </Button>
        </>
      }
    >
      <p className="text-sm text-adm-ink">
        Este turno se cerró solo. Cuenta todo el efectivo que hay en el cajón,
        con el fondo incluido. Después lo firma el gerente o el dueño.
      </p>
      {enTauri() && <BotonAbrirCajon />}
      <DesgloseEfectivo
        denominaciones={denominacionesDe(configuracion)}
        valor={desglose || {}}
        onChange={setDesglose}
      />
      {!nombre && (
        <Field label="PIN de quien cuenta">
          <Input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            aria-label="PIN de quien cuenta"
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

function Firmar({ turno, onCerrar }) {
  const { ventas, firmarTurno, showToast } = useAppStore();
  const [pin, setPin] = useState('');
  const [firmante, setFirmante] = useState(null);
  const [datos, setDatos] = useState(null);
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);
  const sinResolver = repetidosPendientes(ventas).some(
    (r) => String(r.venta.turno_id) === String(turno.id),
  );

  const ver = async (e) => {
    e?.preventDefault();
    if (pin === '' || enviando) return;
    setEnviando(true);
    setAviso('');
    const quien = await autorizar({ pin, flag: 'autoriza_arqueo' });
    setPin('');
    if (quien) {
      setDatos(await calcularCorte(turno));
      setFirmante(quien.nombre);
    } else {
      setAviso('Ese PIN no puede firmar el corte.');
    }
    setEnviando(false);
  };

  const firmar = async () => {
    setEnviando(true);
    // Entre que se vieron las cifras y la firma pudo subir una venta de un
    // teléfono que estaba sin red: se firma lo que se está viendo o nada.
    const ahora = await calcularCorte(turno);
    if (JSON.stringify(ahora) !== JSON.stringify(datos)) {
      setDatos(ahora);
      setAviso(
        'Las cifras cambiaron mientras las veías. Revisa y firma otra vez.',
      );
      setEnviando(false);
      return;
    }
    const hecho = await firmarTurno({
      turno,
      usuario: firmante,
      corte: datos.corte,
    });
    setEnviando(false);
    if (hecho === false) return;
    showToast(`Corte firmado por ${firmante}.`, 'success');
    onCerrar();
  };

  const d = datos?.corte.diferencia;
  return (
    <Modal
      as="form"
      onSubmit={ver}
      titulo={`Firmar el turno del ${nombreDelTurno(turno)}`}
      onClose={onCerrar}
      pie={
        <>
          <Button variante="secundario" className="flex-1" onClick={onCerrar}>
            {firmante ? 'Cancelar' : 'Firmar después'}
          </Button>
          {firmante ? (
            <Button
              className="flex-1"
              disabled={enviando || sinResolver}
              onClick={firmar}
            >
              Firmar corte
            </Button>
          ) : (
            <Button
              type="submit"
              className="flex-1"
              disabled={enviando || pin === ''}
            >
              Ver el corte
            </Button>
          )}
        </>
      }
    >
      <p className="text-sm text-adm-ink">
        {turno.contado_en
          ? `${turno.contado_por} contó ${formatoDinero(turno.efectivo_declarado)}. `
          : 'Nadie contó el cajón antes de abrir el siguiente turno: este corte se queda sin contar. '}
        {!firmante && 'Lo firma el gerente o el dueño.'}
      </p>
      {firmante ? (
        <>
          <AvisoRepetidos turnoId={turno.id} />
          {datos.alDia === false && (
            <p role="status" className="text-sm font-bold text-adm-warn">
              Sin conexión: pueden faltar ventas de otros aparatos.
            </p>
          )}
          <div className="space-y-2 rounded-ui border border-adm-border bg-adm-bg p-4">
            <Cifra
              etiqueta="Venta total"
              valor={formatoDinero(datos.corte.ventas_totales)}
            />
            <Cifra
              etiqueta="Efectivo esperado"
              valor={formatoDinero(datos.corte.efectivo_esperado)}
            />
            <Cifra
              etiqueta="Efectivo contado"
              valor={
                turno.contado_en
                  ? formatoDinero(turno.efectivo_declarado)
                  : 'Sin contar'
              }
            />
            {d != null && (
              <Cifra
                etiqueta={d === 0 ? 'Cuadra' : d > 0 ? 'Sobra' : 'Falta'}
                valor={formatoDinero(Math.abs(d))}
                tono={
                  d === 0
                    ? 'text-adm-ok'
                    : d > 0
                      ? 'text-adm-warn'
                      : 'text-adm-danger'
                }
              />
            )}
          </div>
        </>
      ) : (
        <Field label="PIN de quien firma">
          <Input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            aria-label="PIN de quien firma"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
      )}
      {aviso && (
        <p role="alert" className="text-sm font-bold text-adm-danger">
          {aviso}
        </p>
      )}
    </Modal>
  );
}

export default function RevisarCierre({ turnoId, onCerrar }) {
  const { turnos } = useAppStore();
  // Del almacén y no por parámetro: al guardar el conteo cambia la fila y con
  // ella el paso.
  const turno = (turnos || []).find((t) => String(t.id) === String(turnoId));
  if (!turno) return null;
  return sePuedeContar(turno, turnos) ? (
    <Contar turno={turno} onCerrar={onCerrar} />
  ) : (
    <Firmar turno={turno} onCerrar={onCerrar} />
  );
}
