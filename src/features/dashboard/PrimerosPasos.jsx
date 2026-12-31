// La tarjeta que recibe a un restaurante nuevo (H95). Qué pasos hay y cuándo
// dejan de salir lo decide `lib/PrimerosPasos.js`; aquí sólo se pintan y se
// lleva a cada pantalla.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useAuthStore } from '../auth/useAuthStore';
import { usePermisos } from '../../hooks/usePermisos';
import { tienePinOperativo } from '../../api/pinOperativo';
import { primerosPasos, BLOQUES } from '../../lib/PrimerosPasos';
import { Card, CardBody, Button } from '../../components/ui';

// Ajustes abre en «Restaurante», que es donde están los dos primeros.
const PANTALLA = {
  nombre: { ruta: '/configuracion', texto: 'Poner el nombre' },
  ticket: { ruta: '/configuracion', texto: 'Ir a Ajustes' },
  carta: { ruta: '/recetas', texto: 'Ir a la carta' },
  mesas: { ruta: '/mesas', texto: 'Ir a las mesas' },
  pin: { ruta: '/perfil', texto: 'Ir a mi perfil' },
  personal: { ruta: '/empleados', texto: 'Ir a personal' },
};

export default function PrimerosPasos({
  turnoActivo,
  onAbrirCaja,
  onHacerCorte,
}) {
  const navigate = useNavigate();
  const { flag, puedeVerRuta } = usePermisos();
  const esDueno = useAuthStore((s) => !!s.user && !s.user.esEmpleado);
  const cargado = useAppStore((s) => s.staffCargado);
  const configuracion = useAppStore((s) => s.configuracion);
  const recetas = useAppStore((s) => s.recetas);
  const mesas = useAppStore((s) => s.mesas);
  const staff = useAppStore((s) => s.staff);
  const ventas = useAppStore((s) => s.ventas);
  const turnos = useAppStore((s) => s.turnos);
  const [tienePin, setTienePin] = useState(null);

  const gestion = flag('gestion');
  const pasos = gestion
    ? primerosPasos({
        cargado,
        esDueno,
        tienePin,
        configuracion,
        recetas,
        mesas,
        staff,
        ventas,
        turnos,
      })
    : null;
  // Sólo se pregunta por el PIN si la tarjeta se va a ver.
  const preguntar = !!pasos && esDueno;
  useEffect(() => {
    if (!preguntar) return undefined;
    let vivo = true;
    tienePinOperativo()
      .then((r) => vivo && setTienePin(r))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [preguntar]);

  if (!pasos) return null;

  const accionDe = ({ id }) => {
    if (id === 'venta') {
      if (turnoActivo)
        return { texto: 'Ir a vender', ir: () => navigate('/mesas') };
      return flag('abre_caja')
        ? { texto: 'Abrir la caja', ir: onAbrirCaja }
        : null;
    }
    if (id === 'corte')
      return turnoActivo && flag('abre_caja')
        ? { texto: 'Hacer el corte', ir: onHacerCorte }
        : null;
    const { ruta, texto } = PANTALLA[id];
    return puedeVerRuta(ruta) ? { texto, ir: () => navigate(ruta) } : null;
  };
  // El que sigue lleva el botón fuerte. Uno opcional no detiene a los demás.
  const siguiente = pasos.find((p) => !p.hecho && !p.opcional)?.id;

  return (
    <Card className="mb-6">
      <CardBody>
        <h2 className="font-fraunces font-bold text-lg text-adm-ink">
          Tus primeros pasos
        </h2>
        <p className="text-sm text-adm-muted mt-0.5">
          Primero lo básico, después tu local, hasta el primer corte.
        </p>
        {BLOQUES.map((bloque) => (
          <section key={bloque.id} className="mt-5">
            <h3 className="text-xs font-bold text-adm-muted">
              {bloque.titulo}
            </h3>
            <ol className="mt-1 divide-y divide-adm-border">
              {pasos.map((p, i) => {
                if (p.bloque !== bloque.id) return null;
                const accion = p.hecho ? null : accionDe(p);
                return (
                  <li key={p.id} className="flex items-center gap-3 py-3">
                    <span
                      aria-hidden="true"
                      className={`w-7 h-7 shrink-0 rounded-full border flex items-center justify-center text-xs font-bold tabular-nums ${
                        p.hecho
                          ? 'bg-adm-ok/15 border-transparent text-adm-ok'
                          : 'border-adm-border text-adm-muted'
                      }`}
                    >
                      {p.hecho ? <Check className="w-4 h-4" /> : i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p
                        className={`font-bold text-sm ${p.hecho ? 'text-adm-muted' : 'text-adm-ink'}`}
                      >
                        {p.titulo}
                        {p.hecho && <span className="sr-only"> (hecho)</span>}
                      </p>
                      {!p.hecho && (
                        <p className="text-xs text-adm-muted mt-0.5">
                          {p.detalle}
                        </p>
                      )}
                    </div>
                    {accion && (
                      <Button
                        tamano="sm"
                        variante={
                          p.id === siguiente ? 'primario' : 'secundario'
                        }
                        onClick={accion.ir}
                        className="shrink-0"
                      >
                        {accion.texto}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </CardBody>
    </Card>
  );
}
