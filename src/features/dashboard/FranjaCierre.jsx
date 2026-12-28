// Las franjas del cierre automático (0.3.19): la que avisa que el turno se va a
// cerrar solo y la que recuerda que uno se cerró sin arqueo.
//
// Van en su propio renglón, arriba, y no flotando: el aviso dura diez minutos y
// encima del POS taparía botones (H68). En el reloj y en la espera, que no
// tienen el marco de la app, van fijas arriba.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertTriangle, Clock } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useCierreStore } from '../../store/useCierreStore';
import { useIdentificado } from '../../hooks/useIdentificado';
import { usePermisos } from '../../hooks/usePermisos';
import { enTauri } from '../../lib/Hub';
import { horaBaseMs } from '../../lib/Reloj';
import {
  turnosPorRevisar,
  sePuedeContar,
  sePuedeReabrir,
  nombreDelTurno,
  posponerHasta,
} from '../../lib/CierreAutomatico';
import CierreTurnoModal from './CierreTurnoModal';
import PosponerOReabrir from './PosponerOReabrir';
import RevisarCierre from './RevisarCierre';

const unir = (nombres) =>
  nombres.length < 2
    ? nombres.join('')
    : `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`;

/** Lo que falta, "9:42", contado cada segundo. */
function Cuenta({ hasta }) {
  const [ahora, setAhora] = useState(horaBaseMs);
  useEffect(() => {
    const t = setInterval(() => setAhora(horaBaseMs()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.ceil((hasta - ahora) / 1000));
  return (
    <span className="tabular-nums">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
    </span>
  );
}

function Boton({ children, claro = false, ...props }) {
  return (
    <button
      type="button"
      className={`px-4 py-2 rounded-ui text-sm font-black border-2 border-current ${
        claro ? 'bg-adm-panel text-adm-ink' : ''
      }`}
      {...props}
    >
      {children}
    </button>
  );
}

function Franja({ icono: Icono, tono, children, botones }) {
  return (
    <div
      role="alert"
      className={`shrink-0 px-5 py-3 flex flex-wrap items-center justify-between gap-3 ${tono}`}
    >
      <p className="flex items-center gap-2 text-sm font-bold">
        <Icono className="w-5 h-5 shrink-0" />
        <span>{children}</span>
      </p>
      <div className="flex flex-wrap gap-2">{botones}</div>
    </div>
  );
}

const AVISO = 'bg-adm-warn text-adm-bg';
const ROJO = 'bg-adm-danger text-adm-danger-fg';

export default function FranjaCierre() {
  const {
    turnos,
    configuracion,
    posponerCierre,
    reabrirTurno,
    cerrarTurnoSolo,
  } = useAppStore();
  const aviso = useCierreStore((s) => s.aviso);
  const { flag } = usePermisos();
  const pospone = useIdentificado('pospone_cierre');
  const cobraCaja = useIdentificado('abre_caja');
  // null | { que: 'posponer' | 'pin_corte' | 'corte' | 'cerrar' | 'revisar' | 'reabrir', ... }
  const [cuadro, setCuadro] = useState(null);
  const [chica, setChica] = useState(false);
  const cerrar = () => setCuadro(null);

  const abierto = (turnos || []).find((t) => t.estado === 'abierto') || null;
  // En la caja lo ve cualquiera; en otro aparato, sólo quien puede firmarlo.
  const pendientes =
    enTauri() || flag('autoriza_arqueo') ? turnosPorRevisar(turnos) : [];
  const vigente = abierto ? aviso : null;

  const posponer = ({ usuario }) =>
    posponerCierre({
      turno: abierto,
      hasta: posponerHasta(vigente?.toca),
      usuario,
    });
  // Posponer nunca pasa del tope (D1). Si ya le toca ahí o después, el botón se
  // anotaría en Auditoría y no movería nada: el domingo 27-dic Chris lo tocó
  // diez veces (H71).
  const alTope = !!vigente?.tope && vigente.toca >= vigente.tope;
  const botonesDeAviso = (
    <>
      {!alTope && (
        <Boton
          claro
          onClick={() =>
            pospone
              ? posponer({ usuario: pospone })
              : setCuadro({ que: 'posponer' })
          }
        >
          Posponer 30 minutos
        </Boton>
      )}
      <Boton
        claro={alTope}
        onClick={() =>
          setCuadro(cobraCaja ? { que: 'corte' } : { que: 'pin_corte' })
        }
      >
        Hacer el corte
      </Boton>
    </>
  );

  return (
    <>
      {vigente?.que === 'avisar' && (
        <Franja icono={Clock} tono={AVISO} botones={botonesDeAviso}>
          {alTope
            ? `El turno del ${nombreDelTurno(abierto)} ya no se puede posponer. Se cierra solo en `
            : 'El turno se cierra solo en '}
          <Cuenta hasta={vigente.toca} />
        </Franja>
      )}
      {vigente?.que === 'avisar_mesas' && (
        <Franja
          icono={AlertTriangle}
          tono={AVISO}
          botones={
            <Boton claro onClick={() => setChica(!chica)}>
              {chica ? 'Ver' : 'Minimizar'}
            </Boton>
          }
        >
          {chica
            ? 'Mesas abiertas'
            : `El turno no se puede cerrar: ${
                vigente.mesas.length === 1 ? 'sigue abierta' : 'siguen abiertas'
              } ${unir(vigente.mesas.map((m) => m.nombre))}. Cóbralas para que se cierre.`}
        </Franja>
      )}
      {vigente?.que === 'sin_red' && (
        <Franja
          icono={AlertTriangle}
          tono={ROJO}
          botones={
            <Boton claro onClick={() => setCuadro({ que: 'cerrar' })}>
              Cerrarlo ahora
            </Boton>
          }
        >
          El turno del {nombreDelTurno(abierto)} sigue abierto y no hay internet
          para revisarlo.
        </Franja>
      )}
      {pendientes.map((t) => (
        <Franja
          key={t.id}
          icono={AlertTriangle}
          tono={ROJO}
          botones={
            <>
              <Boton
                claro
                onClick={() => setCuadro({ que: 'revisar', turno: t })}
              >
                {sePuedeContar(t, turnos) ? 'Contar' : 'Firmar'}
              </Boton>
              {sePuedeReabrir(t, turnos, configuracion?.horario) && (
                <Boton onClick={() => setCuadro({ que: 'reabrir', turno: t })}>
                  Reabrir
                </Boton>
              )}
            </>
          }
        >
          Turno del {nombreDelTurno(t)},{' '}
          {t.contado_en ? 'contado y sin firmar' : 'cerrado sin arqueo'}
        </Franja>
      ))}

      {cuadro?.que === 'posponer' && abierto && !alTope && (
        <PosponerOReabrir
          titulo="Posponer el cierre"
          texto="El turno sigue abierto 30 minutos más."
          boton="Posponer"
          onHacer={posponer}
          onCerrar={cerrar}
        />
      )}
      {cuadro?.que === 'pin_corte' && abierto && (
        <PosponerOReabrir
          titulo="Hacer el corte"
          texto="Pon tu PIN para hacer el corte."
          boton="Seguir"
          capacidad="abre_caja"
          onHacer={({ usuario }) => setCuadro({ que: 'corte', usuario })}
          // Con PIN bueno ya se pasó al corte: cerrar este cuadro no lo quita.
          onCerrar={() => setCuadro((c) => (c?.que === 'pin_corte' ? null : c))}
        />
      )}
      {cuadro?.que === 'corte' && abierto && (
        <CierreTurnoModal usuario={cuadro.usuario} onClose={cerrar} />
      )}
      {cuadro?.que === 'cerrar' && abierto && (
        <PosponerOReabrir
          titulo={`Cerrar el turno del ${nombreDelTurno(abierto)}`}
          texto="Se cierra con lo que sabe esta caja. Si algún teléfono vendió sin internet, sus ventas entran al corte cuando se conecte."
          boton="Cerrar turno"
          capacidad="abre_caja"
          onHacer={() =>
            cerrarTurnoSolo({
              turno: abierto,
              hora: vigente?.hora,
              mesas: vigente?.mesas,
              motivo: 'sin internet, con lo que sabía esta caja',
            })
          }
          onCerrar={cerrar}
        />
      )}
      {cuadro?.que === 'revisar' && (
        <RevisarCierre turnoId={cuadro.turno.id} onCerrar={cerrar} />
      )}
      {cuadro?.que === 'reabrir' && (
        <PosponerOReabrir
          titulo={`Reabrir el turno del ${nombreDelTurno(cuadro.turno)}`}
          texto="El turno sigue donde se quedó. Los teléfonos tienen que volver a entrar."
          boton="Reabrir"
          conMotivo
          onHacer={(d) => reabrirTurno({ turno: cuadro.turno, ...d })}
          onCerrar={cerrar}
        />
      )}
    </>
  );
}

/** La misma, para las pantallas que no tienen el marco de la app. */
export function FranjaCierreSuelta() {
  const { pathname } = useLocation();
  if (!['/checador', '/espera'].includes(pathname)) return null;
  return (
    <div className="sticky top-0 z-[60]">
      <FranjaCierre />
    </div>
  );
}
