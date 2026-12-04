# Hallazgos resueltos (archivo)

> Salieron de la bitácora viva (`HALLAZGOS_PARA_LA_REVISION_DE_FLUJO.md`, en el
> proyecto) el 02-dic, a petición de Chris: «los hallazgos que ya están
> resueltos, archívalos». Sólo entra lo arreglado **y visto en campo** (o, si
> no es de campo, comprobado): lo arreglado que falta barrer sigue en la
> bitácora. El texto es el que tenían en la bitácora, con una línea final que
> dice cuándo y cómo se cerró. Los números no se reusan.

### H2 · La purga del KDS deja cobrar lo purgado · KDS → POS · 26-oct

- **Medido:** `ejecutarLimpiezaTotal` sólo pone las rondas en `cancelada`
  (`KdsScreen.jsx:377`). Las líneas siguen en el `orden_actual` de cada mesa con
  su `cantidad_enviada`: **el cliente paga lo que cocina tiró**.
- **Confirmado en campo el 17-nov:** se purgó el Espresso traspasado a la
  mesa 12 y la mesa lo cobró igual (`AZULHH-V-000005`, $45).
- **Arreglado en la 0.3.7**, decidido por Chris el 30-nov («todo movimiento
  que cancele algo de la cuenta sí o sí tiene que eliminar las unidades, con
  su motivo»):
  - la purga se elige por ronda, pide motivo y el PIN de alguien con
    `purga_kds` (Chef y Barista), y saca de la cuenta de su mesa lo que nunca
    se entregó (`90f2f6a`);
  - cancelar una ronda desde el POS pide motivo y el PIN de
    `autoriza_descuentos`, y hace lo mismo (`5f0b2d9`);
  - lo entregado se queda y se cobra; con la cuenta impresa se resta y se
    avisa; el stock no se toca.
- **La 0.3.7 salió sin el relleno de `purga_kds`:** del 02 al 03-dic nadie
  pudo purgar en AZUL. Aplicado el 03-dic (`20261204021504`). Sin purgas ni
  cancelaciones en Auditoría en ese lapso.
- **Queda para la fase 3:** la purga de cada encargado sólo en su estación, el
  minuto de gracia y los estados por estación.
- **Clasificación provisional:** bloqueante, hasta que se barra.
- **Cerrado en campo el 03-dic** (barrida, bloque O): Yesenia (Chef) purgó la ronda `AZULHH-C-000031` de la mesa 11 con motivo y salió de la cuenta el botellín; la `C-000032` se canceló desde el POS con el PIN de Sairi y salió el Jugo; la venta `AZULHH-V-000034` ($48) cobró sólo el Jugo entregado (`cantidad_enviada` 1, `cantidad_entregada` 1). El PIN de Admin no purga y el del mesero no cancela. De paso se purgaron las 12 rondas viejas de Mostrador (H11), sin tocar ninguna cuenta.

### H3 · La cortesía de una línea se pierde al salir de la pantalla · POS · 26-oct, causa encontrada el 17-nov

- **En campo, 17-nov:** primer intento, `DESCUENTO_PRODUCTO` «Jugo: Cortesía ·
  autorizó Chris» a las 19:30 y la venta `AZULHH-V-000002` cobró los dos jugos
  completos; el ticket imprimió $183.70 (87 + 2 × 40 + 16.70 de propina).
  Segundo intento sin salir de la pantalla: `AZULHH-V-000006`, cortesía en la
  línea, total $0.
- **La causa, la encontró Chris:** «al cambiar de página no persiste el
  descuento». `aplicarDescuentoLinea` sólo cambiaba el carrito en pantalla, y
  al volver el POS recargaba el carrito desde `orden_actual`.
- **Arreglado** (`befd3f9`), en `main` desde el 23-nov, sin subir: se guarda en
  la mesa al aplicarla, y además puede ser por unidad.
- **Clasificación provisional:** bloqueante, hasta que la 0.3.3 se barra.
- **Cerrado en campo el 25-nov** (barrida de la 0.3.3, bloque A): la venta `000010` trae el botellín de cortesía aparte y no lo cobra (34 + 2 × 19 + 26 = $98).

### H14 · Una cuenta de $0 pide que se capture un pago · cobro · 17-nov

- **Medido en código:** `estaPagado = saldoPendiente <= 0 && totalPagado > 0`
  (`ModalCobro.jsx`). La venta `AZULHH-V-000006`, de $0, quedó con
  `efectivo = 200`.
- **Arreglado** (`b08d7ce`), en `main` desde el 23-nov, sin subir.
- **Clasificación provisional:** bloqueante por H15, hasta que se barra.
- **Cerrado en campo el 25-nov** (barrida de la 0.3.3, bloque B): `AZUL8D-V-000001`, `cortesia`, total 0 y sin `CAJON_ABIERTO`.

### H15 · El corte espera en caja el efectivo recibido, no el que se queda · corte · 17-nov

- **Medido en la base:** `ventas.efectivo` guardaba lo que el cliente entregó,
  no lo que se queda tras el cambio. Hay casos desde junio.
- **Aritmética corrida con la función real** sobre el turno del 17-nov (fondo
  $1,888.50): esperado **$2,522.20** contra **$2,237.20** reales; sobran $285,
  la suma exacta de los cambios.
- **Arreglado** (`2ef68d1`), en `main` desde el 23-nov, sin subir. Las ventas
  viejas se quedan con el dato inflado (son de prueba).
- **Clasificación provisional:** bloqueante, hasta que se barra.
- **Cerrado en campo el 25-nov** (barrida de la 0.3.3, bloques A y E): cobrado con $200, `efectivo` = $98; el corte esperó $2,106.20 (corrido) y se contaron $2,106.50.

### H18 · El registro público regala una prueba de 14 días en plan fundador · Registro · 19-nov

- **Medido:** `/registro` es pública y se llega desde el login
  (`LoginScreen.jsx:323`, `App.jsx:214`). `registrar-restaurante` crea el
  restaurante con prueba de 14 días en plan `fundador` si ese plan está
  activo (lo está, medido el 19-nov), y si no en `basico`. Límite: 3 registros
  por IP al día.
- **Choca con lo decidido el 17-oct** (`DECISION_17-OCT_FUNDADORES_Y_MINIAPP.md`):
  los fundadores se dan de alta por query directa, con 3 meses en plan
  `empresarial`, y el plan `fundador` se reserva para el contrato final.
- **Y lo que pasa al terminar la prueba** ya está anotado: el muro de pago no
  tiene salida sin el interruptor `COBRO_ACTIVO` (traspaso §7.3), y el
  restaurante no se puede borrar (§7.4). Hoy hay 4 pruebas `fundador`
  vencidas en agosto, sin limpiar.
- **Decidido el 19-nov:** Chris, «vamos a quitarlo por ahora en lo que
  conseguimos a los restaurantes y cerramos los meses de prueba», y sobre
  cerrarlo también en el servidor: «la que convenga más para esta fase de
  prueba».
- **Cerrado el 19-nov:** la función contesta 403 «El registro de restaurantes
  está cerrado por ahora.» antes de leer el cuerpo, salvo con el secreto
  `REGISTRO_ABIERTO=si` (desplegada v6, leída de vuelta). En el código
  (`833e833`, en `main` desde el 23-nov, sin subir), el login ya no ofrece el
  registro y `/registro` manda al login. **Sin medir en vivo:** el proxy no deja
  llamar a la función desde aquí; la prueba de campo está en `ALCANCE_0.3.3.md`
  §5.
- **Antes de reabrir:** H17, H19, el plan con que nace la prueba y la salida
  del muro de pago.
- **Fase:** 5 (lo administrativo para fundadores).
- **Clasificación provisional:** resuelto para la fase de prueba.
- **Cerrado en campo el 25-nov** (barrida de la 0.3.3, bloque C, c9): sin «Crear restaurante» y `/registro` regresa al inicio de sesión. Lo que pide reabrirlo está en `PENDIENTES` §4, fase 5.

### H22 · 29 archivos de la copia de Chris están en CRLF y el repo en LF · herramientas · 23-nov

- **Medido** al integrar `main` desde la máquina de Chris (git de Linux sobre la
  carpeta de Windows): 29 archivos rastreados están en CRLF en el disco y en LF
  en el repo (`index.html`, `src/index.css`, `src/lib/Comanda.js`, dos
  migraciones de octubre y otros). Sin contar el fin de línea, el diff es cero:
  no hay trabajo sin guardar. El resto del repo está en LF en el disco.
- **Y además:** el montaje muestra todos los archivos como ejecutables y el
  índice dice 644; con `core.filemode=false` (ya está así en `.git/config`) no
  estorba, pero el índice no se refrescaba con `update-index --refresh` y
  bloqueó el avance rápido. Se resolvió pasando a LF los 5 que tocaba la
  integración, `git add` de esos 5 (contenido idéntico a `HEAD`), avance
  rápido y de vuelta a CRLF.
- **Sin medir:** qué `core.autocrlf` usa el git de Windows de Chris, y si su
  `git status` ve esos 29 como modificados. Si los ve, un `git add -A` los
  subiría con CRLF.
- **Salida probable:** un `.gitattributes` con `* text=auto eol=lf`, que fija
  el fin de línea para todos y para siempre. Es decisión de Chris.
- **Fase:** 0 (herramientas), antes del siguiente `git add -A`.
- **Clasificación provisional:** molesto.
- **Y el 24-nov sí estorbó:** `compilar.ps1` exige el árbol limpio y se negó a
  compilar la 0.3.3 por 7 archivos «modificados» que eran idénticos a GitHub
  salvo el fin de línea. Tres los había dejado así Claude el 23-nov, al
  devolverles el CRLF tras el avance rápido.
- **RESUELTO el 25-nov (`fb6edca`), decisión de Chris («decide tú qué es
  mejor»): LF en todo.** `.gitattributes` con `* text=auto eol=lf`, que manda
  sobre el `core.autocrlf` de cada máquina; los 19 archivos que el repo tenía
  guardados en CRLF pasaron a LF (diff de contenido: cero); `.editorconfig`; y
  `"files.eol": "\n"` en el `.vscode/settings.json` de Chris, que no va al
  repo. En su disco, los 41 que estaban en CRLF quedaron en LF, cada uno
  comprobado igual al commit. Suite, lint, formato y build sin cambios.
- **Cerrado el 25-nov** (`fb6edca`), como dice arriba.

### H23 · Las migraciones del repo no levantan la base desde cero · herramientas · 23-nov

- **Medido en `7bb8c25`:** la primera migración
  (`20260706224308_nominas_tipo_sueldo_y_roles_sin_propina`) hace
  `alter table public.staff`, y ninguna de las 47 crea `staff`, `ventas`,
  `restaurantes`, `configuracion`, `mesas` ni `recetas`. Nacieron en el panel de
  Supabase antes de que existieran las migraciones.
- **Consecuencia:** un Supabase local (`supabase start`) con el repo tal cual
  truena en la primera migración; tampoco se puede rehacer la base de un
  restaurante nuevo en otro proyecto. Repo y base «cuadran» en el conteo (47 y
  47) pero el repo no describe la base entera.
- **Salida propuesta:** un esquema base sacado de la base viva, fuera del
  historial de migraciones (`DISENO_FASE_1_CIMIENTOS.md` §1).
- **Fase:** 1 (tenant desechable).
- **Clasificación provisional:** molesto; bloqueante para el tenant desechable.
- **Cerrado con la fase 1** (23-nov, en la 0.3.3): el esquema base sacado de la base viva (`supabase/local/esquema_base.sql`) levanta el tenant desechable con `npm run base:local`; medido en la máquina de Chris el 28-nov. Las migraciones viejas siguen sin crear las tablas de origen, y así se quedan: el esquema base es el punto de partida.

### H29 · Reimprimir desde el cuadro de cobro deja un cambio sin sincronizar · POS · 25-nov

- **Visto en la barrida de la 0.3.3** (`BARRIDA_0.3.3.md`): en Auditoría,
  «1 cambio sin sincronizar»: `ventas` · UPDATE · permanente (`PGRST204`),
  folio `AZULHH-V-000010`, «Could not find the 'cambio_entregado' column of
  'ventas'». Fue la reimpresión de las 13:56 (`REIMPRESION_TICKET`).
- **Causa medida en código (`fb6edca`):** al reimprimir desde el ticket de
  cobro, `PosScreen.jsx` (la reimpresión, junto a `copias_impresas: copia`)
  manda a la cola `{ ...venta, copias_impresas }`, y esa `venta` es la de
  **pantalla** (`ventaVisual`), que lleva campos que sólo son para el papel y no
  existen en la tabla: `cambio_entregado`, `efectivo_recibido` y `mesa_nombre`.
  PostgREST rechaza la primera que encuentra. La reimpresión desde Reportes no
  falla: manda la venta de la memoria, que es la de la base.
- **Desde cuándo:** 21-ago (`9682108`, «El corte Z y el vale de propina salen
  por la térmica», que trajo esa reimpresión). No lo trajo la 0.3.3; la
  barrida es la primera vez que alguien reimprime desde ahí y mira Auditoría.
- **Qué se pierde:** sólo el contador de copias en la nube (`000010` quedó en
  0). **La venta y su dinero están bien** (medido: total $98, efectivo $98).
  Pero el aviso rojo le dice al dueño que algo no está en la nube, y es justo
  el aviso que tiene que creerse cuando sí importa.
- **Qué hacer con el aviso que ya salió:** borrarlo (el bote). Reintentar
  falla igual.
- **Salida que se anotó y estaba mal:** «mandar sólo `{ id, copias_impresas }`».
  Se escribió antes de leer la cola; ver abajo por qué no sirve.
- **Arreglado el 25-nov en la 0.3.4** (`7bf7133`), decisión de Chris («metámoslo
  para ahorita»): la reimpresión quita esos tres campos y sube la fila completa
  (la cola sube un update como upsert y reemplaza la copia local, así que
  mandar sólo el contador rompería la fila). La prueba compara lo que sube
  contra las columnas reales de `ventas` del esquema base, después de la misma
  puerta de la cola; falla con el código de antes y enumera los tres campos.
  Falta verlo en campo (`BARRIDA_0.3.3.md`, bloque F).
- **Visto en campo el 28-nov (bloque F, f2):** bien, sin cambio pendiente.
- **Clasificación provisional:** molesto.
- **Cerrado en campo el 28-nov** (bloque F, f2), como dice arriba.

### H30 · Los avisos se pisan entre sí · todo el sistema · 28-nov

- **Visto por Chris en la barrida de la 0.3.4 (f3):** la frase de sincronizado
  ya sale bien en la barra, pero en la 0.3.3 el toast de sincronizado se quedaba
  con el protagonismo y no dejaba ver los demás. Y el problema de fondo sigue:
  los avisos se superponen.
- **Causa medida en código (`faab8b1`):** `showToast` (`useAppStore.js`) guarda
  **un solo aviso** (`toast: { msg, type }`) y programa un `setTimeout` de 3.5 s
  que lo pone en `null`. Hay dos fallos en esas dos líneas:
  - el aviso nuevo **reemplaza** al anterior;
  - el reloj del aviso viejo **borra al nuevo antes de tiempo**. Si uno sale a
    los 0 s y otro a los 3 s, el segundo se borra a los 3.5 s.

  Lo pinta `SidebarLayout.jsx` (arriba a la derecha, `pointer-events-none`).
  Hay 182 llamadas a `showToast`.
- **Y además:** todo aviso de error lleva la etiqueta «Acción no permitida»
  (`TOAST_STYLES.error`), aunque sea «No se pudo abrir el turno».
- **Decidido el 28-nov (Chris), para la 0.3.5:**
  - una pila de avisos, cada uno con su propio tiempo;
  - un interruptor que apaga **sólo los de éxito e informativos**, con la
    advertencia de lo que se deja de ver. Advertencias y errores salen siempre;
  - el interruptor es **por aparato**: se guarda en el aparato y no cambia la
    base;
  - en el teléfono, los avisos salen **arriba, bajo la barra**, para no tapar
    los botones de abajo.
- **Clasificación provisional:** molesto.
- **Arreglado en la 0.3.6** (`d64d795`, detalle en `ALCANCE_0.3.6.md`) y **cerrado en campo el 29-nov** (bloque G, las nueve casillas bien).

### H31 · En el teléfono, el nombre del producto se corta en el carrito · POS · 28-nov

- **Visto por Chris en la barrida de la 0.3.4 (f4):** «Americano Espresso» se
  lee «America / Espress», tapado por el +/−. La fila de la ✕ («Mesa 12») sí
  quedó bien.
- **Causa medida en código:** la línea del carrito (`PosScreen.jsx`) pone en un
  solo renglón el nombre (`flex-1 min-w-0`), el +/− (unos 110 px) y tres botones
  de 40 px (nota, %, bote). En el teléfono al nombre le quedan unos 100 px, y
  una palabra larga como «Americano» no se puede partir. Ese marcado es de
  agosto (`a1e5c00d`, `401561eb`, `b0b1baa4`) y la 0.3.4 no lo tocó. No se
  había visto porque las pasadas anteriores usaron nombres cortos.
- **Decidido el 28-nov (Chris), para la 0.3.5:** en el teléfono, nota, % y bote
  pasan a un segundo renglón debajo del nombre, y el +/− crece a 44 px (H5). En
  caja y tablet, igual que antes.
- **Clasificación provisional:** molesto.
- **Arreglado en la 0.3.6** (`90d9ca1`, detalle en `ALCANCE_0.3.6.md`) y **cerrado en campo el 29-nov** (bloque G, las nueve casillas bien).

### H33 · Las E2E que escriben no están al día · herramientas · 28-nov

- **Medido:** el 28-nov se corrió por primera vez `npm run e2e:local` contra
  la base local. Tras arreglar una carrera en el login de prueba (`f6fea75`),
  las dos sesiones entran y fallan las 3 pruebas de flujo. `flujo-pos.spec.js`
  y `realtime-turnos.spec.js` no se tocan desde el 20-ago (`6e10eda`), salvo el
  fin de línea. Nunca se podían correr: la regla prohíbe hacerlo contra AZUL, y
  la base local no existía hasta la fase 1.
- **Las causas que se ven:**
  - **El smoke se queda en la espera sin abrir caja.** `garantizarTurno` espera
    a que la URL sea `/espera` o `/mesas`. Con toda probabilidad la app pasa un
    instante por `/mesas` (la ruta inicial del cajero) antes de que la guarda
    de turno la mande a `/espera`. La prueba cree que ya hay caja y nunca la
    abre. La captura lo muestra: la pantalla de espera con el fondo vacío.
  - **La prueba de realtime no logra cerrar el turno** que dejó abierto la
    anterior: «revisa selectores de CierreTurnoModal». El cierre cambió desde
    agosto (PIN de arqueo, desglose de denominaciones) y el ayudante
    `cerrarTurnoSiAbierto` sólo sabe llenar el efectivo.
  - **La del cobro** falla igual que el smoke al buscar el enlace del POS; su
    captura no quedó y no se midió la causa exacta.
- **Y la 0.3.7 suma dos cosas que esas pruebas no conocen** (medido el
  03-dic): `flujo-pos.spec.js:62` espera «Venta Rápida», y la cabecera de la
  caja ahora dice «Mostrador» (`0c05a82`); y la purga del KDS pide motivo y
  PIN de `purga_kds` (`90f2f6a`), si alguna la toca.
- **No se arreglaron:** ponerlas al día es un bloque propio. Hay que repasar
  cada flujo contra la app de hoy, y quizá rehacerlas por pasos.
- **Fase:** 2, como su primer paso (decidido por Chris el 28-nov).
- **Clasificación provisional:** molesto. Sin ellas, la fase 2 se prueba sólo
  con jsdom y en campo.
- **Arreglado el 04-dic** (`c344f0b`): el día va por
  pasos en `e2e/flujos/` (01 abrir caja a 06 corte), 10 de 10 en verde en
  la base local, con control negativo. Sólo lo declara
  `playwright.local.config.ts`: `npm run e2e` pelado ya no puede correrlos
  contra AZUL.
- **Cerrado el 04-dic:** Chris corrió `npm run base:local` y
  `npm run e2e:local` en su máquina, todo en verde, y subió `c344f0b` y
  `9bdbf07` a `origin/main`.

### H34 · «Recuperar ahora» no sube nada: falta permiso en `folios_reservados` · La Antena → respaldo · 01-dic

- **Visto en la barrida (bloque H, h5):** con un teléfono revocado y una venta
  suya «Por adoptar», «Recuperar ahora» contesta «No se pudo recuperar ninguna
  de las 1 (permission denied for table folios_reservados). Siguen guardadas en
  esta caja.»
- **Causa medida:** `drenarRespaldo` (`useSyncStore.js`) sube cada fila del
  respaldo con `upsert`. En Postgres un `upsert` pide permiso de `UPDATE` aunque
  la fila no exista, y en `folios_reservados` el rol `authenticated` sólo tiene
  `INSERT` y `SELECT` (medido en `role_table_grants`). La fila del folio va en
  el mismo respaldo (`TABLAS_RESPALDADAS`, `lib/Respaldo.js`), así que tumba la
  adopción entera.
- **Esta vez no se perdió nada:** el teléfono volvió a tener red y subió sus
  ventas solo (`AZUL3N-V-000002` y `000003` están en la base, cada una con su
  salida de inventario). Pero el caso para el que existe la adopción es el
  teléfono que **no** vuelve (sin batería, perdido): ahí la venta se quedaría
  sólo en el disco de la caja.
- **Salida probable, para decidir:** que el drenaje suba esa tabla con
  `insert` ignorando duplicados, o dar `UPDATE` con su política. Lo segundo
  toca permisos y va con la RLS por rol.
- **Fase:** 2 (seguridad base), o antes si Chris lo quiere.
- **Arreglado el 01-dic, va en la 0.3.7** (`e583e50`; Chris: «vamos por el
  h34»). Por el lado de la caja, sin tocar permisos: `drenarRespaldo` sube las
  tablas de `TABLAS_SOLO_SE_AÑADEN` (`lib/Respaldo.js`, hoy sólo
  `folios_reservados`) ignorando el duplicado (`ON CONFLICT DO NOTHING`), que
  sólo pide INSERT. Dar UPDATE habría dejado reescribir reservas a cualquier
  sesión del restaurante. **Medido en AZUL** como `authenticated`, en una
  transacción deshecha: DO UPDATE da el 42501 de la barrida; DO NOTHING entra
  nueva y no truena si ya estaba; el RLS sigue rechazando otro restaurante.
- **Y el otro lado de la carrera:** con la adopción funcionando, la caja puede
  subir la reserva antes de que el teléfono reviva, y su cola chocaría con un
  23505 y la dejaría en rojo. `folios_reservados` entró en
  `TABLAS_ID_CON_CARRIL` (su id es el folio, con prefijo del aparato). Control
  negativo: las dos pruebas nuevas fallan con el código de antes. Suite: 104
  archivos, 1576 pruebas.
- **Falta verlo en campo:** con la 0.3.7, barrida bloque M (pasos 7 y 8).
- **Clasificación provisional:** bloqueante antes de fundadores (es la red de
  seguridad de las ventas sin internet), hasta que se barra.
- **Cerrado en campo el 02-dic** (barrida, bloque M, pasos 7 a 9): «Recuperar ahora» adoptó la venta del teléfono revocado sin error de permisos, y el teléfono revivió sin rojo. Lo que llegó sin su comanda ni su salida de inventario es otro asunto: H42.

### H37 · Las ventas sin red no subieron solas al volver la red · sincronización · 01-dic

- **Visto en la barrida (bloque I):** Chris cobró seis ventas en el Redmi Note
  11, con la sesión de Admin y en modo avión (una con modificador, otra con
  nota). Salieron sus folios. Al quitar el modo avión la nube se puso en verde
  y no quedaba nada pendiente, pero las ventas **no llegaron**. Llegaron cuando
  Chris volvió a reintentar, cerca de una hora después.
- **Medido en la base el 01-dic a las 20:30:** `AZUL3N-V-000004` a `000007`
  (Té caliente con modificador, Té caliente con nota, botella de vino,
  Americano con carga doble), cobradas entre las 19:23 y las 19:24. A las 20:15
  no estaban. Son **cuatro**: Chris confirmó que cobró cuatro, no seis.
- **Reintentadas a mano desde Auditoría** (Chris), o sea que estaban en la
  cola muerta (`sync_dead`), no pendientes.
- **Causa medida en código (`useSyncStore.js`, `processQueue`):** sin red, cada
  intento falla con «Failed to fetch», que la cola trata como transitorio pero
  **cuenta igual**: al quinto intento (`MAX_ATTEMPTS = 5`, esperas de 1, 2, 4 y
  8 s) la tarea pasa a la cola muerta como `reintentos_agotados`. Y sin red la
  cola corre a cada rato, porque **cada tarea nueva la dispara**
  (`enqueueAction`): cuatro ventas encolan unas veinte tareas en un minuto.
  Las primeras llegan a cinco intentos en segundos.
- **Por qué nadie lo vio:** al volver la red, `setOfflineStatus(false)` y el
  evento `online` sólo drenan `sync_queue`; la cola muerta no se reintenta
  sola. Y en el teléfono la barra enseña sólo el icono de la nube (desde la
  0.3.4), así que el «N con error» de `StatusBar` no se ve: la nube queda en
  verde con ventas atoradas.
- **El inventario se descontó con el reintento:** el descuento va por su
  propia tarea de la cola, que también estaba en la cola muerta. Las salidas
  de esas ventas están en `movimientos` a las 20:20, la hora del reintento
  (medido).
- **Lo que importa:** la cola no se vació sola al volver la red, y la nube en
  verde decía lo contrario. Es el caso que el modo sin internet promete
  cubrir, y el aviso que el dueño tiene que poder creerse.
- **Fase:** antes de la fase 2, o como su primer asunto: es el corazón del
  offline-first.
- **Arreglado el 01-dic en la 0.3.7** (`8c198b8`; versión en `38e5cd1`),
  decisión de Chris («SI, me parece bien»):
  1. **Un fallo de red no gasta intentos.** La tarea espera lo que dure el
     corte, con un contador propio (`intentosRed`) sólo para alargar la espera
     hasta un minuto. A la cola muerta sólo llega lo que rechaza el servidor:
     permanente a la primera, un 500 a los cinco.
  2. **Lo que ya murió por red vuelve solo** a la cola al inicio de cada pasada
     (`reintentos_agotados` con error de red), en su orden de cobro. Lo que
     rechazó el servidor se queda para que alguien lo vea.
  3. **La cola se despierta sola** tras un fallo, para la tarea que vence
     primero (entre 250 ms y un minuto). Era la otra mitad del problema: con la
     WAN cortada y el wifi arriba el navegador no dispara `online`, y sólo una
     venta nueva o recargar despertaban la cola. Sin sesión no se despierta,
     porque como anónimo el RLS mataría la venta.
  4. **En el teléfono la nube cambia:** roja con el número si hay cambios con
     error, ámbar con el número si hay cambios esperando red. El ámbar no
     estaba en lo aprobado: sin él, con el arreglo 1 un corte largo volvía a
     verse como «Sincronizado».

  Ninguno toca la base. Control negativo: contra el código anterior fallan 4
  de las 7 pruebas nuevas de la cola y las 3 del componente; quitar la guarda
  de sesión tumba la suya. Suite: 103 archivos, 1573 pruebas.
- **Falta verlo en campo:** con la 0.3.7, barrida bloque M (pasos 4 a 6:
  teléfono en modo avión y caja con la WAN cortada), sin tocar «Reintentar».
- **Clasificación provisional:** bloqueante, hasta que se barra.
- **Cerrado en campo el 02-dic** (barrida, bloque M, pasos 4 a 6): nube ámbar sin red; al volver la red las ventas subieron solas, sin «Reintentar» ni recargar, en el teléfono y en la caja con la WAN cortada. En la base, las 5 ventas del teléfono y las 2 de la caja, una vez cada una, con su turno y su salida de inventario.

### H38 · Se puede cobrar sin turno abierto · POS → turnos · 01-dic

- **Medido en la base:** `AZULHH-V-000029` (agua de fruta, $34) se cobró en la
  caja el 01-dic a las 20:10, **con `turno_id` vacío**. El turno anterior se
  cerró a las 19:52 y el siguiente se abrió a las 20:25. Fue en el bloque L,
  con las franjas apagadas.
- **Por qué importa:** esa venta no entra en ningún corte. El dinero está en el
  cajón y ningún Z lo espera.
- **Sin medir:** si la caja seguía creyendo que había turno (estado viejo en
  pantalla) o si el POS deja cobrar sin turno en cualquier caso.
- **Fase:** 3 (turnos), con el cierre automático del turno.
- **Decidido el 02-dic (Chris):** «No vamos con supuestos, nadie debe de
  cobrar sin turno abierto». Sin medir cuál de los dos casos fue: la regla
  cubre los dos.
- **Por qué pasó, medido en código:** `TurnoRoute` (`App.jsx`) deja pasar a los
  roles con `exento_turno`, que es quien está en la caja, y el POS cobraba con
  `turno_id: turnoActivo?.id ?? null`. Exento de turno quiere decir que puede
  entrar sin caja abierta, no que pueda cobrar.
- **Arreglado el 02-dic, va en la 0.3.7** (`6ced9cb`): el POS mira el almacén en
  el momento del toque, sin excepción por rol. Al tocar «Cobrar» (ticket o
  mesa) o «cobrar una cuenta impresa» sin turno abierto avisa «No hay caja
  abierta. Abre la caja para poder cobrar.» y no abre el cobro; al confirmar,
  si la caja se cerró con el cuadro abierto, no registra la venta ni imprime.
  Control negativo: las dos pruebas nuevas fallan con el código de antes, y
  quitar sólo la última puerta tumba la suya. Suite: 104 archivos, 1579.
- **Y en la base, el 02-dic** (`346997b`), decisión de Chris: las ventas
  viejas sin turno no estorban porque la base se borra antes del arranque
  formal. Restricción `ventas_requiere_turno`, `CHECK (turno_id IS NOT NULL)
  NOT VALID`, aplicada con el sello `20261203011707`. Cierra el paso a
  cualquier versión vieja; una venta rechazada (23514) cae en la cola muerta
  de su aparato, en rojo. No exige que el turno esté abierto: una venta sin red
  llega después, a veces con su turno cerrado. Medido como `authenticated` en
  transacción deshecha: sin turno, 23514; con turno, entra; la segunda pasada
  no truena. **Mientras no se valide:** editar una de las 49 ventas viejas sin
  turno (por ejemplo, reimprimirla desde Reportes) también se rechaza. Al
  arrancar con la base limpia: `VALIDATE CONSTRAINT`.
- **Falta verlo en campo:** con la 0.3.7, barrida bloque M (pasos 2 y 3).
- **Clasificación provisional:** bloqueante (dinero fuera del corte), hasta que
  se barra.
- **Cerrado en campo el 02-dic** (barrida, bloque M, pasos 2 y 3): con la caja cerrada, la caja y el teléfono avisan y no cobran. En la base, ninguna venta sin turno desde la restricción (9 de 9 con turno al 03-dic).
