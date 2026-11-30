# Sistema visual

> **Qué es:** las decisiones de diseño que el código ya sigue: los tokens y
> las dos superficies (administración y operación), los temas, el radio, la
> tipografía y cómo se adapta a teléfono y tablet. Juntado el 30-nov de dos
> documentos de julio y agosto **con su texto tal cual**: sólo bajaron un
> nivel los encabezados, y cada parte conserva sus fechas.
>
> Lo decidido después y todavía sin construir (peso de letra, piso de 12 px,
> bordes, sombras, botones de 44 px, el Dashboard) está en el proyecto de
> claude.ai, `claude/DECISION_13-NOV_DISENO_VISUAL.md`, para la fase 4. La
> identidad de marca, en `claude/DECISION_20-NOV_IDENTIDAD_EN_PANTALLAS.md`.

1. Proyecto D: el sistema de tokens y las dos superficies (19-jul) (antes `PROYECTO_D_DISENO.md`)
2. Teléfono y tablet: lectura de las maquetas y decisiones (5-ago) (antes `docs/MOCKUPS_RESPONSIVE.md`)

---

## 1 · Proyecto D: el sistema de tokens y las dos superficies (19-jul)

<!-- Antes: PROYECTO_D_DISENO.md -->

## Proyecto D — Rediseño de interfaz y experiencia (Tauri-first)

Decisión (Chris, 19-jul): **HÍBRIDO POR CONTEXTO**, un solo sistema de tokens con dos superficies.

- **ADMIN** (dashboard, reportes, catálogos, compras, RH, CRM, facturas, config): lenguaje EDITORIAL del mock de Figma Make — crema/terracota/marino claro + variante dark navy ("noche"), Fraunces para display, Figtree para UI, esquinas casi rectas (`--radius-adm`), denso, teclado-first.
- **OPERACIÓN** (POS, KDS, mesas, espera, checador, propinero): carácter INDUSTRIAL — targets táctiles ≥44px, cifras grandes legibles a un metro — y la ESTRUCTURA del mock: inspector contextual derecho, tabs de sección, atajos a la vista.
  - **CORRECCIÓN 1 (Chris, 25-jul)**: la regla original decía "operación NO cambia de paleta" (obsidiana/cesped/arrecife quemados). Estaba mal: el tenant elegía tema y no se notaba **justo en las pantallas que más se usan**. Ahora operación tiene sus propias variables por tema, `--ops-*`, con la misma mecánica que las `adm-*` (un bloque por tema × claro/oscuro).
  - **CORRECCIÓN 2 (Chris, 25-jul)**: el radio TAMPOCO distingue a las superficies. Convivían nueve radios (2.5rem en operación, 2px en admin, xl/2xl/3xl sueltos) y el salto entre pantallas se leía como dos productos distintos. Ahora hay **una escala única en toda la app**:
    - `--radius-ui` **2px** — controles y tarjetas (botones, chips, inputs, filas, pestañas).
    - `--radius-ui-lg` **4px** — superficies grandes (modales, paneles a ancho completo).
    - `rounded-full` queda fuera de la escala: ahí el círculo es la forma (avatares, puntos de estado), no una esquina.
    - **Por qué dos pasos y no uno**, con el multi-dispositivo en mente: el radio es un valor ABSOLUTO en px y no escala con el viewport, así que un mismo 2px se percibe redondo en un chip de 24px y desaparece en un modal de 600px — en el teléfono, a 30 cm, la diferencia se ve. Subir el radio solo en las superficies grandes mantiene la redondez PERCIBIDA constante de un chip a un modal.
    - Migrados 773 radios en 45 archivos. `--radius-adm` y `--radius-brand` se **eliminaron**: dejarlos vivos invitaba a reintroducir un radio fuera de la escala sin darse cuenta. Verificado por script que no queda ni uno suelto.
  - Conclusión: lo único que distingue admin de operación es el **carácter** —densidad, tamaño de los targets, escala tipográfica—, no el color ni la forma.
- Compartido: espaciado, iconografía (lucide), números tabulares, patrones de modal.

Referencia visual: zip de Figma Make (App.tsx con los 22 módulos mockeados + `design-system-spec.md` del industrial). Los tokens `adm-*` ya viven en `src/index.css` junto a los `ui-*`/`brand-*`.

### Temas de color (aprobados por Chris, 19-jul)

TRES temas por tenant (`configuracion.tema_color`, migración `20260720020019`, CHECK en DB) × claro/oscuro por dispositivo: **Terracota** (default, editorial del mock), **Vino × Cesped** (identidad vino + verde de marca como acción; en oscuro usa el cesped #00E5A0 puro) y **Fénix** (la paleta del logo: coral acción, esmeralda éxito, vino cobro, magenta detalles). Implementación: variables semánticas `--adm-*` por `[data-tema] × .dark` en `index.css` + `@theme inline` (utilidades `bg-adm-*` vivas); `aplicarTemaColor` en useAppStore (boot desde localStorage sin parpadeo, fuente de verdad el fetch/Dexie de configuracion); selector con swatches en Configuración → Restaurante, candado `admin_config`. Roles fijos de color: accent=acción, ok=éxito, danger=alerta, cobro=CTA dinero, chip=badge. Tema nuevo = un bloque CSS, cero JSX.

### Tandas

1. **Fundación** ✅ tokens semánticos + 3 temas + selector (hecho). PENDIENTE: fuentes self-hosted para offline/Tauri — `npm i @fontsource/fraunces @fontsource/figtree` e importarlas en `main.jsx` (Google Fonts no sirve offline sin el SW, y Tauri corre sin SW).
2. **Shell admin** ✅ (25-jul) — StatusBar inferior, sidebar editorial **colapsable 208↔56 con `Ctrl+B`** (persistido por dispositivo en localStorage; en modo icono los microtítulos de grupo se sustituyen por reglas y cada ítem lleva `title`), **Topbar** nueva (colapso, ubicación grupo+título, **buscador global**, centro de alertas) y **primitivas `adm-*` reutilizables**. Piezas nuevas:
   - `lib/Navegacion.js` — catálogo único del menú (antes embebido en SidebarLayout). Lo consumen sidebar, buscador y —tanda 3— `Ctrl+K`/`Ctrl+1..9`. Incluye `esRutaOperacion()`: **la superficie la decide la ruta aquí**, no cada pantalla (operación conserva fondo industrial, admin va sobre crema `adm-bg`).
   - `lib/BuscadorGlobal.js` — motor PURO (sin React/store/red). Indexa solo lo que el store ya tiene en memoria → funciona offline. Recursos: mesas, ingredientes, recetas, modificadores, proveedores, clientes, staff, órdenes de compra + navegación. **Doble candado de seguridad**: un recurso se indexa solo si su ruta está en el menú visible Y pasa `puedeVerRuta` (un mesero sin CRM no puede sacar la cartera de clientes por el buscador). 13 aserciones en `BuscadorGlobal.test.js`.
   - `components/Topbar.jsx` — el centro de alertas se MUDÓ aquí desde el sidebar (a 56px no cabía la campana, y una alerta de cobro no puede depender de que la barra esté expandida). `Ctrl+K` hoy enfoca el buscador: es el puente hacia la palette de la tanda 3.
   - `components/ui/Adm.jsx` + barril `ui/index.js` — PageShell, PageHeader, Button/IconButton, Card, Chip, EmptyState, SearchField, SegmentedControl, Field/Input/Textarea/Select, tabla densa (TableWrap/Table/THead/TBody/Th/Tr/Td/TdNum, zebra por CSS `even:`) y Modal/ConfirmModal. Cero colores literales: solo roles `adm-*`. **No importar en operación.**
   - `store/useShellStore.js` — preferencias de chasis (colapso, buscador), por dispositivo, fuera de useAppStore.
   - Pilotos migrados: **AuditoriaScreen** (patrón de tabla densa) y **ProveedoresScreen** (CRUD completo: grid, modal de alta/edición, confirmación destructiva). Proveedores estrena el contrato del buscador global: el término llega en `location.state.busquedaGlobal` y precarga el filtro de la pantalla — eso replica el resto en la tanda 5.
3. **Atajos de teclado** — capa global ✅ (25-jul); los scopes por módulo quedan para las tandas 4-5.
   - `lib/Atajos.js` — registro central puro, sin libs. UN listener en `window` despacha a los scopes registrados. Tres razones para el registro (y no `useEffect` sueltos, que es lo que había en la tanda 2): (a) F1 necesita poder LISTAR lo vigente, (b) **precedencia** — el scope montado más tarde gana sobre el global, así un módulo sobrescribe un atajo sin desregistrarlo, (c) un solo guard de "estoy escribiendo en un campo". Normaliza combos (`Shift+Ctrl+L` ≡ `ctrl+shift+l`) y usa la tecla FÍSICA (`e.code`) porque con Shift `e.key` llega transformado.
   - `hooks/useAtajos.js` — `useAtajos(scope, mapa, { titulo })`: alta/baja con el ciclo de vida del componente. Los handlers se resuelven contra un ref, así el mapa no re-registra el scope en cada tecleo. `useRegistroAtajos()` (useSyncExternalStore) alimenta la ayuda.
   - `components/AyudaAtajos.jsx` (**F1**) — se pinta desde el registro vivo, nunca de una lista escrita a mano: la ayuda no puede mentir. Un atajo sin `descripcion` no se documenta (incentivo a ponerla).
   - `components/CommandPalette.jsx` (**Ctrl+K**) — reusa `lib/BuscadorGlobal` tal cual y le suma `lib/Acciones`. **La palette es otra puerta de entrada, no un atajo visual**: pasa por los mismos filtros de capacidades y de plan que el sidebar. Se monta al abrir (estado limpio por ciclo de vida, sin efecto que resetee).
   - `lib/Acciones.js` — catálogo de acciones rápidas, puro y testeado: tema, colapsar menú, ver atajos, abrir/cerrar turno (gated por `abre_caja` + estado de caja), perfil, mi plan (`gestion`), cerrar sesión. Una acción sin callback no se muestra.
   - **Decisión de Chris (25-jul): el teclado es para la OPERACIÓN del día, no para navegar.** Se retiraron los `Ctrl+1..9`: un atajo que el cajero no usa cinco veces por turno no se memoriza y solo engorda la ayuda. Navegar se hace con `Ctrl+K`, que además busca. Globales, solo chasis: `Ctrl+K`, `Ctrl+B`, `Ctrl+Shift+L`, `F1`.
   - **Scopes operativos** (llaman a los MISMOS handlers que los botones, así que heredan sus gates — un atajo que esquive una validación es un bug de caja, no una comodidad; y se apagan con un modal encima):
     - **POS** — teclas de función, la convención de los POS de restaurante (Aloha/Micros/SoftRestaurant): `F9` cobrar · `F2` a producción · `F4` pedir la cuenta · `+/−` cantidad de la última línea agregada · `Esc` salir. Con un cuadro abierto, un scope `pos-modal` de mayor precedencia hace que `Esc` cierre el cuadro en vez de sacarte del POS.
     - **KDS** — `1..9` marcan lista la comanda N de la estación (badge numerado en cada tarjeta; solo hasta 9, más allá el operador ya no cuenta de un vistazo) · `←/→` cambian de estación · `Esc` sale. La cocina no usa ratón: hay grasa, prisa y a veces guantes.
     - **Mesas** — `flechas` mueven la selección (las verticales saltan una fila real: se leen las columnas del grid con `getComputedStyle`, que es responsive 1→5) · `Enter` abre —o **cobra**, y la etiqueta del hint lo dice, si la mesa está `por_cobrar`— · `R` reservar/liberar · `T` traspasar · `J` juntar · `E` editar.
   - **Mesas estrena selección de teclado**: no existía (el clic mandaba directo al POS). Es DERIVADA, no un espejo en estado — si la mesa se filtra o desaparece, el cursor cae solo en la primera; un `useEffect` que "corrigiera" el id sería render en cascada y un bug en cuanto llegue un realtime. El clic también mueve el cursor, para que ratón y teclado no se peleen. Es la base del inspector contextual de la tanda 4.
   - `components/HintsAtajos.jsx` — tira de teclas del scope activo, del registro vivo. Existe porque un atajo que solo vive en F1 no se aprende: en turno nadie abre la ayuda, la ve de reojo mientras cobra.
   - **El buscador inline del topbar se retiró**: ahora ese control abre la palette. Dos buscadores con dos comportamientos de teclado para la misma intención era duplicidad; el motor siempre fue el mismo.
   - Precedencia **por montaje, no por último registro** (`siguienteOrden()` + `orden` reservado en el hook). Varias etiquetas son dinámicas → el scope se re-registra a menudo; sin orden reservado, el global iría adelantando al módulo y le robaría las teclas. La firma del hook incluye las descripciones, si no el hint se congelaría en su primer valor y la ayuda mentiría.
   - De paso: el claro/oscuro tenía TRES copias (SidebarLayout y KdsScreen con `useState` propio + `temaGlobal` en useAppStore). Alternar en el sidebar no movía el switch de PerfilScreen. Unificado en el store, y `temaInicial()` ahora respeta la preferencia del sistema igual que el boot de App.jsx.
   - PENDIENTE: tablas admin (`flechas`/`Enter`/`N`) en la tanda 5, con el patrón de DataTable.
4. **Módulos piloto** ✅ (25-jul) — Dashboard editorial + Mesas industrial con inspector. El híbrido queda validado en las dos superficies.
   - **BUG GORDO ENCONTRADO**: el Dashboard leía `useAppStore().ordenes`, una colección que **no existe** (las ventas viven en `ventas`, las comandas en `comandas_activas`). Ingresos, tickets y comandas mostraban **cero desde siempre**, sin fallar ni avisar. De ahí la decisión de mover los cálculos a `lib/`: dentro de un JSX de 280 líneas ese error era invisible.
   - `lib/Metricas.js` (puro, 22 aserciones) — rangos hoy/semana/mes, agregados, serie y P&L. Dos decisiones que conviene no revertir: **(a)** el periodo anterior se corta a la MISMA ALTURA (a las 13:00 se compara contra ayer hasta las 13:00; si no, cada mañana parecería que el negocio se hunde) y **(b)** la propina NO entra en ingresos — es del personal, sumarla inflaría el margen.
   - **P&L**: costo REAL por receta (`receta.costo`, que RecetasScreen ya calcula desde los insumos), con el costo **congelado en el ticket** por encima del actual —usar el de hoy reescribiría la historia cada vez que sube un insumo— y respaldo de food cost % para lo no costeado. La tarjeta declara `pctEstimado`, medido en **dinero y no en número de líneas**: un platillo caro sin costear pesa más que tres baratos.
   - `lib/Alertas.js` (puro, 14 aserciones) — sustituye la tarjeta "Sin Alertas · Módulo de Alertas" al 60% de opacidad que llevaba meses mintiendo. Desabasto (agotado = crítica, bajo mínimo = aviso), dead-letter, mesas estancadas en cobro (>15 min) y jornadas sin cerrar. **Una alerta que no se puede accionar es ruido**: cada una trae ruta, CTA y gate de capacidad.
   - **Dashboard**: selector de periodo, KPIs con comparativa, gráfico de barras en **SVG a mano** (meter recharts para pintar barras engorda el bundle de una app que arranca en una caja modesta y offline), P&L y top de platillos — finanzas solo para `gestion`. Borrados los 6 `Widget*.jsx` muertos (no los usaba nadie y además leían `v.granTotal`, campo que tampoco existe).
   - **Mesas · InspectorMesa**: panel derecho industrial (se cae por debajo de `xl`) con cuenta viva, tiempo abierta, mesero, estado de rondas y acciones con sus teclas. El tiempo se cuenta desde la **primera comanda activa** porque la mesa no guarda hora de apertura — y si no hay comandas, no se inventa. Los callbacks son los mismos que usan las tarjetas y los atajos: una implementación por acción, tres formas de invocarla.
5. **Resto de módulos** por grupos. **Operación ✅ (25-jul)** — Chris decidió empezar por aquí en vez de por catálogos.
   - `components/ui/Ops.jsx` — el gemelo industrial de `Adm.jsx`: OpsShell, OpsHeader (con la tira de atajos integrada), OpsTabs, OpsCard, OpsButton, EstadoChip, OpsEmpty, AvisoOffline, OpsModal. **Dos juegos de primitivas y no uno con variantes**, porque las reglas son opuestas: admin es denso, esquinas rectas y se lee sentado a 50 cm; operación es táctil, `rounded-[2rem]` y se lee de pie a un metro. Todos los tamaños de `OpsButton` respetan el mínimo táctil de **44px** — un botón de 32px con las manos ocupadas es un error de cobro.
   - **Aplicado a las 4**: Mesas (cabecera + pestañas de zona, que ahora muestran quién atiende), KDS (cabecera + pestañas de estación + estado vacío + modal de purga), POS (modal de rondas + los tres botones del carrito) y Propinero (shell, cabecera, aviso offline, pestañas de periodo y botones de registro).
   - **Las teclas viajan impresas en los botones** (`tecla` en OpsButton): F2/F4/F9 en el carrito del POS, F9/Esc/Enter en el Propinero, J en Juntar. El atajo se aprende usando el ratón.
   - Propinero estrena su scope de atajos: `←/→` periodo, `1·2·3` método, `F9` registrar, y un segundo scope que con la confirmación abierta reduce el teclado a `Esc`/`Enter` — nada de cambiar el periodo con el reparto a medio confirmar.
   - **Decisiones de Chris (25-jul)**: la barra de estado NO vuelve a POS/KDS (se quedan a pantalla completa; el aviso flotante de offline ya cubre el caso) y el KDS **no lleva inspector** — 320px menos de rejilla es una tarjeta menos por fila, y la comanda ya es la unidad de trabajo completa.
   - **Tokens `--ops-*` (25-jul, a raíz de que Chris notara que el tema no llegaba a operación)**: 16 roles × 6 bloques (3 temas × claro/oscuro). Roles: `bg/panel/panel-2`, `ink/muted/border`, `accent(+fg)`, `cobro(+fg)`, `ok(+fg)`, `danger(+fg)`, `warn`, `info`. Los **estados de mesa mapean a roles, no a colores** (libre→ok, ocupada→danger, por_cobrar→warn, reservada→info): por eso el mapa se lee igual en los tres temas.
     - Migradas a `ops-*`: `Ops.jsx`, `InspectorMesa`, Mesas, KDS, POS, Propinero, `ModalCobro`, `PanelRondas`, `TurnoWidget`, `EsperaScreen`, `ConfirmacionStockModal`. **Cero colores literales en operación** (verificado por script).
     - `TicketImpresion` es la excepción deliberada: solo se tematiza el chrome del modal. El cuerpo del ticket se queda en negro sobre blanco porque **se imprime en papel térmico**, donde el tema del tenant no existe.
     - **90 pares de contraste verificados** (texto/fondo y fg-sobre-color en los 6 bloques): todos ≥ 4.5:1 (AA). El script vive en el historial de la sesión; conviene reejecutarlo al tocar un color.
     - Verificado también que no queda ninguna utilidad `-ops-*` usada pero no registrada en `@theme inline` — una utilidad con typo renderiza sin color y no falla en ningún sitio.
   - **Admin ✅ (25-jul)** — las 16 pantallas restantes migradas a `adm-*` (catálogos, compras/almacén, RH/CRM, análisis, Configuración, Perfil, login de empleados) más el shell: `SidebarLayout` (toasts, popup de cobro, indicador offline y sus dos modales, que se veían en TODA la app), `App.jsx` (chasis y pantalla de carga) y los modales de turno.
     - **Roles nuevos en `adm-*`**: faltaban `warn` e `info` —las pantallas usaban ámbar e índigo a mano— y los `-fg` de `ok`, `danger`, `warn` e `info` para los fondos sólidos. De 17 a 23 tokens.
     - **10 pares AA que ya fallaban** aparecieron al verificar y se corrigieron: `sidebar-muted` sobre el menú en los 4 bloques oscuros (son los microtítulos de grupo, texto pequeño), `accent` sobre panel en oscuro, `chip-fg` en vino y fénix, `ok` sobre panel, y `muted` sobre panel en los oscuros. La tanda 0 solo había arreglado `muted` en los claros.
     - Al aclarar `--adm-accent` en oscuro para que se viera sobre el panel, el blanco encima dejó de contrastar: `--adm-accent-fg` pasa a ser el fondo oscuro. Es el tipo de efecto en cadena que solo sale con el chequeo completo.
     - **252 pares verificados** en los 12 bloques (3 temas × claro/oscuro × 2 superficies): todos ≥ 4.5:1.
     - **Excepciones documentadas** (las únicas tres con color literal): el cuerpo del ticket en `TicketImpresion` (se imprime en papel térmico), el verde `#25D366` del botón de WhatsApp en Compras (marca ajena: debe reconocerse en cualquier tema) y el papel crema del propio ticket.
     - Al mapear aparecieron degradados `from-X to-X` —antes iban de índigo a violeta, que ahora son el MISMO rol— colapsados a fondo sólido.
   - **`components/ui/DataTable.jsx` (25-jul)** — la tabla densa del mock CON selección por teclado; cierra el pendiente "tablas admin flechas/Enter/N" que venía de la tanda 3. `↑↓` mueven el cursor, `PageUp/PageDown` saltan de diez en diez (en un catálogo de 300 insumos, bajar de uno en uno no es navegación, es paciencia), `Enter` abre, `N` crea, `Supr` elimina. Se registra en el sistema central, así que sale solo en F1 y en la tira de hints.
     - **No decide nada**: si `onEditar` u `onNuevo` no llegan, el atajo no se registra. Los permisos los aplica la pantalla, igual que en operación.
     - La selección es DERIVADA (mismo criterio que el mapa de Mesas): si la fila se filtra, el cursor cae en la primera en vez de apuntar a un id fantasma.
     - El cursor se marca con un **filete a la izquierda**, no con relleno: sobre la zebra un fondo se confunde con "fila par" y deja de leerse como selección.
     - Los atajos se apagan con un modal encima — `Supr` no puede borrar la fila de detrás mientras editas otra cosa.
   - **Catálogos ✅ (3/3)**: Ingredientes y Recetas en DataTable; Modificadores en rejilla de tarjetas.
     - **La estructura la elige el DATO, no la uniformidad.** Modificadores **no** usa tabla porque un grupo contiene una LISTA de opciones: aplanarla o esconderla tras un clic sería peor: la tarjeta enseña las tres primeras, que es como se revisa un menú. **Recetas sí** la usa, y por el motivo inverso: "ingeniería de menú" es comparar costo, precio y margen ENTRE platillos, y en una rejilla eso obliga a recorrer la pantalla en zigzag; en tabla la columna de rentabilidad se lee de arriba abajo. Se perdió el agrupado por categoría (ahora es una columna) a cambio de poder comparar.
   - **Mermas ✅** — historial en DataTable **sin** `onEditar`/`onEliminar`: es un LIBRO, no un catálogo. Un ajuste de inventario no se deshace, se compensa con otro; como los callbacks no llegan, esos atajos ni se registran, así que `Supr` no existe en esa pantalla.
   - `PageHeader` gana `scopeAtajos`, en paridad con `OpsHeader`.
   - **Compras y almacén ✅** — Mermas, Recepción y Compras. Se consolida un criterio sobre CUÁNDO la tabla no lleva acciones:
     - **Mermas y Recepción (historial)**: sin `onEditar`/`onEliminar`. Son libros — el ajuste ya movió stock y costos; corregirlo es otra operación, no "editar una fila".
     - **Compras**: sin `onEditar` (una orden emitida no se corrige, se cancela y se emite otra: el proveedor ya tiene la primera) y **sin `onEliminar` a propósito** — cancelar NO es borrar, y sale por su icono con la regla de "solo si está pendiente". Un `Supr` que cancelara órdenes sería peligroso. Sí tiene `onNuevo`: `N` salta a la pestaña del asistente.
     - **Recepción (pendientes) no es tabla**: cada orden es una decisión con un botón grande, no un registro que se compara con el de al lado.
   - **RH y CRM (parcial ✅)** — Empleados y Clientes a DataTable.
     - **Empleados**: la plantilla es una lista que se compara (quién está activo, con qué rol); en tarjetas, "¿cuántos meseros tengo?" obliga a contar a ojo. Sin `onEliminar`: aquí no se borra, se da de BAJA — y la baja libera cupo del plan, así que un `Supr` sin confirmar sería un accidente esperando a pasar.
     - **Clientes**: el CRM se usa para PREGUNTAR (quién gasta más, quién no vuelve), y eso es ordenar y comparar. `Enter` abre el **panel de detalle**, no el formulario: en CRM lo primero que se quiere ver es el historial, no editar el teléfono. Se recuperó el bloquear/desbloquear que la rejilla tenía y la tabla se había comido.
   - **BUG DE SUPERFICIE corregido (introducido en esta misma tanda)**: `/checador` y `/loginempleados` están en `RUTAS_OPERACION`, así que el chasis les daba fondo `ops-bg`, pero por dentro habían quedado con tokens `adm-*` en el barrido de color — dos superficies mezcladas en la misma pantalla. Son **kioscos** (se usan de pie, con prisa, tocando), así que se migraron a `ops-*` (156 usos). Verificado por script que ninguna pantalla mezcla las dos superficies, salvo `SidebarLayout`, que lo hace a propósito por ser el chasis de ambas.
   - **RH ✅**: Nóminas (pestañas generar/historial en la cabecera) y Permisos (matriz de capacidades, con su editor de dos paneles intacto).
   - **Análisis ✅**: Reportes (cabecera + rango de fechas + pestañas) y Facturas (CFDI en DataTable; **sin `Enter` ni `Supr`**: un CFDI timbrado no se edita ni se borra, se cancela ante el SAT).
     - **BUG REAL corregido en Facturas**: `TextField` y `SelectField` estaban definidos DENTRO del render. Cada pulsación creaba un componente nuevo → React remontaba el input → **se perdía el foco al escribir el RFC**. Es exactamente el fallo que documenta el comentario de `LabelInput` en ProveedoresScreen, repetido aquí. Sustituidos por `Field`/`Input`/`Select` a nivel de módulo.
   - **Sistema ✅**: Zonas de Producción, Perfil (la cabecera es una FICHA de identidad —avatar, rol, antigüedad—, no un título: se conserva tal cual y solo se envuelve) y Configuración.

#### Estado final de la tanda 5

| | Pantallas |
|---|---|
| **19 con primitivas** | Auditoría, Configuración, Zonas, Facturas, Reportes, Perfil, Ingredientes, Modificadores, Recetas, Compras, Recepción, Clientes, Dashboard, Mermas, Proveedores, Propinero, Empleados, Nóminas, Permisos |
| **3 con layout propio justificado** | POS y KDS (pantalla completa, sin shell), Mesas (mapa + inspector). Usan las primitivas `Ops*` donde aplica. |
| **7 de fase 1** | Login, LoginEmpleados, Registro, Espera, Checador, Billing, Paywall. Usan tokens correctos y radio unificado; no pasan por `PageShell` porque son pantallas de una sola pieza (kiosco o formulario). Migrarlas sería cosmético. |

**Verificado por script al cierre:** cero colores literales (salvo las 3 excepciones documentadas), cero radios fuera de escala, ninguna pantalla mezcla superficies, 252 pares de contraste ≥ AA, 79 aserciones de librería pasando. **ESLint: 35 errores, todos preexistentes — la línea base era 60.**
   - **Deuda detectada**: `components/AppLayout.jsx` y `views/EscritorioTest.jsx` (188 usos de la paleta vieja entre las dos) son una maqueta de exploración temprana con su propia ruta `/escritorio-test`. **Chris pidió conservarlas** (25-jul) para pruebas posteriores: no se tocan ni se borran, y quedan fuera de las auditorías de paleta por eso.

#### Pantalla 20 · Gastos (fase 2.5, 26-jul)

Entra después de cerrar la tanda 5, con el patrón ya probado: `PageShell` + `PageHeader`
+ `DataTable`, superficie admin, gate `gestion`. Lo único que la distingue de las otras
19 es que **el origen de la fila cambia lo que se puede hacer con ella**:

| Origen | En la tabla |
|---|---|
| `manual` | Editable y borrable: lo capturó una persona, una persona lo corrige. |
| `recurrente` | Nace **pendiente**. El recibo varía cada mes: la plantilla propone, el dueño confirma el monto real. |
| `nomina` | **Solo lectura, con candado.** No es un gasto capturado sino el reflejo de una nómina; editarlo aquí abriría dos verdades para la misma cifra. Se corrige en Nóminas. |

Es la misma idea que ya gobernaba Mermas, Compras y Facturas —un libro no se edita, se
compensa— aplicada a nivel de fila en vez de a nivel de pantalla.

Las **plantillas recurrentes** no viven en la tabla sino en un panel aparte, y es una
distinción de fondo, no de espacio: una plantilla no es un gasto, es la regla que propone
uno cada mes. Mezclarlas en la misma lista obligaría a inventar una fila que no tiene
fecha ni importe real. Por eso el panel también es el único sitio de la app donde **sí**
hay borrado real: una regla a futuro se elimina sin alterar ninguna cifra pasada, mientras
que un gasto se da de baja lógica. **Pausar** existe aparte de borrar porque un negocio
que cierra dos meses en temporada baja quiere detener la renta sin perder la plantilla.
6. **Pulido ✅ 27-jul.** El muted sobre crema ya se corrigió en la tanda 5 (#7a746a → #6a645a).

   **Movimiento — tres velocidades, no un número.** El plan decía "transiciones 250ms",
   pero una duración única es incorrecta: depende de cuánta superficie se mueve y de si el
   usuario está esperando. Un hover a 250ms se siente desconectado de la mano; un cambio
   de tema instantáneo se lee como un parpadeo. La escala quedó en `--dur-rapida` (120ms,
   hover/focus), `--dur-media` (250ms, layout y modales) y `--dur-lenta` (400ms, superficie
   completa). Importa más en operación: el POS se usa con prisa y medio segundo en un botón
   de cobro es tiempo real perdido.

   **Estados vacíos — el hueco estaba en Mesas.** Casi todas las pantallas ya los tenían.
   Mesas no: con la lista vacía no pintaba nada. Se añadieron **dos**, no uno: "aún no hay
   mesas" (con acción para crear la primera) y "sin mesas en esta área" (con acción para
   quitar el filtro). Un mensaje genérico obligaría al usuario a averiguar cuál de los dos
   problemas tiene.

   **AA — el verificador es ahora parte del repo** (`npm run contraste`): 234 pares en 6
   combinaciones de tema × modo. Deja de depender de que alguien se acuerde de revisarlo. A
   ojo solo se revisa el tema por defecto en claro, que es el que uno tiene abierto, y los
   otros cinco bloques se rompen sin que nadie lo note — así aparecieron los 10 fallos de
   la tanda 5.

   **Borde: dos tokens porque hacen dos trabajos.** Un separador de tarjeta y el contorno
   de un input se veían iguales en el código (`--adm-border`) y no son lo mismo: el primero
   es decoración y el segundo es la única señal de dónde se puede escribir. Se separó en
   `--adm-field` / `--ops-field` (~3.3:1, calculado por tema) para los controles, dejando
   el separador tal cual. Lo incómodo del fallo original es que **no se ve**: un input con
   el token de separador parece "limpio" y es inaccesible. Por eso el verificador trata al
   token de control como obligatorio y al separador como aviso.

8. **Title bar nativa de Tauri**: se mueve a la fase 3. Es shell de escritorio, no rediseño.

### Encargos añadidos (Chris, 19-jul)

- **Reparar la pantalla de login**: hay algo roto en LoginScreen (pedir a Chris el síntoma exacto al arrancar la tarea). Aprovechar para rediseñarla con los temas `adm-*` — es la primera cara del producto.
- **Diseñar los planes de suscripción**: tiers y precios (~399–699 MXN/mes según traspaso), límites por plan (dispositivos, empleados, módulos premium: CFDI, CRM/lealtad, reportes avanzados), modelo de datos + enforcement, y rediseño de BillingScreen/PaywallScreen (hoy paywall estático).

### Notas del análisis del mock

- El mock es maqueta estática (tokens JS inline, un archivo): se TRADUCE a los componentes reales, no se importa.
- Sus atajos son solo hints visuales — la implementación es nuestra (tanda 3).
- El dark navy del mock reemplaza al obsidiana SOLO en superficie admin; operación no cambia de paleta.
- Touch targets del mock (12px/filas densas) son correctos en admin desktop, prohibidos en operación.

---

## 2 · Teléfono y tablet: lectura de las maquetas y decisiones (5-ago)

<!-- Antes: docs/MOCKUPS_RESPONSIVE.md -->

## Mockups de teléfono y tablet — lectura y decisiones pendientes

Origen: `Análisis y mejora de Azul POS.zip` (Claude Design, 5-ago-2026). Tres
piezas: `Azul POS Mobile` (marco 390×844), `Azul POS Tablet` (1024×768) y
`Azul POS ERP`.

Son maquetas visuales con estilos en línea y plantillas `{{ }}`: **no son código
que se pueda pegar**. Lo que traen y sirve son decisiones de disposición.

---

### AVISO — hay TRES sistemas visuales en circulación

Al 6-ago han llegado dos entregas de Figma con paletas y tipografías
**distintas entre sí**, y ninguna coincide del todo con lo que hay en el código.
Antes de tomar nada de una maqueta conviene saber de cuál viene.

|                  | Proyecto (`index.css`)  | Zip 5-ago (`design-system-spec.md`) | Maqueta 6-ago (CheckoutScreen) |
| ---------------- | ----------------------- | ----------------------------------- | ------------------------------ |
| Fondo            | `--ops-bg`, por tema    | `#050A07`                           | `#111318`                      |
| Superficie       | `--ops-panel`, por tema | `#101A13`                           | `#1C1F26`                      |
| Éxito / cobro    | `--ops-ok`, por tema    | `#00E5A0`                           | `#22C55E`                      |
| Peligro / acento | `--ops-danger`          | `#FF5F40`                           | `#C8442A`                      |
| Títulos y cifras | Syne                    | Syne                                | Fraunces                       |
| Texto UI         | DM Sans                 | DM Sans                             | Figtree                        |
| Monoespaciada    | —                       | —                                   | DM Mono                        |
| Radio            | 2 px / 4 px             | **2.5rem (40 px)**                  | 0 (sin radio)                  |

Tres cosas que se deducen de la tabla y conviene no olvidar:

1. **El zip del 5-ago es ANTERIOR a una decisión ya tomada.** Pide radio de
   40 px, y el 25-jul se decidió lo contrario —dos pasos, 2 px y 4 px— con
   `--radius-brand: 2.5rem` eliminado a propósito y un comentario en
   `index.css` explicando que dejarlo vivo invitaba a reintroducirlo. Aplicar
   esa parte de la spec sería deshacer trabajo, no adoptar diseño.
2. **La maqueta del 6-ago es un sistema visual nuevo entero**, no una variante.
   Cambian los tres colores principales y las tres tipografías.
3. **El código no usa colores literales: usa tokens por tenant.** Hay tres temas
   (`base`, `vino-cesped`, `fenix`) × claro/oscuro. Clavar un `#22C55E` en el
   modal de cobro lo dejaría fuera del tematizado y distinto del resto de la app
   en cinco de las seis combinaciones.

**DECISIÓN (Chris, 6-ago): de las maquetas se toma la ESTRUCTURA; el color y la
tipografía salen de los tokens.** Es la misma regla que ya regía —el ancho
decide la figura, el rol decide el contenido— con un tercer eje: la maqueta
decide la disposición, el tenant decide el aspecto.

**Queda por decidir, aparte:** si la identidad se mueve a Fraunces/Figtree y a
la paleta del 6-ago. Es una decisión de marca para TODA la app, no del modal de
cobro, y tomarla pantalla a pantalla es como acaban los sistemas con nueve
radios distintos —que es exactamente de donde se venía en julio—.

---

### Lo que ya está resuelto y no hay que volver a discutir

**La paleta de la maqueta es la del proyecto con otros nombres.** Las variables
que usa (`--accent`, `--bg`, `--fg`, `--fgMuted`, `--border`, `--sb`, `--sbFg`,
`--ok`, `--warn`, `--danger`, `--info`, y sus variantes `*Soft`) mapean casi 1:1
sobre los tokens `ops-*` / `adm-*` que ya existen. No hace falta un sistema de
color nuevo; hace falta una tabla de equivalencias.

| Maqueta                                         | Proyecto                                     |
| ----------------------------------------------- | -------------------------------------------- |
| `--accent` / `--accentFg`                       | `--ops-accent` / `--ops-accent-fg`           |
| `--bg` / `--bg2` / `--bgMuted`                  | `--ops-bg` / `--ops-panel` / `--ops-panel-2` |
| `--fg` / `--fgMuted` / `--fgSubtle`             | `--ops-ink` / `--ops-muted` / (falta)        |
| `--sb` / `--sbFg` / `--sbMuted` / `--sbActive`  | `--adm-sidebar*`                             |
| `--ok` `--warn` `--danger` `--info` (+ `*Soft`) | idénticos en `ops-*`                         |

Sólo falta un nivel: `--fgSubtle`, un tercer gris por debajo de `muted`. Es el
que usan las maquetas para las etiquetas de dos puntos y los pies de tarjeta.

---

### Las dos disposiciones

Lo importante no es que "se adapte": es que **la misma pantalla cambia de figura
según el dispositivo**, y en tres sitios concretos.

|                 | Teléfono (390)                                                   | Tablet (1024)                       |
| --------------- | ---------------------------------------------------------------- | ----------------------------------- |
| Navegación      | barra de pestañas **abajo**                                      | **riel de iconos** a la izquierda   |
| Detalle de mesa | _bottom sheet_ que sube (`sheetUp`)                              | **inspector fijo** a la derecha     |
| Carrito del POS | hoja a pantalla completa + barra flotante «Ver carrito · $total» | **columna permanente** a la derecha |

La lógica detrás: en el teléfono sólo cabe una cosa a la vez, así que lo
secundario entra y sale; en la tablet caben dos, así que lo secundario se queda
puesto y no hay que abrirlo y cerrarlo cien veces por turno.

**Cabecera** (igual en ambos): mosaico de acento con la inicial + título en Syne
800 + subtítulo en 10 px con `letter-spacing: .14em` en mayúsculas.

---

### Cobertura: las maquetas cubren la operación, no el ERP

Secciones dibujadas: **Mesas, Cocina (KDS), POS, Métricas, Más, Perfil**, más los
_overlays_ de sistema: turno de caja cerrado / espera, paywall de suscripción
suspendida y gestión de plan.

Son ~8 de las 37 rutas de `App.jsx`. Todo lo demás —recetas, ingredientes,
compras, recepción, mermas, proveedores, gastos, empleados, nóminas, permisos,
clientes, reportes, facturas, auditoría, configuración— **no está dibujado**.

#### DECISIÓN — dos varas distintas (Chris, 5-ago)

**Operación se diseña. ERP sólo se defiende.**

- **Operación** (POS, Mesas, KDS, Espera, Checador, Propinero, Perfil, Más):
  responsiva de verdad, con la figura propia de cada ancho según las maquetas.
- **ERP** (las ~29 rutas restantes): basta con que **no se rompa**. Sin
  rediseño, sin figura propia, sin retrabajo.

Pero «que se vea bien» no es comprobable, y a los tres meses nadie lo mira. El
mínimo del ERP debería ser esta lista, que sí se puede verificar de un vistazo:

1. **Sin desplazamiento horizontal de la página.** Las tablas anchas se
   desplazan dentro de su propio contenedor, no arrastrando la pantalla entera.
2. **Nada recortado ni inalcanzable.** En particular, **el botón de guardar de
   cada modal tiene que seguir siendo tocable con el teclado abierto** — es el
   fallo clásico: el formulario cabe, el botón queda debajo del teclado.
3. **Nada de texto solapado** al estrecharse: `min-w-0` en los contenedores
   flex, que es de donde sale casi siempre.
4. **Objetivos táctiles decentes** en lo que se toque, aunque no se rediseñe.

Lo bueno: casi todo eso se arregla **una vez y global** —envoltorio de tablas
con desbordamiento propio, `min-w-0`, altura máxima en modales— y no pantalla
por pantalla. Las 29 rutas se cubren en su mayoría con tres o cuatro reglas, no
con 29 revisiones.

#### Salvedad: tres pantallas del ERP no se usan sentado

Dije «son pantallas de escritorio, se usan sentado» y no es del todo cierto.
Hay unas cuantas que se hacen **de pie y con el dispositivo en la mano**:

- **Recepción de mercancía** — en la puerta, con el repartidor delante.
- **Mermas** — frente al refrigerador.
- **Conteo de inventario** — recorriendo la bodega.

Ésas merecen algo más que «no se rompe»: objetivos táctiles reales y no obligar
a teclear cantidades dentro de una tabla pensada para ratón. No el rediseño
completo de operación, pero tampoco el mismo saco que nóminas o proveedores.

**Queda por decidir** (Chris, aplazado): si alguna otra pantalla del ERP sale
también a esta vista intermedia. Se revisa al llegar al bloque de ERP.

---

### Ya aplicado

**Scrollbars por tipo de puntero.** Las maquetas ocultan la barra por completo
(`::-webkit-scrollbar { display: none }`). Tenían razón para _touch_ y no para
escritorio, así que se separó por `@media (pointer: coarse)`:

- puntero grueso (teléfono, tablet): sin barra. Con el dedo no es un control —
  no se arrastra con precisión— y sólo roba 10 px de ancho a listas que ya van
  justas.
- puntero fino (la caja en Windows, el escritorio del dueño): la barra
  tematizada de 10 px que ya estaba. Ahí sí es un control.

---

### Tipografías — cerrado

Chris: las de las maquetas **son las que ya usa el proyecto**. Del zip sólo
interesa la disposición. No hay nada que decidir ni que migrar.

---

### DECISIÓN — qué es un «dispositivo»

**El ancho decide la FIGURA. El rol decide el CONTENIDO.**

Un solo umbral, un solo sitio: `ANCHO_ACOPLADO = 1024` en `hooks/useAcoplado.js`.
El rol del dispositivo emparejado **nunca** decide la disposición.

Era tentador usar el rol —el hub ya lo guarda— pero pierde por cuatro razones:

1. **La versión web no tiene hub.** Habría que inventar un respaldo, y el
   respaldo sería el ancho: o sea, el ancho acabaría siendo el mecanismo real
   igualmente, con un segundo mecanismo encima que mantener.
2. **Un rol equivocado no se puede corregir desde la pantalla.** La tablet que
   era KDS y ahora carga un mesero se ve mal y no hay giro ni redimensión que
   lo arregle. Con el ancho, lo que se ve siempre corresponde al cristal que se
   tiene delante.
3. **Probar el ancho es cambiar un número.** Probar el rol pide un hub
   emparejado, un token y un dispositivo dado de alta: dos ejes en vez de uno,
   y el segundo no se recorre en una prueba unitaria.
4. **El rol ya decide lo que le toca** —qué entradas de menú se ven, a qué
   pantalla llega cada quien— vía `usePermisos`. Que además decidiera la figura
   sería un tercer mecanismo junto a permisos y ancho.

El contraargumento evidente —«una tablet de mesero y una de caja son distintas»—
es cierto pero no toca la figura: las dos quieren riel + columna acoplada. Lo
que cambia entre ellas es qué hay dentro, y de eso ya se encarga el rol.

Es la respuesta más barata de mantener, que es exactamente el criterio que
pediste.

---

### Cómo se construye: un primitivo, no dos diseños

Los tres sitios donde las maquetas difieren son **el mismo problema**: un panel
secundario que está acoplado o entra como hoja. Resolverlo tres veces daría tres
comportamientos parecidos, y a los seis meses uno cerraría con Escape y los
otros no.

- `hooks/useAcoplado.js` — la pregunta, en un solo sitio. Va con
  `useSyncExternalStore` sobre `matchMedia`: con `useState` + `useEffect`
  habría que escribir estado dentro de un efecto —lo que prohíbe la regla
  `set-state-in-effect` del compilador de React— y además el primer render
  saldría con el valor equivocado (medio frame de columna acoplada en un
  teléfono).
- `components/PanelAcoplable.jsx` — la figura. Columna fija arriba del umbral;
  abajo, barra flotante + hoja. `children` se pasa una vez y se pinta una vez:
  **nada de duplicar el árbol para «la versión móvil»**, porque dos árboles se
  desincronizan y el que se queda atrás es siempre el que no usas a diario.

Detalle que importa: cerrada, la hoja **se desmonta** en vez de esconderse con
CSS. El carrito y la comanda de una mesa no son decorativos — montados detrás de
una hoja cerrada siguen suscritos, siguen recalculando y siguen siendo
alcanzables con el tabulador desde el catálogo.

#### Ya cableado: el carrito del POS

Se estrenó ahí y no en el vacío, porque ahí había un defecto real: el POS repartía
`h-[50vh]` entre catálogo y carrito. En un teléfono de 844 px, descontando
cabecera y categorías, al catálogo le quedaba **sitio para una fila y media de
productos** — el mesero se pasaba el turno desplazando, con el carrito vacío
ocupando media pantalla. Ahora el catálogo se lleva toda la altura y el carrito
se llama con una barra que ya enseña cuántas líneas van y por cuánto.

13 pruebas fijan las dos figuras. La integración del cobro sigue pasando.

#### Cableado: el detalle de mesa (6-ago)

El inspector de mesa existía desde la tanda 4 del Proyecto D, pero era un
`<aside className="hidden xl:flex w-80 …">`: se ponía a sí mismo el ancho, el
borde y —lo que importa— **su propia condición de existir**. Por debajo de
1280 px no se pintaba.

El razonamiento original («en tablet el mapa necesita todo el ancho») es cierto
para la COLUMNA y falso para el inspector. Lo que desaparece al estrechar la
pantalla es el sitio donde ponerlo al lado, no la necesidad de ver qué lleva la
mesa. Y quien más la tiene es el mesero con la tablet en la mano, que no puede
acercarse a la caja a mirarlo. Ahora no se cae: cambia de figura.

Tres decisiones que no salen de la maqueta y hay que dejar escritas:

**1 · En estrecho, el toque abre la hoja; al POS se entra desde ella.**
Con la columna puesta el clic puede permitirse llevar al POS de un paso, porque
la mesa ya se está viendo al lado. Sin columna no se ve nada, así que un toque
que cambia de pantalla entera es un salto a ciegas. Cuesta un toque más en la
acción más frecuente y aun así compensa: en una tarjeta de 190 px que el pulgar
tapa a medias, los toques errados no son el caso raro, y deshacer un toque
errado es tirar de la hoja hacia abajo en vez de navegar de vuelta.

**2 · Sin barra flotante, y ahí se separa del carrito.**
El carrito del POS no tiene representación ninguna en el catálogo: la barra es
su única forma de decir «llevas 4 líneas, $380». Aquí cada mesa ya enseña su
total en su propia tarjeta y **la tarjeta es el disparador**. Una barra
repetiría un dato que está a la vista y taparía la última fila del mapa a cambio
de nada. El primitivo ya lo contemplaba con `disparador={false}`.

**3 · La hoja enseña la mesa que se tocó, nunca el respaldo.**
`mesaSeleccionada` cae en la primera de la lista cuando no hay nada elegido —lo
necesitan las flechas, que si no no tienen de dónde partir, y la columna, que si
no arranca vacía—. Ese respaldo no puede decidir nada que el usuario no haya
pedido:

- si abriera la hoja, el mapa arrancaría en el teléfono con una mesa encima que
  nadie pidió;
- peor: con la hoja arriba sobre la mesa 12, un realtime que la saque de la
  lista —traspaso, unión, otro dispositivo— la cambiaría por la primera **sin
  decir nada**, y el dedo que ya iba camino de «Cobrar» cobraría otra cuenta.

Se separan en dos: `mesaElegida` (lo que se tocó) y `mesaSeleccionada` (con
respaldo). La hoja se ve si `hojaMesa && mesaElegida`, así que cuando la mesa
desaparece la hoja **se cae sola** — derivado, sin un `useEffect` que corrija
estado, que es justo lo que prohíbe `set-state-in-effect`.

Dos arreglos que salieron al cablearlo, ambos en el primitivo:

- `PanelAcoplable` acoplado usaba `h-screen`. Vale para el POS, que se traga el
  viewport entero, y no para el mapa de mesas, que vive dentro del layout: la
  columna sobresalía por abajo exactamente lo que mide la barra de navegación,
  y lo que quedaba fuera de pantalla eran las acciones del pie —Cobrar,
  Traspasar—. Ahora pide la altura al padre con `h-full`, que sale bien en los
  dos porque en el POS el padre YA es `h-screen`. Con `shrink-0`, además: el
  hermano es `flex-1` y sin él un contenido ancho empuja y estrecha el panel por
  debajo del ancho que se le pidió.
- El velo y el aspa compartían `aria-label="Cerrar"`, o sea dos salidas
  distintas dentro del mismo diálogo para un lector de pantalla. Una prueba ya
  lo rodeaba con un `[0]`, que es la señal de que el problema estaba en el
  componente y no en la prueba. El velo pasa a ser un atajo del dedo:
  `aria-hidden`, fuera del tabulador. Quien no usa el dedo tiene el aspa y tiene
  Escape.

Y una consecuencia de rejilla: el inspector ahora entra a 1024 y no a 1280, así
que el mapa pierde ~300 px antes. Las columnas bajan un tramo desde `lg`
(3/4/5 en vez de 4/5): a 1024 con el panel puesto, cuatro columnas dejaban
tarjetas de 160 px, y ahí «$1,240» y el nombre de la mesa dejan de caber en la
misma línea.

16 aserciones nuevas, entre `MesasScreen.figuras.test.jsx` y el primitivo.

#### Cableado: el modal de cobro (6-ago)

No es un `PanelAcoplable` —es un modal, no un panel secundario— pero comparte el
umbral y el mismo criterio. Salió de una captura de Chris en la que el modal se
veía roto en un teléfono.

**Cuatro defectos visibles, todos de la figura apilada:**

1. «Total Final» y «$40.00» **se montaban**. Una fila de ~300 px con una
   etiqueta de 20 px y una cifra de 48 en Syne 800, sin `gap` ni `min-w-0`. No
   se truncaban: se pisaban, y la cifra que el cliente comprueba quedaba
   ilegible.
2. El aspa `absolute top-4 right-4` vive en la esquina de la columna derecha.
   Apilada, esa columna es la segunda mitad y el aspa aterrizaba sobre
   «Desglose de la cuenta».
3. **Dos regiones de scroll** dentro de un `max-h-[90vh]`. La cabecera de una se
   cortaba mientras leías la otra.
4. El botón de confirmar se recortaba: `text-xl` + `gap-3` en ~276 px.

**Y el estructural, que es el que importaba:** el pie —saldo pendiente y botón
de cobrar— vivía dentro de la mitad derecha, así que apilado sólo aparecía
después de recorrer descuento, cliente, propina, división y método de pago. Las
dos cosas que se miran sin parar mientras se cobra eran las últimas en verse.

`sticky bottom-0` no sirve: el pie está dentro de la mitad derecha, y mientras
esa mitad esté por debajo del pliegue no hay nada a lo que pegarse. Se extrajo a
una constante `pieDeCobro` que **las dos figuras colocan en sitios distintos del
árbol** —dentro de la columna con sitio, como pie del modal sin él—. Definida
una vez, colocada una vez. Hay una prueba que cuenta los botones de cobrar,
porque el riesgo de esa forma es evidente: si las dos ramas se cumplieran a la
vez habría dos botones que cobran, y el segundo cobraría igual de bien.

**Umbral:** el modal cambiaba de figura en `md` (768) y el resto de la app en 1024. Entre ambos, el modal se ponía a dos columnas sobre un mapa que seguía en
una. Ahora usa `useAcoplado` como todo lo demás.

##### De la maqueta del 6-ago se tomaron tres cosas

- **Banner de total anclado**, fuera del scroll, entre cabecera y cuerpo. Es la
  corrección de fondo: el total estaba puesto donde PERTENECE —cerrando el
  desglose— y no donde hace falta mirarlo. Cambia cada vez que se toca la
  propina o el descuento, o sea justo mientras estás desplazado por las opciones
  y el desglose queda debajo del pliegue.
- **El total aparece dos veces a propósito**: arriba la cifra viva, abajo el
  cierre de la suma. Por eso la de abajo baja a `text-lg` en estrecho — no
  compite, y de paso deja de poder solaparse. Con sitio no hay banner y la de
  abajo se queda a `text-5xl`.
- **Descuento y cliente como filas compactas** (`p-3`, sin margen bajo el
  encabezado). Son las dos opciones que menos se usan y estaban primeras,
  gastando ~80 px antes de llegar a propina y método, que se tocan en cada
  cobro.

##### Y dos que NO se tomaron

- **La cabecera de la maqueta tiene dos salidas** —flecha atrás y aspa, las dos
  llamando a `handleClose`—. Es el mismo defecto que se quitó del velo de
  `PanelAcoplable` el día anterior: dos «Cerrar» en un diálogo se anuncian como
  dos salidas distintas.
- **El botón de confirmar en gris neutro** (`#2A2D35`) con el saldo en rojo
  dominando. Es una jerarquía deliberada y defendible, pero es lo contrario de
  la actual (verde `ops-ok` con sombra de color) y es una decisión de producto,
  no un arreglo de figura. Sin decidir.

17 aserciones fijan las dos figuras del modal.

#### Densidad y jerarquía del mapa de mesas (6-ago)

De otra captura de Chris, ésta del mapa a ~390 px. Cuatro cosas, y la primera no
era de esta pantalla.

**1 · `OpsHeader` tenía `items-start` en columna.** Con `align-items: flex-start`
cada hijo mide SU CONTENIDO en el eje horizontal, así que el `truncate` del
título no tenía ancho contra el que recortar: el bloque crecía lo que pedía el
texto y arrastraba la página a un desplazamiento horizontal. Arreglado en el
componente, o sea en todas las pantallas de operación a la vez. También en
`PerfilScreen`, que tenía el mismo patrón.

El síntoma vale la pena saber leerlo: **el título salía cortado sin puntos
suspensivos**. Con `truncate` funcionando se ve «Mapa Operat…»; sin ancho que
recortar se ve «Mapa Oper» y ya. Si vuelve a aparecer un corte sin puntos, el
sitio donde mirar es el contenedor, no el `truncate`.

**2 · `leading-none` recortaba las cifras.** Syne 800 tiene glifos más altos que
su caja em, y con `line-height: 1` los contadores de Libres y Ocupadas salían
cortados por arriba y por abajo. Es de esos fallos que se leen como «la fuente
se ve rara» sin llegar a la causa. El `leading-none` se queda en la etiqueta de
10 px, que es donde hacía falta y donde no recorta.

**3 · Las acciones por tarjeta no existían con el dedo.** Editar, reservar y
traspasar vivían en `opacity-0 group-hover:opacity-100`. Con el dedo no hay
«pasar por encima», así que eran superficie invisible e inalcanzable: tres
funciones desaparecidas del producto en teléfono sin que nadie lo notara.

No se hacen visibles en táctil —son tres botones de 40 px sobre una tarjeta de
160, justo donde cae el pulgar, compitiendo con el toque principal—. Las tres ya
están en el inspector, con sus mismas reglas, y en estrecho el inspector se abre
tocando la tarjeta. Se ocultan del todo con `.solo-raton`, que vive en
`index.css` **al lado de la regla de las barras de desplazamiento**: la pregunta
«¿hay ratón?» se contesta en un sitio, igual que el ancho se contesta en
`useAcoplado`.

Detalle de la regla: va en negativo —oculta en `pointer: coarse`— y no al revés.
Escondiendo por defecto y mostrando en `pointer: fine` habría que devolver un
`display` concreto, y el correcto lo sabe el consumidor: uno es `flex`, el
siguiente podría ser `grid`. Un `revert` devolvería `block` y rompería la
disposición sin decir nada.

**4 · Densidad y jerarquía.** A 390 px la rejilla daba UNA columna con tarjetas
de ~200 px: dos mesas por pantalla. Un mapa de piso que no enseña el piso es una
lista, y con veinte mesas son diez pantallazos para ver quién pidió la cuenta.

Se sustituyen los **cinco** puntos de corte (`sm`/`md`/`lg`/`xl`/`2xl`) por
`auto-fill` + `minmax(160px, 1fr)`. No hay tramos que mantener: se declara el
ancho mínimo legible y el navegador mete las que quepan — sale solo en teléfono,
en tablet, con el inspector acoplado quitando 300 px y en el monitor del dueño.
160 px es el mínimo real y no un número redondo: por debajo, la píldora de zona
(«SALON 1») deja de caber en una línea. La navegación por flechas sigue
funcionando porque `columnasDelGrid` lee `gridTemplateColumns` ya resuelto, que
con `auto-fill` devuelve las pistas reales en píxeles.

Y la jerarquía se invierte. Antes el importe iba arriba, grande y en el color
del estado, y el nombre debajo al mismo cuerpo pero en tinta normal — **a
igualdad de tamaño gana el que tiene color**, así que lo primero que se leía de
cada tarjeta era «$488». En un mapa de piso la primera pregunta es qué mesa es:
el mesero busca la 11, no busca los $488. Ahora el identificador va a `text-3xl`
y el importe a `text-base` debajo, que es además lo que pedía la spec del zip.
De paso resuelve el ancho: en filas separadas, ninguna cifra compite por sitio
en una tarjeta de 160 px.

#### El chasis: navegación y mobiliario (6-ago)

Chris, sobre unas capturas: «las pantallas ya cumplen y se adaptan, pero no
parece una app pensada para teléfonos». Tenía razón y el diagnóstico es
concreto: **las pantallas se adaptaban, el chasis no.**

##### Lo que se estaba comiendo el chasis, medido

En horizontal, sobre 390 px:

|                                      | px      |
| ------------------------------------ | ------- |
| Riel colapsado (`ANCHO_SIDEBAR_MIN`) | 56      |
| Padding del contenido (`p-6`)        | 48      |
| **Útil**                             | **286** |

En vertical, sobre 844 px:

|                                        | px                                |
| -------------------------------------- | --------------------------------- |
| Topbar (`h-14`)                        | 56                                |
| StatusBar (`h-8`)                      | 32                                |
| `OpsHeader` — icono, título, subtítulo | ~90                               |
| Contadores, acciones y filtros         | ~200                              |
| Padding                                | 48                                |
| **Mobiliario**                         | **~426, la mitad de la pantalla** |

Ese 286 explica por qué el `minmax(160px, 1fr)` del mismo día **no llegó a dar
dos columnas**: se calculó contra ~342 px útiles suponiendo sólo el padding, y
los reales eran 286 porque no se contó el riel. Dos tarjetas pedían 332 y
faltaban 46. La lección: **la densidad de una rejilla no se calcula contra el
ancho de la pantalla sino contra el que deja el chasis.**

##### Los cinco cambios

**1 · Riel → barra de pestañas abajo** (`components/BarraPestanas.jsx`). El riel
gasta el 14 % del ancho de un teléfono, permanentemente, en algo que se toca dos
o tres veces por turno — y en la esquina más lejana del pulgar. Abajo no roba
ancho a nadie.

Los destinos **no se declaran en la barra**: salen de `gruposVisibles`, la misma
lista ya filtrada por capacidades y por plan que alimenta el riel y el buscador.

Caben 4 de 24, así que hay que elegir, y la elección es **una regla y no una
lista**: los cuatro primeros que el usuario puede ver, en el orden de
`MENU_GRUPOS`. Funciona porque ese orden ya pone Principal y Operación delante,
que es lo que se usa de pie; a un mesero le quedan exactamente sus cuatro sin
configurar nada. Lo que se gana es que no hay nada que mantener cuando se añada
un destino o cambie un permiso.

Descartado que la barra **aprenda del uso**: esta pantalla se usa de memoria y
con prisa, y ahí lo que importa no es que el destino esté cerca sino que esté
siempre en el mismo sitio.

**2 · El título deja de ir dos veces.** El Topbar lo tenía en `hidden md:block`
—o sea que en teléfono no decía dónde estabas— y cada pantalla lo repetía por su
cuenta con icono, título y subtítulo. Ahora el Topbar lo dice **siempre** y es
`OpsHeader` quien calla sin ancho. Se calla la pantalla y no el chasis a
propósito: el Topbar sale de `tituloDeRuta` y existe para las 24 rutas por
igual; callar el chasis obligaría a que las otras 23 pantallas se acordaran de
decir quiénes son, y alguna no se acordaría.

**3 · El buscador se queda en icono.** Ya era un botón que abre la palette (no
un input, decisión anterior y correcta), pero su rótulo —«Buscar mesa,
ingrediente, receta, proveedor…»— nunca cupo: salía cortado a media palabra y
empujaba al título fuera de la barra. Un campo que no puede enseñar su propio
texto no informa, sólo ocupa.

**4 · La StatusBar no convive con las pestañas.** Serían 32 px de mobiliario más
56 de navegación en la pantalla donde el mobiliario ya se llevaba la mitad del
alto. Lo que dice —«En línea · Turno abierto · Sesión»— es contexto de la caja,
no algo que se consulte de pie. Lo único urgente de ahí, **estar sin red**, ya
tiene su propio aviso flotante, que no depende de esa barra.

Al hacerlo apareció una colisión: ese aviso vive en `bottom-12` (48 px) y las
pestañas miden ~56 más la franja del gesto, así que quedaba **detrás justo de lo
que se toca**. Sube a `bottom-24` sin ancho.

**5 · Padding y densidad recalculados.** `p-6` → `p-3` en estrecho, y el mínimo
de la rejilla de 160 a 150 px. Con el riel fuera el mapa pasa de **286 px útiles
a ~366**, y 150 entra con holgura para que la densidad no vuelva a decidirse en
el filo.

Total: ~56 px de ancho y ~150 de alto recuperados. El mapa pasa de la mitad de
la pantalla a cerca de tres cuartos, y da dos columnas de mesas.

9 aserciones fijan la barra de pestañas.

#### Lo que sigue, en este orden

1. **Navegación**: una sola lista de destinos, dos renderizadores —riel de
   iconos de 82 px arriba del umbral, barra de pestañas abajo—. Una lista, no
   dos.
2. **Densidad de rejilla**: las maquetas van a 3 columnas en tablet y 2 en
   teléfono. Conviene `auto-fill` + `minmax` antes que otro punto de corte que
   mantener — el mapa de mesas ya lleva cuatro (`sm`/`md`/`lg`/`xl`/`2xl`), y
   ése es exactamente el coste que `auto-fill` evita.
3. **Métricas**: rejilla de 12 columnas en tablet, pila en teléfono.
4. **ERP**: las tres o cuatro reglas globales de la lista de arriba.

---

_Creado el 5-ago-2026, al recibir el zip. Decisión de dispositivo y primer
cableado el mismo día._
