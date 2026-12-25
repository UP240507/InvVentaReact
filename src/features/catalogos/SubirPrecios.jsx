// Subir precios en masa: la pantalla del dueño (diseño del 24-dic, §2.1).
//
// Una sola pantalla, de arriba a abajo: cuánto, la lista por categoría con el
// precio de hoy y el nuevo, y aplicar con motivo y contraseña. La cuenta vive en
// `lib/SubidaPrecios.js`; quien decide si se puede es la base (`subir_precios`).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  TrendingUp,
  Undo2,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  PageShell,
  PageHeader,
  Button,
  Card,
  Chip,
  Field,
  Input,
  Interruptor,
  Modal,
  SegmentedControl,
} from '../../components/ui';
import {
  PORCENTAJE,
  PESOS,
  calcularSubida,
  gruposDeSubida,
  nombreDeCambio,
  textoDeRegla,
} from '../../lib/SubidaPrecios';
import {
  subirPrecios,
  deshacerSubida,
  ultimaSubida,
} from '../../api/subirPrecios';
import { formatoDinero } from '../../lib/Dinero';
import { nuevoUuid } from '../../lib/Uuid';
import { formatoLocal } from '../../lib/Reloj';

const MOTIVOS_SUBIR = ['Subieron los insumos', 'Ajuste de temporada'];
const MOTIVOS_DESHACER = ['Me equivoqué de porcentaje', 'Cambio de decisión'];

const dinero = (centavos) => formatoDinero(centavos / 100);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export default function SubirPrecios({ onVolver }) {
  const { recetas, modificadores, configuracion, showToast } = useAppStore();

  const [modo, setModo] = useState(PORCENTAJE);
  const [valor, setValor] = useState('');
  const [conExtras, setConExtras] = useState(false);
  const [aMano, setAMano] = useState({});
  const [fuera, setFuera] = useState(() => new Set());
  const [cerradas, setCerradas] = useState(() => new Set());
  const [ultima, setUltima] = useState(null);
  const [cuadro, setCuadro] = useState(null); // {tipo: 'subir' | 'deshacer', …}
  // Los que no se pudieron aplicar o regresar, para decir cuáles.
  const [aviso, setAviso] = useState(null);

  // La subida que se mandó y de la que no se sabe si llegó.
  const enCamino = useRef(null);

  /** Cierra una subida que ya está en la base. Repetirla no hace nada. */
  const terminar = useCallback(
    (id, cuantos) => {
      if (enCamino.current?.id !== id) return;
      enCamino.current = null;
      showToast(
        `Listo: ${plural(cuantos, 'producto subió', 'productos subieron')} de precio.`,
        'success',
      );
      setValor('');
      setAMano({});
      setFuera(new Set());
      setAviso(null);
      setCuadro(null);
    },
    [showToast],
  );

  // Se relee cada vez que cambia el catálogo. Si la red se cayó justo después
  // de aplicar, los precios nuevos llegan solos y el "8%" seguiría escrito
  // encima de ellos: aquí se reconoce que aquella subida sí entró y se limpia,
  // antes de que alguien suba dos veces.
  const cargarUltima = useCallback(async () => {
    const u = await ultimaSubida();
    if (u === undefined) return;
    setUltima(u);
    if (u) terminar(u.id, u.productos);
  }, [terminar]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lee la base
    cargarUltima();
  }, [cargarUltima, recetas, modificadores]);

  const base = useMemo(
    () => gruposDeSubida({ recetas, modificadores, configuracion, conExtras }),
    [recetas, modificadores, configuracion, conExtras],
  );
  const regla = useMemo(() => ({ modo, valor }), [modo, valor]);
  const { grupos, cambios, productos, conError } = useMemo(
    () => calcularSubida(base, regla, aMano, fuera),
    [base, regla, aMano, fuera],
  );

  const alternarEn = (setter, claves, meter) =>
    setter((prev) => {
      const s = new Set(prev);
      for (const c of claves) meter ? s.add(c) : s.delete(c);
      return s;
    });

  const regresarALaRegla = (clave) =>
    setAMano((prev) => {
      const resto = { ...prev };
      delete resto[clave];
      return resto;
    });

  // La lista se congela al abrir el cuadro: lo que se aplica es lo que se
  // revisó, aunque llegue un cambio mientras se teclea la contraseña. Y al
  // reintentar va la misma, con el mismo id, que la base reconoce.
  const abrirSubir = () =>
    setCuadro({
      tipo: 'subir',
      id: nuevoUuid(),
      regla: textoDeRegla(regla),
      cambios,
      productos,
    });

  const aplicar = async ({ motivo, contrasena }) => {
    const { id, regla: texto, cambios: lista } = cuadro;
    enCamino.current = { id };
    const r = await subirPrecios({
      id,
      motivo,
      regla: texto,
      cambios: lista,
      contrasena,
    });
    if (r.ok) {
      terminar(id, r.productos);
      await useAppStore.getState().refrescarCatalogo();
      cargarUltima();
      return null;
    }
    if (r.cambiaron) {
      enCamino.current = null;
      setAviso({
        titulo:
          'No se subió ningún precio: estos cambiaron mientras revisabas. La lista ya trae los de ahora.',
        nombres: r.cambiaron.map(nombreDeCambio),
      });
      setCuadro(null);
      await useAppStore.getState().refrescarCatalogo();
      return null;
    }
    return r.error;
  };

  const cerrarSubir = () => {
    setCuadro(null);
    // Se cerró sin saber si llegó: se pregunta.
    if (enCamino.current) {
      useAppStore.getState().refrescarCatalogo();
      cargarUltima();
    }
  };

  const deshacer = async ({ motivo, contrasena }) => {
    const r = await deshacerSubida({ id: ultima.id, motivo, contrasena });
    if (!r.ok) return r.error;
    const quedaron = r.sin_regresar || [];
    setAviso(
      quedaron.length > 0
        ? {
            titulo:
              'Se deshizo la subida. Estos no se tocaron porque alguien los cambió después:',
            nombres: quedaron.map(nombreDeCambio),
          }
        : null,
    );
    showToast('Se deshizo la subida de precios.', 'success');
    setCuadro(null);
    await useAppStore.getState().refrescarCatalogo();
    cargarUltima();
    return null;
  };

  return (
    <PageShell className="overflow-y-auto" ancho="max-w-5xl">
      <PageHeader
        icono={TrendingUp}
        titulo="Subir precios"
        descripcion="Revisa la lista antes de aplicar. Lo que ya está en una mesa conserva su precio."
        acciones={
          <Button variante="secundario" icono={ArrowLeft} onClick={onVolver}>
            Volver al menú
          </Button>
        }
      />

      {ultima && (
        <Card className="p-4 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-adm-ink">
            <span className="font-bold">Última subida:</span>{' '}
            {ultima.regla || 'a mano'} a{' '}
            {plural(ultima.productos, 'producto', 'productos')},{' '}
            {formatoLocal(ultima.creada_en, { day: 'numeric', month: 'short' })}
            , por {ultima.hecha_por}.{' '}
            <span className="text-adm-muted">{ultima.motivo}</span>
          </p>
          <Button
            variante="secundario"
            tamano="sm"
            icono={Undo2}
            onClick={() => setCuadro({ tipo: 'deshacer' })}
          >
            Deshacer
          </Button>
        </Card>
      )}

      {aviso && (
        <div
          role="alert"
          className="mb-4 p-4 border border-adm-warn rounded-ui bg-adm-warn/10 text-sm text-adm-ink"
        >
          <p className="font-bold">{aviso.titulo}</p>
          <p className="mt-1">{aviso.nombres.join(', ')}</p>
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-3 mb-6">
        <Card className="p-4 flex items-end gap-3">
          <label className="flex-1 min-w-0">
            <span className="block text-sm font-bold text-adm-ink mb-1.5">
              ¿Cuánto suben?
            </span>
            <Input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder={modo === PESOS ? 'Pesos' : 'Porcentaje'}
            />
          </label>
          <SegmentedControl
            opciones={[PORCENTAJE, PESOS]}
            valor={modo}
            onChange={setModo}
          />
        </Card>
        <Interruptor
          etiqueta="Subir también los extras"
          descripcion="Salen al final de la lista, por su grupo."
          encendido={conExtras}
          onCambiar={setConExtras}
        />
      </div>

      <div className="space-y-3 pb-4">
        {grupos.map((g) => (
          <Categoria
            key={g.clave}
            grupo={g}
            abierta={!cerradas.has(g.clave)}
            onAbrir={(abrir) => alternarEn(setCerradas, [g.clave], !abrir)}
            onMeter={(claves, dentro) => alternarEn(setFuera, claves, !dentro)}
            onCorregir={(clave, texto) =>
              setAMano((prev) => ({ ...prev, [clave]: texto }))
            }
            onRegresar={regresarALaRegla}
          />
        ))}
      </div>

      {/* Llega hasta el borde: lo negativo descuenta el relleno de PageShell,
          que si no deja ver la lista por debajo de la barra. */}
      <div className="sticky -bottom-6 md:-bottom-8 -mb-6 md:-mb-8 mt-auto py-3 bg-adm-bg border-t border-adm-border flex items-center justify-between gap-3">
        <p className="text-sm text-adm-muted" role="status">
          {conError > 0
            ? `${plural(conError, 'precio por corregir', 'precios por corregir')} antes de aplicar.`
            : cambios.length === 0
              ? 'Escribe cuánto suben, o corrige un precio a mano.'
              : `${plural(productos, 'producto', 'productos')} con precio nuevo.`}
        </p>
        <Button
          icono={TrendingUp}
          tamano="lg"
          className="shrink-0"
          disabled={conError > 0 || cambios.length === 0}
          onClick={abrirSubir}
        >
          Subir {plural(cambios.length, 'precio', 'precios')}
        </Button>
      </div>

      {cuadro?.tipo === 'subir' && (
        <Confirmar
          titulo={`Subir ${plural(cuadro.cambios.length, 'precio', 'precios')}`}
          explicacion={`${plural(cuadro.productos, 'producto cambia', 'productos cambian')} de precio en todos los aparatos al momento. Se puede deshacer.`}
          motivos={MOTIVOS_SUBIR}
          boton="Subir precios"
          onConfirmar={aplicar}
          onCerrar={cerrarSubir}
        />
      )}
      {cuadro?.tipo === 'deshacer' && ultima && (
        <Confirmar
          titulo="Deshacer la última subida"
          explicacion={`Regresa el precio anterior de ${plural(ultima.productos, 'producto', 'productos')}. Los que alguien cambió después no se tocan.`}
          motivos={MOTIVOS_DESHACER}
          boton="Deshacer"
          onConfirmar={deshacer}
          onCerrar={() => setCuadro(null)}
        />
      )}
    </PageShell>
  );
}

function Categoria({
  grupo,
  abierta,
  onAbrir,
  onMeter,
  onCorregir,
  onRegresar,
}) {
  const total = grupo.productos.length;
  const dentro = grupo.productos.filter((p) => p.dentro).length;
  const Flecha = abierta ? ChevronDown : ChevronRight;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3 bg-adm-bg">
        <input
          type="checkbox"
          className="w-4 h-4 accent-adm-accent shrink-0"
          aria-label={`Incluir ${grupo.titulo}`}
          checked={dentro === total}
          ref={(el) => {
            // A medias: unos sí y otros no. Sólo se puede poner por código.
            if (el) el.indeterminate = dentro > 0 && dentro < total;
          }}
          onChange={(e) =>
            onMeter(
              grupo.productos.map((p) => p.clave),
              e.target.checked,
            )
          }
        />
        <button
          type="button"
          aria-expanded={abierta}
          onClick={() => onAbrir(!abierta)}
          className="flex-1 min-w-0 flex items-center gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-adm-accent rounded-ui"
        >
          <Flecha className="w-4 h-4 text-adm-muted shrink-0" />
          <span className="font-bold text-adm-ink truncate">
            {grupo.titulo}
          </span>
          <span className="ml-auto text-xs text-adm-muted shrink-0">
            {grupo.entran > 0
              ? `${grupo.entran} de ${total}, +${grupo.promedio.toFixed(1)}% en promedio`
              : `0 de ${total}`}
          </span>
        </button>
      </div>
      {abierta && (
        <ul className="divide-y divide-adm-border">
          {grupo.productos.map((p) => (
            <li
              key={p.clave}
              className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 ${p.dentro ? '' : 'opacity-60'}`}
            >
              <label className="flex-1 min-w-40 flex items-center gap-3 text-sm text-adm-ink">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-adm-accent shrink-0"
                  checked={p.dentro}
                  onChange={(e) => onMeter([p.clave], e.target.checked)}
                />
                <span>{p.nombre}</span>
              </label>
              <div className="space-y-2">
                {p.precios.map((x) => (
                  <Precio
                    key={x.clave}
                    producto={p}
                    precio={x}
                    onCorregir={onCorregir}
                    onRegresar={onRegresar}
                  />
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Precio({ producto, precio: x, onCorregir, onRegresar }) {
  // Lo tecleado se guarda como texto en este renglón mientras se escribe. En
  // cuanto difiere de la regla, manda sobre ella.
  const [tecleado, setTecleado] = useState(null);
  const calculado = x.despues === null ? '' : String(x.despues / 100);
  const etiqueta =
    producto.precios.length > 1
      ? `Precio nuevo de ${producto.nombre}, ${x.etiqueta.toLowerCase()}`
      : `Precio nuevo de ${producto.nombre}`;
  return (
    <div className="flex items-center justify-end gap-2 text-sm">
      {producto.precios.length > 1 && (
        <span className="text-xs text-adm-muted">{x.etiqueta}</span>
      )}
      <span className="w-20 text-right tabular-nums text-adm-muted">
        {dinero(x.antes)}
      </span>
      <Input
        type="number"
        inputMode="decimal"
        min={x.antes / 100}
        step="any"
        aria-label={etiqueta}
        aria-invalid={!!(producto.dentro && x.error)}
        disabled={!producto.dentro}
        className={`!w-24 !py-1.5 text-right tabular-nums ${
          producto.dentro && x.error ? '!border-adm-danger' : ''
        }`}
        value={x.corregido ? (tecleado ?? calculado) : calculado}
        onChange={(e) => {
          setTecleado(e.target.value);
          onCorregir(x.clave, e.target.value);
        }}
      />
      <span className="w-24 text-xs">
        {producto.dentro && x.error ? (
          <span className="text-adm-danger font-bold">{x.error}</span>
        ) : x.corregido ? (
          <button
            type="button"
            title="Volver al precio calculado"
            onClick={() => onRegresar(x.clave)}
          >
            <Chip>a mano ×</Chip>
          </button>
        ) : x.despues === x.antes ? (
          <span className="text-adm-muted">no cambia</span>
        ) : null}
      </span>
    </div>
  );
}

/** Motivo y contraseña. `onConfirmar` devuelve el error, o `null` si salió. */
function Confirmar({
  titulo,
  explicacion,
  motivos,
  boton,
  onConfirmar,
  onCerrar,
}) {
  const [motivo, setMotivo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const listo = motivo.trim() !== '' && contrasena !== '' && !enviando;

  const enviar = async (e) => {
    e.preventDefault();
    if (!listo) return;
    setEnviando(true);
    setError('');
    const falla = await onConfirmar({ motivo: motivo.trim(), contrasena });
    // Si salió bien, el cuadro ya se cerró desde arriba.
    if (falla) {
      setError(falla);
      setContrasena('');
      setEnviando(false);
    }
  };

  return (
    <Modal
      as="form"
      onSubmit={enviar}
      titulo={titulo}
      onClose={enviando ? undefined : onCerrar}
      cerrarConEscape={!enviando}
      ancho="max-w-md"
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
            {enviando ? 'Aplicando…' : boton}
          </Button>
        </>
      }
    >
      <p className="text-sm text-adm-muted">{explicacion}</p>
      <Field label="Motivo" requerido>
        <div className="flex flex-wrap gap-2 mb-2">
          {motivos.map((m) => (
            <Button
              key={m}
              variante={motivo === m ? 'primario' : 'secundario'}
              tamano="sm"
              aria-pressed={motivo === m}
              onClick={() => setMotivo(m)}
            >
              {m}
            </Button>
          ))}
        </div>
        <Input
          aria-label="Motivo"
          maxLength={300}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="U otro motivo"
        />
      </Field>
      <Field label="Tu contraseña" requerido>
        <Input
          type="password"
          aria-label="Tu contraseña"
          autoComplete="current-password"
          value={contrasena}
          onChange={(e) => setContrasena(e.target.value)}
        />
      </Field>
      {error && (
        <p role="alert" className="text-sm font-bold text-adm-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
