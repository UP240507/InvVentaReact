# Instalar y publicar

> **Qué es:** lo que hay que hacer con las manos para publicar una versión e
> instalar InvVenta en un local: llaves del updater, impresora, teléfonos,
> red y los paneles de Supabase y Stripe. Juntado el 28-nov de cuatro
> documentos de agosto, **con su texto tal cual**: sólo bajaron un nivel los
> encabezados. Por eso cada parte conserva sus fechas y sus estados de
> entonces («pasó el 11-ago», «faltan tus llaves»); **ninguno es el estado de
> hoy**.
>
> No es todavía el manual del arranque acompañado. Ése sale de la fase 4, y
> este documento es su materia prima.
>
> **Lo pendiente de la parte 4** (los paneles) se lleva en
> `claude/PENDIENTES_23-NOV_TODO_LO_QUE_FALTA.md` §8; aquí se quedan los pasos.
> La Edge Function `registrar-restaurante` cita la parte 4 con su nombre de
> antes, `docs/PENDIENTES_MANUALES.md`, sección S.4.

1. Publicar una versión y las llaves del updater (antes `docs/CHECKLIST_ACTUALIZACIONES.md`)
2. Instalar la impresora térmica (antes `docs/CHECKLIST_IMPRESORA.md`)
3. Emparejar teléfonos con la caja, y la red del local (antes `docs/PRUEBA_PAIRING.md`)
4. Lo que se hace en los paneles de Supabase y Stripe (antes `docs/PENDIENTES_MANUALES.md`)

---

## 1 · Publicar una versión y las llaves del updater

<!-- Antes: docs/CHECKLIST_ACTUALIZACIONES.md -->

## Actualizaciones de la caja — lo que falta hacer TÚ

El código del auto-updater está puesto. Lo que queda **no se puede escribir
desde aquí**: son dos llaves que sólo debes tener tú y un archivo que hay que
publicar en cada versión.

---

### 1 · Generar las llaves de firma del updater (una sola vez)

> **Ojo, esto NO es el certificado de firma de código que decidiste no comprar.**
> Son cosas distintas y conviene no confundirlas:
>
> - **Certificado de firma de código** (el que cuesta dinero): le dice a
>   _Windows_ quién publica la app. Sin él sale el aviso azul de SmartScreen.
>   Sigue descartado, y sigue anotado que con flujo de dinero se reconsidera.
> - **Llaves del updater** (esto, gratis): le dicen a _la propia app_ que la
>   actualización viene de ti y no de alguien que se metió en medio. Sin ellas
>   el updater no arranca — y no debería: un updater sin firma es una puerta
>   para que cualquiera que controle la red instale lo que quiera en la caja.

```bash
npm run tauri signer generate -- -w ~/.tauri/invventa.key
```

Te va a pedir una contraseña. **Apúntala donde apuntas las cosas que no se
pueden perder.** Si pierdes la llave privada, los equipos ya instalados no
aceptarán ninguna actualización futura: hay que reinstalarlos a mano, uno por
uno, en cada restaurante.

Salen dos cosas:

- **La clave pública** — se pega en `src-tauri/tauri.conf.json`, en
  `plugins.updater.pubkey`, sustituyendo `PEGA_AQUI_LA_CLAVE_PUBLICA`. Va al
  repositorio; es pública a propósito.
- **La clave privada** (`~/.tauri/invventa.key`) — **nunca** al repositorio.

### 2 · Variables de entorno al compilar

**No se ponen solas.** Son variables del shell y hay que dárselas al build cada
vez. Tauri no las lee de ningún archivo, y **no deben ir a `.env`**: ese archivo
acaba en copias, en capturas y —el día menos pensado— en el repositorio.

Y no es que sin ellas el instalador salga sin firma: **con
`createUpdaterArtifacts: true`, el build FALLA.** Es a propósito. Un instalador
sin firmar que se publica sin que nadie se dé cuenta es peor que un error.

En PowerShell, **sólo para esta ventana** (que es lo que se quiere):

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$HOME\.tauri\invventa.key" -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "la-contraseña"
npm run tauri build
```

`TAURI_SIGNING_PRIVATE_KEY` admite **el contenido** de la llave o **la ruta** al
archivo. Se usa el contenido porque la ruta con `~` no la expande PowerShell y
el error que sale entonces —«no se encontró la llave»— manda a buscar en el
sitio equivocado.

**Si la llave no tiene contraseña, hay que poner la variable igual, vacía**
(`$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""`). Sin definirla, el proceso se
queda esperando una contraseña que nadie va a teclear y el build parece colgado.

Para no repetirlo cada vez, un `firmar.ps1` **fuera del repositorio** con esas
tres líneas. Fuera, no dentro: es el archivo que no puede acabar en GitHub.

### 3 · Publicar una versión

#### a) Subir el número — **en los tres sitios a la vez**

La versión vive en `package.json`, `src-tauri/tauri.conf.json` y
`src-tauri/Cargo.toml`. El 13-ago estaban en 0.0.0, 0.1.0 y 0.1.0: **ya se
habían separado sin que nadie lo notara**, porque separarse no rompe nada.

Y el día que importa, falla mal: el updater compara el número del `latest.json`
con el que Tauri metió DENTRO del instalador. Si te guías por un `package.json`
desfasado para nombrar el release, publicas un `latest.json` que dice una
versión sobre un instalador que por dentro dice otra — y las cajas no se
actualizan **sin dar ningún error**.

```bash
npm run version                # las enseña y avisa si no coinciden
npm run version -- 0.2.0       # las pone las tres
npm run version -- patch       # 0.1.0 → 0.1.1
```

#### b) Compilar

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$HOME\.tauri\invventa.key" -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "tu-contraseña"
npm run tauri build
```

Salen dos archivos en `src-tauri/target/release/bundle/nsis/`: el
`InvVenta_<version>_x64-setup.exe` y su `.sig`.

#### c) Generar el `latest.json`

```bash
npm run release -- "Corrige que el cajón no abría al cobrar con tarjeta."
```

Lee la versión y **la firma reales del último build** y escribe
`release/latest.json`. Se genera en vez de escribirse a mano porque la firma son
420 caracteres en base64: copiarla a mano es una errata esperando a ocurrir, y
el síntoma sería «la actualización no se instala» sin más pista.

**La nota va en el comando, y sin ella el script no escribe nada.** Es a
propósito: si fuera un campo que se edita en el archivo después, sería un paso
manual al final, y un paso manual al final es el que alguien se salta el día que
tiene prisa. Lo que se publicaría entonces es un aviso que dice «PON AQUI QUE
CAMBIO» en la pantalla de un restaurante.

**Esa frase la lee tu patrón, no un programador.** «Corrige que el cajón no
abría al cobrar con tarjeta» sirve; «fix: cola.rs abrir_cajon» no. Sale en el
aviso, encima de la explicación del mensaje de Windows:

```
Hay una versión nueva (0.2.1).

Corrige que el cajón no abría al cobrar con tarjeta.

Al instalarla, la caja se va a cerrar y volver a abrir sola.

Windows va a mostrar un aviso azul diciendo que no reconoce el
programa. Es normal y pasa en cada actualización: …
```

#### d) Publicar — con un comando

```bash
npm run publicar -- "Corrige que el cajón no abría al cobrar con tarjeta."
```

Hace la parte `c)` y la `d)` de una vez, y **cierra los tres agujeros por los
que se cuela un release roto sin dar error**: sube siempre los tres archivos,
nunca marca pre-release, y regenera el `latest.json` en el momento en vez de
confiar en el que haya en disco (que puede ser de la versión anterior, o
anterior a un recompilado, con lo cual la firma ya no cuadra).

Antes de publicar comprueba, y aborta si algo falla:

- que exista el instalador **de esta versión** y su `.sig`;
- que no queden commits sin subir — la etiqueta colgaría de un commit que
  GitHub no conoce;
- que ese release **no exista ya** — republicar el mismo número con bytes
  distintos es la peor divergencia posible;
- que la firma del `latest.json` sea la del `.sig` que va a subir.

Y después de publicar abre
`releases/latest/download/latest.json` y comprueba que sirve esta versión. Si
da 404 o sirve otra, lo dice: es el único paso que demuestra algo.

Requiere la CLI de GitHub, una sola vez:

```powershell
winget install GitHub.cli
gh auth login
```

**No compila.** Compilar necesita las variables de firma en el shell, y eso es
una decisión tuya, no un efecto secundario de publicar.

> **Sigue faltando instalar el `.exe` en la caja.** Publicar no instala nada, y
> ningún script puede hacer ese paso por ti.

#### d-bis) Publicar a mano — por si `gh` no está

**0. `git push` PRIMERO.** Un release cuelga de una etiqueta, y la etiqueta
apunta a un commit. Si el commit no está en GitHub, la etiqueta se crea sobre
algo distinto de lo que compilaste. Comprueba antes que no quedan commits
locales:

```bash
git status -sb        # la primera línea dice «ahead N» si falta pushear
git push
```

**1.** En el repositorio: pestaña **Releases** (columna derecha de la portada, o
`.../releases`) → **Draft a new release**.

**2. Choose a tag** → escribe **`v0.2.1`** (con la `v`) → aparece
**«+ Create new tag: v0.2.1 on publish»**, púlsalo. La etiqueta no existe
todavía; se crea al publicar.

**3. Release title:** `v0.2.1`.

**4. Descripción** — opcional, y **NO es la nota que ve el restaurante.** Son
dos textos distintos y conviene no confundirlos:

|                           | Quién lo lee                                            | De dónde sale            |
| ------------------------- | ------------------------------------------------------- | ------------------------ |
| Descripción del release   | quien entre a GitHub                                    | se escribe aquí          |
| `notes` del `latest.json` | **el dueño del restaurante**, en el aviso de actualizar | `npm run release -- "…"` |

**5. Attach binaries** — arrastra los **tres** archivos:

1. `InvVenta_<version>_x64-setup.exe`
2. `InvVenta_<version>_x64-setup.exe.sig`
3. `release/latest.json`

Espera a que las tres barras lleguen al final antes de publicar.

**6. Deja marcado «Set as the latest release»** y **NO marques «Set as a
pre-release»**. Es lo único de esta pantalla que puede romper el updater sin
avisar: el endpoint es `releases/latest/download/latest.json`, y GitHub excluye
las pre-releases de «latest». Con eso mal puesto, las cajas piden un archivo que
devuelve 404 y el botón dirá «no se pudo comprobar» sin más pista.

**7. Publish release.**

**8. Compruébalo** abriendo en el navegador:

```
https://github.com/UP240507/InvVentaReact/releases/latest/download/latest.json
```

Tiene que descargarse o mostrarse el JSON con la versión correcta. **Si da 404,
las cajas también lo van a recibir**, así que no des el release por bueno hasta
ver ese archivo.

> **El botón tiene que estar en la versión INSTALADA.** Es lo que casi se nos
> escapa el 13-ago: el updater estaba entero —plugin, llaves, endpoint, textos—
> y no había ningún botón que lo disparara. Publicar así habría dejado esa
> instalación sin forma de comprobar nada nunca: el botón de la versión
> siguiente no sirve, porque para llegar a ella hay que actualizar primero.

> **La primera publicación no actualiza a nadie, y está bien.** Si la caja tiene
> instalado 0.1.0 y publicas 0.1.0, el updater compara y no hay nada que hacer.
> Ésa es la línea de salida: la siguiente ya se actualiza sola.

### 4 · Lo que hay que probar antes de confiar

- [ ] Instalar la versión N en una máquina limpia.
- [ ] Publicar la N+1 y pulsar **Buscar actualizaciones** en
      **Ajustes → Hub e impresora** (sólo sale en la caja: el updater no existe
      fuera de Tauri y un botón que no hace nada es peor que ninguno).
- [ ] Sale el aviso **con el texto que menciona el aviso azul de Windows**. Ese
      texto es la mitad del trabajo: sin él, el cliente interpreta que la app
      está infectada y llama.
- [ ] Se instala, la caja se reinicia sola y **el hub vuelve a levantar**.
- [ ] **Las ventas sin subir siguen ahí después del reinicio.** Es lo que hay
      que mirar con más atención: una actualización que se lleve por delante la
      cola o el respaldo convierte una mejora en una pérdida de dinero.
- [ ] La impresora sigue configurada (el `hub.json` no se toca al actualizar).

---

### 5 · Por qué NO se busca sola al arrancar

El arranque de la caja es lo primero que pasa a las once de la mañana, y no es
momento de proponerle nada a nadie. La política acordada es **sólo
actualizaciones de seguridad, raras y avisadas**, así que un sondeo automático
sería ruido casi todo el año y, el día que sirva, llegará en mal momento.

Se busca a mano, desde Ajustes, cuando tú decidas. Está en
`src/lib/Actualizacion.js`.

### 6 · Por qué esto NO lo hace GitHub Actions (todavía)

Lo normal a partir de cierto tamaño es empujar la etiqueta y que un runner de
Windows compile, firme y publique solo. No se ha hecho, y la razón no es
técnica:

**La llave privada del updater tendría que vivir en los secretos de GitHub.**
Esa llave es lo único que le demuestra a la caja de un restaurante que una
actualización viene de nosotros. Hoy existe en una sola máquina. Ponerla ahí la
hace existir también en la infraestructura de otro — cifrada y con la práctica
habitual del sector, sí, pero existiendo.

Con un cliente y sin flujo de dinero, esa cesión no compra gran cosa: el paso
que de verdad cuesta —instalar el `.exe` en la caja— hay que hacerlo a mano
igual. `npm run publicar` ya quita los errores que ocurrían de verdad.

**Cuándo reconsiderarlo:** cuando haya varios restaurantes y publicar empiece a
doler, o cuando entre el certificado de firma de código (que también vive con
esta decisión). Mismo criterio que el certificado: se revisa cuando haya
ingresos.

---

## 2 · Instalar la impresora térmica

<!-- Antes: docs/CHECKLIST_IMPRESORA.md -->

## Checklist — TM-T20II

> **RESULTADO (11-ago-2026): ✅ pasó.** Los cuatro documentos salen correctos a
> 48 columnas en una TM-T20II real. Lo que costó no fue el código: fue el
> `Port Type = COM` por defecto del asistente del APD, que con una USB crea una
> cola que nunca imprime y no dice por qué. Ese paso es el que hay que vigilar
> en cada instalación en casa de un cliente.
>
> El checklist se conserva para la siguiente impresora, que será de otro modelo.

Partido en dos: **lo que se hace esta noche sin la impresora** y **lo que exige
tenerla delante**. Casi todo cae en la primera parte, y eso importa porque la
impresora es de un restaurante que trabaja y no se puede tener secuestrada una
mañana entera.

Si la parte A queda hecha, la B son veinte minutos.

### Dos reglas

**1. Si un paso falla, PARA.** No se sigue al siguiente. Casi todo el tiempo que
se pierde en una prueba de hardware se pierde depurando software contra un
problema físico.

**2. No se abre ninguna utilidad de configuración del dispositivo.** Un driver
no reconfigura la impresora; la utilidad de Epson sí. Ver «Qué puede y qué no
puede desconfigurarse», abajo.

### Quién hace esta prueba

**Chris, en su máquina, fuera de horas de servicio.** No mandarle el `.exe` al
patrón para la primera prueba con hardware:

- Nadie está delante cuando falle, y es la primera vez que ese binario toca una
  impresora.
- El instalador **no está firmado**: SmartScreen le va a decir que el programa es
  peligroso. Mala primera impresión para quien puede ser el primer cliente — y el
  certificado de firma es justo lo que sigue pendiente.
- Su computadora es probablemente **la de producción**, con la misma impresora.
  El riesgo que se quería evitar no baja: sube, y se corre a ciegas.

Al patrón se le enseña el **resultado**: papel impreso en la mano vale más que un
ejecutable que no sabe si instalar.

---

## PARTE A — Esta noche, sin impresora

### A1 · El inventario, antes que nada

**Este paso es el único que no se puede recuperar.** Si se instala primero y se
mira después, se perdió la línea base.

Abrir PowerShell (tecla Windows → `powershell` → Enter). **No hace falta
administrador.** Pegar el bloque entero:

```powershell
$antes = "$HOME\Desktop\impresoras-antes.txt"
& {
  "=== $(Get-Date) ==="
  "--- Impresoras ---"
  Get-Printer | Select-Object Name, DriverName, PortName, Shared | Format-Table -AutoSize
  "--- Predeterminada ---"
  Get-CimInstance Win32_Printer | Where-Object Default | Select-Object Name
  "--- Drivers ---"
  Get-PrinterDriver | Select-Object Name, Manufacturer | Format-Table -AutoSize
  "--- Puertos ---"
  Get-PrinterPort | Select-Object Name, PrinterHostAddress | Format-Table -AutoSize
} | Tee-Object -FilePath $antes
```

`Tee-Object` lo enseña en pantalla **y** lo guarda en el Escritorio.

- [ ] Corrido y archivo guardado.
- [ ] Anotada cuál es la **predeterminada**. Es lo que más fácil se cambia sin
      querer y lo que más rápido se nota.

> Si `Get-Printer` no existe (Windows viejo):
> `Get-CimInstance Win32_Printer | Select Name, DriverName, PortName`

### A2 · Instalar el APD

- [ ] **APD v5.13** — paquete `APD_513_T20II_EWM.zip`, de la lista de drivers de
      Epson. **No necesita la impresora conectada.**

Es el _Advanced Printer Driver_, no el básico. Esa es la diferencia que importa:
el APD expone la impresora al spooler de forma que se le puedan mandar bytes
ESC/POS **en crudo**. El básico la trata como impresora de documentos y maqueta
lo que le llega, que para nosotros es basura.

- [ ] Valores por defecto durante la instalación.
- [ ] Reiniciar si lo pide (mejor esta noche que mañana).

#### El asistente de registro, y la trampa que trae

Al final sale **«Register, Change and Delete EPSON TM Printer»**. Aquí sí hay que
tocar, y hay un valor por defecto que rompe la instalación en silencio:

> **`Port Type` viene en `COM`.** Eso es puerto SERIE. Con una TM-T20II por USB,
> guardar así crea una cola apuntando a `COM3:` que **nunca va a imprimir** — y
> el COM3 puede pertenecer a otro dispositivo. El baud rate, la paridad y el
> flow control que aparecen sólo tienen sentido en serie.

- [ ] **`Port Type` → `USB`.**
- [ ] **`Port` → `Auto setup`.** Resuelve el puerto cuando la impresora aparezca,
      así que **no hace falta tenerla conectada** para registrar la cola. Por eso
      este paso cabe en la parte A.
- [ ] **`Set as Default Printer` DESMARCADO.** Viene así; dejarlo. Cambiar la
      impresora predeterminada del equipo es de las cosas que más se notan.
- [ ] Dejar el nombre `EPSON TM-T20II Receipt`. Es el que va a aparecer en el
      desplegable del hub.
- [ ] **Save Settings** → sección 5 → **Next**.
- [ ] **No tocar «Test Print».** Sin impresora no significa nada.

La cola aparecerá en Dispositivos e impresoras marcada como sin conexión. Es
correcto: no hay aparato al otro lado todavía.

### A3 · Ver qué añadió el driver, él solo

```powershell
$driver = "$HOME\Desktop\impresoras-tras-driver.txt"
# ...volver a correr el bloque de A1 cambiando $antes por $driver...
Compare-Object (Get-Content $antes) (Get-Content $driver)
```

Lo que salga con `=>` es lo nuevo.

**Probablemente NO aparezca ninguna cola, y no es un fallo.** Con USB el puerto no
existe hasta enchufar la impresora, así que el driver queda disponible pero sin
cola. Lo que sí debe aparecer es el **driver de Epson** en la sección de
`Get-PrinterDriver`. Eso confirma que la instalación funcionó.

Separar esto de mañana evita mezclar dos cosas: lo que trae el APD y lo que nace
al conectar el aparato.

### A4 · Datos fiscales y RFC

- [ ] **Rellenar los datos fiscales** en Configuración: razón social, RFC,
      domicilio, teléfono. El ticket los lleva arriba desde el 6-ago; con los
      campos vacíos sale un hueco y no se sabe si es fallo de maquetado o falta de
      dato.

- [ ] **Corregir el RFC.** El de ejemplo es `ROGC010401AQ9` y la razón social es
      «Chávez Fernández Alberto». Un RFC de persona física empieza por las letras
      del apellido: debería empezar por `CAFA`. Va impreso en cada ticket — si se
      imprime mal mañana, se imprime mal en las cuatro pruebas.

### A5 · Probar el hub sin impresora

Todo esto funciona hoy y deja cerrado medio checklist.

- [ ] **Usar la app INSTALADA**, no `npm run tauri dev`. El camino al spooler es
      el mismo, pero el directorio de trabajo y los permisos no — y lo que va a
      correr el cliente es el instalador.

- [ ] **El paso B3, entero, esta noche.** Ajustes → Hub → Impresora →
      «USB / Windows» → desplegar «Impresora instalada». Con la cola ya
      registrada en A2, **`EPSON TM-T20II Receipt` tiene que salir en la lista**.
      Si sale, B3 está probado y mañana sólo queda enchufar e imprimir.

  > **No mandes a imprimir desde el hub esta noche.** Sin impresora el trabajo se
  > encola y falla cinco veces con espera creciente, y deja un fallido que luego
  > hay que descartar a mano. Para probar impresión hoy, usa el simulador (abajo).

  > **No intentes imprimir a «Print to PDF».** `WindowsRaw` manda ESC/POS en
  > crudo y ese driver espera un documento: va a fallar o sacar basura, y ese
  > fallo no dice nada sobre el código.

- [ ] **Imprimir de verdad, a disco.** Cambiar «Cómo se conecta» a **Simulador (a
      disco)** y mandar la Prueba, una pre-cuenta, un ticket y una comanda. Los
      bytes reales quedan en:

  ```
  %APPDATA%\app.invventa.pos\impresiones\
  ```

  Un `.escpos` por trabajo. Esto ejercita **app → hub → cola → transporte**: todo
  el camino menos el cable.

- [ ] **Ver el papel** con la previsualización, que devuelve el ticket como texto
      con el ancho aplicado. Ahí se juzga maquetado y acentos sin gastar rollo.

- [ ] **Los extras de la cola**, que tampoco necesitan impresora: encolar varios y
      ver que se serializan, y **reiniciar la app** para comprobar que los
      pendientes sobreviven en disco.

---

## PARTE B — Mañana, con la impresora

### B1 · La impresora sola, sin computadora

- [ ] **Autoprueba:** apagar, mantener pulsado **FEED**, encender sin soltar.
      Soltar cuando empiece a salir papel.

**Debe salir una hoja con su configuración** (modelo, firmware, interfaz).

> **Si NO sale:** el problema es la impresora, el papel o la corriente. Revisar
> rollo (el térmico imprime por una sola cara), tapa bien cerrada, alimentación.
> **Para aquí.** No hay nada que hacer en el software.

- [ ] **GUARDAR ESA HOJA.** Es la foto del «antes» del hardware. Ver B5.
- [ ] Anotar la **interfaz** que declara.

> **Si dijera Ethernet**, existe un atajo sin driver: `transporte.rs` implementa
> TCP directo al puerto 9100 (`TcpStream`, timeout de 3 s). Ajustes → Hub →
> «Red (IP, puerto 9100)», meter la IP, y saltar a B4.
>
> Poco probable en esta unidad: el 7-ago Windows la vio como **dispositivo
> desconocido**, y eso es síntoma de USB — una Ethernet ni siquiera habría
> aparecido como dispositivo.

### B2 · Conectar

- [ ] Conectar el USB y encender. Evitar hubs; puerto directo.
- [ ] Comprobar que aparece en **Dispositivos e impresoras** como impresora, no
      como «dispositivo desconocido».

> **Si sigue como desconocido:** el driver no la reconoció. Probar otro puerto
> USB y reinstalar el APD con la impresora ya conectada.
>
> **Para aquí.** Sin cola en Windows, `transporte.rs` en modo `WindowsRaw` no
> tiene contra qué escribir. No es un fallo del código.

### B3 · Que la app la vea

- [ ] Ajustes → Hub → «USB / Windows» → «Impresora instalada».
- [ ] **La TM-T20II tiene que aparecer en la lista.** No se teclea el nombre: se
      elige, justamente porque en Windows se llaman cosas como
      `POS-58 Printer(1)` y un espacio de más deja la caja muda sin decir por qué.
- [ ] Seleccionar y **Guardar**. Debe salir «Impresora: …».

### B4 · Imprimir, en este orden

De menos a más complejo, para que un fallo señale a un sitio concreto.

- [ ] **1. Prueba** → el camino entero: app → hub → cola → spooler → papel.
      **Si esto sale, lo demás son problemas de maquetado, no de conexión.**
- [ ] **2. Pre-cuenta** → datos reales de una mesa, sin folio de venta.
- [ ] **3. Ticket** → el que lleva los datos fiscales arriba. Aquí se juzga A4.
- [ ] **4. Comanda** → prueba el enrutamiento por zona, lo único que los otros
      tres no tocan.

- [ ] Guardar o fotografiar los papeles. Sirven para comparar al ajustar el ancho.

### B5 · Cerrar: demostrar que la impresora quedó igual

- [ ] **Segunda autoprueba** (FEED + encendido).
- [ ] Comparar con la hoja de B1.

**Si las dos hojas son idénticas, hay prueba física de que no se cambió nada en
el aparato.** Es el mismo truco que el `Compare-Object` de Windows, pero para el
hardware — y es lo que se le enseña al patrón si pregunta.

- [ ] En Windows: `Compare-Object` entre `$driver` y un tercer inventario. Lo
      único nuevo debería ser la cola de la TM-T20II.

---

### Lo que va a salir mal, y ya lo sabemos

**El papel saldrá correcto pero estrecho**, usando unos dos tercios del rollo.

`ANCHO` está fijo en **32 columnas** y la TM-T20II es de 80 mm, o sea **48**. El
diseño se hizo contra el ticket de 58 mm de referencia.

No se arregló a ciegas a propósito: hacerlo configurable sin poder ver el
resultado es escribir dos formatos y verificar cero. **Con el papel delante es
media hora.** Es el primer cambio de código después de esta prueba.

### Si hay que parar antes de terminar

**El paso B4.1 solo ya vale la sesión.** Imprimir la Prueba demuestra el camino
entero, que es lo único que nunca se ha comprobado. Lo demás es maquetado, y el
maquetado se sigue viendo con el simulador a disco.

Si toca dejarlo:

- [ ] Quitar la cola nueva si se instaló.
- [ ] Devolver la impresora predeterminada a la que estaba.
- [ ] Anotar en qué paso se quedó y qué se vio.

### Notas del README del APD

Del `APD5_README_EN.TXT`, lo que cambia algo:

- **La 5.11R1 arregló «USB-connected printer may not be recognized».** Es
  literalmente el síntoma del 7-ago: se conectó la TM-T20II y Windows no la
  detectó. No era el cable ni el código — era un bug conocido del driver. La 5.13
  lo lleva incluido.
- **Desinstalación limpia:** `APD_513_T20II.exe /uninstall`.
- **§3.7 — si la impresora se comparte por red entre varios equipos, todos deben
  usar la MISMA versión de APD.** No aplica a una USB que se lleva de un sitio a
  otro, pero sí si en el restaurante la comparten desde otra PC: conviene saber
  qué versión tienen antes de mezclar.
- El paquete instala también **StatusAPI** en
  `C:\Program Files (x86)\Epson\Advanced Printer Tool\`. No lo usamos —se
  escribe crudo al spooler— pero sale en el `Compare-Object`.

### Qué puede y qué no puede desconfigurarse

Hay dos configuraciones distintas y sólo una viaja con la impresora.

**El driver y la cola viven en cada computadora**, en el registro de esa máquina.
Instalar el APD en un equipo **no puede** tocar la cola de otro: no existe canal
por el que eso ocurra.

**Los ajustes internos viven en la impresora** —densidad, página de códigos,
cortador, emulación— y esos sí van con el aparato a donde se lleve. Sólo cambian
si se ejecuta la utilidad de Epson y se le escriben, o moviendo los DIP switches
físicos. Instalar el driver no la ejecuta.

De ahí la regla 2. Con eso, el hardware queda exactamente como estaba, y B5 lo
demuestra.

#### Para deshacer lo de Windows

**Lo limpio es el desinstalador de Epson**, que quita driver y StatusAPI de una
vez (README §3.2):

```
APD_513_T20II.exe /uninstall
```

Mejor que ir borrando la cola y el driver a mano. El README además da el orden
para recuperarse de un error de instalación: `/uninstall`, quitar la causa,
reinstalar.

A mano, si hiciera falta:

- Configuración → Bluetooth y dispositivos → Impresoras → la cola nueva →
  **Quitar**.
- `Get-PrinterDriver` para el nombre exacto y `Remove-PrinterDriver -Name "..."`
  (con el spooler sin trabajos).
- Devolver la predeterminada a la que estaba.

---

### Después

1. `ANCHO` configurable (32 / 48 columnas) — media hora con el papel delante.
2. Ajustes de maquetado que sólo se ven en papel.

Y anotar en `docs/PRUEBA_HARDWARE_FASE3.md` lo aprendido, para que la siguiente
impresora de otro modelo no empiece de cero.

---

## 3 · Emparejar teléfonos con la caja, y la red del local

<!-- Antes: docs/PRUEBA_PAIRING.md -->

## Cómo probar el emparejamiento (QR + dispositivos)

> **Lo importante primero: casi todo esto se prueba SIN impresora.** La única
> parte que necesita hardware es ver salir el papel. El QR, el emparejamiento,
> el registro de dispositivos y la revocación funcionan hoy con la caja y el
> navegador que ya tienes.
>
> Está ordenado de menos a más: cada bloque que pasa reduce lo que puede estar
> fallando en el siguiente.

---

### Bloque A · Sin nada (5 minutos)

```bash
npm test                     # 156 aserciones
cd src-tauri && cargo test   # 37 aserciones
cd ..
```

**Qué esperar:** todo en verde. Si `cargo test` falla, es la primera vez que se
compila `lib.rs` en tu máquina — mira el paso 0 de `PRUEBA_HARDWARE_FASE3.md`,
que lista los sospechosos por probabilidad.

---

### Bloque B · La caja sola (10 minutos, sin teléfono)

```bash
npm run tauri dev
```

**1. El hub arranca.** En la consola debe salir:

```
[hub] escuchando en http://192.168.x.x:3000
```

Apunta esa IP. Si dice `0.0.0.0`, el hub no encontró la interfaz de red — suele
pasar si solo tienes levantada una VPN.

**2. Abre `Sistema → Hub e impresora` (`/hub`).**

Debe verse: **Hub activo**, la dirección, y arriba un **QR**.

**3. La prueba más barata que existe: apunta el QR con la cámara del teléfono
sin abrirlo.**

El teléfono debe mostrar la URL completa, algo como
`http://192.168.1.7:3000/?token=a1b2c3d4…`. Con eso ya sabes que el codificador
QR funciona de verdad, contra una cámara real, y no solo contra mis pruebas.

- Si la cámara no reconoce nada: prueba a alejar el teléfono unos 20 cm; un QR
  de 220px pide algo de distancia. Si sigue sin leerse, dímelo — sería un fallo
  del codificador y tengo con qué diagnosticarlo.

**4. Emparejar sin teléfono.** En el navegador de escritorio (Chrome, no la
ventana de Tauri) abre la URL que te mostró la cámara.

**Qué debe pasar:**

- Carga la app, servida por la caja.
- **El `?token=` desaparece de la barra de direcciones** en cuanto carga. Eso es
  deliberado: un token en la URL acaba en el historial y en cualquier captura.
- Al volver a `/hub` en la caja, aparece un dispositivo nuevo en **Dispositivos
  emparejados**, con nombre tipo `Windows · Chrome` y "Activo ahora mismo".

Si el dispositivo NO aparece, el canje falló. Mira la consola del navegador: la
app pide `POST /hub/emparejar` y si eso da 401 el token del QR ya no es válido
(¿reiniciaste la caja? el token cambia en cada arranque — vuelve a `/hub` y usa
el QR nuevo).

**5. Imprime desde ese navegador.** Con el transporte en **Simulador**, pulsa
_Imprimir prueba_. El contador de **Impresos** debe subir, y deben aparecer
archivos `.escpos` en `%APPDATA%\app.invventa.pos\impresiones`.

**6. Revoca.** En la caja, pulsa **Revocar** en ese dispositivo. Vuelve al
navegador y pulsa _Imprimir prueba_ otra vez.

**Qué debe pasar:** deja de imprimir de inmediato, sin reiniciar la caja. Vuelve
a escanear el QR y recupera el acceso.

**7. La prueba que justifica todo el diseño.** Empareja **dos** navegadores
distintos (Chrome y Edge, o una ventana normal y una de incógnito). Revoca uno.

**El otro debe seguir imprimiendo.** Si los dos se caen, el token es compartido
y el registro de dispositivos no está haciendo su trabajo — dímelo.

---

### Bloque C · Con teléfono (10 minutos, sin impresora todavía)

**1. Conecta el teléfono al mismo wifi que la caja.** Es el requisito que más
veces se olvida: si el teléfono está en datos móviles, no ve la caja.

**2. Escanea el QR y abre el enlace.**

**Qué debe pasar:** carga la app completa —servida por la caja, no por la nube—
y el teléfono aparece en la lista de la caja como `Android · Chrome` o similar.

- **Si no carga:** firewall de Windows. Al primer arranque pregunta si permites
  `InvVenta` en redes privadas; si dijiste que no, hay que abrirlo a mano en
  _Firewall de Windows Defender → Permitir una aplicación_.
- **Si carga pero se ve rota:** el `dist` empaquetado está viejo. `npm run build`
  antes de `tauri build`.

**3. Corta el internet del local** (deja el wifi, desconecta el WAN del router) y
repite. Debe funcionar igual: el hub no necesita nube para servir la app ni para
imprimir.

---

### Bloque D · Ya con impresora

Aquí entra `PRUEBA_HARDWARE_FASE3.md`, que cubre el motor ESC/POS, la cola y los
reintentos. Lo único que añade el emparejamiento es que la comanda que manda el
teléfono debe salir **sin precios** y con el nombre de la estación en grande.

---

### Lo que NO va a funcionar todavía, para que no lo busques

- **mDNS.** Si el router rota la IP por DHCP, el QR viejo deja de servir y hay
  que volver a escanear el nuevo. Mientras tanto, **fija la IP de la caja en el
  router** — resuelve esto y también la tercera Redirect URL de Supabase para la
  recuperación de contraseña.
- **El KDS sin internet.** La comanda se imprime, pero la pantalla de cocina no
  la ve: el relay por WebSocket local es el ítem 3.6 y está declarado v2.
- **Rotar el token de emparejamiento a voluntad.** Hoy cambia solo al reiniciar
  el hub. Si el QR de la pared se compromete, reinicia la caja.

---

### Un fallo que corregí al escribir esto

La primera versión guardaba el token del QR y lo usaba tal cual para imprimir.
Funcionaba —salía el papel—, pero nadie llamaba a `/hub/emparejar`: la lista de
dispositivos se quedaba vacía, no había nada que revocar, y cada teléfono
acababa con el token de la **caja**, que es el de administración. Es decir,
cualquier teléfono emparejado podía revocar a los demás y reconfigurar la
impresora.

Ahora el token del QR se canjea por uno propio, y **si el canje falla no se
guarda nada**: es preferible que el teléfono no imprima y haya que volver a
escanear, a que se quede con permisos que no le tocan. El bloque B paso 7 es
justamente la prueba de que esto quedó bien.

---

_Escrito el 5-ago-2026._

---

### Requisitos de red del local (6-ago)

Tres cosas que **no se pueden resolver por código** y hay que dejar puestas al
instalar. Se descubrieron pensando el caso «el teléfono cambia de red».

#### 1 · Un amplificador de wifi debe ir en MODO PUENTE

El teléfono llega al hub por su IP en la LAN. Si el repetidor hace **NAT** y
coloca al teléfono en otra subred, esa IP deja de ser alcanzable y **no hay
arreglo posible desde la app**: mDNS —que es lo que resolvería el
descubrimiento— tampoco cruza subredes.

En modo puente el repetidor extiende la misma red y todo sigue funcionando sin
tocar nada.

#### 2 · La IP de la caja, fija en el router

Reserva de DHCP por MAC. Si el router se la cambia, los dispositivos
emparejados apuntan a una IP que ya no es la caja y hay que reescanear el QR de
`/hub`. Es lo que mitigará mDNS (3.3) cuando esté, pero la reserva es gratis y
no falla.

#### 3 · Qué pasa si un teléfono se va a datos móviles

Comportamiento esperado, **no es un fallo**:

- La app **sigue abriendo**: el service worker la tiene precacheada con
  `navigateFallback`, así que ni siquiera recargar la rompe.
- Se **sigue vendiendo**: las ventas van a Dexie y suben a Supabase por los
  datos móviles.
- **No se imprime.** El hub está en la LAN del local y por datos móviles no se
  llega. La barra de estado lo dice con todas las letras —«Sin conexión con la
  caja — no se puede imprimir»— y los avisos posteriores explican que la venta
  sí quedó registrada.

Lo que el mesero tiene que hacer es **acercarse**, y ése es exactamente el
mensaje que se le da. No hay nada que reintentar ni que configurar.

---

## 4 · Lo que se hace en los paneles de Supabase y Stripe

<!-- Antes: docs/PENDIENTES_MANUALES.md -->

## Pendientes manuales (dashboards, no hay forma de hacerlo por código)

Todo lo de esta lista está bloqueado por un panel de administración externo.
No es deuda técnica: es configuración que solo Chris puede hacer, y cada línea
dice qué pasa si no se hace.

> **Decisión de Chris (5-ago): esto se revisa TODO junto, casi al final.**
> No hace falta ir haciéndolos sobre la marcha; se van anotando aquí y se
> despachan en una sola sesión antes de lanzar. Este documento es la lista
> viva: cuando aparezca un pendiente manual nuevo, se añade aquí y no se
> interrumpe el trabajo por él.

### Índice rápido para esa sesión final

| # | Bloquea… | Minutos |
|---|----------|---------|
| S.1 | **Verificar** la recuperación de contraseña — pasos detallados abajo | 5 |
| S.2 | Nada: solo la imagen del correo | 10 |
| S.3 | Nada hoy; sube el listón de seguridad | 2 |
| S.4 | **Que se confirme el correo del dueño al registrarse** | 5 |
| S.5 | ⛔ **BLOQUEANTE de lanzamiento** — mitigado a mano mientras tanto | 30 |
| E.1 | Que el cliente cambie de plan o de tarjeta sin escribirte | 5 |
| E.2 | El IVA automático | 15 |
| E.3 | **El lanzamiento. Es el último paso, por definición.** | 30 |
| D.1 | Nada: son datos viejos, ya no se generan mal | 20 |

**La única con matiz: S.1.** No bloquea el lanzamiento *más adelante*, pero sí
impide **probar** el flujo de recuperación mientras tanto. O sea que el código
escrito el 29-jul se queda sin verificación en caliente hasta esa sesión final.
Es asumible —son 5 minutos y el motor tiene 34 aserciones—, pero conviene
saberlo: si algo falla ahí, se descubrirá tarde.

---

### Supabase — Authentication

| # | Qué | Dónde | Si no se hace |
|---|-----|-------|---------------|
| S.1 | **Redirect URLs** para el flujo de recuperación | Authentication → URL Configuration → Redirect URLs | Supabase manda el correo, el usuario pulsa el enlace y la redirección **falla**. El flujo entero queda inservible. |
| S.2 | **Plantilla del correo "Reset Password"** | Authentication → Email Templates | Llega el correo por defecto, en inglés y sin marca. Funciona, pero no parece de tu producto. |
| S.3 | **Leaked Password Protection** | Authentication → Settings | Se aceptan contraseñas ya filtradas en brechas conocidas. Es el único control de calidad de contraseña que de verdad aporta — la política del código solo exige longitud, a propósito. |
| S.4 | **Confirmación de correo del dueño** | Authentication → Providers → Email | Sin esto cualquiera se registra con un correo inventado y se queda sin forma de recuperar su cuenta. Ver abajo. |
| S.5 | **SMTP propio + dominio** ⛔ | Authentication → Emails → SMTP Settings | **Subió a bloqueante el 5-ago**, cuando se decidió confirmar el correo al registrarse: ahora un correo que no llega es un cliente que **no puede ni empezar el trial**. El SMTP por defecto de Supabase es de cortesía y va a unos pocos correos por hora; al pasar el límite no hay error visible, simplemente no llega nada. Hace falta proveedor propio (Resend, SendGrid) **antes de que se registre el primer cliente real**, no antes de cobrar.<br><br>**Mitigación acordada (Chris, 5-ago):** mientras tanto, las altas se hacen acompañadas —Chris exige al comprador un correo real en el momento de la venta— así que el volumen es de unas pocas al día y el SMTP de cortesía aguanta. Eso convierte S.5 en bloqueante de **lanzamiento abierto**, no de las primeras ventas.<br><br>**Lo que de verdad lo bloquea es un DOMINIO,** no elegir proveedor: sin dominio verificado, Resend solo envía a la dirección con la que se abrió la cuenta. Y el dominio hace falta igual para la landing (4.4) y para desplegar la app en web. |

#### S.4 — Confirmación del correo del dueño

**Historia corta: aquí me equivoqué dos veces y la segunda la descubrió una
prueba real. Vale la pena que quede escrito.**

- *Primer intento:* «quita `email_confirm: true`». Incompleto — `admin.createUser`
  es API de administración y **no manda ningún correo**.
- *Segundo intento:* «quítalo, manda el correo desde el front y **desactiva**
  *Confirm email*, así se puede entrar sin confirmar y solo se bloquea el pago».
  **Falso.** Chris lo probó: con la opción desactivada, Supabase **sigue sin
  dejar iniciar sesión** a una cuenta sin confirmar. El estado intermedio que yo
  daba por hecho —"sin confirmar pero usable"— no existe de forma fiable en
  GoTrue.

**Decisión final (Chris, 5-ago): se confirma al registrarse.** Y hay un
argumento a favor que yo había pesado mal: **verificar al pagar es peor para el
usuario**. Con el candado en el checkout, quien se equivoca al teclear su correo
se entera *después de dos semanas* de haber cargado su menú y sus precios. Al
registrarse se entera en el minuto uno, sin nada invertido.

**Configuración:**

| Pieza | Dónde | Estado |
|---|---|---|
| *Confirm email* **ACTIVADO** | Authentication → Providers → Email | **Manual, tuyo** |
| Sin `email_confirm` al crear el dueño | `registrar-restaurante` | ✅ hecho |
| `auth.resend({type:'signup'})` tras el alta | `RegistroScreen` | ✅ hecho |
| Aviso "confirma tu correo" en el alta | `RegistroScreen` | ✅ hecho |
| Login distingue "sin confirmar" y ofrece reenvío | `LoginScreen` | ✅ hecho |
| Candado de pago (redundante, se queda) | `create-checkout` | ✅ hecho |

El candado del checkout ya no es la defensa principal —si nadie entra sin
confirmar, nadie llega ahí sin confirmar— pero se deja: no estorba y cubre
cuentas creadas por otras vías.

**Pasos:**

1. Dashboard → *Authentication* → *Providers* → *Email* → **activar**
   *Confirm email*. (Sí, es lo que ya habías hecho al principio.)
2. `supabase functions deploy registrar-restaurante`
3. `npm run build`

**Cómo comprobar que quedó bien**, con un correo real:

- Das de alta un restaurante → la pantalla dice claramente que confirmes, con tu
  correo a la vista.
- Llega el correo. Pulsas el enlace.
- Ya puedes iniciar sesión.
- Si intentas entrar ANTES de confirmar, el login **no** dice "contraseña
  incorrecta": dice que falta activar la cuenta y ofrece reenviar el correo.

**Si el correo no llega, es S.5 y ahora es bloqueante.** Sin correo no hay alta
posible: el cliente no puede ni empezar el trial.

#### S.1 — Redirect URLs (paso a paso)

**Dónde:** Supabase → proyecto **Base de datos Azul** (`aorrfmxduefqwlrhfzzf`) →
*Authentication* → *URL Configuration*.

**Site URL:** `http://localhost:5173`
(Es el destino por defecto cuando no se manda `redirectTo`. Hoy no hay web
pública; cuando la haya, ésta pasa a ser el dominio de producción.)

**Redirect URLs — añade estas tres:**

```
http://localhost:5173/nueva-contrasena
http://192.168.*.*:3000/nueva-contrasena
http://10.*.*.*:3000/nueva-contrasena
```

**Por qué comodines y por qué así.** La caja recibe su IP por DHCP y cambia; con
la dirección exacta habría que reconfigurar el dashboard cada vez que el router
la rote. Supabase acepta comodines y **sus separadores son `.` y `/`**, así que
un `*` cubre un octeto y hacen falta dos. Se limita a los rangos privados
(`192.168.x.x` y `10.x.x.x`) y **al puerto y la ruta exactos**: no se usa `/**`,
que abriría cualquier ruta del hub como destino de redirección.

Las dos entradas de rango privado cubren la mayoría de routers domésticos y de
hotspot de teléfono. Si tu red usara `172.16–31.x.x`, añade también
`http://172.*.*.*:3000/nueva-contrasena`.

**Lo que NO hay que poner:** la dirección de la ventana de Tauri
(`tauri://localhost` o `http://tauri.localhost`). No existe fuera de la app, y
el código ya no la usa nunca — ver la nota de abajo.

#### S.2 — Plantilla del correo (paso a paso)

**Dónde:** *Authentication* → *Emails* → plantilla **Reset Password**.

Lo mínimo que cambia la percepción: asunto en español y el nombre del producto.
El cuerpo debe conservar `{{ .ConfirmationURL }}` tal cual — es lo que Supabase
sustituye por el enlace real.

```
Asunto:  Recupera tu contraseña de InvVenta

Cuerpo:
<h2>Recupera tu contraseña</h2>
<p>Pediste crear una contraseña nueva para tu cuenta de InvVenta.</p>
<p><a href="{{ .ConfirmationURL }}">Crear contraseña nueva</a></p>
<p>El enlace caduca en una hora y solo se puede usar una vez.
   Si no fuiste tú, ignora este correo: tu contraseña no cambia.</p>
```

**Ojo con el enlace de un solo uso:** algunos antivirus y filtros corporativos
"pre-visitan" los enlaces de los correos para escanearlos, y eso **consume** el
enlace antes de que el usuario lo pulse. Si aparece "el enlace ya no sirve" sin
que nadie lo haya usado, ése es el sospechoso.

---

### Stripe

| # | Qué | Dónde | Si no se hace |
|---|-----|-------|---------------|
| E.1 | **Activar Customer Portal** | Settings → Billing → Customer portal | La EF `customer-portal` está desplegada y BillingScreen la llama, pero Stripe devuelve error: el cliente no puede cambiar de plan ni actualizar su tarjeta sin escribirte. |
| E.2 | **Stripe Tax** | Settings → Tax | El IVA no se calcula automáticamente. Habría que facturarlo a mano. |
| E.3 | **Repetir todo en LIVE mode** | Products, Webhooks, Secrets | Los 5 prices, el endpoint del webhook y los secrets están en **test mode**. En LIVE no existe nada: el primer cliente real que intente pagar no puede. **Es el último paso antes de lanzar.** |

---

### Datos, no configuración

| # | Qué | Por qué |
|---|-----|---------|
| D.1 | Revisar las **nóminas de julio** ya calculadas | El arreglo de UTC del 27-jul cambió `lib/Nominas.diasTrabajados`: antes contaba los días en UTC, así que un turno de noche caía en el día siguiente. Las nóminas calculadas **antes** del arreglo pueden tener días trabajados de más o de menos. El código ya está bien; lo que hay que revisar son las filas viejas. |

---

### Ajuste en el teléfono (Android)

| # | Qué | Por qué |
|---|-----|---------|
| A.1 | Al conectarte al wifi del local **sin internet**, Android pregunta algo como *«esta red no tiene acceso a internet, ¿mantener conexión?»*. Hay que decir **sí / mantener**. | Si se dice que no —o si el ajuste *«cambiar a datos móviles automáticamente»* está activo—, Android enruta TODO por la red celular. La IP de la caja (`192.168.x.x`) deja de ser alcanzable y cualquier impresión da **failed to fetch**, aunque el wifi aparezca conectado. No es un fallo de la app: el teléfono decidió irse por otra puerta. |

**Cómo distinguirlo en 5 segundos:** abre `http://LA-IP-DE-LA-CAJA:3000/hub/salud`
en el navegador del teléfono. Si responde un JSON, la red está bien y el
problema es de la app. Si no responde, es el enrutamiento del teléfono.

---

*Actualizado: 5-ago-2026.*
