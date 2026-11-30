# Versiones cerradas: de la 0.3.0 a la 0.3.4

> **Cerradas.** Los alcances de la 0.3.0, la 0.3.3 y la 0.3.4, y el diseño de
> la 0.3.3, vivían sueltos en el proyecto de claude.ai (`claude/`). Se juntaron
> aquí el 30-nov **con el texto tal cual**: sólo bajaron un nivel los
> encabezados. Cada parte empieza con una marca `Antes: claude/<nombre>.md`,
> porque otros documentos y la migración `20260903004138` los citan por su
> nombre de antes.
>
> La 0.3.1 y la 0.3.2 no tuvieron alcance propio: lo que trajeron está en el
> §6 de `claude/CONTEXTO_TRASPASO.md`. La 0.3.5 no se compiló y la 0.3.6 la
> incluye. Lo que quedó abierto de cualquiera de ellas vive en
> `claude/PENDIENTES_23-NOV_TODO_LO_QUE_FALTA.md` o en la bitácora de
> hallazgos.

- `ALCANCE_0.3.0.md`: Alcance de la 0.3.0
- `ALCANCE_0.3.3.md`: Alcance de la 0.3.3: lo que la barrida encontró en el cobro, y el buscador (17 a 19-nov)
- `DISENO_0.3.3.md`: Diseño de la 0.3.3 (19-nov)
- `ALCANCE_0.3.4.md`: Alcance de la 0.3.4: lo que dejó la barrida de la 0.3.3 (25-nov)

---

<!-- Antes: claude/ALCANCE_0.3.0.md, en el proyecto de claude.ai -->

## Alcance de la 0.3.0

> Decidido con Chris el 01-sep-2026. Cerrado en código el 06-sep.
> **Dos pasadas de prueba, el 06 y el 07-sep.**
> Hermano de `claude/CONTEXTO_TRASPASO.md` §7, de
> `claude/CAMPO_06-SEP_EL_CAJON_COMPROBADO.md`, de
> `claude/HALLAZGO_07-SEP_EL_TERCER_DECIMAL.md` y de
> `claude/HALLAZGO_01-SEP_LA_029_CONTRA_EL_TRASPASO.md`.
> Todo lo que este documento afirma del código está medido en `badb90b`, no
> leído de una lista.

### Estado, en una línea

**Los cinco puntos están construidos, alguien los usó, los seis fallos que
salieron están arreglados, y el punto más grande —el cajón— quedó comprobado en
campo por los tres caminos.** Son 29 commits sobre `354d9b3`, árbol limpio, sin
empujar. La versión no se ha cortado: los `package.json`, `Cargo.toml` y
`tauri.conf.json` siguen diciendo 0.2.9.

Lo que cambió respecto a lo que decía este documento el 01-sep: **el binario ya
compila con el plugin nuevo**, **la primera pasada de Chris por la pantalla
encontró seis cosas** que ninguna prueba de aquí podía cazar, y **el módulo del
cajón dejó de ser una afirmación**.

### El criterio, en palabras de Chris

**«Enfocarnos en los problemas que cambian el uso del programa.»**

Ese filtro decidió qué entra, y también explica las ausencias: lo que no cambia
cómo se usa la caja no es la 0.3.0, por muy pendiente que esté.

### Lo que entró, en orden de construcción

Primero lo que cambia cómo se **captura**, porque poblar AZUL con la versión
vieja obligaría a recapturar o corregir a mano.

#### 1 · Empaque y factor en la línea de compra — HECHO

Antes, con `naranja.unidad = 'kg'`, recibir una arpilla de 30 kg obligaba a
teclear `cantidad = 30` y `precio_unitario = precio / 30`: **una división a
mano** cuyo resultado entra al costo promedio ponderado, de ahí al costo de cada
platillo con naranja, de ahí al margen.

**Decisión de Chris, 01-sep: el empaque cuelga de la relación
proveedor–producto**, porque es el proveedor quien muestra y ofrece las
presentaciones.

Seis commits (`ee82a8e`, `4307bdc`, `d4d0919`, `8e17ef1`, `eb28c85`, `add281e`):

- **Primero hubo que arreglar el cimiento.** La orden de compra guardaba al
  proveedor **por nombre** (`claude/HALLAZGO_01-SEP_EL_PROVEEDOR_POR_NOMBRE.md`),
  y un empaque que cuelga de proveedor–producto no se puede pedir sin id.
- Tabla `proveedor_producto` con `empaques` jsonb, id `by default as identity`
  —no `always`, que habría roto el camino offline en silencio— y `revoke`
  explícito además del `grant`.
- `src/lib/Empaques.js` (27 pruebas): `derivarLinea` deja
  `precio_unitario = total / cantidad` **sin redondear**, porque redondear ahí
  es el error que se venía a quitar. Se **enseña** con hasta cuatro decimales,
  pero sin ceros de relleno (`52a90a9`).
- `prepararEmpaque` reutiliza el id cuando el nombre ya existe, para que dar de
  alta «Arpilla» dos veces no reviente contra el índice único sin decirlo.

Sigue en pie la regla de `DISENO_ALCANCE_INVENTARIO` §4: **la unidad de
inventario es la unidad de consumo**. El huevo sigue siendo el caso canónico.

#### 2 · WhatsApp y correo, que mentían — HECHO Y COMPILADO

`ComprasScreen` llamaba `window.open` y en la línea siguiente
`finalizarFlujoOrden()`. En la caja —Tauri sobre WebView2— no abría nada, pero
**el carrito se limpiaba igual**.

`src/lib/Abrir.js` (11 pruebas) y `8538421`: dentro de Tauri invoca
`plugin:opener|open_url` por el puente que Tauri inyecta —nunca importando
`@tauri-apps/api`, que tumba la suite entera—; fuera usa `window.open` y trata
el `null` como bloqueo de emergentes. Sólo se limpia el carrito si abrió.

**Las dos incógnitas que este punto tenía abiertas están cerradas** (`6ee2a80`):
la caja resuelve como `tauri-plugin-opener` **2.5.5**, y el permiso **sí** se
llama `opener:default` — no hizo falta el nombre de reserva
`opener:allow-open-url`. La prueba no es que alguien lo leyera: `tauri-build`
falla al compilar cuando un permiso no existe, y
`src-tauri/gen/schemas/capabilities.json` lo lista generado.

Falta lo que el compilador no puede decir: **pulsar WhatsApp desde la caja
instalada**.

#### 3 · Caducidad de sesión — HECHO

`horaEntrada` se escribía, se persistía, y **nadie lo leía para caducar nada**.

**Decisión de Chris, 01-sep: la sesión caduca al cerrar el turno.** `9946a7f`:
`sesionVigente()` devuelve falso **sólo** cuando el turno registrado se conoce y
ya no está `abierto`. Nunca decide por ausencia: un arranque en frío con la
lista de turnos vacía no puede echar a todo el mundo.

#### 4 · Escape en los overlays — HECHO, y eran 54

El documento del 01-sep decía 46. Contados con el patrón correcto —cuatro
`<Modal` abrían la etiqueta al final de línea— salieron **54**, y la cobertura
previa era 15+1, no 11+1.

`c21fc7a`, `a240214`, `842df46`. El último trae un **censo a mano** de las 54
apariciones con cómo se cubre cada una, y tres reglas que lo defienden.

Rider del 01-sep: las cuatro cadenas sin acento, incluida **«Si, cancelarla»**
en un botón destructivo, en `e80716b`.

#### 5 · Arqueo, cajón y cierre firmado — HECHO Y COMPROBADO EN CAMPO

El único punto que era un módulo. Seis pasos: `3274cf4`, `39a7c9b`, `6c6c3e5`,
`c77b6ac`, `8fdb343`. La tesis del diseño se respetó entera: **el control es el
registro, no el candado.**

- El pulso al cajón **nunca se encola** —un pulso reintentado abriría el cajón
  veinte minutos después, con dinero dentro— pero el registro de Auditoría
  **siempre** se escribe, incluso cuando el pulso falla.
- El total contado es un **resultado, nunca un campo**: el desglose sustituye a
  la casilla, no se pone al lado.
- `diferencia === null` cuando no se contó; `{}` no es lo mismo que `null`.
- El PIN aparece **después** de contar, para que firme una cifra y no un hueco.
- El corte imprime la diferencia **en palabras**, porque `money(-500)` imprime
  `$-500.00`.

**El 06-sep dejó de ser una afirmación.** Los tres caminos por los que se abre un
cajón dejaron renglón, con nombre, en Auditoría —
`claude/CAMPO_06-SEP_EL_CAJON_COMPROBADO.md` lleva el detalle:

| Camino | Lo que salió |
|---|---|
| Cierre firmado, 22:40 | `ARQUEO_DECLARADO` · Chris · esperado $3302.50, contado $3302.50 (**13 piezas**), diferencia $0.00. **Firma: Beto** |
| Botón manual, 23:24 | `CAJON_ABIERTO` · **Beto** — con la sesión de Chris abierta. El botón lee el PIN, no la sesión |
| Venta en efectivo, 23:27 | `CAJON_ABIERTO` · Chris · «Venta en efectivo (folio **AZULKL-V-000013**)», junto a su `COBRO_TICKET` del mismo folio y el mismo segundo |

La tercera era la que más importaba: es la que ocurre cien veces al día sin que
nadie la pida, y antes de la 0.3.0 no dejaba absolutamente nada.

**Con eso, quitar la llave física del cajón deja de ser un riesgo técnico y pasa
a ser una decisión de contrato** (Anexo B: con el dueño, no con el gerente).

**Aviso que hay que leer antes de instalar:** `getCapacidades` **reemplaza, no
mezcla**. `abre_cajon` y `autoriza_arqueo` llegarán como `undefined` —y por
tanto falso— para todo rol que ya tenga fila en `roles_permisos`. Hay que
marcarlos a mano en Permisos, o nadie podrá abrir el cajón ni firmar el arqueo,
y parecerá que el módulo falló.

### Las dos pasadas de prueba, 06 y 07-sep

Chris abrió la aplicación y encontró seis cosas. **Ninguna se podía ver desde
aquí**, y todas son de la misma familia: no rompen nada, no lanzan nada, y sólo
existen en la pantalla.

| Lo que vio | Lo que era | Arreglo |
|---|---|---|
| El cierre de turno «mal renderizado» | El panel no tenía altura máxima y sí `overflow-hidden`. Con doce renglones de denominaciones donde antes había una casilla, el cuadro se pasaba del borde y lo de fuera se **recortaba**: el PIN y el botón de Confirmar dejaban de existir. **El turno no se podía cerrar.** | `5dd3037` |
| Importes con tres decimales | `Intl` sube el máximo a 3 cuando le pides mínimo 2 y no le dices el máximo. Estaba en **57 sitios desde antes**; el empaque sólo le quitó la tapa. Ver `claude/HALLAZGO_07-SEP_EL_TERCER_DECIMAL.md` | `a0e39e6` |
| La casilla de la cantidad, cortada | Estaba en 1 de 12 columnas, con 14px de relleno a cada lado y las flechitas del `number` encima: quedaban veinte píxeles para el texto. Y sin empaque la fila sumaba once, no doce. | `e8ea5e1` |
| «Otra vez los decimales» en la vista previa de compra | `$15.0000`. Los cuatro decimales estaban a propósito —el precio derivado no se redondea— pero `toFixed(4)` no distingue un decimal que existe de un cero de relleno, y la cifra pierde credibilidad justo donde más falta le hace | `52a90a9` |
| El corte de caja «muy disparejo», con demasiado blanco | Dos columnas iguales con catorce renglones a la izquierda y cuatro a la derecha. Ahora una sola columna, y lo que se reparte en dos es el desglose: billetes y monedas | `badb90b` |
| El fondo salía como `$3302.50` | La pantalla usaba `toFixed(2)`, sin separador de miles, justo donde hay que comparar la cifra con lo contado | `badb90b` |

De paso salió uno que nadie reportó: el renglón del carrito multiplicaba otra
vez `cantidad × precio_unitario` y podía decir **$99.99 debajo de un total de
$100.00**.

**Lo que esto enseña sobre el plan de pruebas:** los seis son de pantalla, y
ninguno lo habría cazado una prueba de las que corren aquí. jsdom no hace
layout —no tiene alto de ventana ni scroll—, así que una prueba verde no dice
nada sobre si el botón se ve, si el número cabe o si sobra medio cuadro en
blanco. La barrida de campo no es un trámite al final; es el único instrumento
que mide esta clase de fallo.

### Lo que sigue SIN entrar, y por qué

| Pendiente | Por qué no |
|---|---|
| **Exportación de reportes** (contrato, cláusula 11) | Sigue sin medir: no se sabe qué reportes ni qué formatos |
| **Tenant desechable + E2E** | Infraestructura: no cambia el uso. **Pero es un riesgo abierto**: hoy las E2E escriben en el tenant vivo, y después de poblar AZUL eso deja de ser incómodo y pasa a ser peligroso. Hasta que exista, no se corren |
| **Conciliar folios sin venta** | Sin medir todavía |
| **Fusionar mesas · anotaciones por receta en paquete · sustituir ingrediente sin abaratar · nóminas por hora o turno** | Los cuatro requisitos nuevos del cliente cambian modelo y **no están diseñados** |
| **Producción / subrecetas** | Cerrado en `DISENO_ALCANCE_INVENTARIO` §3 |
| **`TurnoWidget`** | Nadie lo importa. O se borra o se monta; mientras tanto el censo de Escape defiende código muerto |
| **Un solo formateador de dinero** | El fallo de los tres decimales vivía en un valor por omisión repetido a mano en 64 sitios. Un único `money` lo habría hecho imposible. No se hizo ahora porque tocar 20 ficheros a mitad de una prueba de campo es cambiar el suelo mientras alguien camina |

### La tensión, resuelta

Chris pidió dos cosas que tiraban en direcciones opuestas: el arqueo dentro de
la 0.3.0 y la 0.3.0 instalada antes de poblar AZUL. El nudo se deshizo al ver
que **poblar no está bloqueado por nosotros, sino por el patrón** (§9 del
traspaso). Ya no hay tensión: el arqueo llegó, y además está comprobado.

### Lo que falta para cortar la 0.3.0

1. **Correr la suite entera** con aislamiento (`npm run test:run`). Aviso: en
   este entorno `npm run test:rapido` da falsos fallos, porque `--isolate=false`
   deja que unos ficheros se pisen con otros. Un fallo suyo no es un fallo hasta
   que se reproduce con el fichero solo.
2. `git fetch --tags` — el clon local no tiene ni una etiqueta.
3. Decidir si se empujan los 29 commits.
4. Subir los tres números de versión a 0.3.0 y firmar con la **misma** llave del
   updater — la pubkey está horneada en el binario.

### Lo que hay que comprobar en campo por cada punto

- **Arqueo y cajón**: los tres caminos dejan nombre en Auditoría —
  **comprobado el 06-sep**. Queda una sola rama: un cierre **con el hub
  apagado**, que debe completarse igual y dejar el registro en `warning`
  diciendo que hará falta la llave. Es la única del módulo que nadie ha visto
  ocurrir.
- **Empaque**: una recepción real de un empaque real, comprobando el costo
  promedio ponderado ANTES y DESPUÉS, y escribiendo la predicción antes de tocar
  nada. **Pendiente.**
- **WhatsApp y correo**: desde la caja instalada, no desde el navegador. Si no
  abre, el carrito NO se limpia. **Pendiente.**
- **Caducidad**: cerrar turno con un teléfono conectado y ver qué le pasa a ese
  teléfono, incluso a media comanda. **Pendiente.**
- **Escape**: barrida abriendo y cerrando cuadros, contando cuáles se probaron.
  **Pendiente.**

### Antes de publicar

- **Migración primero, app después.** `updateConfiguracion` hace `upsert` del
  objeto entero y el error de Supabase sólo va a `console.error`: si una caja
  recibe el código antes que la columna, guardar Ajustes falla y la pantalla
  dice «Configuración guardada». Las ocho migraciones de esta versión ya están
  aplicadas en AZUL, así que este orden ya se respetó.
- Marcar `abre_cajon` y `autoriza_arqueo` en Permisos después de instalar.
- La nota de versión en **una sola línea** (PowerShell parte las multilínea) y
  leída contra la lista de commits antes de publicar.

---

<!-- Antes: claude/ALCANCE_0.3.3.md, en el proyecto de claude.ai -->

## Alcance de la 0.3.3: lo que la barrida encontró en el cobro, y el buscador (17 a 19-nov)

> **Estado (23-nov, noche): lista para compilar y publicar.** `main` en
> `681c9a5` en la máquina de Chris, con la versión en 0.3.3 en los cinco
> sitios; falta el `git push`, que es suyo. Decisiones cerradas el 17-nov,
> diseño cerrado el 19-nov (`DISENO_0.3.3.md`), programación hecha el 19-nov en
> la rama `correccion/0.3.3-cobro` sobre `71f8522`. Chris cerró el alcance con
> el buscador del POS («creo que lo cerraríamos con este último cambio»). El
> 19-nov en la noche se sumó el cierre del registro (H18). **El 23-nov se
> integró en `main`** junto con los nombres de lotería
> (`DECISION_20-NOV_IDENTIDAD_EN_PANTALLAS.md` §4), en línea recta y sin la
> rama de la marca (`7bb8c25`, ya en `origin`). **Esa misma noche, a pedido de
> Chris («terminemos esto, y publicamos la 0.3.3»), entró también la fase 1 de
> cimientos** (`DISENO_FASE_1_CIMIENTOS.md`): siete commits que no cambian
> nada visible salvo el PIN mínimo de 4 dígitos. Suite 90 ficheros y 1447
> pruebas en verde, lint en los 13 de base, formato y build en verde. **La Edge
> Function `registrar-restaurante` ya está desplegada cerrada (v6).** La fase 0
> de `PLAN_23-OCT_ORDEN_DE_ATAQUE.md` no se cierra hasta que salga la 0.3.3 y
> se vuelva a barrer lo de §5.

### 1 · Los commits

| Commit | Qué |
|---|---|
| `2ef68d1` | H15: la venta guarda el efectivo que se queda; el método de pago por métodos distintos; `cortesia` con total 0 |
| `b08d7ce` | H14: una cuenta de $0 se cierra con el mismo botón, sin capturar pago |
| `9c4eac6` | Reportes y su Corte Z reparten el dinero por los campos de la venta |
| `8763273` | Sin contador de comensales; el cuadro sale siempre al pedir la cuenta |
| `befd3f9` | H3: la cortesía se guarda en la mesa al aplicarla, quitarla deja rastro, el carrito ya no borra lo no mandado, y la cortesía puede ser por unidad (parte la línea) |
| `0d82095` | Buscador de productos en el POS |
| `833e833` | H18: registro cerrado en el servidor (secreto `REGISTRO_ABIERTO`) y fuera de la app (sin enlace en el login, `/registro` manda al login) |

Encima, en `main`: `0330439` (nombres de lotería) y `7bb8c25` (el botón de
plegar el menú, a la vista). Los siete de arriba conservan su sello: `main`
avanzó en rápido hasta `833e833`.

Y la fase 1 (detalle en `DISENO_FASE_1_CIMIENTOS.md` §8):

| Commit | Qué |
|---|---|
| `a13ce8e` | Código muerto fuera, y `framer-motion` y `recharts` |
| `9835344` | Un solo formato de dinero (`lib/Dinero.js`), con la salida idéntica a la de antes |
| `f2e4ed5` | `unir` y el renglón del ticket, una sola vez |
| `f8d334b` | Una sola búsqueda por PIN, **mínimo 4 dígitos en toda autorización**, y una puerta asíncrona en las 7 pantallas que piden PIN |
| `c68c64a` | El catálogo de lo que se audita y su prueba |
| `0e17120` | La plantilla de local nuevo sin la columna que la base no tiene (H26) |
| `1b13698` | `npm run base:local` y `npm run e2e:local` (no van en el instalador) |
| `681c9a5` | La versión pasa a 0.3.3 en los cinco sitios |

### 2 · Cómo se comprobó

- **Control negativo:** cada prueba nueva de pantalla
  (`src/features/pos/PosScreen.cobro.test.jsx`, 13 pruebas) se corrió primero
  contra el código de antes y falló por la razón que debía. Una de ellas no
  mordía al principio (contaba «Galleta» en el menú y en el carrito a la vez)
  y se corrigió antes de programar. La de Reportes se corrió contra una copia
  exacta de la lógica vieja, porque Reportes no tiene prueba de pantalla. La
  del login sin registro (`LoginSinRegistro.test.jsx`) falla contra el login de
  antes. Los de la fase 1 están en su documento.
- **Suite completa en cada commit.** La punta de la rama: **84 ficheros, 1423
  pruebas, 0 fallos, sin errores sueltos.** Con la lotería encima (23-nov):
  **86 ficheros, 1434 pruebas.** Con la fase 1: **90 ficheros, 1447 pruebas.**
  Una corrida intermedia dio un error suelto que no tumbaba ninguna prueba: el
  almacén de la prueba nueva no traía `comandas_activas`. Se corrigió en la
  prueba.
- **Lint:** los mismos 13 errores de siempre, en los mismos nueve archivos;
  ninguno nuevo. **Formato y build:** en verde. Las clases nuevas del buscador
  se buscaron en el CSS compilado y existen.
- **El PIN de 4:** medido en la base antes de subirlo, los 6 empleados de AZUL
  tienen PIN de 4 dígitos o más; ninguno queda fuera.
- **Sin migraciones.** El servidor (`verificar_total_venta`) no cambia: partir
  la línea fue justo para eso.
- **La función del registro:** la v5 desplegada era idéntica al repo; se
  desplegó la v6 y se leyó de vuelta: coincide con el repo. **No se pudo
  llamar en vivo**: ni la nube ni la máquina de Chris llegan a `supabase.co`
  por el proxy, y la base no tiene `pg_net`. Queda en §5.

### 3 · Lo decidido, en una línea cada uno

- **H15:** `ventas.efectivo` = lo recibido menos el cambio. Lo recibido no se
  guarda; viaja al ticket en `efectivo_recibido`, como el cambio. Las ventas
  viejas se quedan como están.
- **Método de pago:** por métodos distintos (dos billetes son `efectivo`);
  total 0 es `cortesia`, que no abre el cajón.
- **H14:** el mismo botón cierra una cuenta de $0, con una línea que avisa.
- **Comensales:** fuera el contador; el cuadro sale siempre al pedir la cuenta,
  con el número que haya.
- **H3:** la cortesía se guarda en la mesa al aplicarla; quitarla también, con
  rastro; por unidad, partiendo la línea.
- **Buscador:** sólo se activa tocándolo; filtra mientras se escribe, sin
  Enter, y Enter no agrega nada; en todas las categorías, sin acentos, por
  nombre y por código del POS; respeta la carta vigente.
- **Registro (H18):** cerrado mientras dura la prueba con los fundadores, que
  se dan de alta a mano (`DECISION_17-OCT_FUNDADORES_Y_MINIAPP.md` §2). Se
  reabre con el secreto `REGISTRO_ABIERTO=si`, sin desplegar; sin secreto queda
  cerrado. La pantalla se queda en el repo. El diseño final del registro, para
  cuando se reabra, está en el lienzo «Registro: diseño final».
- **La fase 1 entra en la 0.3.3** y no en una 0.3.4: no cambia nada visible,
  la suite completa está en verde, y así la barrida de §5 la cubre con el
  mismo instalador.

### 4 · Lo que no está hecho y le toca a Chris

1. **`git push origin main`** desde su terminal (`681c9a5`). H22 sigue: 29
   archivos están en CRLF en su disco y `git status` los ve modificados; nada
   de `git add -A`.
2. **`npm install`**, para que `node_modules` deje de tener `framer-motion` y
   `recharts` (sobrar no rompe nada, pero el lock ya no los tiene).
3. **Compilar y firmar** con la misma llave del updater
   (`docs/CHECKLIST_ACTUALIZACIONES.md` §3 b), y **publicar** con
   `npm run publicar -- "<nota>"`.
4. **La barrida de §5** con la 0.3.3 instalada.

### 5 · Lo que se vuelve a barrer con la 0.3.3

- **Ya, con la 0.3.2 instalada (la función ya está cerrada):** en el login,
  «Crear restaurante», llenar el formulario y enviarlo. Debe salir «El
  registro de restaurantes está cerrado por ahora.» y no debe aparecer ningún
  restaurante nuevo (hoy hay 5). Si se crea, el secreto `REGISTRO_ABIERTO` ya
  existía con `si`.
- Con la 0.3.3: el login ya no ofrece «Crear restaurante», y abrir `/registro`
  lleva al login.
- Cortesía a **una** de dos unidades de una línea enviada: salen dos
  renglones, salir de la mesa y volver, siguen ahí, y la venta cobra sólo lo
  que no es cortesía.
- Quitar una cortesía: en Auditoría sale `DESCUENTO_PRODUCTO_QUITADO`.
- Agregar algo sin mandar y que otro aparato toque la mesa (por ejemplo, una
  cortesía desde otro teléfono): lo no mandado sigue en pantalla.
- Pedir la cuenta de una mesa que ya tenía número de personas: el cuadro sale
  con ese número.
- Un cobro con cambio: el ticket dice «Recibido» y «Cambio» bien, y el corte
  espera lo que de verdad hay en la caja.
- Dos pagos en efectivo: la venta queda `efectivo`, no `mixto`.
- Una cuenta de $0: se cierra con el botón de siempre, no abre el cajón y el
  ticket dice «Pago: CORTESIA».
- **El buscador, en el teléfono y en la caja:** que el campo se vea entero,
  que el teclado del teléfono no tape los resultados, y que con el foco en el
  campo F9 no cobre. Esto es lo que jsdom no mide.
- **Los nombres de lotería** (también entran en esta versión): el menú, el
  encabezado, las pestañas, el buscador de Ctrl+K, el POS («La Caja») y el KDS
  («El Comal»), en la caja y en el teléfono; y el botón de plegar el menú, abajo
  del menú, con Ctrl+B.
- **Lo de la fase 1, que jsdom ya mide pero el campo no:** cada PIN de
  encargado sigue entrando donde entraba: descuento por producto, reabrir una
  cuenta impresa, desbloquear el KDS, abrir el cajón sin venta, cerrar turno,
  y la salida anticipada en el checador. Y un PIN de 3 dígitos ya no autoriza
  nada. Los importes se ven igual que en la 0.3.2 (`$1,234.50`), en pantalla y
  en el ticket.
- Más lo que quedó pendiente de la 0.3.2: el bloque C (el corte y la carta) y
  la receta sin insumos con modificador (`BARRIDA_0.3.2.md`).

---

<!-- Antes: claude/DISENO_0.3.3.md, en el proyecto de claude.ai -->

## Diseño de la 0.3.3 (19-nov)

> **Estado: bloque de diseño CERRADO el 19-nov.** Sigue la programación. Sale
> de las decisiones del 17-nov en `ALCANCE_0.3.3.md`. Chris contestó el 19-nov
> todas las preguntas (§0 y §7) y sumó dos cosas al alcance: la cortesía por
> unidad y el método de pago que se decide solo. Medido sobre `71f8522`
> (`main` = `origin/main`); las líneas citadas son de ahí.

### 0 · Lo que contestó Chris el 19-nov

1. **Comensales:** medido en campo, tocar +/− comensales **sí borra** lo que
   no se ha mandado. Chris: hay que **quitar ese control**, porque el número
   de personas reales se pregunta al pedir la cuenta, y eso también resuelve
   las reservaciones que llegan con más o menos gente de la dicha.
2. **Venta de $0:** método `cortesia`, sin abrir el cajón. Aprobado.
3. **H3:** manera A. Aprobado. **Y además:** la cortesía tiene que poder ser
   **por unidad**. Hoy, con dos jugos en una línea, la cortesía se aplica a
   los dos.
4. **Método de pago:** que el cobro decida solo cómo fue el pago, para que el
   pago mixto entre bien en los reportes.

### 1 · H15 · La venta guarda el efectivo que se queda

En `PosScreen.jsx`, al armar `nuevaVentaBD` (`:1527` y `:1587`):
`efectivo = efectivo recibido − cambio`. El cambio ya viene acotado a lo
recibido en efectivo (`ModalCobro`), así que no puede salir negativo; tarjeta
y transferencia no dan cambio y no cambian.

**Quién lee `ventas.efectivo` (medido):** el corte (`lib/Arqueo.js:51`), el
tablero (`Metricas.js:116`) y Reportes en las ventas `mixto`
(`ReportesScreen.jsx:191`) suman el campo y **se arreglan solos**; el corte Z
impreso sale del corte. El único que lo lee como «lo recibido» es el ticket
(`Comanda.js:424`).

**El ticket:** `ventaVisual` lleva `efectivo_recibido` junto a
`cambio_entregado`, que tampoco se guarda en la base, y `Comanda.js` imprime
«Recibido» con ese campo. Si no viene (reimpresión desde Reportes), no se
imprime, con la misma regla que ya tiene el cambio. Lo recibido no se guarda
(decidido el 17-nov).

### 2 · H14 · Una cuenta de $0 se cierra con el mismo botón

- `estaPagado` (`ModalCobro.jsx`) es verdadero también con total 0 y sin
  pagos. Con total 0 no se enseña la captura de pagos. Si la propina manual
  lo deja en más de 0, vuelve a pedir pago.
- **`metodo_pago = 'cortesia'`** con total 0 (aprobado). No hay restricción en
  la base que lo impida. Efectos medidos: el cajón no se abre
  (`PosScreen.jsx:1692` abre sólo con `efectivo` o `mixto`), el ticket dice
  «Pago: CORTESIA», Reportes no la suma en ningún método (vale $0) y el corte
  la suma como 0.

### 3 · El método de pago lo decide el cobro (Chris, 19-nov)

**Hoy:** `metodo_pago` es `mixto` si se capturó **más de un pago**
(`PosScreen.jsx:1583`), aunque todos sean en efectivo. La venta
`AZULHH-V-000002`, pagada toda en efectivo, quedó `mixto`.

**Cambia a:**

| Lo que se capturó | `metodo_pago` |
|---|---|
| Total 0 | `cortesia` |
| Sólo efectivo, en uno o varios pagos | `efectivo` |
| Sólo tarjeta | `tarjeta` |
| Sólo transferencia | `transferencia` |
| Dos o más métodos distintos | `mixto` |

**Y Reportes deja de depender del método para repartir el dinero.** Hoy hay
tres sitios (`ReportesScreen.jsx:188`, `:493` y `:896`) que reparten por
`metodo_pago`, y dos de ellos sólo cuentan `efectivo` y `tarjeta`: **lo de las
ventas `mixto` no aparece en ninguno de los dos**. Pasan a sumar los campos
`efectivo`, `tarjeta` y `transferencia` de cada venta, que es lo que ya hace
el corte. Con H15 arreglado, esos campos dicen la verdad.

**Lo que no se arregla:** las ventas viejas tienen `efectivo` inflado por el
cambio (H15). Al sumar por campo, los periodos viejos saldrán con más
efectivo del que entró. Son de prueba (decidido el 17-nov).

### 4 · Quitar el control de comensales del POS (Chris, 19-nov)

**El fallo, confirmado en campo:** `handleCambiarComensales`
(`PosScreen.jsx:596`) reemplaza la mesa en el almacén; el efecto de
`PosScreen.jsx:472` rehace el carrito desde `orden_actual` y borra lo no
mandado.

**Cambia a:** se quita el contador +/− de la cabecera del carrito
(`PosScreen.jsx:2197` a `:2219`) y la función. El número de personas se pide
en el cuadro que ya existe al pedir la cuenta (`handlePedirCuenta`,
`PosScreen.jsx:1105`).

**Decidido (Chris, 19-nov): el cuadro sale siempre al pedir la cuenta**, con
el número que haya ya puesto para confirmarlo de un toque. Hoy sólo sale con
el número en 0, y un traspaso deja la mesa destino en al menos 1
(`MesasScreen.jsx:400`). Chris lo explica como dos casos distintos: al juntar
mesas siempre llega alguien que dice cuántos serán; en una reservación el
número puede variar o la gente no llegar nunca. Lo que cuenta es el número
real de los que llegaron, y se confirma al pedir la cuenta.

### 5 · H3 · El descuento se guarda en la mesa, y puede ser por unidad

#### 5.1 · Guardar al aplicar (manera A, aprobada)

- Al aplicar o quitar un descuento, se parte de la mesa más reciente del
  almacén, se cambia esa línea en `orden_actual` y se guarda (`enqueueAction`
  de la mesa, como los demás caminos). Las líneas que aún no se mandan siguen
  sólo en pantalla y se guardan con su descuento al mandarse.
- **La recarga del efecto deja de pisar el carrito:** toma lo guardado y le
  suma lo que el carrito tiene de más sin mandar. Aunque se quite el control
  de comensales, cualquier otro cambio a la mesa (otro aparato, un traspaso)
  pasa por el mismo efecto.
- Quitar un descuento deja `DESCUENTO_PRODUCTO_QUITADO` en Auditoría. Hoy no
  deja nada.
- Dos aparatos sobre la misma mesa: gana la última escritura, como hoy en
  todos los caminos. Con A se reduce, porque se cambia una línea de la mesa
  más reciente. Resolverlo del todo no entra en la 0.3.3.

#### 5.2 · Por unidad: se parte la línea (decidido, Chris 19-nov)

**Hoy:** el descuento vive en la línea y se aplica a toda su cantidad. Lo
hace igual el cliente (`importeDeLinea`, `lib/Fiscal.js:43`) y el servidor
(`verificar_total_venta`: si la línea es `cortesia`, la línea entera vale 0).
Tienen que seguir coincidiendo, o la venta sale divergente.

**Se parte la línea** (Chris: «es lo ideal»). Con dos jugos y cortesía a uno,
la línea se parte en dos: un Jugo normal y un Jugo con la cortesía, cada uno
de cantidad 1. El cuadro del descuento pregunta a cuántas unidades se aplica
cuando la línea tiene más de una.

- **No cambia la base:** el servidor y `importeDeLinea` ya saben cobrar una
  línea con descuento y otra sin él.
- Sirve igual para porcentaje y monto, no sólo para cortesía.
- La parte nueva lleva su propio id (el de la línea más una marca), así que
  un jugo nuevo que se agregue se suma a la línea normal y no a la cortesía.
- Lo ya enviado se reparte: si había 2 enviados, cada parte queda con 1. El
  inventario no se toca, porque ya salió al mandar.
- En el ticket y en la cuenta se ven dos renglones: «Jugo $40» y «Jugo
  Cortesía $0». Es lo que el cliente necesita leer.

**Descartado:** guardar en el descuento a cuántas unidades se aplica. Habría
obligado a migrar `verificar_total_venta` y a desplegarlo a la vez que la app:
una caja en 0.3.2 contra la base nueva, o al revés, daría ventas divergentes.

### 6 · Las pruebas, con su control negativo

Cada una se escribe primero, se corre contra `71f8522` y **tiene que fallar**;
después se programa y tiene que pasar.

| # | Prueba | Contra `71f8522` |
|---|---|---|
| 1 | Venta de $75 pagada con $100: guarda `efectivo = 75` | Guarda 100 |
| 2 | El ticket de esa venta imprime «Recibido $100» y «Cambio $25» | Imprime lo que diga `efectivo` |
| 3 | Dos pagos en efectivo: `metodo_pago = 'efectivo'` | `mixto` |
| 4 | Reportes, con una venta `mixto` de $60 efectivo y $40 tarjeta: suma 60 y 40 | No las suma |
| 5 | Cuenta de $0: el botón se activa sin capturar pago | Botón apagado |
| 6 | Esa venta: efectivo 0, método `cortesia`, sin abrir el cajón | `efectivo`, abre el cajón |
| 7 | El POS de una mesa ya no tiene contador de comensales | Lo tiene |
| 7b | El cuadro de comensales sale aunque la mesa ya tenga número, con ese número puesto | No sale |
| 8 | Cortesía en una línea enviada, desmontar y volver a montar: sigue en $0 | Se pierde |
| 9 | Una línea sin mandar sobrevive a un cambio de la mesa en el almacén | Se pierde |
| 10 | Quitar la cortesía se guarda y deja rastro | Ni lo uno ni lo otro |
| 11 | Cortesía a 1 de 2 jugos: la venta cobra $40, no $0 ni $80 | Cobra $0 |

Las pruebas 8 a 11 necesitan que el almacén de la prueba de integración guarde
de verdad (hoy `setState` está vacío). Es parte del trabajo.

**Para decidir:** la suite completa, `npm run test:run`.

### 7 · Lo que contestó Chris (cerrado)

1. **Comensales:** el cuadro sale siempre al pedir la cuenta (§4).
2. **Cortesía por unidad:** partir la línea (§5.2).
3. **Y una cosa nueva, fuera de la 0.3.3:** hoy las mesas juntadas **no se
   pueden separar hasta que se cobra** (medido: sólo el cobro pone
   `mesa_principal_id` en nulo, `PosScreen.jsx:1841` y `:1855`; no existe otro
   camino). Chris: «no está mal, porque es la idea, pero vamos a dejar la
   opción de que se puedan separar». Propuesta de Claude, sin confirmar: va a
   la fase 3 con H9 (no juntar mesas de áreas distintas), porque las dos son
   reglas de juntar mesas y la 0.3.3 es sólo para los fallos de dinero.

### 8 · Lo que se toca

`src/features/pos/PosScreen.jsx` · `src/features/operacion/components/ModalCobro.jsx`
· `src/features/pos/components/DescuentoLineaModal.jsx` · `src/lib/Comanda.js`
· `src/features/analisis/ReportesScreen.jsx` y sus pruebas. **Sin
migraciones.**

Un commit por asunto: H15, H14 con `cortesia`, el método de pago y Reportes,
comensales, H3 guardado, H3 por unidad. En una rama; nada se sube sin que
Chris lo pida.

---

<!-- Antes: claude/ALCANCE_0.3.4.md, en el proyecto de claude.ai -->

## Alcance de la 0.3.4: lo que dejó la barrida de la 0.3.3 (25-nov)

> **Estado (25-nov): programada y lista para compilar.** `main` en `faab8b1` en
> la máquina de Chris, con la versión en 0.3.4 en los cinco sitios; `origin`
> sigue en `681c9a5` (faltan `fb6edca` y estos ocho). Decidido por Chris el
> 25-nov, después de la primera pasada de `BARRIDA_0.3.3.md`: «lo del
> contador, metámoslo para ahorita la 0.3.4», y con él los dos detalles que vio
> en el teléfono. Después agregó «d1 a d3 y solamente la parte de esconder el
> traspasar cuentas». Nada toca la base ni el modelo de datos.

### 1 · Los commits

| Commit | Qué |
|---|---|
| `7bf7133` | H29: reimprimir desde el ticket de cobro ya no deja «1 cambio sin sincronizar» (`PGRST204`, `cambio_entregado`) |
| `a79f773` | «Cambio sincronizado» deja de ser un toast: es una frase que se ilumina en la barra de arriba y en los encabezados de La Caja y El Comal |
| `5ce3d2b` | En el teléfono, el nombre de la mesa sube a la fila de la ✕ del carrito y desaparece el bloque «COMANDA PARA / 11» |
| `91687ec` | La versión pasa a 0.3.4 en los cinco sitios |
| `b3222e3` | D3: el buscador del POS enseña una sola cruz para borrar |
| `c03e695` | D1: la vista previa del ticket se lee en modo oscuro |
| `21684a4` | D2: el interruptor de Configuración no se sale de su carril y es un control de verdad |
| `faab8b1` | H1, salida rápida: «Traspasar» se esconde en la mesa que ya pidió la cuenta |

### 2 · Lo decidido, en una línea cada uno

- **H29:** la reimpresión sube la fila de la base sin los campos del papel
  (`cambio_entregado`, `efectivo_recibido`, `mesa_nombre`), completa, porque la
  cola sube un update como upsert y reemplaza la copia local.
- **El aviso de sincronizado** (propuesta de Chris, sobre la mía de avisar sólo
  cuando algo esperó): sin toast. «Sincronizado» apagado y, al subir algo, «N
  cambios sincronizados» en verde que se apaga solo. En el teléfono sólo el
  icono. No enseña «por subir», porque cada cambio pasa por la cola un instante
  y la barra parpadearía en cada toque. Los avisos de error siguen siendo
  toasts.
- **La cabecera del carrito en el teléfono:** «Mesa 11» (o «Mostrador») en la
  fila de la ✕; el bloque no se renderiza en el teléfono. En caja y tablet,
  igual que antes.
- **D3:** se esconde la cruz que pone el navegador en un `type="search"`
  (clase `sin-cruz-nativa`) y se queda la nuestra, que también limpia el
  filtro. Una prueba revisa que todo buscador de `src/` lleve la clase.
- **D1:** la hoja de la vista previa es papel y es blanca en los dos temas, así
  que su texto va en negro y grises fijos, no en los colores del tema (que en
  oscuro son claros sobre blanco).
- **D2:** nace `Interruptor` en `components/ui/Adm.jsx`: el carril no se
  encoge (`shrink-0`), es un `button role="switch"` con `aria-checked`, y tocar
  el texto también lo cambia. El `Toggle` de Configuración pasa a usarlo.
- **H1 (sólo la salida rápida):** una regla, `puedeTraspasar` en
  `lib/OrdenMesa.js` (mesa `ocupada` con algo en la cuenta), para la tarjeta,
  el inspector y la tecla T. Con la cuenta impresa, la T avisa: «reábrela con
  PIN en La Caja para traspasar». El traspaso de una cuenta impresa con PIN y
  auditoría, y el folio que se pierde, siguen en la fase 3.

### 3 · Cómo se comprobó

- **Controles negativos:**
  - la prueba de H29 falla con el `PosScreen.jsx` de `fb6edca` y enumera los
    tres campos del aviso de campo;
  - la de la cola falla con `7bf7133` (sacaba el toast y no anotaba la subida);
  - la del carrito falla con `a79f773` (la hoja sin nombre y el bloque dentro);
  - D1 y D3 fallan contra el código de antes; D2, que es componente
    nuevo, por mutación;
  - H1: con `MesasScreen` e `InspectorMesa` de antes fallan la tarjeta, el
    inspector y la tecla T sobre la mesa `por_cobrar`; la de la mesa ocupada
    pasa en los dos casos.
- **H29 compara contra el esquema real:** lo que sube, después de la misma
  puerta de la cola (`sinCamposDerivados`), contra las columnas de `ventas` en
  `supabase/local/esquema_base.sql`. Así también atrapa el siguiente campo de
  pantalla que se cuele. Otra igual cuida el insert del cobro.
- **Suite completa al final:** 96 archivos y 1473 pruebas. Lint en los 13 de
  base (y las 2 advertencias de siempre, en Turnos y el Reloj checador);
  formato y build en verde.
- **Sin medir:** cómo se ven el brillo, la fila de la ✕, la vista previa en
  oscuro, el interruptor y la cruz en la caja y en el teléfono. jsdom no hace
  layout: es el bloque F de la barrida.

### 4 · Lo que le toca a Chris

1. **`git push origin main`** (sube `fb6edca` y los ocho de aquí).
2. **Compilar y publicar** con `compilar.ps1` y `npm run publicar -- "<nota>"`.
   Nota propuesta: «Reimprimir el ticket ya no deja un aviso de error; el aviso
   de sincronizado ya no tapa la pantalla; con la cuenta impresa ya no se
   puede traspasar.»
3. **El bloque F** de la página «Barrida 0.3.3 de AZUL». Con él se cierra la
   fase 0.
