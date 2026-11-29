# Hallazgos de agosto y septiembre de 2026

> **Cerrados.** Eran doce documentos sueltos en el proyecto de claude.ai
> (`claude/`), juntados aquí el 28-nov sin tocar el texto: sólo bajaron un
> nivel los encabezados. Las lecciones están resumidas en el §0 y el §3 de
> `claude/CONTEXTO_TRASPASO.md`. **Nada de esto es el estado**: los números
> de repo y de base son los de su fecha.
>
> **Lo que seguía abierto el 28-nov**, para llevarlo a
> `claude/PENDIENTES_23-NOV_TODO_LO_QUE_FALTA.md`:
>
> - la dirección por nombre (§4) sigue fallando en la red de AZUL, sin
>   arreglo desde InvVenta;
> - del censo del 26-sep, que `enqueueAction` falle a gritos con una tabla
>   que no existe, y las pruebas de las Edge Functions. Los otros tres
>   puntos (costo promedio, nóminas, `usePlan`) ya tienen prueba.
>
> Lo demás que dejaban abierto ya está en esa lista: el cierre con el hub
> apagado, las dos pruebas de Stripe, «Pago recibido», `customers.create`
> sin `name`, la conciliación de folios y la barrida de Escape.
>
> Otros documentos viejos los citan por su nombre de antes. Cada uno empieza
> aquí con una marca `Antes: claude/<nombre>.md`.

En orden de fecha:

- `HALLAZGO_23-AGO_EL_TRASPASO_NO_CUADRA.md`: El traspaso del 23-ago describe trabajo que no está en la carpeta
- `HALLAZGO_24-AGO_REPO_Y_BASE_DESALINEADOS.md`: El repositorio y la base de AZUL no decían lo mismo (24-ago)
- `HALLAZGOS_28-AGO_SESION_DE_CAMPO.md`: Hallazgos de la sesión de campo (28-ago)
- `HALLAZGO_28-AGO_EL_TELEFONO_ES_EL_DUENO.md`: El teléfono que entró una vez como dueño, es el dueño para siempre (28-ago)
- `HALLAZGO_28-AGO_LA_DIRECCION_POR_NOMBRE.md`: §4 falla: el nombre no cruza la red de AZUL, y la pantalla lo da por hecho
- `HALLAZGO_31-AGO_EL_FOLIO_HUERFANO.md`: La primera cuenta parcial de cada servicio imprime la mesa entera
- `HALLAZGO_01-SEP_LA_029_CONTRA_EL_TRASPASO.md`: Hallazgo 01-sep — la 0.2.9 contra lo que dice el traspaso
- `HALLAZGO_01-SEP_EL_PROVEEDOR_POR_NOMBRE.md`: Hallazgo 01-sep — la orden de compra guarda el proveedor por nombre
- `CAMPO_06-SEP_EL_CAJON_COMPROBADO.md`: El cajón y el arqueo, comprobados en campo
- `HALLAZGO_07-SEP_EL_TERCER_DECIMAL.md`: El tercer decimal, y por qué llevaba meses ahí sin verse
- `CENSO_26-SEP_QUE_PROCESO_TIENE_PRUEBA.md`: Qué proceso importante tiene prueba, y cuál no
- `HALLAZGO_26-SEP_LA_SUSCRIPCION_QUE_SE_DUPLICA.md`: La suscripción que se duplica, y las otras dos del mismo pantallazo

---

<!-- Antes: claude/HALLAZGO_23-AGO_EL_TRASPASO_NO_CUADRA.md, en el proyecto de claude.ai -->

## El traspaso del 23-ago describe trabajo que no está en la carpeta

Medido el 23-ago por la tarde contra `C:\Users\Usuario\Documents\DEV\InvVenta`,
antes de empezar la verificación de campo. **Nada de esto es inferencia: cada
punto se comprobó en el disco, en el binario o en la base.**

### Lo que el traspaso afirma y no es cierto

`claude/CONTEXTO_TRASPASO.md` da por hecho el trabajo del 23-ago —logo en papel
térmico, turnos/franjas y cuentas parciales (§F)—. En la carpeta no está:

* Último commit `79a74f6 v 0.2.7`. No existen `6282823`, `fd443c8`,
  `5b0eec5`, `36fc8ec`, `9c5ec30` ni `f7791c8`. El reflog completo tampoco los
  tiene, así que **no es un reset que se pueda deshacer**.
* No existen `src/lib/LogoTermico.js` ni `src/lib/CuentasParciales.js`.
* 24 commits sobre `b85243c`, no 29.
* Ningún fichero de `src/` ni de `src-tauri/src/` tocado después del 23-ago
  00:02.
* El `dist/` del build (23-ago 20:36) no contiene ni una cadena de esas
  funciones: `divisionBloqueada`, `LogoTermico`, `franjas_activas` → 0
  coincidencias, con `folios_reservados` como control positivo.
* `docs/CHECKLIST_VERIFICACION.md` llegaba hasta §9i. No existían §9j, §9k ni
  §9l, ni la «ruta al principio» que el traspaso describe.

Y una afirmación de seguridad que tampoco se sostiene: el traspaso dice que la
URL de push de `origin` es `NO-PUSH-clon-de-trabajo`. **No lo es** — `git remote
-v` da la URL real de GitHub para fetch y para push. Ese freno no existe.

### Lo que sí ocurrió

La **parte de base de datos** de ese trabajo sí se aplicó, y a la base de
producción de AZUL:

* `20260823000930_configuracion_logo_bitmap`
* `20260823035329_franjas`

Las dos estaban aplicadas y sin archivo en `supabase/migrations`. Son aditivas y
no rompen la 0.2.7 —columnas nullable o con `default`, `check` que admite
`NULL`, índices parciales—, y se comprobó en datos: `franjas_activas = false` en
los cinco tenants y 0 de 121 ventas con `franja`. Se escribieron al repo el
mismo día con el SQL exacto que está aplicado.

### El daño real, que era el release

`release/latest.json` y el release **v0.2.7 ya publicado en GitHub** (23-ago
20:37) anunciaban el logo y las cuentas parciales. El binario no las trae. Se
corrigieron las dos caras —el asset que lee el updater y el cuerpo del release—
porque el aviso de la caja sale del **asset**, no del cuerpo, y `publicar.mjs`
regenera el `latest.json` a partir de la nota que se le teclea como argumento:
editar el archivo de disco no arregla nada.

`CHECKLIST_VERIFICACION.md` §10 lleva desde entonces un paso nuevo: **la nota
tiene que decir cosas que la versión trae**, leída contra la lista antes de
publicar.

### La lección, que es la de siempre

Es el patrón del §3 aplicado al documento de traspaso: código correcto por
ambos lados y el hueco justo en medio. Un documento de contexto que se escribe
al final de la jornada describe lo que se pretendía dejar hecho, y **nadie
comprueba la cadena** — porque un documento no da error.

**Regla que sale de aquí:** al abrir sesión, el traspaso no es el estado; es
una hipótesis sobre el estado. Antes de trabajar sobre él: `git log -1`,
`git rev-list --count`, y `ls` de los ficheros que el documento dice que
existen. Cuesta un minuto.

---

<!-- Antes: claude/HALLAZGO_24-AGO_REPO_Y_BASE_DESALINEADOS.md, en el proyecto de claude.ai -->

## El repositorio y la base de AZUL no decían lo mismo (24-ago)

Estado tras el arreglo: **ya dicen lo mismo en contenido**. Queda una
diferencia de sellos de versión, descrita abajo, que es una decisión pendiente
y no un error.

### 1. Dos migraciones vivían sólo en la base

`20260813190459_decrementar_stock_idempotente` y
`20260813190704_decrementar_stock_ledger_por_origen` estaban **aplicadas en
AZUL desde el 13-ago** y sus archivos nunca llegaron al repositorio.

Consecuencia real: cualquier base levantada desde el repo —el tenant desechable
de las E2E, el segundo cliente— nacía con `decrementar_stock` **no idempotente**.
Un reintento de la cola del POS tras un timeout post-commit descontaba el
inventario dos veces, sin excepción y sin log. El caso de la casa: los errores
no dan error.

Se recuperaron **literales** de `supabase_migrations.schema_migrations` (vía
base64, para no transcribir a mano) y se commitearon con cabecera de
procedencia. Commit `f4b44d1`.

#### El detalle de diseño que sólo estaba en la base

La segunda migración **tira y rehace** `stock_salidas` para indexar por
`origen text` en vez de `venta_id bigint`. La razón, que no estaba escrita en
ningún otro sitio del repo:

> En servicio de mesa, el descuento de inventario **lo dispara la comanda**
> (`CMD-7`) al mandar a producción, no la venta. La venta ocurre mucho después
> y puede no ocurrir nunca si la mesa se cancela.

Con la clave en `venta_id`, esas salidas entraban con el parámetro nulo, es
decir, **sin protección de idempotencia ninguna**. El comentario en
`useSyncStore.js:300-308` ya describía este razonamiento; la migración que lo
implementaba no estaba versionada.

### 2. Nueve migraciones están aplicadas bajo otro número

Comparando la lista de archivos con `schema_migrations` aparecen nueve
"huérfanas" en la base y nueve "sin aplicar" en el repo. **Son las mismas
nueve**: se aplicaron por MCP (`apply_migration`), que sella con la hora de
aplicación en vez de con el nombre del archivo.

| En el repo | En la base | |
|---|---|---|
| `20260812021500` | `20260812020416` | configuracion_flujo_cuenta |
| `20260817090000` | `20260817200123` | verificar_total_venta_id_no_numerico |
| `20260818200000` | `20260820202248` | ventas_copias_impresas |
| `20260822120000` | `20260822022834` | folios_reservados |
| `20260822120100` | `20260822022901` | folios_reservados_append_only |
| `20260822120200` | `20260822023025` | revocar_truncate |
| `20260822120300` | `20260822023743` | anon_sin_privilegios |
| `20260822130000` | `20260822024034` | gastos_escala |
| `20260822140000` | `20260822235731` | recetas_codigo_pos_unico |

El contenido coincide; sólo difiere el sello. Pero como el sello del repo no
está en el registro, **un `supabase db push` contra AZUL las vuelve a correr
las nueve**.

Ocho aguantan la segunda pasada (`if not exists`, `or replace`). La novena no:
`folios_reservados` creaba sus dos policies sin `drop policy if exists` y
habría reventado con *"already exists"*, deteniendo el push **a media tanda** y
dejando la base en un estado que nadie pidió. Arreglado en el commit `b6bf9b9`.

#### La decisión que queda

Dos caminos, ninguno urgente:

- **Dejarlo así.** Todas las migraciones son ahora re-aplicables sin daño. Un
  push repetiría trabajo ya hecho y no pasaría nada.
- **Cuadrar el registro** con `supabase migration repair --status applied
  <version>` por cada uno de los nueve sellos del repo. Deja las dos listas
  idénticas, pero es escribir a mano en el registro de migraciones de la base
  de producción del único cliente. Conviene hacerlo, si se hace, el mismo día
  que se cree el tenant desechable y con la base recién respaldada.

### Lo que esto deja listo

El tenant desechable para las E2E de flujo ya se puede crear **desde el repo**
con la garantía de que nace igual que AZUL. Antes de hoy no era cierto.

---

<!-- Antes: claude/HALLAZGOS_28-AGO_SESION_DE_CAMPO.md, en el proyecto de claude.ai -->

## Hallazgos de la sesión de campo (28-ago)

Trece cosas que salieron con la caja delante. Cada una está contrastada contra
el código antes de escribirla aquí, con fichero:línea. **Ninguna está
arreglada todavía**: esto es el inventario, no el parte de trabajo. Decisión de
Chris (28-ago): **primero terminar de recorrer el checklist**, y arreglar
después, para no mezclar arreglos con una verificación a medias.

Lo primero, porque es lo único bueno de la lista y no conviene perderlo:

### 0 · El cajón: no era InvVenta

**Soft Restaurant estaba mal configurado —o simplemente no lo abría—, e InvVenta
sí lo abre.** Llevaba semanas contado como «el cajón averiado de AZUL», hasta en
la revisión del contrato. No estaba averiado. Eso cierra en verde la parte del
cajón de los §2, §5 y §7 del checklist, y quita del contrato una preocupación
que era falsa.

---

### A · Fallos con causa localizada

#### A1 · La etiqueta del selector de logo no cambia

`ConfiguracionScreen.jsx:707` es un `<input type="file">` nativo: el texto «No se
eligió ningún archivo» lo pinta el navegador desde `input.files`, no el JSX. Y
`ConfiguracionScreen.jsx:379` hace `e.target.value = ''` justo después de leer el
archivo —a propósito, para poder reelegir el mismo tras un error—, así que el
control vuelve a su estado vacío **siempre**.

**La imagen sí se guarda** (`:383-394` → `updateConfiguracion`). Es cosmético.
Pero es de los cosméticos caros: el dueño elige su logo, lee «no se eligió
ningún archivo» y concluye que el programa no sirve. *Arreglo:* etiqueta propia
que muestre el nombre del archivo desde el estado de React.

#### A2 · La alerta de cancelar orden es un cuadro de Windows

`ComprasScreen.jsx:198` — `window.confirm(...)`. Es **el único** `confirm`/
`alert`/`prompt` nativo vivo en todo `src`. El proyecto lo tiene vetado por
escrito, en el comentario de su propio componente de modal
(`components/ui/Ops.jsx:338`: *«el proyecto tiene vetado window.confirm (rompe la
experiencia y en Tauri se ve como un cuadro del sistema)»*). Cancelar comanda o
mesa sí usa modal propio; sólo la orden de compra se quedó fuera.

#### A3 · WhatsApp y correo: el mismo fallo del corte Z, y además mienten

`ComprasScreen.jsx:249` y `:261` abren con **`window.open`**. En la caja —Tauri
sobre WebView2— `window.open` no hace nada. Es literalmente el fallo que ya se
diagnosticó y se arregló para la impresión del corte Z, documentado en
`PENDIENTE_LUNES.md:1230-1250` y repetido como comentario en `lib/Comanda.js:745`
y `lib/Hub.js:493`. No hay plugin `opener` ni `shell` en `src-tauri/Cargo.toml`
ni en `capabilities/default.json`: no existe hoy forma de abrir un enlace externo
desde la caja.

**Y hay algo peor que «no abre».** Con `desdeModal = true` (`:250`, `:265`), las
dos funciones llaman a `finalizarFlujoOrden()` sin mirar el retorno: **cierran el
modal y limpian el carrito como si el envío hubiera salido**. El comprador cree
que el proveedor recibió la orden. El proveedor no ha recibido nada, y en
pantalla no queda ni rastro. Es el patrón de la casa en su forma más cara.

*Dato colateral:* el «correo» no es `mailto:`, es la URL de composición de Gmail
(`:261-264`), que exige navegador con sesión de Google abierta. Aunque se
arreglara el `window.open`, en la caja del local eso no va a funcionar.

#### A4 · Escape en los modales

No existe helper compartido. **`lib/Escape.js` no tiene nada que ver con la
tecla**: es el cálculo de la ruta de salida de una pantalla sin riel, del caso
del barista encerrado en el KDS.

Los tres componentes base —`Ops.jsx:340` (`OpsModal`), `Adm.jsx:410` (`Modal`) y
`Adm.jsx:455` (`ConfirmModal`)— no escuchan `keydown`. De ahí cuelgan ~40
modales: Mesas (seis), Cobro y sus dos submodales, Clientes, Perfil, Compras,
Recepción, Modificadores, Recetas, Ingredientes, Mermas, Proveedores, Gastos,
Facturas, Empleados, Permisos, Reloj Checador, Abrir/Cerrar turno, Ticket,
Confirmación de stock. Sólo cierran con Escape el paladar de comandos, el panel
acoplable en figura hoja y dos scopes sueltos del POS y el Propinero.

**Dos son peores que «no cierra», porque hacen otra cosa:**

- **KDS** (`KdsScreen.jsx:421`): el scope apaga Escape cuando hay modal de
  confirmación, pero **no cuando está el de PIN** (`:791`). Con el cuadro del PIN
  abierto, Escape **te saca del KDS**.
- **POS** (`PosScreen.jsx:1862-1869`): `modalParcial` —el cuadro de la cuenta
  aparte— **no está en `hayModalAbierto`**, así que Escape dispara `salirDelPos`
  (`:1910`). Estás repartiendo una cuenta, pulsas Escape esperando cerrar el
  cuadro, y sales del punto de venta. **Esto lo introduje yo el 23-ago en
  `f7687ab`** y ninguna prueba lo miró: las 26 de `CuentasParciales` son de la
  lógica pura, y la de integración no toca el teclado.
- Menor, del mismo sitio: `lineaDescuento` sí cuenta como modal abierto (`:1868`)
  pero no tiene rama en la acción de Escape (`:1925-1930`), así que ahí la tecla
  no hace nada.

---

### B · Construido y desconectado — el patrón de la casa

#### B1 · Las categorías de Configuración no las lee casi nadie

Se editan en `ConfiguracionScreen.jsx:967-1009` y se guardan bien en la columna
jsonb (`:453`). Consumidores en todo `src`: **uno**, Zonas de Impresión
(`ZonasImpresionScreen.jsx:58`).

`RecetasScreen.jsx:43` **ni siquiera importa `configuracion`**. Su lista sale de
las recetas ya tecleadas (`:90-96`) más el literal duro `'Platos Fuertes'`
(`:879-883`) y un campo de texto libre. El POS hace lo mismo
(`PosScreen.jsx:471`). Ingredientes, igual, con `'Abarrotes'` duro.

Por eso «se quedan en recetas»: **la fuente de verdad de facto son las propias
recetas**, y la pantalla de Configuración es un formulario que no gobierna nada.

#### B2 · Las unidades: cero consumidores, y la lista dura contradice a la semilla

`configuracion.unidades` **no se lee en ningún punto del código**.
`IngredientesScreen.jsx:50` lleva su propia lista dentro del componente:

```js
const unidades = ['kg','g','lt','ml','pza','caja','lata','paquete'];
```

Y la semilla que se escribió para evitar exactamente esto
(`plantilla_local.sql:110`) dice `["kg","g","L","ml","pz","paq","caja","bolsa"]`.
**No coinciden**: `lt` contra `L`, `pza` contra `pz` — los dos sinónimos cuyo
riesgo el propio archivo de semilla explica en sus comentarios `:93-98`.

Consecuencia: **la plantilla no sirve de nada mientras la pantalla no la lea.**
Un local nuevo nacería con las unidades buenas en la base y capturando con las
malas en la pantalla.

---

### C · Diseñado y no construido (ya estaba escrito)

#### C1 · Unidad de compra ≠ unidad de consumo → §8d

Confirmado a fondo: cero coincidencias de `unidad_compra`, `unidad_consumo`,
`factor_conversion`, `equivalencia` o `presentacion` en `src` y en `supabase`.
Sólo existe `producto.unidad`. En Compras la unidad es **texto informativo**, sin
selector (`ComprasScreen.jsx:498`, `:577`); la línea sólo tiene insumo, cantidad
y costo.

El diseño está escrito —*«el factor de compra vive en la línea de la orden, no en
la unidad del insumo»*, `plantilla_local.sql:89-92`— y **no está implementado en
ninguna parte**. Hoy `RecepcionScreen.jsx:85-112` suma la cantidad tal cual al
stock y recalcula el costo promedio ponderado con ella: si se compra por caja y
se consume por pieza, entran cajas al stock de piezas **y** el costo queda
contaminado, sin ningún error visible.

#### C2 · «Sin algo» en la receta → §8c, con matiz nuevo del cliente

Ya estaba clasificado como la tercera función bajo el nombre «modificadores»: la
de **quitar**, que no existe. Lo que añade AZUL:

- **Sustituir** el ingrediente, no sólo quitarlo.
- **No abarata el platillo** — el precio no se toca.
- **Sí descuenta distinto del stock**: el que se quita no sale, el sustituto sí.

Eso confirma la regla del §8c: «no descontar» sólo tiene sentido para
ingredientes porcionados al plato.

#### C3 · Exportación de reportes → §7b punto 1

Sigue sin existir (cero coincidencias de `csv`, `xlsx`, `exportar`). Es el punto
más valioso de `QUE_TIENE_INVVENTA2.md`, hace falta para cargar el menú, y **el
contrato lo promete en la cláusula 11**.

---

### D · Requisitos nuevos del cliente

#### D1 · Fusionar mesas sin exigir una libre

Hoy juntar mesas pasa por una mesa libre. AZUL pide **fusionar dos mesas
ocupadas** directamente. Cambia el modelo: hay que decidir qué pasa con los dos
`orden_actual`, con los folios ya impresos de cada una y con las líneas ya
enviadas a cocina. **Conecta con las cuentas parciales al revés**: `deshacerCuenta`
ya contempla el grupo que se suma a otra mesa.

#### D2 · Paquetes: anotaciones por cada receta incluida

Al vender un paquete hay que preguntar las anotaciones de **cada** receta que lo
compone (sin azúcar, más hielo, sin sal). Hoy la nota es de la línea, y un
paquete es una línea.

#### D3 · Nóminas: la unidad no se teclea si ya está en el alta

Si el empleado se paga **por hora o por turno**, esas unidades salen de su alta y
**no deben ser editables** en la nómina. Sólo el pago **por día** se registra a
mano.

#### D4 · iOS no entra por el nombre — es resolución, no red

**Por IP directa sí entra** (confirmado en campo, 28-ago). Eso descarta la red,
el firewall del puerto 3000 y el servidor: el hub está sirviendo y el teléfono lo
alcanza. Lo que falla es **resolver `invventa-caja.local`**.

Lo que dice el código:

- El nombre anunciado es **`invventa-caja`** (`hub/anuncio.rs:37`), servicio
  `_invventa._tcp.local.`, y la URL se arma como
  `http://invventa-caja.local:{puerto}` (`:52`).
- La IP que se anuncia sale de `servidor.rs:107` (`ip_lan`), que abre un socket
  UDP hacia el exterior para que el sistema elija la interfaz de salida. Es el
  método bueno: evita anunciar la IP del adaptador de Docker o de la VPN.
- **La pantalla del hub sólo enseña la URL por nombre si el anuncio SALIÓ**
  (`mod.rs:210-213`). Es un dato de diagnóstico gratis: si esa URL aparece en
  pantalla, mDNS se registró; si no aparece, el anuncio falló y el hub degradó a
  IP en silencio (`anuncio.rs:75-80`, que es deliberado).

**Y una contradicción que hay que anotar:** el comentario del propio módulo
(`anuncio.rs:23-27`) afirma que `.local` *«funciona en iOS y en Windows/macOS»* y
que el irregular es Chrome en Android. El campo dice lo contrario. Una de las dos
cosas está mal, y esa afirmación **no la había comprobado nadie**.

**La escalera de diagnóstico, de lo más barato a lo más caro:**

1. **El nombre exacto.** Es `invventa-caja.local:3000`, **con guion**. En el
   reporte se escribió `invventa.local:3000`. Si se tecleó así, no hay nada roto.
2. **¿La pantalla del hub enseña esa URL?** Si no la enseña, el anuncio no salió
   y el problema está en la caja, no en el iPhone.
3. **¿El nombre funciona desde la PC del local o desde Android?** Si funciona ahí
   y sólo falla en iOS, es específico de Apple. Si no funciona en ninguno, es el
   anuncio.
4. **Reiniciar la app con el wifi ya conectado.** `mdns_sd::ServiceDaemon::new()`
   enumera interfaces al arrancar; si la caja levantó el hub antes de que el wifi
   estuviera arriba, puede estar anunciando por una interfaz que los teléfonos no
   ven.
5. Si sobrevive a todo lo anterior, es el comportamiento de `mdns-sd` frente a
   las consultas de Apple, y entonces se decide si compensa. **El QR sigue
   llevando la IP**: el nombre es un respaldo, no el camino principal
   (`anuncio.rs:28-31`).

---

### Lo que esto significa para la sombra

Nada de A ni de B bloquea la fase de sombra por sí solo, salvo dos:

- **A3** (WhatsApp/correo que limpian el carrito como si hubieran enviado) es de
  los que hacen perder una orden de compra de verdad.
- **B2** (unidades) sí bloquea **poblar**, que es el paso anterior a la sombra:
  cargar doscientos insumos con la lista mala es partir el inventario desde el
  día uno.

**C1** (unidad de compra) muerde en cuanto entre la primera recepción real, y
**C3** (exportación) hace falta para cargar el menú. Los dos van antes de la
sombra, no después.

---

<!-- Antes: claude/HALLAZGO_28-AGO_EL_TELEFONO_ES_EL_DUENO.md, en el proyecto de claude.ai -->

## El teléfono que entró una vez como dueño, es el dueño para siempre (28-ago)

Salió de un hallazgo de campo aparentemente lateral: **con la caja apagada, un
teléfono abrió la URL del hub y siguió entrando a la parte administrativa.**

La primera lectura es «la app funciona sin la caja». Esa parte **no es el
fallo**: está diseñada así y está bien. La caja apagada sólo **quitó el único
indicador que podía delatar lo otro**.

---

### Lo que NO es el problema

Que un teléfono opere con la caja apagada es la característica, no el fallo, y
está argumentada línea por línea en el código:

- El módulo del hub **nunca lanza** (`lib/Hub.js:13-17`): *«un fallo de impresión
  NO puede tumbar un cobro»*. El `fetch` aborta a los 4 s (`:289`).
- La app hidrata desde Dexie **antes** de tocar la red
  (`useAppStore.js:115-154`), y si no hay red ni se intenta hablar con Supabase
  (`useAuthStore.js:336-358`).
- **El hub no está en el camino del dinero.** El cobro va
  `PosScreen.jsx:1541` → `enqueueAction` → `useSyncStore.js:437-696`, que llama a
  `supabase` **directamente**; ni una línea toca el hub. Lo que el hub aporta es
  **el papel** (`Hub.js:360-381`, `:658-672`) y **la segunda copia**
  (`:688-746`). Con la caja apagada se pierde el papel, no la venta.

Todo eso es correcto y no hay que tocarlo.

---

### Lo que SÍ es el problema

#### Las cuatro guardas preguntan por el aparato, no por quien puso el PIN

`App.jsx:89-110`, `EmpleadoRoute`:

```jsx
const { user } = useAuthStore();                 // :91  el usuario del APARATO
const rolAdmin = tieneFlag(getCapacidades(user?.rol, rolesPermisos), 'gestion');
if (rolAdmin) return <Outlet />;                 // :100 SALE AQUI

if (!empleadoActivo) return <Navigate to="/checador" />;   // :102 nunca llega
if (!puedeAcceder(location.pathname)) { … }                // :105 nunca llega
```

**La línea 100 devuelve antes de mirar el PIN y antes de filtrar rutas.** La
comprobación buena —la que sí mira al empleado— existe y está escrita
(`useSessionStore.js:40-44`, `capDe(empleadoActivo)`), y queda cortocircuitada.

Lo mismo en los otros tres sitios:

- `TurnoRoute` (`App.jsx:120`): con `exento_turno` del **aparato**, entra a
  `/pos`, `/mesas` y `/kds` **sin turno de caja abierto**.
- `RootRedirect` (`App.jsx:131-133`): con `gestion`, aterriza en `/dashboard`.
- `SidebarLayout.jsx:84` → `:133-135`: de ahí sale **el menú entero**
  (`:161-164`), el permiso de cerrar caja (`:178`) y el popup de cobros (`:138`).

#### Y ninguna de las dos sesiones caduca

- **Supabase**: `createClient` sin opciones (`api/supabase.js:13-16`) →
  `persistSession: true` y `autoRefreshToken: true` por defecto, en
  `localStorage`. El refresh token dura semanas y rota solo. (El cliente
  secundario sí desactiva la persistencia a propósito, `:19-30` — o sea que el
  patrón se conoce.)
- **Caché de contexto propio** (`'invventa-auth-ctx'`, `useAuthStore.js:7`):
  **sin marca de tiempo**. `leerCacheCtx` (`:15-21`) devuelve lo que haya.
- **Sesión de PIN** (`'session-empleado'`, `useSessionStore.js:67-72`): `persist`
  de Zustand **sin `version` y sin TTL**. `horaEntrada` se guarda (`:31`) y
  **nadie la lee nunca** para expirar nada — sólo se pinta en el perfil.
- Y sin red la app **renuncia explícitamente a revalidar**:
  `verificarSesionViva` devuelve `true` sin juzgar (`useAuthStore.js:165`), y un
  `SIGNED_OUT` sólo expulsa si `navigator.onLine` (`:135-144`).

#### Lo que eso hace, junto

**Un teléfono en el que el dueño inició sesión con su correo una vez queda
convertido en un administrador permanente**: sin PIN, sin turno, con el menú
completo, y para siempre. No es cosmético — **las escrituras van firmadas con
ese mismo JWT**, así que RLS también le da la razón.

Y lo que se puede **leer** sin red alguna, desde Dexie (`localDB.js:316-347`,
22 almacenes): ventas, **nóminas y sueldos** (`staff`), clientes con sus puntos,
proveedores, compras, gastos, movimientos de inventario, facturas, auditoría,
asistencias y **los costos de cada platillo** (`productos` + `recetas`, de donde
sale el margen). Prácticamente el negocio entero.

El camino normal **sí funciona**: si el teléfono entró por PIN como Mesero,
`user` es la fila de `staff` (`useAuthStore.js:396-401`), `gestion` es `false` y
las guardas filtran bien. **La puerta la abre la sesión que quedó guardada en el
aparato**, no la caja apagada.

---

### Por qué no se había visto

Estaba en el traspaso, en §9 «deuda conocida, **no urgente**», redactado como
*«`SidebarLayout`/`EmpleadoRoute` leyendo capacidades de `user`»*. Suena a que el
menú se pinta de más. Es otra cosa: es que **el PIN no se pide** y **el turno no
se exige**.

Hay además un comentario en `SidebarLayout.jsx` que afirma usar *«el MISMO
criterio que `puedeAcceder()`»*. No lo usa. Un comentario tampoco da error.

---

### Detalle abierto: ¿de dónde salió el HTML con la caja apagada?

El service worker está bien configurado (`vite.config.js:60-96`: precache del
shell, `navigateFallback: 'index.html'`, Supabase excluido a propósito), y
`dist/sw.js` lleva sus 41 entradas. **Pero el hub sirve HTTP plano**
(`servidor.rs:650-651`, sin TLS en todo `src-tauri`), y un origen
`http://IP:3000` **no es contexto seguro**, así que el navegador no debería
registrar el SW. El propio proyecto ya lo tiene escrito en
`docs/DISENO_AVISOS_EN_TELEFONO.md:39-46`.

Si el SW no está registrado, el HTML vino de la pestaña ya abierta o de la caché
HTTP. **No cambia nada de lo anterior** —la sesión vive en `localStorage` y los
datos en IndexedDB, los dos por origen y los dos independientes del SW—, pero
conviene saberlo. Se comprueba en un minuto desde el teléfono:
`navigator.serviceWorker.getRegistrations()` en la consola.

---

### El arreglo, en concepto

1. **Que `EmpleadoRoute` derive `gestion` de `empleadoActivo`** (vía `capDe`,
   que ya existe) y sólo caiga a `user` cuando no haya empleado. Lo mismo en
   `TurnoRoute`, `RootRedirect` y `SidebarLayout`.
2. **Caducidad para la sesión de PIN.** `horaEntrada` ya está guardado y sin
   usar: es el dato que hace falta.
3. Decidir si un dispositivo móvil debe poder tener sesión de correo del dueño,
   o si en el móvil sólo se entra por PIN.

**El 3 es una decisión de producto y va antes que el código**: es la que dice si
el arreglo es «filtrar bien» o «que el móvil no pueda ser el dueño nunca».

---

### Qué significa para la verificación en curso

- La prueba «se abre desde un teléfono» (§4) se pasó **con un aparato que tenía
  sesión de dueño**. Hay que repetir el recorrido operativo con un teléfono
  emparejado **como mesero**, que es el caso real del local.
- Esto toca al §8 (KDS por rol): sus resultados dependen de con qué sesión esté
  el aparato.
- **Chris no probó la parte operativa** con ese teléfono. Con esas guardas,
  `TurnoRoute` le habría dejado entrar al POS **sin turno abierto**.

---

<!-- Antes: claude/HALLAZGO_28-AGO_LA_DIRECCION_POR_NOMBRE.md, en el proyecto de claude.ai -->

## §4 falla: el nombre no cruza la red de AZUL, y la pantalla lo da por hecho

Primer bloque del checklist que **falla de verdad** (28-ago). El fallo de red no
es culpa de InvVenta; el de la pantalla sí.

### Lo medido, en orden

| Prueba | Resultado |
|---|---|
| `http://<IP>:3000` desde iOS | **entra** |
| `http://invventa-caja.local:3000` desde iOS | no entra |
| Lo mismo desde un Android | no entra |
| Lo mismo desde un **segundo** Android | no entra |
| Red usada | **la de AZUL, sin hotspot** |
| App cerrada y reabierta con el wifi ya estable | sigue sin entrar |
| La pantalla del hub | **sigue enseñando la URL por nombre** |
| **`invventa-caja.local` en el navegador de la propia caja** | **carga la app** |

### Qué descarta cada prueba

- **El reinicio con la red ya levantada** descarta el orden de arranque: no es que
  el anuncio se hiciera antes de que hubiera wifi.
- **Que la caja resuelva su propio nombre** descarta que el anuncio esté mal
  hecho. `mdns-sd` **sí contesta consultas de nombre de host**, no sólo de
  servicio. (Ésa era mi primera hipótesis y era falsa.)
- **Que los dos Android fallen no prueba nada**: el propio módulo avisa de que
  *«Chrome en Android resuelve `.local` de forma irregular»* (`anuncio.rs:23-27`).
  El dato que cuenta es **iOS**, con Bonjour nativo.

Queda una sola explicación compatible con todo: **el anuncio funciona y las
respuestas no cruzan la red.** Funciona en la propia máquina (la consulta no sale
de ella) y funcionaba en **hotspot** (dos aparatos en una red diminuta). Falla en
el wifi del local, para las tres plataformas.

Es la firma de un punto de acceso que **no reparte multicast entre clientes
inalámbricos** —aislamiento de clientes, o filtrado de multicast—, algo corriente
en el equipo de red de un local. El propio módulo ya avisa de la variante
hermana: un extensor que crea su propia subred rompe mDNS (`anuncio.rs:31-33`).

**Dato que falta para cerrarlo del todo:** si la caja está por **cable** y los
teléfonos por wifi, muchos equipos tampoco puentean multicast entre segmentos.
En ese caso pasarla al wifi de AZUL podría arreglarlo — y es lo que pide el §11
del checklist de todos modos.

### El fallo que sí es nuestro: la pantalla lo da por hecho

`mod.rs:210-214` publica la URL por nombre **sólo si el anuncio salió**, con este
comentario encima:

> *«`Anuncio::url()` sabe construirla siempre, y ésa era justamente la trampa:
> una dirección bien formada que la red no resuelve manda al usuario a teclear
> algo que no funciona y a concluir que el hub está roto.»*

El candado se puso para evitar exactamente lo que ha pasado, y no llega:

1. **Comprueba que el registro se aceptó en local**, no que alguien en la red lo
   resuelva.
2. **Es un `OnceLock`** (`servidor.rs:69`): se fija al arrancar y no se revisa
   jamás.

Y la prueba unitaria que lo acompaña —`la_url_por_nombre_lleva_el_puerto_real`—
comprueba que **la cadena esté bien formada**. Nunca que resuelva. Otra
afirmación que no puede fallar, como la prueba de CSP vacua y la nota de versión
que nadie contrastaba.

#### Y el arreglo obvio sería otro falso positivo

Lo natural sería «que el hub resuelva su propio nombre antes de enseñarlo».
**Eso daría verde y seguiría mintiendo**: en la caja sí resuelve. La pregunta
honesta es *«¿lo resolvió alguien más?»*, y eso el hub no puede saberlo solo.

Por tanto el arreglo no es una comprobación mejor, es **dejar de afirmarlo**:

- o la pantalla no ofrece el nombre,
- o lo ofrece diciendo que **depende de la red del local**, con la IP del QR como
  camino bueno.

### Lo que no se puede perder de vista

**El problema que el nombre venía a resolver sigue vivo.** El QR graba la IP; un
corte de luz con DHCP la cambia y **todos los teléfonos del local dejan de
encontrar el hub a la vez**, en hora de comida (`anuncio.rs:5-12`). Hoy se mitiga
fijando la IP en el router, y depende de que alguien se acuerde en cada
instalación.

Si mDNS no va a funcionar en redes de local, ese riesgo necesita **otra**
respuesta —reserva DHCP como paso de instalación obligatorio, o que la caja
detecte que su IP cambió y avise—, no quedarse sin ninguna.

### Estado

- **§4 · Dirección por nombre: FALLA.** Los tres puntos de teléfono/PC por
  nombre, no. Por IP, sí.
- **No bloquea la sombra**: el QR lleva la IP y el nombre siempre fue el
  respaldo, no el camino principal (`anuncio.rs:28-31`).

### Nota de método

Esta sección estaba escrita como «se abre desde un teléfono». La dio por buena
quien la escribió, mirando la pantalla del hub. La pantalla decía la dirección;
nadie tecleó la dirección desde un teléfono. **Diez minutos de campo encontraron
lo que dos meses de pantalla no.**

---

<!-- Antes: claude/HALLAZGO_31-AGO_EL_FOLIO_HUERFANO.md, en el proyecto de claude.ai -->

## La primera cuenta parcial de cada servicio imprime la mesa entera

**Causa encontrada el 31-ago con una prueba controlada.** La primera versión de
este documento culpaba al usuario —«imprimió la cuenta completa y luego partió la
mesa»—. Era falso. El folio huérfano es un **síntoma**; esto es la causa.

### El defecto

`PosScreen.jsx:1005`, `handlePedirCuenta({ comensales, seleccion })`:

```js
const comensalesCuenta = safeNumber(comensales ?? mesaActual?.comensales_reales, 0);
if (comensalesCuenta < 1) {
  setModalComensales({ valor: '' });   // :1022
  return;                              // ← y aquí se pierde `seleccion`
}
```

Cuando la mesa **todavía no tiene comensales capturados**, la función abre el
cuadro de «¿cuánta gente hay?» y **retorna, tirando la selección de unidades**.
El cuadro, al aceptar, vuelve a llamar:

```js
handlePedirCuenta({ comensales: n });   // :2457 (botón) y :2485 (Enter)
```

**Sin `seleccion`.** Y sin ella, `esParcial` es `false` (`:1049`), así que se
imprime **la cuenta entera de la mesa**.

### Cuántas veces ocurre: en CADA servicio de CADA mesa

Al cobrar, la mesa se libera con **`comensales_reales: 0`**
(`PosScreen.jsx:1702`, y lo mismo para las satélites en `:1730` y `:1744`). Eso
es correcto —la siguiente mesa es otra gente y otro número— pero significa que el
contador vuelve a cero **en cada servicio**.

Comprobado en la base tras cobrar la mesa A: las tres mesas quedan libres con
`comensales_reales = 0`.

Por tanto no es «la primera vez de cada mesa»: es **la primera cuenta separada de
cada mesa, cada vez que se sienta gente nueva**. En un servicio real de AZUL,
prácticamente **toda** petición de cuenta separada saldría con el total de la
mesa entera en el primer intento, y el mesero tendría que darse cuenta leyendo el
importe y repetir.

### Lo que hace, y por qué nadie lo ve

No hay excepción, no hay log, y **el papel que sale es perfectamente correcto**:
sólo que es el de toda la mesa en vez del de las dos pizzas. La única forma de
notarlo es leer el total. El patrón de la casa, otra vez.

Al segundo intento ya hay `comensales_reales` guardados y todo funciona — que es
exactamente por qué parecía funcionar.

### La prueba que lo fijó

Estado del «antes» tomado en la base; predicción escrita antes de tocar nada;
Chris separó **dos pizzas** ($376 de $904).

| | Esperado | Real |
|---|---|---|
| `total_impreso` | 376.00 | **904.00** |
| Estado de la mesa | `ocupada` | **`por_cobrar`** |
| Línea con `cuenta_folio` | sí | **ninguna** |
| Línea con id `<id>#<folio>` | sí | **ninguna** |
| Pizza: líneas | 2 + 1 | **una sola, cantidad 3** |

Folio acuñado: `AZULJ3-V-000026`, mesa A, $904. Cobrada después entera
($1,084.80 = 904 + 20 % de propina) y la mesa quedó libre.

### Y explica el huérfano de la mesa 12

`AZULJ3-V-000022` ($1,015 = la mesa entera) **no fue una decisión**: fue este
mismo fallo en el primer intento de partir la mesa 12. El segundo intento, ya con
los comensales guardados, sí produjo la parcial de verdad (`…023`, $378), y el
resto se cobró como `…024` ($637). De ahí que 378 + 637 = 1,015 exacto.

O sea que el huérfano **no es un caso de diseño no contemplado**: es la basura
que deja el bug. La pregunta de conciliación sigue viva —hace falta poder cuadrar
una mesa que se fue sin pagar o un aparato que murió— pero es un problema
distinto y menos urgente que éste.

### Por qué ninguna prueba lo vio

`PosScreen.integration.test.jsx` imprime una parcial y la cobra, con control
negativo sobre el folio. Pero llega al POS con la mesa **ya con comensales**, así
que ejercita el **segundo** caso y nunca el primero. Las 26 pruebas de
`CuentasParciales.js` son de lógica pura: `separarCuenta` recibe la selección ya
formada, y aquí la selección nunca llega a `separarCuenta`.

**La prueba que falta**: pedir una cuenta parcial en una mesa **sin comensales
capturados**, pasar por el cuadro, y comprobar que lo impreso es la selección y
no la mesa. Con control negativo: sin el arreglo, tiene que fallar.

### El arreglo

Que la selección sobreviva al cuadro de comensales: guardarla en el estado del
modal (`setModalComensales({ valor: '', seleccion })`) y devolverla en las dos
llamadas de vuelta (`:2457` y `:2485`). Es el mismo patrón que ya usa `comensales`
para viajar como parámetro, y por la misma razón que dice su comentario: el
`setState` de la mesa todavía no ha ocurrido.

**Introducido por mí en `f7687ab` (23-ago).**

### Estado del §9l

Sus puntos se pasaron en verde y siguen siendo ciertos —en el segundo intento
todo funciona—. Pero el bloque **necesita un punto nuevo**: *«La PRIMERA cuenta
parcial de una mesa recién sentada imprime sólo lo separado»*. Sin él, el
checklist deja pasar el caso que ocurre en cada mesa del local, todos los días.

**Y esto sí bloquea la sombra.** Cuentas separadas es la función que se construyó
para AZUL y hoy falla en el primer intento de cada mesa, sin avisar. No es papel
de más: es un papel con el total equivocado en la mano del cliente.

---

<!-- Antes: claude/HALLAZGO_01-SEP_LA_029_CONTRA_EL_TRASPASO.md, en el proyecto de claude.ai -->

## Hallazgo 01-sep — la 0.2.9 contra lo que dice el traspaso

> Medido sobre `354d9b3` (HEAD == `main` == `origin/main`, árbol limpio),
> contando en el código, no leyendo el documento.
> Hermano de `claude/CONTEXTO_TRASPASO.md` §6.

### Resumen

De las nueve afirmaciones comprobables que el traspaso hace sobre la 0.2.9,
**seis son ciertas, tres no**. Las tres que fallan son de la misma familia y
son la familia que este proyecto persigue: **números de cobertura que se
dedujeron en vez de contarse**. Una de ellas está en el párrafo del propio
documento que advierte contra deducir en vez de contar.

### 1 · La 0.2.9 ya está publicada; el traspaso dice que no

El traspaso, §2: «La 0.2.9 estaba a punto de publicarse al cerrar la jornada.
En GitHub la última etiqueta es `v0.2.8`.»

Medido contra el remoto:

- `refs/tags/v0.2.9` → `3dff23d`, existe.
- Release público `v0.2.9`, publicado **2026-09-01T04:36:51Z** (31-ago 22:36
  hora de México), ni borrador ni prerelease.
- Tres assets: `InvVenta_0.2.9_x64-setup.exe` (6 113 621 bytes, **el mismo
  tamaño exacto que el binario local**), su `.sig` (420 bytes) y `latest.json`
  (1 128 bytes).
- El `latest.json` lleva la versión `0.2.9`, la firma y la nota **en un solo
  renglón**: la trampa de PowerShell del §2 no mordió.
- La nota se sostiene contra la lista de commits: los seis cambios que anuncia
  están los seis en el diff `087408a..HEAD`.

Se publicó después de la última edición del documento. **El documento se quedó
en el «antes».**

### 2 · Los cinco cambios visibles: los cinco, ciertos

| Lo que afirma el §6 | Medido |
|---|---|
| 1 · La primera cuenta separada imprime sólo lo separado (`c8202fc`) | **Cierto.** Tres sitios tocados —`setModalComensales({ valor, seleccion })`, el botón, y el `onChange` que reconstruía el estado—, y la prueba nueva monta la mesa con `comensales_reales: 0`, que es el camino real |
| 2 · Partes iguales suman exacto, en centavos enteros (`3f381e2`) | **Cierto.** `parteDeCuenta` reparte `Math.floor(centavos/n)` y da el sobrante a las primeras partes. Siete pruebas; el barrido es de **286 totales × 8 divisores** — el número que dice el commit es el número que hace el bucle (`1..2000` de 7 en 7) |
| 3 · Cancelar orden con modal propio (`48fee46`) | **Cierto, y más fuerte de lo que dice.** No queda **ni un** `window.confirm` vivo en todo `src`: los siete restos que aparecen al buscar son comentarios que explican que está vetado |
| 4 · La etiqueta del logo enseña el archivo (`9a260c9`) | **Cierto.** Etiqueta propia, `input` en `sr-only` dentro del `label`: el clic y el lector de pantalla siguen funcionando |
| 5 · La dirección del hub se presenta «según la red» (`9a260c9`) | **Cierto.** La etiqueta lo dice y el párrafo pide probarla desde un teléfono antes de confiar, con la IP del QR como camino bueno |

### 3 · Escape: el traspaso corrigió el commit, y se quedó corto

El commit `7a1e586` afirmó «los cuarenta cuadros lo heredan». El traspaso lo
corrigió a **«11 lo heredan y 54 no»**, y lo puso en el §0 como ejemplo de
leer un inventario en vez de contar.

**La corrección tiene el mismo defecto que corregía.** Contado en `354d9b3`:

```
<OpsModal      6
<ConfirmModal  5
<Modal         4   <-- los que faltaban
               --
              15   cuadros que cuelgan de los tres componentes base
             + 1   el cuadro de cuenta parcial del POS, con el hook a mano
             ===
              16   cierran con Escape hoy
```

Los cuatro que faltaban son el `Modal` de `Adm.jsx`: `GastosScreen.jsx:700`,
`:793`, `:832` y `ProveedoresScreen.jsx:304`. **Los quince pasan el prop que
activa el hook** (`onClose`, o `onCancelar` en `ConfirmModal`), así que los
quince cierran de verdad; no es cobertura sobre el papel.

Por qué se escaparon: se buscan con `<Modal` **al final de la línea** —el JSX
abre la etiqueta y pone los props debajo—, así que cualquier patrón que exija
un espacio o un `>` detrás los pierde. Es el mismo tropiezo dos veces: la
primera se contó de más (40), la segunda de menos (11).

#### Y los «~54 overlays crudos» tampoco son 54

54 es el total de `fixed inset-0` en `src` sin pruebas. De esos:

- **3** son los propios componentes base (`Adm.jsx` ×2, `Ops.jsx` ×1) — o sea,
  **ya arreglados**, no pendientes.
- **1** es la cuenta parcial del POS, que lleva el hook a mano.
- **4** tienen su propio `if (e.key === 'Escape')` escrito a mano:
  `CommandPalette.jsx:212`, `PanelAcoplable.jsx:68`, `RecetasScreen.jsx:494`,
  `RelojChecadorScreen.jsx:972`.

**Quedan 46 overlays sin Escape de ninguna clase**, no 54. Los más cargados:
`MesasScreen.jsx` (6), `PermisosScreen.jsx` (3), `ModalCobro.jsx` (3),
`ClientesScreen.jsx` (3), `PerfilScreen.jsx` (3), `RelojChecadorScreen.jsx` (3
de sus 4).

Cuadra: 16 cubiertos + 46 crudos + 4 a mano + 3 definiciones + 1 parcial ya
contado = las 54 apariciones. **La cifra del 0.3.0 es 46.**

### 4 · Texto de pantalla sin acentos, nuevo en esta versión

La regla de sólo-ASCII es de los **mensajes de commit**. Se aplicó por
accidente a cuatro cadenas que ve el usuario, todas introducidas por la 0.2.9:

- `ConfiguracionScreen.jsx:733` — «Ningun archivo elegido»
- `ComprasScreen.jsx:731` — «quedara marcada»
- `ComprasScreen.jsx:733` — «avisale»
- `ComprasScreen.jsx:736` — **«Si, cancelarla»**

El último es el que importa: sin tilde, «Si» es condicional. En el botón que
confirma una cancelación destructiva se lee «Si, cancelarla», no «Sí».

### 5 · Lo que NO se pudo medir desde la sesión, y por qué importa

Las cifras del §2 del traspaso —**989 pruebas en 48 ficheros**, **lint 31**,
Prettier limpio— no se comprobaron corriéndolas.

- **48 ficheros de prueba: cierto**, contados.
- **989: aritméticamente consistente.** `7a1e586` declara la suite en 982 y
  `3f381e2` añade siete pruebas; 982 + 7 = 989. Consistente no es medido.
- **La suite no termina** en los 180 s que dura una llamada a través del
  montaje de Cowork, y un proceso lanzado en segundo plano **no sobrevive** a
  la llamada que lo lanzó: se comprobó, el log quedó en 0 bytes y el proceso
  muerto.
- **Y aquí pasó lo de siempre.** `npm run lint` devolvió salida vacía y se leyó
  como «lint limpio». Al repetirlo mirando el código de salida: **`EXIT=124`,
  que es `timeout`**. El comando no llegó a terminar; la ausencia de salida no
  era un verde, era que no corrió. Es el §10 del traspaso otra vez: *cuando una
  herramienta no dice nada, mirar si llegó a ejecutarse.*

**Estas tres cifras hay que sacarlas de la terminal de Chris**, no de aquí.

### 6 · Qué corregir en `CONTEXTO_TRASPASO.md`

1. §2 — la 0.2.9 **está publicada**; la última etiqueta en GitHub es `v0.2.9`.
2. §6 y §0 — el alcance de Escape es **16 cuadros cubiertos**, no 12.
3. §6 y §7.6 — quedan **46 overlays crudos**, no ~54.
4. §11 — añadir que el clon local **no tiene ni una etiqueta** (`git tag`
   devuelve vacío; las nueve están sólo en el remoto). Por eso
   `git rev-list v0.2.8..HEAD` revienta aquí y el checklist puede dar rojos
   falsos. Se arregla con `git fetch --tags`.
5. Añadir a la lista de arreglos acotados: las cuatro cadenas sin acento.

---

<!-- Antes: claude/HALLAZGO_01-SEP_EL_PROVEEDOR_POR_NOMBRE.md, en el proyecto de claude.ai -->

## Hallazgo 01-sep — la orden de compra guarda el proveedor por nombre

> Encontrado al ir a construir el punto 1 de `claude/ALCANCE_0.3.0.md`.
> Medido en `bc517ba` y contra la base de AZUL, no deducido.
> Pariente directo de `HALLAZGO_28-AGO_LA_DIRECCION_POR_NOMBRE.md` y de
> `HALLAZGO_28-AGO_EL_TELEFONO_ES_EL_DUENO.md`: **una identidad viajando como
> texto para leer.**

### Lo que hay

`ordenes_compra.proveedor` es `text`. No hay `proveedor_id` ni clave foránea a
`proveedores`.

Y el nombre no es que se teclee: **se elige del catálogo y se tira el id**.

```
ComprasScreen.jsx:162   proveedor: proveedorSeleccionado.nombre,
```

Y después se busca de vuelta, por ese mismo nombre, para poder mandarle algo:

```
ComprasScreen.jsx:258   const prov = (proveedores || []).find((p) => p.nombre === orden.proveedor);
ComprasScreen.jsx:266   const prov = (proveedores || []).find((p) => p.nombre === orden.proveedor);
```

Esas dos son justamente WhatsApp y correo, el punto 2 de la 0.3.0.

### Por qué importa, y no es teórico

**1 · Renombrar un proveedor rompe su historia, en silencio.** Corregir «saad»
por «Saad Distribuciones» en el catálogo deja las órdenes viejas apuntando a un
nombre que ya no existe. No dan error: el `find` devuelve `undefined`, y el
botón de WhatsApp deja de tener a quién mandarle. Ni excepción ni log, que es
el patrón de esta casa.

**2 · Ya hay una fila que no casa.** Medido en AZUL: 46 órdenes de compra, con
cuatro nombres distintos —`Emma`, `Quesos`, `saad` y `Sin asignar`—, y el
catálogo de proveedores tiene tres. **`Sin asignar` no corresponde a ningún
proveedor**: una orden que no se puede reconciliar con nadie. Una de 46 hoy,
con tres proveedores; el día que sean treinta y alguien los renombre, no será
una.

**3 · Bloquea el punto 1 de la 0.3.0.** Chris decidió el 01-sep que el empaque
—«1 arpilla = 30 kg»— cuelga de la relación **proveedor–producto**. Para
buscar el empaque de una línea hace falta saber de qué proveedor es esa orden.
Colgar esa búsqueda de un nombre sería construir el costeo del inventario
encima del mismo defecto que este proyecto lleva dos semanas persiguiendo: la
naranja costaría distinto según cómo estuviera escrito el proveedor.

### Lo que hay que hacer antes del empaque

1. `alter table public.ordenes_compra add column if not exists proveedor_id bigint references public.proveedores(id)`.
2. Rellenar hacia atrás por nombre **una vez**, a mano y contando: son 46 filas
   y tres nombres. La de `Sin asignar` se queda en NULL a propósito — inventarle
   un proveedor sería peor que dejarla marcada como lo que es.
3. `proveedor` (texto) **se queda**, y no es pereza: es el nombre tal como se
   llamaba el proveedor el día de la orden. Renombrar el catálogo no debe
   reescribir la historia. Uno es la identidad, el otro es lo que decía el
   papel.
4. La pantalla escribe los dos y lee por id.

Sólo entonces el empaque tiene de dónde colgar.

### La regla que sale de aquí

Van tres en dos semanas: el hub anunciándose por nombre, el teléfono como
identidad del dueño, y ahora el proveedor. **Un nombre es para enseñar. Para
buscar, un id.** Cuando las dos cosas hagan falta, se guardan las dos y se dice
cuál es cuál.

---

<!-- Antes: claude/CAMPO_06-SEP_EL_CAJON_COMPROBADO.md, en el proyecto de claude.ai -->

## El cajón y el arqueo, comprobados en campo

> 06-sep-2026, entre las 22:40 y las 23:27. Chris, en AZUL.
> Registro de lo que se **hizo**, no de lo que se dedujo.
> Hermano de `docs/DISENO_ARQUEO_Y_CAJON.md` (el diseño del 31-ago) y de
> `claude/ALCANCE_0.3.0.md` §5.

### Por qué este documento existe

El módulo del cajón se construyó entero contra una tesis: **el control es el
registro, no el candado**. La consecuencia práctica es que la llave física del
cajón deja de ser necesaria — pero sólo si el registro de verdad ocurre, con
nombre, en los tres caminos por los que un cajón se abre.

Hasta el 06-sep eso era una afirmación sostenida por pruebas de máquina. Las
pruebas dicen que la función llama a la función. **No dicen que en un
restaurante, con un cajón real, salga un renglón en Auditoría.** Esto lo dice.

### Los tres caminos, y lo que salió

#### 1 · El cierre firmado — 22:40:58

> `ARQUEO_DECLARADO` · **Chris** · CAJA · INFO
> «Turno bd8230eb…: esperado $3302.50, contado $3302.50 (**13 piezas**),
> diferencia $0.00. **Firma: Beto.**»

Las tres piezas del diseño en un renglón:

- **Quién cerró**: Chris.
- **Qué se contó, y con cuántas piezas.** El número de piezas no es adorno: es
  lo que distingue «faltan $500» de «falta UN billete de $500» y de «faltan
  $500 en monedas de diez». Uno huele a robo y el otro a cambio mal dado
  durante seis horas.
- **Quién firmó**: Beto, que **no** es quien cerró. La firma sobre una cantidad
  ya contada, no sobre una caja abierta.

#### 2 · La apertura manual — 23:24:01

> `CAJON_ABIERTO` · **Beto** · CAJA · INFO
> «Apertura manual desde el botón. El cajón se abrió.»

Y aquí la prueba más limpia de todas, aunque a Chris le pareciera una rareza:
**la sesión era de Chris, administrador, y el renglón dice Beto.**

El botón no lee la sesión, lee el PIN:

```js
const quien = buscarAutorizador({ staff, roles_permisos, pin, flag: 'abre_cajon' });
...
usuario: quien.nombre
```

No hay atajo para admin, y no debe haberlo. La sesión dice **quién inició sesión
en este aparato**; el PIN dice **quién está delante del cajón en este segundo**.
Para autorizar una pantalla vale la primera. Para responder «¿quién abrió el
cajón a las 23:24?» sólo vale la segunda — y si el botón heredara la sesión,
todas las aperturas del día dirían «Chris», incluidas las del cajero al que le
prestaron la pantalla. Un registro que siempre dice lo mismo no es un registro.

Un PIN sin la capacidad no abre **y no registra**: anotar un intento fallido
como apertura ensuciaría justamente el dato que este módulo existe para poder
creerse.

#### 3 · La venta en efectivo — 23:27:17

> `CAJON_ABIERTO` · Chris · CAJA · «Venta en efectivo (folio **AZULKL-V-000013**). El cajón se abrió.»
> `COBRO_TICKET` · Chris · POS · «Folio AZULKL-V-000013 cobrado. Total: $387.55»

**Ésta era la que más importaba de las tres**, porque es la que ocurre cien
veces al día sin que nadie la pida. Antes de la 0.3.0 el POS llamaba
`void abrirCajon()` y no dejaba absolutamente nada: el cajón se abría en cada
cobro en efectivo y ninguna de esas aperturas existía en ningún sitio.

Aquí sale, **y sale enlazada**: mismo segundo, mismo folio, y el cobro al lado.
Se puede cruzar una apertura con la venta que la justifica, que es la única
forma de que una apertura *sin* venta al lado signifique algo.

En este camino el nombre sí viene de la sesión (`empleadoActivo` y, si no,
`user`), y es correcto: en un cobro no se pide PIN — pedirlo en cada venta en
efectivo sería insoportable —, y quien cobra es quien tiene la caja abierta.

### Lo que esto habilita

Con los tres caminos dejando nombre, **quitar la llave física del cajón deja de
ser un riesgo técnico y pasa a ser una decisión de contrato.** Va al Anexo B, y
la recomendación no cambia: la llave vive **con el dueño, no con el gerente** —
quien firma el arqueo no debería poder abrir el cajón sin dejar rastro.

### Lo que sigue sin comprobarse

**Un cierre de turno con el hub apagado.** El diseño dice que el corte tiene que
completarse igual: el resultado del pulso al cajón se ignora a propósito, porque
un cajón que no responde no puede bloquear un corte de caja. Está escrito así en
`CierreTurnoModal`, y el control negativo de la impresora ya salió verde, pero
**este caso concreto no se ha hecho**.

Es el complemento del camino 2: cuando el pulso falla, el registro se escribe
igual, con nivel `warning` y diciendo que hará falta la llave. Esa rama —la que
convierte un fallo en un dato— es la única del módulo que todavía nadie ha
visto ocurrir.

---

<!-- Antes: claude/HALLAZGO_07-SEP_EL_TERCER_DECIMAL.md, en el proyecto de claude.ai -->

## El tercer decimal, y por qué llevaba meses ahí sin verse

> 07-sep-2026. Encontrado por Chris en la primera prueba real de la 0.3.0.
> Arreglado en `a0e39e6`. Todo lo que dice este documento está medido, no
> deducido.

### Lo que vio Chris

Importes en pantalla con **tres** decimales.

### Lo que era

`Intl.NumberFormat` tiene un valor por omisión que no es el que uno supone.
Cuando se pide el mínimo de decimales y no se dice nada del máximo, el máximo
**no se queda donde el mínimo**: se va a tres.

```js
(160.008).toLocaleString('es-MX', { minimumFractionDigits: 2 })
// → "160.008"

(160.008).toLocaleString('es-MX', { minimumFractionDigits: 2,
                                    maximumFractionDigits: 2 })
// → "160.01"
```

En el repo había **64 sitios** que formatean dinero así. Siete tenían el máximo
puesto, alguien lo pensó en su momento y no lo dejó escrito en ninguna parte.
Los otros 57 no.

### Por qué es un caso de manual del proyecto

Es exactamente el patrón que define esta base de código: **los errores no dan
error**. Las dos partes están bien escritas —el número es correcto, la llamada
a `Intl` es válida— y el hueco está en medio, en un valor por omisión que nadie
escribió. No hay excepción, no hay log, y ninguna prueba que compare números lo
ve, porque el número no está mal. Lo único que estaba mal era cómo se enseñaba.

### Por qué no se había visto nunca

Porque casi todo el dinero del sistema venía de precios tecleados con dos
decimales, y dos más dos siguen siendo dos. Ningún importe llegaba a tener un
tercer decimal que enseñar.

**Lo destapó el empaque de compra.** El precio unitario derivado de una arpilla
de 30 kg a $100 es 3.3333…, y a partir de ahí los subtotales y el IVA dejan de
ser redondos. La 0.3.0 no introdujo el fallo: le quitó la tapa.

Eso deja una lección que vale más que el arreglo: **«no se ha visto nunca» y
«no pasa» no son la misma frase.** Este fallo llevaba desde que se escribieron
las pantallas —POS, cobro, recetas, nóminas, clientes, gastos— esperando a que
algún importe tuviera tres decimales que enseñar.

### El arreglo, y por qué la prueba es una regla y no un censo

Los 57 sitios llevan ya su `maximumFractionDigits`. En `MesasScreen` el mínimo
es cero a propósito —para que la tarjeta de la mesa no enseñe decimales de
más—, así que ahí sólo se le puso techo.

`src/test/dinero-con-dos-decimales.test.js` lo defiende. A diferencia del censo
de `escape-en-los-cuadros`, aquí **no hay varios mecanismos legítimos entre los
que elegir**: si se fija el mínimo, hay que fijar el máximo. Así que la prueba
no cuenta sitios ni lleva una lista que haya que mantener — exige la pareja. Un
sitio nuevo que se olvide falla solo.

La segunda prueba del fichero fija el *porqué*: comprueba que `Intl` de verdad
devuelve `"160.008"`. Si algún día cambiara ese valor por omisión, esa prueba
caería y avisaría de que la regla ya no hace falta.

**Control negativo comprobado:** quitando el máximo de `lib/Descuentos.js`, la
prueba falla con `expected [ 'lib/Descuentos.js:88' ] to deeply equal []`.

### Lo que vino en el mismo viaje

El renglón del carrito de compras multiplicaba otra vez `cantidad ×
precio_unitario`, que es la puerta del centavo que `add281e` había cerrado en
el subtotal y dejado abierta ahí: 30 kg a 3.3333… no da 100 exacto en coma
flotante, así que el renglón podía decir **$99.99 debajo de un total de
$100.00**. Ahora sale del mismo `total` que suma el resumen (`e8ea5e1`).

### Lo que esto sugiere revisar algún día

El fallo vivía en un valor por omisión repetido a mano en 64 sitios. Un solo
formateador de dinero —como `money` de `lib/Comanda.js`, que sí lo tenía bien—
habría hecho imposible el olvido. No se hizo ahora porque tocar 20 ficheros a
mitad de una prueba de campo es cambiar el suelo mientras alguien camina; la
prueba tapa el hueco mientras tanto.

---

<!-- Antes: claude/CENSO_26-SEP_QUE_PROCESO_TIENE_PRUEBA.md, en el proyecto de claude.ai -->

## Qué proceso importante tiene prueba, y cuál no

> 26-sep-2026. Medido sobre `9619bfa`: 65 ficheros de prueba, 1157 pruebas.
> Nace de una pregunta de Chris después del fallo de las suscripciones
> duplicadas: **el módulo que cobra dinero era el único sin una sola prueba.**
> Si eso pasó una vez, hay que saber dónde más puede pasar.

### El criterio

No se cuentan pruebas, se cuentan **procesos**. Un proceso importante es una
cadena que, si se rompe en silencio, cuesta dinero, stock, acceso o datos. La
pregunta por cada uno es: **¿hay una prueba que lo afirme, o sólo hay código
que parece correcto?**

### Lo que SÍ está defendido

| Proceso | Quién lo defiende |
|---|---|
| Cobrar una venta: folio, IVA, propina, cambio | `PosScreen.integration`, `Fiscal`, `Folio`, `IdVenta` |
| Cuentas parciales y dividir la cuenta | `CuentasParciales` |
| Descuento de stock por receta, y paquetes | `Inventario` (deltas, sustituciones, `verificarStock` antes de cobrar) |
| Turno: apertura, cierre, arqueo, corte Z | `Arqueo`, `AbrirTurnoModal`, `CierreTurnoModal`, `Comanda` |
| Cajón: los tres caminos dejan nombre | `Cajon`, `BotonAbrirCajon`, y campo el 06-sep |
| Empaque de compra y precio derivado | `Empaques` (27 pruebas) |
| Permisos, PIN y puerta de acceso | `Permisos`, `Autorizacion`, `Puerta`, `LoginPuerta` |
| Merma y ajuste de inventario | `MermasScreen` (desde el 15-sep) |
| Sincronización offline: carrera de la cola | `useSyncStore.race`, `Respaldo` |
| Impresión y ESC/POS | `Comanda`, `TicketImpresion`, `LogoTermico`, y 93 pruebas en Rust |
| Escape en los 54 cuadros | censo propio |
| El dinero con dos decimales | regla propia |

De 42 módulos en `src/lib/`, **38 tienen prueba**. El grueso del sistema está
cubierto y eso hay que decirlo: los huecos son pocos y concretos.

### Los huecos, por lo que cuesta cada uno

#### 1 · El costo promedio ponderado — el más caro

`RecepcionScreen.jsx:100-110` calcula el costo promedio ponderado **a mano y
dentro de la pantalla**:

```
valorInventarioAnterior = stockAnterior * costoAnterior
valorEntradaNueva       = cantidadRecibida * costoRecibido
nuevoCostoPromedio      = (anterior + nueva) / (stockAnterior + cantidadRecibida)
```

**No hay ninguna prueba de esas líneas.** Y ese número no se queda ahí: entra al
costo de cada platillo que lleve el insumo, de ahí al margen, y de ahí a los
reportes con los que el dueño decide precios. El promedio ponderado **no
olvida**: un error no se corrige solo con la siguiente compra, se diluye durante
meses. Y en AZUL no hay conteo físico que lo enderece.

Es además el punto al que desemboca todo el trabajo de empaques de la 0.3.0: se
construyó `Empaques.js` con 27 pruebas para que el precio derivado fuera exacto,
y ese precio termina en una fórmula sin ninguna.

**Casos que nadie comprueba hoy:** stock anterior en cero (división por cero si
la cantidad recibida también lo fuera), recepción parcial, costo recibido nulo
—hoy cae al costo anterior, que es una decisión que nadie afirmó—, y recibir dos
veces la misma orden.

#### 2 · Las siete Edge Functions — cero pruebas

`login-pin` · `crear-empleado-auth` · `actualizar-credencial-empleado` ·
`registrar-restaurante` · `create-checkout` · `customer-portal` ·
`stripe-webhook`

Son **el borde de seguridad y el borde del dinero**, y ninguna tiene prueba.
`login-pin` es la puerta por la que entran los meseros. `stripe-webhook` es lo
único que escribe la suscripción en la base. `create-checkout` acaba de recibir
la guarda contra el cobro doble **y esa guarda todavía no se ha ejecutado nunca**.

No es descuido de nadie: corren en Deno y el proyecto no tiene forma de
probarlas. Eso no las hace menos críticas, lo hace un hueco de herramienta.

#### 3 · Nóminas — dinero a las personas

`src/lib/Nominas.js`, 141 líneas y cinco funciones —`horasTrabajadas`,
`diasTrabajados`, `turnosTrabajados`, `propinasPorEmpleado`,
`unidadesDeSueldo`—, **sin prueba**. `NominasScreen` tampoco.

Es lo que decide cuánto se le paga a cada quien. Y hay un requisito nuevo del
cliente —nóminas por hora o turno— que va a tocar justo estas funciones.

#### 4 · `usePlan` — decide qué se puede usar

Sin prueba. De él salen la vigencia, el límite de empleados y los módulos
premium. Su parte pura (`derivarPlan`) está exportada, así que es barata de
probar. Un error aquí abre módulos que no se pagaron o bloquea a quien sí pagó.

#### 5 · El camino offline: `useAppStore` y `localDB`

Sin prueba. `enqueueAction` escribe en Dexie y **su `catch` sólo hace
`console.error`**: una tabla mal escrita o un store que falta se pierde sin que
nadie se entere. Es el mecanismo del que depende que la caja funcione sin
internet.

#### 6 · Menores

`lib/Actualizacion`, `lib/Campana`, `lib/Navegacion`, y los hooks
`usePermisos`, `useAtajos`, `useAcoplado`, `useAvisoKds`.

### El orden que propongo

1. **Costo promedio ponderado.** Sacarlo de la pantalla a `lib/Costos.js` y
   probarlo, incluidos los casos de borde. Es dinero que se propaga y se
   acumula.
2. **Nóminas.** Barato —funciones puras— y es dinero que sale cada quincena.
3. **`usePlan`.** Más barato todavía, y es la línea entre lo que se paga y lo
   que no.
4. **`enqueueAction`.** Que una tabla inexistente falle a gritos en vez de en
   silencio.
5. **Edge Functions.** Necesita decidir herramienta antes que código.

### La lección que deja este censo

Los huecos no estaban donde uno los buscaría. El POS, el inventario, el cajón y
la impresión —lo que se toca todo el día— están bien cubiertos, porque son lo
que se prueba a mano y donde duele rápido.

**Lo que quedó desnudo es lo que se ejecuta pocas veces y en silencio**: una
recepción de mercancía, una nómina quincenal, un cobro anual. Justo lo que nadie
mira mientras funciona, y lo que nadie descubre hasta que el daño ya se acumuló.

---

<!-- Antes: claude/HALLAZGO_26-SEP_LA_SUSCRIPCION_QUE_SE_DUPLICA.md, en el proyecto de claude.ai -->

## La suscripción que se duplica, y las otras dos del mismo pantallazo

> 26-sep-2026. Encontrado por Chris la primera vez que probó la pantalla de
> pagos. Arreglado en parte (`f41db7b`); **desplegado el 27-sep**; lo que queda
> está al final.
> Todo lo que este documento afirma está leído en el código, no deducido.

### Lo que vio

Tres tarjetas en el portal de Stripe, idénticas: **InvVenta Empresarial · MXN
11,990.00 · vence el 25 jul 2027 · Visa 4242**. Tres suscripciones activas
sobre el mismo cliente.

La reacción natural es «serán restos de las pruebas». No lo eran.

### Lo que era

`BillingScreen.jsx` tenía un botón llamado **«Renovar / actualizar pago»** que
llamaba siempre a `iniciarCheckout` → `create-checkout`, y esa función abre una
Checkout Session con **`mode: 'subscription'`**.

Stripe hace exactamente lo que se le pide: crea una suscripción **nueva** sobre
el mismo cliente, con su propio cobro anual. No es un defecto de Stripe —vender
varios productos al mismo cliente es una función legítima—; es que aquí una
cuenta paga un plan.

Y `create-checkout` sí leía la fila de `suscripciones`… **sólo para sacar el
`stripe_customer_id` y reutilizarlo**. Nunca miraba si ese cliente ya tenía algo
vivo. El código estaba bien escrito de los dos lados y el hueco justo en medio,
como siempre.

**Tres clics, tres suscripciones, tres cargos a la misma tarjeta.** Sin una sola
excepción, sin un log, con la pantalla viéndose bien. En producción eso son
11,990 al año multiplicados, y el cliente se entera en su estado de cuenta.

#### El nombre del botón era parte del fallo

«Actualizar pago» —cambiar la tarjeta— es justo lo que hace el **otro** botón,
el del portal. Quien quisiera cambiar su tarjeta iba a pulsar el que llevaba la
palabra «pago». La etiqueta no era un detalle de redacción: era el camino más
corto al cobro doble.

### Lo que entró (`f41db7b`)

- **`src/features/suscripciones/Suscripcion.js`** — `accionDeCobro()` devuelve
  `'contratar'` o `'portal'`. Vive fuera de la pantalla porque la misma decisión
  la toman dos sitios que no se hablan.
- **La guarda de verdad, en `create-checkout`** — antes de abrir el Checkout le
  pregunta **a Stripe** por las suscripciones del cliente y devuelve **409** con
  `codigo: 'ya_tiene_suscripcion'` si hay alguna en `active`, `trialing`,
  `past_due` o `unpaid`.
- **La pantalla** — el botón de contratar sólo existe cuando no hay nada vivo, y
  dice «Contratar» o «Reactivar suscripción». Con plan vigente, el del portal
  pasa a ser el principal.

#### Dos decisiones que conviene no revertir por descuido

**Se le pregunta a Stripe, no a nuestra tabla.** La fila de `suscripciones` la
escribe el webhook, así que va un momento por detrás — y si el webhook falló, va
por detrás para siempre. Quien sabe qué se está cobrando es Stripe.

**`past_due` y `unpaid` cuentan como vivas.** Un pago fallido no borra la
suscripción. Contratar encima deja dos: la impagada y la nueva. Lo que hace
falta ahí es cambiar la tarjeta.

**Y un estado `activo` SIN id de Stripe no bloquea.** Bloquear ahí dejaría a esa
cuenta sin poder pagar nunca, que es peor que el problema que se viene a
resolver. Está probado explícitamente.

#### Pruebas

Ocho en `Suscripcion.test.js`, incluidos los casos que **no** deben bloquear.
Suite completa después del cambio: **1165 pruebas, 0 fallos**; lint sin errores
nuevos; `vite build` en verde.

### El despliegue (27-sep) — y lo que se descubrió al ir a hacerlo

Este documento decía, el 26-sep, que la guarda «no se ha desplegado ni
ejecutado». Al volver a ello el 27-sep se midió lo que había vivo en Supabase, y
la conclusión era peor de lo que estaba escrito:

**`create-checkout` y `stripe-webhook` seguían en la versión del 25-jul.** Dos
meses. La guarda no era «pendiente de desplegar»: contra la base de AZUL, tres
clics seguían creando tres suscripciones. Lo que estaba en el repo no era lo que
estaba cobrando.

Vale la pena guardarlo como método: **un arreglo en el repo de una Edge Function
no es un arreglo.** No hay señal de que falte el despliegue —ni un error, ni un
aviso—, así que un `git push` se siente como terminar. La comprobación es leer
la función desplegada y buscar en ella la línea nueva, que es lo que se hizo.

#### Lo que se desplegó, y cómo se comprobó

Las dos funciones, a la versión 4. Después se descargó el código **desplegado**
y se comparó línea por línea con el del repo: **idénticos** (7,951 y 8,992
bytes). Se conservó `verify_jwt` de cada una: `true` en `create-checkout`,
`false` en `stripe-webhook`, que es su autenticación por firma.

#### El candado del correo venía de paquete

`create-checkout` traía, además de la guarda, el candado de **correo confirmado
antes de cobrar** (política del 5-ago), que tampoco estaba vivo. Es un cambio de
comportamiento: un Admin con el correo sin confirmar deja de poder contratar.

Antes de desplegar se comprobó en `auth.users` que **los dos Admin tienen el
correo confirmado** y ninguno usa un correo sintético `@staff.invventa.app`. El
candado no deja fuera a nadie hoy. Si algún día un alta nueva se queda atascada
al contratar, este es el primer sitio donde mirar: devuelve 403 con
`codigo: 'correo_sin_confirmar'`.

#### Lo que sigue sin probarse: el 409, de verdad

Desplegado no es probado. La guarda nunca se ha **ejecutado**: hace falta entrar
como Admin de un tenant con suscripción viva, pulsar contratar y ver el 409. Eso
no se puede hacer desde aquí —requiere la sesión de un usuario real—.

Lo que sí se midió es la precondición: la fila `activo`/`empresarial` tiene
`stripe_customer_id` **y** `stripe_subscription_id`, así que para ese tenant la
guarda entra en el `if` y le va a preguntar a Stripe. Las cuatro filas `trial`
no tienen ninguno de los dos, que es lo correcto: nunca han pagado.

### Las otras dos del mismo pantallazo, sin arreglar

#### 1 · «Hola:» sin nombre

`create-checkout` crea el cliente de Stripe con `email` y `metadata`, pero **sin
`name`**. Por eso el portal saluda a nadie. Cosmético, pero es la primera línea
que ve el cliente cuando entra a ver lo que paga.

#### 2 · «Pago recibido» no comprueba nada

`BillingScreen` pinta el aviso verde **sólo porque la URL trae `?pago=exito`**,
que es a donde devuelve Stripe. No consulta la suscripción ni espera al webhook.
Tres consecuencias:

- Si el **webhook falla**, el aviso dice «se activará en unos segundos» para
  siempre, junto al plan viejo. Otra vez: código correcto de los dos lados y el
  hueco en medio.
- **No refresca.** Aun cuando todo funciona, el plan nuevo no aparece hasta que
  alguien recarga. Y esto engancha con el fallo principal: una pantalla que dice
  «pagado» pero sigue enseñando el plan de antes **invita a volver a pulsar** —y
  antes de `f41db7b`, ese segundo clic cobraba otra vez.
- Cualquiera puede escribir `?pago=exito` en la barra y verlo.

El arreglo no es quitar el aviso: es que diga la verdad. Consultar la
suscripción unos segundos tras volver de Stripe y cambiar el mensaje según lo
que haya pasado — activada, o «Stripe confirmó el pago pero el plan todavía no
se activó; si en un minuto sigue así, avísanos». Eso convierte un webhook caído
en un dato en vez de en un silencio.

**Nota del 27-sep:** ahora hay un precedente de cómo se hace eso bien, en el
aviso de `sinFechaVencimiento` que entró con
`DECISION_26-SEP_LA_FECHA_QUE_FALTA.md`: una bandera que sale del sitio que
decide, y un banner que la pinta, con prueba de los dos lados.

### Lo que esto cambia en la lista de pendientes

Hasta ayer, el primer pendiente de código era el XML de facturación simulado
(cláusula 4 del contrato). **Ya no.** Un cobro duplicado le pega al cliente en el
bolsillo y a Chris en la relación, y este módulo nunca se había probado: la
pantalla de pagos existía desde la fase 1 de monetización y nadie había pulsado
sus botones con una suscripción viva delante.

Vale la pena decirlo como método: **el módulo que cobra dinero era el único que
no tenía ni una prueba ni una pasada de campo.** Y el 27-sep resultó que
tampoco tenía el arreglo puesto donde cobra.
