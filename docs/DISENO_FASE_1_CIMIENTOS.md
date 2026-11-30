# Diseño de la fase 1: cimientos (23-nov)

> **Movido del proyecto de claude.ai al repo el 30-nov**, porque describe
> código que ya existe. El estado que dice abajo es el de su fecha; lo que
> falte está en `claude/PENDIENTES_23-NOV_TODO_LO_QUE_FALTA.md`.

> **Estado: DISEÑO CERRADO el 23-nov** (decisiones de §6 respondidas por
> Chris). **PROGRAMADA el 23-nov**: siete commits (`a13ce8e` a `1b13698`, §8),
> más `681c9a5` que sube la versión a 0.3.3. En `main` de la máquina de Chris,
> sin subir a `origin`. Va dentro de la 0.3.3. Es la fase 1 de `PLAN_23-OCT_ORDEN_DE_ATAQUE.md`: tenant
> desechable, una sola función de autorización, el registro de acciones,
> `lib/Dinero.js` y el código muerto. Decidido el 23-nov: el tenant desechable
> vive en **Supabase local**, en la máquina de Chris.
>
> **Medido hoy sobre `main` (`7bb8c25`) y la base viva**, no heredado de la
> revisión del 13-nov.

## 0 · Por qué este orden

Las cinco piezas no tocan pantallas por fuera: un dueño no nota ninguna. Por eso
caben mientras se barre la 0.3.3 sin romper el criterio 1 del plan («no apilar
código nuevo sobre una versión sin comprobar»): no cambian nada de lo que la
barrida mide. Y todas son condición de algo que sigue: el tenant de las E2E y la
purga; la autorización única, del PIN de la fase 2; el registro, de la fase 3;
`Dinero.js`, del reporte de la fase 5.

## 1 · El tenant desechable en Supabase local

### 1.1 Lo que se midió: las migraciones no levantan la base desde cero

La primera migración del repo (`20260706224308_nominas_tipo_sueldo...`) hace
`alter table public.staff`, y **ninguna** de las 47 crea `staff`, `ventas`,
`restaurantes`, `configuracion`, `mesas` ni `recetas`. Esas tablas nacieron en
el panel de Supabase antes de que existieran las migraciones. Un
`supabase start` con el repo tal cual **truena en la primera migración**.
Anotado como H23 en la bitácora.

### 1.2 La propuesta

1. **Un esquema base sacado de la base viva**, que es la única fuente completa:
   tablas, columnas y valores por omisión, llaves, índices, RLS y políticas,
   funciones, triggers, permisos (`grant`/`revoke`) y la publicación de
   realtime. Sólo esquema, ningún dato de AZUL.
2. **Fuera del historial de migraciones**, en `supabase/local/esquema_base.sql`.
   Meterlo como migración desalinearía repo y base (repo 48, base 47), que es
   justo el hallazgo del 24-ago; y por `apply_migration` quedaría con el sello
   de hoy, después de las otras 47, en el orden equivocado.
3. **Un script `npm run base:local`** que levanta Supabase local y, en orden:
   el esquema base, **las 47 migraciones encima** y la plantilla con datos de
   prueba. Correr las 47 sobre un esquema que ya las tiene es, de regalo, la
   prueba de la regla «toda migración aguanta una segunda pasada», que hoy nadie
   comprueba. La que no la aguante sale ahí, en local.
4. **Los datos de prueba:** `plantilla_local.sql` (roles y configuración) más un
   archivo nuevo con lo que la plantilla deja fuera a propósito: un dueño, cinco
   empleados con PIN conocidos, tres mesas, diez recetas con su receta completa
   (sin cantidades pendientes) y dos zonas de producción. Datos inventados, nada
   de AZUL.
5. **Las E2E apuntan al local** con un `.env.e2e` (URL `http://127.0.0.1:54321`
   y la llave local, que es pública y fija). Con eso `flujo-pos` y
   `realtime-turnos` se pueden correr sin tocar AZUL. La regla de no correrlas
   contra AZUL sigue igual.
6. **`supabase/config.toml` no cambia** salvo lo que pida el script; el
   `major_version` ya es 17, como la base viva.

### 1.3 De dónde sale el esquema base

- **Opción A (la recomiendo): `supabase db dump --schema-only` desde la máquina
  de Chris.** Es el volcado oficial y exacto. Necesita la CLI de Supabase con
  sesión iniciada y la contraseña de la base. Lo corre Chris; Claude revisa el
  resultado y lo deja en el repo.
- **Opción B: reconstruirlo Claude desde el catálogo** con consultas de sólo
  lectura (`pg_catalog`, `pg_get_functiondef`, `pg_policies`). No depende de
  nadie, pero es más fácil que se escape un detalle (un `grant`, un valor por
  omisión), y ese detalle es justo el que no da error.

En los dos casos se valida igual: en la nube hay un Postgres 16 donde se carga
el esquema con los roles de Supabase simulados y se corren las 47 migraciones
encima. Lo definitivo es en la máquina de Chris, con Postgres 17.

### 1.4 Lo que necesita Chris

- **Docker Desktop** en Windows (Supabase local corre en contenedores). En la
  nube no hay demonio de Docker.
- La CLI de Supabase: en su carpeta de usuario hay `.supabase` y `supabase`, así
  que probablemente ya está. Sin medir.

## 2 · Una sola función de autorización

### 2.1 Lo que hay

Dos `buscarAutorizador` con firmas distintas:

- `lib/Autorizacion.js:43`, por objeto (`{staff, roles_permisos, pin, flag}`).
  Lo usan ModalCobro, el checador, el KDS, el cierre de turno, el cajón y el POS
  (reabrir cuenta).
- `lib/Descuentos.js:30`, posicional y sólo para `autoriza_descuentos`. Lo usa
  `DescuentoLineaModal`.

Revisan lo mismo (capacidad, empleado activo, `pin` o `pin_acceso`) con **una
diferencia**: la de Descuentos rechaza PIN de menos de 4 dígitos; la otra acepta
cualquiera que no esté vacío.

### 2.2 La propuesta

- **Una función pura**, la de `Autorizacion.js`, con el mínimo de 4 dígitos para
  todas (§6, decisión 3). La de `Descuentos.js` se borra y `DescuentoLineaModal`
  pasa a la única.
- **Y una puerta asíncrona para las pantallas**, `autorizar({ pin, flag })`, que
  hoy toma `staff` y `roles_permisos` del store y llama a la pura. **En la fase 2
  se cambia sólo su interior** (preguntarle a la caja o al servidor) y las siete
  pantallas no se tocan, que es lo que pide el plan. Si la puerta fuera síncrona
  hoy, en la fase 2 habría que reescribir las siete para esperar una respuesta.
- `sesionAutoriza` (la sesión ya tiene el mando y no pide PIN) se queda igual.

## 3 · El registro de acciones

### 3.1 Lo que hay

23 tipos de acción que se escriben en Auditoría, cada uno como texto suelto en
su pantalla (`COBRO_TICKET`, `DESCUENTO_PRODUCTO`, `KDS_PURGADO`…), más los dos
de Empleados que se arman con variable. Ninguna lista dice cuáles existen, cuál
es operativa o administrativa, ni qué capacidad exige.

### 3.2 La propuesta

**`lib/CatalogoAcciones.js`: el catálogo.** (El diseño decía `lib/Acciones.js`,
pero ese nombre ya lo tiene el catálogo de la paleta Ctrl+K.) Una entrada por acción, con su clase
(`operativa` o `administrativa`, las del censo del 21-oct), la capacidad que
exige si es administrativa, si pide motivo y si deja auditoría. **Las que hoy no
auditan entran con `audita: false`**, a la vista: permisos, configuración,
recetas, nómina, baja de empleado, borrar cliente, mesas, recepción y «se
terminó» (censo §4.7).

**La prueba, en dos niveles:**

- **Ahora:** una prueba que lee `src/` y falla si se escribe en Auditoría un tipo
  que no está en el catálogo, si el catálogo tiene uno que nadie escribe, si una
  administrativa no declara capacidad, o si esa capacidad no existe en
  `Permisos`. Con eso, **una acción nueva no entra sin decir de qué clase es**, y
  la deuda de auditoría queda contada en un solo sitio.
- **Con las fases 2 y 3:** las acciones pasan por `ejecutarAccion(id, …)`, que
  pide la autorización y escribe la auditoría solo, y la prueba comprueba que
  ninguna pantalla se los salte. No se hace ahora porque toca las mismas
  pantallas que la fase 3 rehace.

**Cambio de nombre, no de dato:** `EMISIÓN_OC`, `CANCELACIÓN_OC` y
`CANCELACION_COMANDA` mezclan acentos. **No se renombran**: hay filas viejas en
Auditoría con esos textos y los reportes las buscan así. El catálogo los registra
tal cual.

## 4 · `lib/Dinero.js`

### 4.1 Lo que hay

`dinero()` definida **6 veces** con el mismo cuerpo, `money()` en `Comanda.js`
(el ticket), **66 sitios** que escriben `minimumFractionDigits: 2` a mano y 27
archivos con `toLocaleString('es-MX'`. Algunos de esos son cantidades, no
dinero.

### 4.2 La propuesta

- **`formatoDinero(n)` en `lib/Dinero.js`**, con la salida **idéntica** a la de
  hoy: `$1,234,567.89`, y `null`, `undefined` o texto vacío como `$0.00`.
- **Sólo se cambia lo que es dinero**; las cantidades (`1,250 ml`) siguen con su
  formato.
- **Los negativos se quedan como hoy, `$-5.00`**, para que el cambio sea puro y
  no mueva nada que la barrida haya visto. Si se quiere `-$5.00`, es un commit
  aparte y visible (§6, decisión 4).
- **El ticket (`Comanda.js`) también pasa a `Dinero.js`**: es el papel que va al
  cliente y al reporte, y es donde más importa que no haya un segundo criterio.
- **Una prueba que falla si alguien vuelve a escribir el formato a mano** en
  `src/` fuera de `Dinero.js`.
- **`round2` no entra** (las dos variantes con y sin `Number.EPSILON`, revisión
  13-nov §4): cambia centavos en casos límite y pide su propia decisión.

## 5 · Código muerto

Medido hoy, sigue igual que el 13-nov:

| Qué | Líneas | Nota |
|---|---|---|
| `features/operacion/TurnoWidget.jsx` | 313 | sólo lo nombra el censo de Escape (`src/test/escape-en-los-cuadros.test.js`); se quita de ahí también |
| `features/operacion/usePropineroStore.js` | 129 | sin importadores |
| `core/types.js` | 83 | sin importadores |
| `features/inventario/useInventoryStore.js` | 41 | sin importadores |
| `framer-motion`, `recharts` | dependencias | sin import |
| `supabaseAdminAuth` (`api/supabase.js:19`) | 13 | segundo cliente que se crea al cargar y nadie usa |

Y lo repetido sencillo: `unir` (3 copias idénticas), las 23 líneas repetidas de
`Comanda.js` (paquete y descuento en ticket y pre-cuenta) y las 24 de
`RecuperarScreen` y `NuevaContrasenaScreen`. Las ~20 exportaciones sin uso que
marcó knip se revisan una por una al programar; las de `Navegacion.js` ya
cambiaron con la lotería.

## 6 · Decisiones (cerradas el 23-nov)

1. **Esquema base: lo saca Chris con la CLI** (`supabase db dump`), opción A.
2. **Docker Desktop: Chris ya lo tiene.**
3. **PIN mínimo de 4 dígitos para toda autorización**, no sólo descuentos: sí.
4. **Negativos en dinero:** se quedan `$-5.00` en esta fase (sin respuesta
   contraria; es la opción que no mueve nada visible).
5. **La puerta de autorización asíncrona desde ya:** sí.

## 7 · El orden de los commits

Un asunto por commit, cada uno con la suite completa, el lint en 13 y el build:

1. Código muerto y las dos dependencias.
2. `lib/Dinero.js` y sus sitios, con la prueba que impide el formato a mano.
3. `unir`, el bloque de `Comanda.js` y las dos pantallas de contraseña.
4. La autorización única y su puerta asíncrona.
5. El catálogo de acciones y su prueba.
6. El esquema base, el script `base:local`, los datos de prueba y el `.env.e2e`.

Los cinco primeros no dependen de ninguna respuesta salvo la 3, la 4 y la 5; el
sexto espera la 1 y la 2.

## 8 · Estado al cerrar la fase (23-nov)

| # | Commit | Qué | Control negativo |
|---|---|---|---|
| 1 | `a13ce8e` | Cuatro archivos muertos, `supabaseAdminAuth`, `framer-motion` y `recharts` | no aplica (borrado; suite y build en verde) |
| 2 | `9835344` | `lib/Dinero.js`, 60 sitios por codemod, regla que prohíbe el formato a mano | la regla falla con los archivos de antes |
| 3 | `f2e4ed5` | `unir` en `lib/Clases.js`, `renglonConImporte` en `Comanda.js` | mutar `renglonConImporte` tumba las pruebas del ticket |
| 4 | `f8d334b` | Una sola `buscarAutorizador` con PIN de 4, puerta `api/autorizar.js` async en las 7 pantallas | PIN de 3 falla contra el `Autorizacion.js` viejo; una puerta con copia del store falla la de baja |
| 5 | `c68c64a` | `lib/CatalogoAcciones.js` (27 auditadas, 10 con `audita: false`) y `src/test/acciones-registradas.test.js` | quitar una entrada, inventar un flag, cambiar el tipo de `Cajon.js` y una administrativa sin dueño: cada uno tumba su prueba |
| 6a | `0e17120` | La plantilla sin `precios_incluyen_iva`, que la base no tiene (H26) | la plantilla vieja truena en esa columna contra el esquema base |
| 6b | `1b13698` | `npm run base:local`, `npm run e2e:local`, esquema base, datos de prueba | `.env.e2e` vacío o con la URL de AZUL: se niega; con AZUL exportado en la terminal, el trabajador ve `PRUEBA-L1` y lo compilado no lleva la URL de AZUL (la versión con `loadEnv` sí la dejaba pasar) |

Suite: 90 archivos, 1447 pruebas. Lint en 13 errores (los de base). Build y
formato en verde. Medido en la base antes de subir el PIN mínimo: los 6
empleados de AZUL tienen PIN de 4 dígitos o más.

**Cambios al diseño al programar:**
- §1.2.3: el script **no** corre las 47 migraciones para levantar la base.
  Cinco viejas no aguantan la segunda pasada (H25), así que el esquema base ya
  las trae, el script sólo las **registra** y la segunda pasada se corre
  aparte, en una transacción que se deshace, con las cinco en una lista que
  sólo puede encoger.
- §1.2.5: `.env.e2e` no va al repo: lo **genera** `base:local` con la llave de
  la pila, porque la llave cambia con la versión de la CLI. Y las E2E locales
  tienen su propia configuración (`playwright.local.config.ts`) en vez de una
  variable que se pueda olvidar.
- La pila arranca desde `supabase/local/.pila/`, una copia de `config.toml` y
  de las funciones sin migraciones. Así no depende de cómo trate cada versión
  de la CLI las migraciones al arrancar, y el `config.toml` del repo no cambia.

**Medido sólo en la nube** (Postgres 16 con los roles de Supabase simulados):
el esquema, la plantilla y los datos entran; la segunda pasada da las mismas 5.
**Sin medir:** la corrida con Docker y la CLI de Chris, y que `supabase start`
sirva las Edge Functions (si el login por PIN no responde, `supabase functions
serve --workdir supabase/local/.pila` en otra terminal).

**Pospuesto:** el encabezado repetido de `RecuperarScreen` y
`NuevaContrasenaScreen` va con la rama de la marca, que cambia esas líneas.

**Falta, todo del lado de Chris:** `git push origin main`, `npm run base:local`
una vez para medirlo, y publicar la 0.3.3.
