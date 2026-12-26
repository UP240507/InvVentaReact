// El horario del local, día por día (D12, 0.3.19).
//
// Es lo que enciende el cierre automático: sin capturarlo, nada se cierra solo.
// También dice a qué hora empieza la carta de la tarde si no hubo corte: la
// apertura del segundo turno de ese día.
import { Plus, X } from 'lucide-react';
import { Button, IconButton, Interruptor } from '../../components/ui';
import { DIAS, errorDelDia } from '../../lib/CierreAutomatico';

const VACIO = { abre: '', sale: '' };

function Hora({ etiqueta, valor, onCambiar, disabled }) {
  return (
    <input
      type="time"
      aria-label={etiqueta}
      value={valor}
      disabled={disabled}
      onChange={(e) => onCambiar(e.target.value)}
      className="px-3 py-2 bg-adm-bg border-2 border-adm-field rounded-ui font-bold text-sm text-adm-ink outline-none focus:border-adm-info disabled:opacity-60"
    />
  );
}

export default function HorarioSemanal({ horario, onCambiar, editable }) {
  const encendido = horario != null;
  const poner = (dia, lista) => onCambiar({ ...horario, [dia]: lista });

  return (
    <div className="space-y-4">
      <Interruptor
        etiqueta="Cerrar el turno solo, según el horario"
        descripcion="La caja cierra el turno una hora después de la salida, si pasó media hora sin movimiento y no quedan mesas abiertas. Avisa diez minutos antes. El efectivo se cuenta después."
        encendido={encendido}
        onCambiar={(v) => editable && onCambiar(v ? {} : null)}
      />
      {!editable && (
        <p className="text-xs font-bold text-adm-muted">
          El horario sólo lo cambian el gerente y el dueño.
        </p>
      )}
      {encendido && (
        <div className="divide-y divide-adm-border border border-adm-border rounded-ui">
          {DIAS.map(([dia, nombre], i) => {
            const lista = horario[dia] || [];
            const error = errorDelDia(lista);
            const anterior = i > 0 ? horario[DIAS[i - 1][0]] || [] : [];
            return (
              <div
                key={dia}
                role="group"
                aria-label={nombre}
                className="flex flex-col sm:flex-row sm:items-start gap-3 p-4"
              >
                <p className="w-28 shrink-0 pt-2 font-black text-sm text-adm-ink">
                  {nombre}
                </p>
                <div className="flex-1 space-y-2">
                  {lista.length === 0 && (
                    <p className="pt-2 text-sm font-bold text-adm-muted">
                      Descanso
                    </p>
                  )}
                  {lista.map((b, n) => {
                    const cambia = (campo) => (v) =>
                      poner(
                        dia,
                        lista.map((x, j) =>
                          j === n ? { ...x, [campo]: v } : x,
                        ),
                      );
                    return (
                      <div
                        key={n}
                        className="flex flex-wrap items-center gap-2 text-sm font-bold text-adm-muted"
                      >
                        <Hora
                          etiqueta={`${nombre}, turno ${n + 1}, abre`}
                          valor={b.abre}
                          disabled={!editable}
                          onCambiar={cambia('abre')}
                        />
                        a
                        <Hora
                          etiqueta={`${nombre}, turno ${n + 1}, sale`}
                          valor={b.sale}
                          disabled={!editable}
                          onCambiar={cambia('sale')}
                        />
                        {b.abre && b.sale && b.sale < b.abre && (
                          <span className="text-xs">del día siguiente</span>
                        )}
                        {editable && (
                          <IconButton
                            type="button"
                            icono={X}
                            titulo={`Quitar turno ${n + 1} del ${nombre.toLowerCase()}`}
                            onClick={() =>
                              poner(
                                dia,
                                lista.filter((_, j) => j !== n),
                              )
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                  {error && (
                    <p
                      role="alert"
                      className="text-xs font-bold text-adm-danger"
                    >
                      {error}
                    </p>
                  )}
                </div>
                {editable && (
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {lista.length === 0 && anterior.length > 0 && (
                      <Button
                        type="button"
                        variante="secundario"
                        onClick={() =>
                          poner(
                            dia,
                            anterior.map((b) => ({ ...b })),
                          )
                        }
                      >
                        Igual que el {DIAS[i - 1][1].toLowerCase()}
                      </Button>
                    )}
                    {/* La carta sólo conoce mañana y tarde: dos por día. */}
                    {lista.length < 2 && (
                      <Button
                        type="button"
                        variante="secundario"
                        icono={Plus}
                        onClick={() => poner(dia, [...lista, { ...VACIO }])}
                      >
                        Agregar turno
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
