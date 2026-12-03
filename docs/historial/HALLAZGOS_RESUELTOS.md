# Hallazgos resueltos (archivo)

> Salieron de la bitácora viva (`HALLAZGOS_PARA_LA_REVISION_DE_FLUJO.md`, en el
> proyecto) el 02-dic, a petición de Chris: «los hallazgos que ya están
> resueltos, archívalos». Sólo entra lo arreglado **y visto en campo** (o, si
> no es de campo, comprobado): lo arreglado que falta barrer sigue en la
> bitácora. El texto es el que tenían en la bitácora, con una línea final que
> dice cuándo y cómo se cerró. Los números no se reusan.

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
