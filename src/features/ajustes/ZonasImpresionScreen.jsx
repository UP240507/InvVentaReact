import { Fragment, useState, useEffect, useMemo } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { PageShell, PageHeader, Button } from '../../components/ui';
import { ESTACION_POR_OMISION } from '../../lib/Estaciones';
import { esPaquete } from '../../lib/Inventario';
import {
  Printer,
  ReceiptText,
  ChevronDown,
  ChevronRight,
  Plus,
  X,
  Save,
  Tag,
  Server,
  Coffee,
  UtensilsCrossed,
} from 'lucide-react';

const iconoEstacion = (nombre) => {
  const n = (nombre || '').toLowerCase();
  if (n.includes('barra') || n.includes('bar')) return Coffee;
  return UtensilsCrossed;
};

/** Las celdas de una fila: una por estación, y se toca la celda entera. */
function CeldasDeEstacion({ zonas, grupo, nombre, elegida, tenue, onElegir }) {
  return zonas.map((z) => {
    const aqui = elegida === z;
    return (
      <td
        key={z}
        className={`p-0 text-center ${aqui && !tenue ? 'bg-adm-info/10' : 'group-hover:bg-adm-bg'}`}
      >
        <label className="flex items-center justify-center min-h-12 cursor-pointer">
          <input
            type="radio"
            name={grupo}
            aria-label={`${nombre} a ${z}`}
            checked={aqui}
            onChange={() => onElegir(z)}
            className={`w-5 h-5 accent-adm-info cursor-pointer ${tenue ? 'opacity-40' : ''}`}
          />
        </label>
      </td>
    );
  });
}

function CeldaDePaquete({ columnas }) {
  return (
    <td
      colSpan={columnas}
      className="px-3 py-1.5 text-center text-xs font-bold text-adm-muted"
    >
      Cada platillo del paquete sale en su estación
    </td>
  );
}

export default function ZonasImpresionScreen() {
  const {
    configuracion,
    recetas,
    roles_permisos,
    updateConfiguracion,
    showToast,
  } = useAppStore();

  const [zonas, setZonas] = useState(['Cocina', 'Barra']);
  const [nuevaZona, setNuevaZona] = useState('');
  const [enrutamiento, setEnrutamiento] = useState({});
  // Sólo los que NO salen donde su categoría: { [id de receta]: estación }.
  const [porPlatillo, setPorPlatillo] = useState({});
  const [abiertas, setAbiertas] = useState(() => new Set());
  // Los minutos en que «listo» pide confirmar, por estación (G6).
  const [minutos, setMinutos] = useState({});

  // Cuándo sale papel de cocina. Vive en esta pantalla y no en Configuración
  // porque es la misma decisión que el enrutamiento: cómo se entera cocina.
  //
  // `siempre` de fábrica y no `sin_nube`: una cocina SIN pantalla que deja de
  // recibir papel no prepara el pedido, y eso se descubre con el cliente
  // esperando. Gastar rollo de más se descubre mirando el rollo.
  const [imprimirComandas, setImprimirComandas] = useState('siempre');

  // Cuántos papeles se entregan por mesa. Los dos flujos existen de verdad:
  // hay locales que dan una pre-cuenta para revisar y luego un ticket de pago,
  // y hay locales —AZUL— que entregan uno solo. Imponer cualquiera de los dos
  // obligaría a la mitad a trabajar como no trabaja.
  const [flujoCuenta, setFlujoCuenta] = useState('precuenta_y_ticket');

  // Categorías REALES: las del menú (recetas activas), no solo config.categorias.
  // Es la fuente de verdad de qué se enruta. Une ambas por si acaso.
  const categoriasMenu = useMemo(() => {
    const deRecetas = (recetas || [])
      .filter((r) => r.activo !== false)
      .map((r) => r.categoria || 'Sin Categoría');

    // Defensa contra datos corruptos: configuracion.categorias DEBE ser array,
    // pero a veces llega como string JSON doble-codificado ('["A","B"]') que, al
    // hacer spread, se explota carácter por carácter ('[', '"', 'A'...). Aquí lo
    // normalizamos a array pase lo que pase.
    let deConfig = configuracion?.categorias ?? [];
    if (typeof deConfig === 'string') {
      try {
        const parsed = JSON.parse(deConfig);
        deConfig = Array.isArray(parsed) ? parsed : [];
      } catch {
        deConfig = [];
      }
    }
    if (!Array.isArray(deConfig)) deConfig = [];

    return [...new Set([...deRecetas, ...deConfig])].filter(Boolean).sort();
  }, [recetas, configuracion]);

  const { platillosPorCategoria, soloPaquetes } = useMemo(() => {
    const porCategoria = new Map();
    for (const r of recetas || []) {
      if (r.activo === false) continue;
      const c = r.categoria || 'Sin Categoría';
      if (!porCategoria.has(c)) porCategoria.set(c, []);
      porCategoria.get(c).push(r);
    }
    for (const lista of porCategoria.values())
      lista.sort((a, b) =>
        String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'),
      );
    // Un paquete no va a una estación: `construirItemsComanda` manda cada
    // platillo suyo a la que le toca. Pedir estación para una categoría que
    // sólo trae paquetes sería preguntar algo que nadie lee.
    const solo = new Set(
      [...porCategoria].filter(([, l]) => l.every(esPaquete)).map(([c]) => c),
    );
    return { platillosPorCategoria: porCategoria, soloPaquetes: solo };
  }, [recetas]);

  useEffect(() => {
    if (configuracion) {
      if (configuracion.zonas_produccion?.length > 0) {
        setZonas(configuracion.zonas_produccion);
      }
      if (configuracion.imprimir_comandas) {
        setImprimirComandas(configuracion.imprimir_comandas);
      }
      if (configuracion.flujo_cuenta) {
        setFlujoCuenta(configuracion.flujo_cuenta);
      }
      if (configuracion.enrutamiento) {
        setEnrutamiento(configuracion.enrutamiento);
      }
      setPorPlatillo(configuracion.enrutamiento_platillos || {});
      setMinutos(configuracion.confirmar_listo_min || {});
    }
  }, [configuracion]);

  const agregarZona = (e) => {
    e.preventDefault();
    const z = nuevaZona.trim();
    if (!z || zonas.includes(z)) return;
    setZonas([...zonas, z]);
    setNuevaZona('');
  };

  const quitarZona = (zonaEliminar) => {
    if (zonas.length <= 1)
      return showToast('Debe quedar al menos una estación', 'error');
    const nuevasZonas = zonas.filter((z) => z !== zonaEliminar);
    setZonas(nuevasZonas);
    // Reasignar categorías huérfanas a la primera zona disponible.
    const fallback = nuevasZonas[0] || '';
    const nuevoEnr = { ...enrutamiento };
    Object.keys(nuevoEnr).forEach((cat) => {
      if (nuevoEnr[cat] === zonaEliminar) nuevoEnr[cat] = fallback;
    });
    setEnrutamiento(nuevoEnr);
    // El platillo que salía ahí vuelve a la estación de su categoría.
    setPorPlatillo((p) =>
      Object.fromEntries(
        Object.entries(p).filter(([, z]) => z !== zonaEliminar),
      ),
    );
    setMinutos(({ [zonaEliminar]: _, ...resto }) => resto);
  };

  // Hasta la 0.3.20 una categoría sin repartir se enseñaba como si fuera a la
  // primera estación, y en realidad caía en Cocina sin decirlo.
  const sinEstacion = categoriasMenu.filter(
    (c) => !soloPaquetes.has(c) && !zonas.includes(enrutamiento[c]),
  );
  // Con las estaciones en el puesto, una donde no trabaja nadie sólo se mira.
  const sinPuesto = zonas.filter(
    (z) =>
      (roles_permisos || []).length > 0 &&
      !roles_permisos.some(
        (r) =>
          !Array.isArray(r?.capacidades?.estaciones) ||
          r.capacidades.estaciones.includes(z),
      ),
  );

  // La tabla queda lejos del botón de arriba: sin este aviso, repartir y
  // salirse sin guardar parece haber funcionado.
  const repartoCambiado =
    categoriasMenu.some(
      (c) =>
        (enrutamiento[c] || '') !== (configuracion?.enrutamiento?.[c] || ''),
    ) ||
    [...platillosPorCategoria.values()]
      .flat()
      .some(
        (r) =>
          (porPlatillo[r.id] || '') !==
          (configuracion?.enrutamiento_platillos?.[r.id] || ''),
      );

  // Tocar la estación de la categoría quita la excepción en vez de guardarla:
  // si mañana la categoría se muda, el platillo se muda con ella.
  const asignarPlatillo = (receta, categoria, zona) =>
    setPorPlatillo((prev) => {
      const { [receta.id]: _, ...resto } = prev;
      return enrutamiento[categoria] === zona
        ? resto
        : { ...resto, [receta.id]: zona };
    });

  // Con muchas categorías la tabla se parte en dos, lado a lado, para que la
  // página no crezca. Con más de tres estaciones cada mitad ya no cabría.
  const mitad = Math.ceil(categoriasMenu.length / 2);
  const columnas =
    categoriasMenu.length > 7 && zonas.length <= 3
      ? [categoriasMenu.slice(0, mitad), categoriasMenu.slice(mitad)]
      : [categoriasMenu];

  const abrirCategoria = (cat) =>
    setAbiertas((prev) => {
      const n = new Set(prev);
      if (!n.delete(cat)) n.add(cat);
      return n;
    });

  const asignarCategoria = (categoria, zona) => {
    setEnrutamiento((prev) => ({ ...prev, [categoria]: zona }));
  };

  const repartirLasQueFaltan = (zona) =>
    setEnrutamiento((prev) => ({
      ...prev,
      ...Object.fromEntries(sinEstacion.map((c) => [c, zona])),
    }));

  // Lo que coincide con su categoría deja de ser excepción, también cuando fue
  // la categoría la que se mudó: así sólo se guarda lo que de verdad va aparte.
  const soloExcepciones = () => {
    const deCategoria = new Map(
      (recetas || []).map((r) => [
        String(r.id),
        enrutamiento[r.categoria || 'Sin Categoría'],
      ]),
    );
    return Object.fromEntries(
      Object.entries(porPlatillo).filter(
        ([id, z]) => deCategoria.get(id) !== z,
      ),
    );
  };

  const guardar = async () => {
    // Un solo camino de guardado: updateConfiguracion ya persiste (optimista +
    // Supabase/cola). NO duplicar con enqueueAction (causaba doble escritura).
    // Se espera a que quede anotado antes de decir que se guardó (H53).
    await updateConfiguracion({
      ...configuracion,
      zonas_produccion: zonas,
      enrutamiento,
      enrutamiento_platillos: soloExcepciones(),
      confirmar_listo_min: minutos,
      imprimir_comandas: imprimirComandas,
      flujo_cuenta: flujoCuenta,
    });
    showToast('Enrutamiento de KDS actualizado', 'success');
  };

  return (
    <PageShell ancho="max-w-5xl">
      <PageHeader
        icono={Printer}
        titulo="Zonas de Producción"
        descripcion="Enruta los platillos al KDS de cocina o barra"
        acciones={
          <Button icono={Save} onClick={guardar}>
            Guardar reglas
          </Button>
        }
      />

      {/* CUÁNTOS PAPELES POR MESA ──────────────────────────────────────────── */}
      <div className="bg-white dark:bg-adm-panel p-6 rounded-ui-lg border-2 border-adm-border shadow-sm mb-8">
        <h3 className="text-xs font-black text-adm-muted uppercase tracking-widest mb-2 flex items-center gap-2">
          <ReceiptText className="w-4 h-4" /> La cuenta de la mesa
        </h3>
        <p className="text-sm text-adm-muted font-medium mb-4">
          Qué se imprime cuando el mesero pide la cuenta, y qué al cobrar.
        </p>

        <div className="space-y-2">
          {[
            {
              v: 'ticket_final',
              t: 'Un solo papel (el ticket final)',
              d: 'Al pedir la cuenta sale el ticket con folio y es el comprobante. Al cobrar no se imprime nada más; sólo se registra la propina.',
            },
            {
              v: 'precuenta_y_ticket',
              t: 'Dos papeles (pre-cuenta y ticket)',
              d: 'Primero una pre-cuenta para que el cliente revise, y el ticket de pago al cobrar.',
            },
          ].map((o) => (
            <label
              key={o.v}
              className={`flex gap-3 p-3 rounded-ui border-2 cursor-pointer transition-colors ${
                flujoCuenta === o.v
                  ? 'border-adm-accent bg-adm-accent/5'
                  : 'border-adm-border hover:border-adm-muted'
              }`}
            >
              <input
                type="radio"
                name="flujo_cuenta"
                value={o.v}
                checked={flujoCuenta === o.v}
                onChange={(e) => setFlujoCuenta(e.target.value)}
                className="mt-1"
              />
              <span>
                <span className="block font-black text-adm-ink text-sm">
                  {o.t}
                </span>
                <span className="block text-xs text-adm-muted font-medium">
                  {o.d}
                </span>
              </span>
            </label>
          ))}
        </div>
      </div>

      {/* CUÁNDO SALE PAPEL ────────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-adm-panel p-6 rounded-ui-lg border-2 border-adm-border shadow-sm mb-8">
        <h3 className="text-xs font-black text-adm-muted uppercase tracking-widest mb-2 flex items-center gap-2">
          <Printer className="w-4 h-4" /> Cuándo imprimir las comandas
        </h3>
        <p className="text-sm text-adm-muted font-medium mb-4">
          El KDS es el canal principal. El papel existe para que cocina se
          entere cuando la pantalla no puede.
        </p>

        {imprimirComandas !==
          (configuracion?.imprimir_comandas || 'siempre') && (
          <div className="flex items-center justify-between gap-3 mb-4 p-3 rounded-ui border-2 border-adm-accent bg-adm-accent/5">
            <p className="text-xs font-black text-adm-ink">
              Cambiado: falta guardar para que aplique.
            </p>
            <Button icono={Save} onClick={guardar}>
              Guardar
            </Button>
          </div>
        )}

        <div className="space-y-2">
          {[
            {
              v: 'siempre',
              t: 'Siempre',
              d: 'La cocina no tiene pantalla, o se quiere papel de todos modos.',
            },
            {
              v: 'sin_nube',
              t: 'Sólo cuando no llegó a la nube',
              d: 'Con pantallas de KDS: el papel sale únicamente si la comanda no pudo sincronizarse y nadie la vio.',
            },
            {
              v: 'nunca',
              t: 'Nunca',
              d: 'Se confía en las pantallas incluso sin internet.',
            },
          ].map((o) => (
            <label
              key={o.v}
              className={`flex gap-3 p-3 rounded-ui border-2 cursor-pointer transition-colors ${
                imprimirComandas === o.v
                  ? 'border-adm-accent bg-adm-accent/5'
                  : 'border-adm-border hover:border-adm-muted'
              }`}
            >
              <input
                type="radio"
                name="imprimir_comandas"
                value={o.v}
                checked={imprimirComandas === o.v}
                onChange={(e) => setImprimirComandas(e.target.value)}
                className="mt-1"
              />
              <span>
                <span className="block font-black text-adm-ink text-sm">
                  {o.t}
                </span>
                <span className="block text-xs text-adm-muted font-medium">
                  {o.d}
                </span>
              </span>
            </label>
          ))}
        </div>
      </div>

      {/* Las estaciones van arriba y a lo ancho: al lado, dejaban media página
          en blanco y le quitaban a la tabla el sitio para partirse en dos. */}
      <div className="space-y-8">
        <div className="bg-white dark:bg-adm-panel p-6 rounded-ui-lg border-2 border-adm-border shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="text-xs font-black text-adm-muted uppercase tracking-widest flex items-center gap-2">
              <Server className="w-4 h-4" /> Estaciones Activas
            </h3>

            <form onSubmit={agregarZona} className="flex gap-2 w-full sm:w-72">
              <input
                type="text"
                value={nuevaZona}
                onChange={(e) => setNuevaZona(e.target.value)}
                placeholder="Ej. Parrilla, Postres..."
                className="flex-1 min-w-0 px-4 py-2 bg-adm-bg border-2 border-adm-field rounded-ui font-bold text-adm-ink outline-none focus:border-adm-info dark:focus:border-adm-info transition-colors"
              />
              <button
                type="submit"
                aria-label="Agregar estación"
                className="px-4 py-2 bg-adm-info text-adm-info-fg rounded-ui font-black hover:bg-adm-info transition-colors"
              >
                <Plus className="w-5 h-5" />
              </button>
            </form>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {zonas.map((zona) => {
              const Icon = iconoEstacion(zona);
              return (
                <div
                  key={zona}
                  className="bg-adm-bg border-2 border-adm-border px-4 py-3 rounded-ui group"
                >
                  <div className="flex justify-between items-center">
                    <span className="font-black text-adm-ink flex items-center gap-3">
                      <Icon className="w-4 h-4 text-adm-muted" /> {zona}
                    </span>
                    <button
                      onClick={() => quitarZona(zona)}
                      aria-label={`Quitar ${zona}`}
                      className="text-adm-muted hover:text-adm-danger dark:hover:text-adm-danger opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <label className="mt-2 flex items-center justify-between gap-3 text-xs font-bold text-adm-muted">
                    <span>
                      Confirmar “listo” antes de (min)
                      <span className="block font-medium">0: no pregunta</span>
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      step={1}
                      value={minutos[zona] ?? 0}
                      onChange={(e) =>
                        setMinutos((m) => ({
                          ...m,
                          [zona]: Math.min(
                            30,
                            Math.max(
                              0,
                              Math.trunc(Number(e.target.value)) || 0,
                            ),
                          ),
                        }))
                      }
                      aria-label={`Minutos para confirmar listo en ${zona}`}
                      className="w-16 px-2 py-2 text-center bg-white dark:bg-adm-panel border-2 border-adm-field rounded-ui font-black text-adm-ink outline-none focus:border-adm-info"
                    />
                  </label>
                  {sinPuesto.includes(zona) && (
                    <p className="mt-2 text-xs font-bold text-adm-danger">
                      Ningún puesto trabaja aquí: nadie podrá marcar sin PIN. Se
                      cambia en Permisos, “Trabaja en”.
                    </p>
                  )}
                </div>
              );
            })}
            {zonas.length === 0 && (
              <p className="text-sm font-bold text-adm-muted text-center py-4">
                No hay zonas configuradas.
              </p>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-adm-panel rounded-ui-lg border-2 border-adm-border shadow-sm p-6">
          <h3 className="text-xl font-black text-adm-ink mb-2">
            A dónde va cada categoría
          </h3>
          <p className="text-sm font-bold text-adm-muted mb-4">
            Toca la estación que prepara cada una. Si un platillo sale en otra,
            abre su categoría y cámbialo sólo a él.
          </p>

          {sinEstacion.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 mb-4 p-3 rounded-ui border-2 border-adm-warn bg-adm-warn/10 text-sm font-bold text-adm-ink">
              <p role="status">
                {sinEstacion.length === 1
                  ? 'Falta 1 categoría por repartir'
                  : `Faltan ${sinEstacion.length} categorías por repartir`}
                {zonas.includes(ESTACION_POR_OMISION)
                  ? `. Mientras tanto van a ${ESTACION_POR_OMISION}.`
                  : '. Mientras tanto no salen en ninguna pantalla.'}
              </p>
              <p className="flex flex-wrap items-center gap-2">
                Mandarlas a
                {zonas.map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => repartirLasQueFaltan(z)}
                    aria-label={`Las que faltan, a ${z}`}
                    className="px-3 min-h-10 rounded-ui border-2 border-adm-field bg-white dark:bg-adm-panel text-adm-info font-black"
                  >
                    {z}
                  </button>
                ))}
              </p>
            </div>
          )}

          {repartoCambiado && (
            <div className="flex items-center justify-between gap-3 mb-4 p-3 rounded-ui border-2 border-adm-accent bg-adm-accent/5">
              <p className="text-xs font-black text-adm-ink">
                Cambiado: falta guardar para que aplique.
              </p>
              <Button icono={Save} onClick={guardar}>
                Guardar
              </Button>
            </div>
          )}

          {categoriasMenu.length === 0 ? (
            <div className="bg-adm-bg border-2 border-dashed border-adm-border rounded-ui p-10 text-center">
              <Tag className="w-10 h-10 text-adm-muted mx-auto mb-3" />
              <h4 className="font-black text-adm-muted dark:text-adm-ink">
                No hay categorías
              </h4>
              <p className="text-xs font-bold text-adm-muted mt-1">
                Crea recetas con categorías para poder enrutarlas.
              </p>
            </div>
          ) : (
            // Una columna por estación: se ve de un vistazo qué va a dónde y se
            // cambia con un toque, sin abrir un menú por categoría.
            <div
              className={`grid gap-4 items-start ${columnas.length > 1 ? 'lg:grid-cols-2' : ''}`}
            >
              {columnas.map((categorias) => (
                <div
                  key={categorias[0]}
                  className="overflow-x-auto custom-scrollbar border-2 border-adm-border rounded-ui"
                >
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-adm-bg border-b-2 border-adm-border text-adm-ink">
                        <th
                          scope="col"
                          className="sticky left-0 z-10 bg-adm-bg text-left px-3 py-2 font-black"
                        >
                          Categoría
                        </th>
                        {zonas.map((z) => (
                          <th
                            key={z}
                            scope="col"
                            className="px-2 py-2 min-w-24 font-black align-top"
                          >
                            {z}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {categorias.map((cat) => {
                        const falta = sinEstacion.includes(cat);
                        const platillos = platillosPorCategoria.get(cat) || [];
                        const n = platillos.length;
                        const abierta = abiertas.has(cat);
                        const dePaquetes = soloPaquetes.has(cat);
                        const aparte = platillos.filter(
                          (r) =>
                            !esPaquete(r) &&
                            porPlatillo[r.id] &&
                            porPlatillo[r.id] !== enrutamiento[cat],
                        ).length;
                        const Flecha = abierta ? ChevronDown : ChevronRight;
                        const texto = (
                          <span>
                            {cat}
                            <span
                              className={`block text-xs font-medium ${falta ? 'text-adm-danger' : 'text-adm-muted'}`}
                            >
                              {n === 1 ? '1 platillo' : `${n} platillos`}
                              {falta && ', sin repartir'}
                              {aparte > 0 && `, ${aparte} en otra estación`}
                            </span>
                          </span>
                        );
                        return (
                          <Fragment key={cat}>
                            <tr className="group border-b border-adm-border last:border-b-0">
                              <th
                                scope="row"
                                className="sticky left-0 z-10 bg-white dark:bg-adm-panel group-hover:bg-adm-bg text-left p-0 font-bold text-adm-ink"
                              >
                                {n > 0 && !dePaquetes ? (
                                  <button
                                    type="button"
                                    onClick={() => abrirCategoria(cat)}
                                    aria-expanded={abierta}
                                    aria-label={`Platillos de ${cat}`}
                                    className="w-full min-h-12 px-2 py-1.5 flex items-center gap-1.5 text-left"
                                  >
                                    <Flecha className="w-4 h-4 shrink-0 text-adm-muted" />
                                    {texto}
                                  </button>
                                ) : (
                                  <span className="flex items-center min-h-12 py-1.5 pl-7.5 pr-2">
                                    {texto}
                                  </span>
                                )}
                              </th>
                              {dePaquetes ? (
                                <CeldaDePaquete columnas={zonas.length} />
                              ) : (
                                <CeldasDeEstacion
                                  zonas={zonas}
                                  grupo={`estacion-${cat}`}
                                  nombre={cat}
                                  elegida={enrutamiento[cat]}
                                  onElegir={(z) => asignarCategoria(cat, z)}
                                />
                              )}
                            </tr>
                            {abierta &&
                              platillos.map((r) => {
                                const propia =
                                  porPlatillo[r.id] &&
                                  porPlatillo[r.id] !== enrutamiento[cat];
                                return (
                                  <tr
                                    key={r.id}
                                    className="group border-b border-adm-border last:border-b-0"
                                  >
                                    <th
                                      scope="row"
                                      className="sticky left-0 z-10 bg-white dark:bg-adm-panel group-hover:bg-adm-bg text-left pl-10 pr-2 py-1.5 font-medium text-adm-ink"
                                    >
                                      {r.nombre}
                                    </th>
                                    {esPaquete(r) ? (
                                      <CeldaDePaquete columnas={zonas.length} />
                                    ) : (
                                      <CeldasDeEstacion
                                        zonas={zonas}
                                        grupo={`platillo-${r.id}`}
                                        nombre={r.nombre}
                                        elegida={
                                          porPlatillo[r.id] || enrutamiento[cat]
                                        }
                                        // Tenue: sólo sigue a su categoría.
                                        tenue={!propia}
                                        onElegir={(z) =>
                                          asignarPlatillo(r, cat, z)
                                        }
                                      />
                                    )}
                                  </tr>
                                );
                              })}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}
