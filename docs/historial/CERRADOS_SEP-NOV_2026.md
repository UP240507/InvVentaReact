# Cerrados de septiembre a noviembre de 2026

> **Cerrados.** Cinco documentos del proyecto de claude.ai (`claude/`) que ya
> cumplieron: el plan de octubre (ejecutado y barrido en la 0.3.2 y la 0.3.3),
> la plantilla de bebidas que se cargó en AZUL el 10-oct (**la base manda**
> sobre ella), la fecha de vencimiento del 26-sep (desplegada), y las dos
> revisiones de noviembre que prepararon la fase 1 y la barrida. Juntados el
> 30-nov **con el texto tal cual**: sólo bajaron un nivel los encabezados. Cada
> parte empieza con `Antes: claude/<nombre>.md`. Lo que dejaron abierto está
> en `claude/PENDIENTES_23-NOV_TODO_LO_QUE_FALTA.md`.

- `PLAN_07-OCT_EXTRAS_Y_BEBIDAS.md`: Plan: extras con precio, recetas plantilla y carga de bebidas
- `PLANTILLA_BEBIDAS_AZUL.md`: Plantilla de bebidas de AZUL
- `DECISION_26-SEP_LA_FECHA_QUE_FALTA.md`: La fecha de vencimiento que se puede borrar sola
- `REVISION_13-NOV_CODIGO_MUERTO_Y_REPETIDO.md`: Revisión de código: muerto, repetido y tamaño (13-nov)
- `BARRIDO_14-NOV_CODIGO_Y_BASE.md`: Barrido de código y base (14-nov)

---

<!-- Antes: claude/PLAN_07-OCT_EXTRAS_Y_BEBIDAS.md, en el proyecto de claude.ai -->

## Plan: extras con precio, recetas plantilla y carga de bebidas

> 06-oct-2026, noche. Actualizado el 07-oct con las ramas `sustituir-insumo` y `varios-insumos`, el 09-oct con los cafés y la carta de la tarde (`carta-tarde`) y el 10-oct con el turno por corte (`turno-por-corte`).

### 1 · Estado

| Pieza | Estado |
|---|---|
| Migración `20261007033046_verificar_total_venta_descuento_pct` | **Aplicada en AZUL** |
| Migración `20261007033330_verificar_total_venta_precio_extras` | **Aplicada en AZUL** |
| Migración `20261010021608_recetas_precio_vespertino_y_carta` | **Aplicada en AZUL** el 09-oct (ver §8) |
| Migración `20261011011135_configuracion_franja_por_corte` | **Aplicada en AZUL** el 10-oct (ver §9). Nace apagada en todos los locales |
| Código (13 commits) | En `main` 0.3.1 |
| Commit 14 · opción que sustituye | Rama `sustituir-insumo` (`9c0b3ec`). **Sin unir** |
| Commit 15 · opción con varios insumos | Rama `varios-insumos` (`72b3e0b`), encima de la 14. **Sin unir** |
| Commit 16 · carta de la mañana y de la tarde | Rama `carta-tarde` (`6c78fcd`), encima de la 15. **Sin unir** |
| Commit 17 · la tarde empieza con el primer corte | Rama `turno-por-corte` (`7863da9`), encima de la 16. **Sin unir** |
| Encender el turno por corte en AZUL | **Pendiente** (§3 paso 5) |
| Carga del menú de bebidas como plantilla | **Pendiente**: esperando confirmación en el restaurante |
| Conversión de los insumos de AZUL a g y ml | **Pendiente**: cambio de datos, ver §5 |

Las cuatro migraciones son compatibles con la app instalada hoy. **El código tiene que ir antes que la carga del menú** (commit 6).

Nota: el primer intento de la prueba en caliente del 07-oct gastó un valor de la secuencia de `ventas.id`. Queda un hueco en el id (no en el folio). Es inofensivo. Las pruebas del 09-oct usaron ids explícitos y no gastaron secuencia.

### 2 · Los 17 commits

| # | Qué hace |
|---|---|
| 1 | `opcionesElegidas` lee `precio_extra` (antes leía `precio`, que no existe: los extras habrían salido gratis) |
| 2 | Los extras suman precio y descuentan su insumo (`lineaConOpciones`, `baseDeLinea`). El botón muestra el precio al mesero |
| 3 | Ticket y pre-cuenta imprimen «Shot extra +$15.00». La comanda de cocina sigue sin precios |
| 4 | Migración: el trigger reconoce el descuento `pct` del cliente |
| 5 | Migración: el cotejo de catálogo descuenta `precio_extras` |
| 6 | **Una receta sin insumos no descuenta nada.** Antes descontaba el producto con su mismo id (Pizza = 2 = Queso Manchego), y con modificador mandaba la firma de línea a la RPC, que revienta con 22P02 y deja la venta entera en dead-letter |
| 7 | Renombra las dos migraciones a la versión con la que quedaron en la base |
| 8 | Reglas de plantilla en `lib/Recetas.js`: cantidades pendientes, porción sospechosa, volver a agregar reemplaza |
| 9 | Recetas: la cantidad se edita en su lugar; Enter salta a la siguiente sin guardar; aviso de porción sospechosa; filtro **Pendientes** |
| 10 | Quita un import sin usar de la prueba |
| 11 | Unidades de fábrica: **g, ml y pz** (también en `plantilla_local.sql`) |
| 12 | `lib/Costos.js`: el costo por ml y por g ya no se redondea a centavos al recibir |
| 13 | Inventario legible en ml y g: Mermas dice en qué unidad se captura y el stock sale con separador de miles |
| 14 | Una opción de modificador puede **sustituir** un insumo de la receta (Deslact/Light en todas las bebidas). Suite 1303 de 1303 |
| 15 | Una opción de modificador puede **descontar varios insumos** (Tres leches = leche + evaporada + condensada; Soda Mix = dos frutas). «+ Otro insumo» en la pantalla. Suite 1317 de 1317 |
| 16 | **Carta de la mañana y de la tarde** (§8): precio de tarde y carta por receta, caja filtrada por la carta vigente, migración del cotejo. Suite 1337 de 1337 |
| 17 | **La tarde empieza con el primer corte de caja** (§9), con hora de respaldo; **sin mesas abiertas no hay corte**. Suite 1355 de 1355 |

Lint: los mismos 13 errores que ya había, ninguno nuevo. Cada prueba nueva se comprobó fallando contra el código anterior (mutaciones).

### 3 · Pasos en la computadora

Los commits 14 a 17 están en la compu, aplicados con `git am`; los blobs coinciden con los probados en la nube. Los candados que dejaba `git am` se limpiaron el 09-oct; el 10-oct ya no dejó ninguno (permiso de borrado concedido en la sesión).

1. Unir: `git checkout main && git merge --ff-only turno-por-corte` (trae 14, 15, 16 y 17).
2. Subir: `git push origin main`.
3. Si 0.3.1 ya se compiló y publicó, subir a **0.3.2** en los cinco sitios antes de publicar.
4. **No volver a aplicar las migraciones**: ya están en la base y los archivos llevan su versión.
5. **Encender el turno por corte en AZUL:** Configuración → Turnos → «La tarde empieza con el primer corte de caja». Las franjas ya están encendidas y la hora está en 16:00, que con esto pasa a ser la hora de **respaldo** (si un día no hay corte, la tarde empieza a las 4, cuando abren los días sin horario corrido). No hace falta cambiarla.
6. Prueba en campo, en este orden:
   - Un latte con «Tipo de leche» y un extra con precio: carrito, pre-cuenta, ticket y venta en la base dan el mismo total.
   - Reabrir la línea para ponerle nota: el precio NO sube otra vez.
   - Deslactosada en un latte: en `movimientos` sale leche deslactosada en la cantidad de la receta y NO sale leche entera.
   - Una opción con dos insumos: salen los dos, una sola vez cada uno.
   - Una receta sin insumos con modificador: se vende, se cobra y la venta NO aparece en dead-letter.
   - **Corte con mesa abierta:** el cuadro de cierre dice qué mesas están abiertas y el botón «Confirmar Cierre» no se activa.
   - **Carta por corte:** a las 2:15, sin corte, la caja sigue con la carta y los precios de la mañana. Al hacer el corte, en todas las cajas conectadas cambia a la de la tarde de inmediato. La venta cobrada después lleva `franja = vespertino`.
   - **Carta:** agua de fruta con precio de tarde 38 cobra 34 antes del corte y 38 después; sin divergencia de precio en la venta.
   - Recetas, Recepción y Mermas como en la lista anterior.

### 4 · Carga del menú como plantilla

Idea de Chris (06-oct): subir todas las recetas con sus ingredientes y la **cantidad en 0**, y que el dueño las llene desde Recetas → filtro «Pendientes». Una cantidad en 0 no mueve inventario; la receta vende y cobra normal.

Base: `Catalogo_bebidas_AZUL.xlsx` (02-oct) y las tarjetas de la barra (06-oct). **Nada se carga hasta que la barra confirme.** El SQL se prepara para revisión antes de aplicarlo. El Excel ya quedó atrás (§6): el SQL se arma desde las respuestas. Con el commit 16, la plantilla ya puede llevar `precio_vespertino` y `franja_carta` por receta: falta la carta de la tarde con sus precios.

| Paso | Qué entra | Qué hace falta |
|---|---|---|
| 1 · Plantilla | Insumos nuevos en g, ml y pz. Recetas con precio de carta (y de tarde), carta de cada una, grupos y extras con precio, e ingredientes en 0. Correcciones: Capuchino Natural a $62 y sin leche en la receta; «Extras» deja de ser obligatorio | Precios vigentes de mañana y tarde. Fuera por ahora: Rusa |
| 2 · Cantidades obvias | Agua mineral, botellín, refrescos y Cherry Cola: 1 pz; vaso de leche 300 ml; tetera Carnation 100 ml; tés 1 bolsita; Baileys y rompope del gourmet 50 ml | — |
| 3 · Las llena el dueño | Todo lo demás, desde la pantalla | Las tarjetas sirven de guía, pero varias cambiaron |

Preparaciones (café, jugos exprimidos, concentrado de jamaica): no hay subrecetas (decisión del 14-ago), así que se descuenta la materia prima. Los jugos se exprimen en el local: se descuenta la fruta en g.

### 5 · Unidades: g, ml y pz (decisión de Chris, 06-oct)

La unidad más pequeña de cada cosa, como regla general para cualquier local. Caja, bolsa y paquete son cómo se compra, no cómo se consume: van en el empaque de la línea de compra (`lib/Empaques.js`). Excepción natural: lo que se compra y se usa por pieza (canela en vara) va en pz.

Queda para después: contar en físico sigue siendo en la unidad base (12 cartones = 12,000 ml). Llevar el empaque a Mermas y al conteo es el siguiente paso, cuando AZUL empiece a contar.

**Pendiente, cambio de datos:** los 10 insumos de prueba de AZUL están en kg, lt, pza, Bolsa y caja. Puede salir más limpio darlos de alta de nuevo en la carga de la plantilla y archivar los viejos. Se decide al preparar ese SQL.

### 6 · Respondido el 07, 09 y 10-oct

**Bebidas de la mañana**
- **Fuente:** sólo las bebidas de la carta. El Smoothie clásico queda con los 3 sabores de la carta.
- **Deslact/Light (+$6) también en fríos**, con la opción que sustituye (commit 14). Un solo grupo «Tipo de leche».
- **Las -adas** llevan agua mineral.
- **Agua de fruta** ($34 en la mañana, **$38 en la tarde**) y su jarra: grupo obligatorio «Sabor del agua» con fresa, limón, sandía, papaya, mango, guayaba y jamaica.
- **Refrescos:** Coca-Cola, Coca-Cola sin azúcar, Sprite, Fanta, Sidral y Fresca.
- **Decoración y hielo:** van en cada receta con cantidad pendiente; la porción sale del consumo tras la sombra.

**Jugos**
- **Elixir:** como la carta. **Jugo Combinado:** 2 o más frutas. **Jugo Frutopía:** $47; smoothie $68. **Detox y Frutopía naranja:** pendiente.

**Bebidas frías**
- **Café de los fríos:** cargas de café frío; los que llevan espresso usan cargas de la máquina.
- **Moka:** sólo moka oscuro (chocolate Abuelita).
- **Frappuchino Gourmet:** un solo producto con grupo de sabor (cajeta, Baileys, rompope, tres leches). Baileys y rompope ≈50 ml. Tres leches: leche, evaporada, condensada y café; hay que afinarla.
- **Sodas italianas:** «como frappés, pero a base de jugo y fruta». **Sin jarabes.** Agua mineral y hielo; cada sabor lleva su fruta y su jugo exprimido. Una sola receta con sabores como opciones.
- **Chocolate helado:** receta aparte. Poco hielo, una cucharada de Abuelita, media de azúcar. Sin frappease.
- **Chai frappé:** Carnation, azúcar, vainilla, canela y leche. **No lleva té.** El caliente es igual sin azúcar.

**Bebidas calientes**
- **Gourmet caliente:** igual que el frío, sin azúcar. El grupo «Sabor gourmet» sirve para los dos.
- **Tres cafés:** espresso, goteo y olla.
- **Espresso:** por taza. Americano espresso = media taza de espresso + media de agua. Capuchino y latte = tetera de 100 ml. **El maneral es la intensidad, no la medida.** Carga doble = +$12. Dirty chai = chai + carga de espresso como extra.
- **Goteo** = americano regular o descafeinado, mismo precio, **refill**. 6 cucharadas al ras por ≈3.5 L; 5 a 8 L al día.
- **Café de olla**, con **refill**. Casi siempre dos ollas al día (20 o 25 L) con la misma receta por olla: 400 g de café, 340 g de piloncillo, 1.5 tabletas de Abuelita (≈135 g), 1 vara de canela (pz), ≈22 ml de vainilla; el cardamomo no se inventaría.
- **Goteo y olla se descuentan por promedio:** ingredientes del día ÷ ventas del día; se afina con la sombra. A futuro: botón «registrar lote».

**Turnos (10-oct)**
- En AZUL **nunca se hace corte hasta acabar el turno**.
- **Con mesas abiertas no se deja hacer el corte**: el sistema tiene que quedar limpio.

Siguen abiertas: gramos por cucharada del goteo; espresso en gramos (o kilos de grano por semana); ventas promedio al día de americano y de olla; Jugo y Smoothie Verde; la Rusa; Detox y Frutopía naranja; afinar el tres leches; **la carta de la tarde con sus precios**.

### 7 · Preguntas originales para la barra

1. Tarjetas que no están en la carta: Romani Ice, Frappé de Mazapán, Smoothie Piña Colada, Fresa Colada, Cherry White, Smoothies de Cereza, Guayaba y Plátano. ¿Se venden y a qué precio?
2. ~~Smoothie clásico~~ 3 sabores.
3. ~~Frappé gourmet~~ (§6).
4. ~~Aguas~~ (§6).
5. Jugo y Smoothie Verde: hay correcciones a mano. ¿Cómo quedan?
6. ~~Deslact/Light en fríos~~ Sí.
7. ~~Decoración~~ Se inventaría todo.
8. ~~Refrescos~~ (§6).

### 8 · Carta de la mañana y de la tarde (09-oct)

**El caso:** AZUL cambia de carta a las 2:00. Algunas bebidas cuestan distinto en la tarde (agua de fruta 34 → 38) y la carta tenía todo revuelto. Con horario corrido el cambio es a las 2:00; sin horario corrido, los desayunos terminan a la 1:30 y las comidas empiezan a las 4:00, y entre medio el restaurante está cerrado.

**Decisiones:**
- Se cuelga de las **franjas** que ya existían (`franjas_activas`, `franja_corte`, `lib/Franjas.js`). Apagadas, todo funciona como antes.
- `recetas.precio_vespertino` (null = mismo precio todo el día) y `recetas.franja_carta` ('matutino', 'vespertino' o null = todo el día). Una columna y no listas de precio: es el único caso real.
- **El precio se fija al pedir la línea, no al cobrar.** Una línea de tarde lleva id `<receta>::tarde` y `receta_id`, para no fundirse con la de la mañana.
- La caja se refresca cada 30 s, y al instante cuando llega un corte (§9).
- El cotejo del servidor acepta el precio normal **o** el de la tarde, sin mirar la hora. Si no cuadra con ninguno, se apunta con los dos precios del catálogo.
- En Recetas, «Se vende en» y «Precio en la tarde» sólo se ven con las franjas encendidas. «Sólo en la mañana» no guarda precio de tarde.

**Verificado en la base tras aplicar:** sello `20261010021608`; md5 de la función viva = archivo (`66c0d69f…`); permisos sólo `postgres` y `service_role`; prueba en caliente que se deshizo sola (sobre otro local de prueba, no AZUL); no quedó ninguna fila de prueba.

### 9 · La tarde empieza con el primer corte de caja (10-oct)

**El caso:** propuesta de Chris. Con el corte a una hora fija, una mesa del desayuno que se alarga pasadas las 2 empezaba a pedir con precios de la tarde y dejaba de ver los desayunos. Además el reporte contaba en la tarde ventas cuyo dinero entró al cajón de la mañana.

**Decisiones:**
- `configuracion.franja_por_corte` (apagado por defecto). Encendido, **la tarde empieza con el primer corte de caja del día**; si ese día no hay corte, `franja_corte` es la **hora de respaldo**. AZUL la deja en 16:00.
- Sólo cuentan turnos **abiertos y cerrados ese mismo día**: el turno de la noche que corta a las 0:30 no pone el día siguiente en la tarde. Los `cerrado_forzado` no cuentan.
- Sin hora mínima: AZUL confirmó que nunca corta antes de acabar el turno. **Un local que corte a media mañana no debe encender esto** (está dicho en `docs/DISENO_TURNOS.md` §8).
- La regla vale para todo lo que estampa franja (ventas, gastos, recepción, ajustes, mermas) y para la carta. Reporte, carta y cajón dicen lo mismo.
- **Con mesas abiertas no hay corte**, en el cuadro de cierre y en `cerrarTurno` del store. Aplica siempre, no sólo con el ajuste: el aviso que había ya lo pedía.
- La carta cambia en cuanto el corte llega por tiempo real, sin esperar el refresco de 30 s. Un aparato sin internet se entera al reconectarse; mientras, sigue con la mañana, que es lo seguro.

**Verificado:** migración con sello `20261011011135`, columna `boolean not null default false`, ningún local encendido. Suite 1355 de 1355; las mutaciones de cada regla (mismo día de apertura, corte posterior, `cerrado_forzado`, reloj de la carta, botón y store) las detectan.

---

<!-- Antes: claude/PLANTILLA_BEBIDAS_AZUL.md, en el proyecto de claude.ai -->

## Plantilla de bebidas de AZUL

> **Aplicada en AZUL la noche del 10-oct-2026** (confirmada por Chris). Ids fijos: insumos 7000000000001–087, grupos 7100000000001–021, recetas 7200000000001–084. Verificado en la base: 87/21/84, sin huérfanos (insumos, grupos ni opciones), 28 sólo mañana, 18 sólo tarde, 30 con precio de tarde. Los 7 platillos y 10 insumos de prueba siguen intactos (archivarlos es decisión pendiente). Volver a correr el SQL no duplica ni pisa nada (`on conflict do nothing`).
>
> Cambios del 10-oct tras la revisión: frappés y Vanilla Sky con café de máquina; goteo y olla, mismo café; agua mineral individual sin cantidad (varía 600/355/275 ml); dirty chai = carga extra +$12; jugo combinado con cualquier fruta; **jarabe natural** como insumo propio (sangría natural 50 ml, clericot); sin granillo; **Hershey** en Frappé Moka, Selva Negra, Chocolate helado y malteadas de Oreo y chocolate.

> Generada el 10-oct-2026. 87 insumos, 21 grupos, 84 recetas. Nada está cargado en la base. «—» = cantidad pendiente (entra en 0 y se llena desde Recetas → Pendientes).


### Café caliente

| Receta | Precio | Tarde | Carta | Insumos | Grupos | Nota |
|---|---|---|---|---|---|---|
| Americano | 41 |  | Mañana | Café molido (goteo y olla) — | Descafeinado | Goteo con refill: la porción sale de lotes ÷ ventas. |
| Refill de americano | 26 |  | Mañana | Café molido (goteo y olla) — | Descafeinado |  |
| Café de olla | 44 | 45 | Las dos | Café molido (goteo y olla) —, Piloncillo —, Chocolate Abuelita —, Canela en vara —, Saborizante de vainilla — |  | Lote por olla: 400 g café, 340 g piloncillo, ≈135 g Abuelita, 1 vara, ≈22 ml vainilla; porción = lote ÷ ventas. |
| Americano Espresso | 47 |  | Las dos | Café en grano (espresso) — | Carga extra de espresso |  |
| Capuchino Natural | 62 | 65 | Las dos | Café en grano (espresso) —, Leche Entera — | Carga extra de espresso, Tipo de leche, Extra chantilly, Tetera |  |
| Capuchino Moka | 68 | 70 | Las dos | Café en grano (espresso) —, Leche Entera —, Chocolate Abuelita — | Carga extra de espresso, Tipo de leche, Extra chantilly, Tetera |  |
| Capuchino Sabores | 68 | 70 | Las dos | Café en grano (espresso) —, Leche Entera — | Sabor, Carga extra de espresso, Tipo de leche, Extra chantilly, Tetera |  |
| Capuchino Gourmet | 75 |  | Las dos | Café en grano (espresso) —, Leche Entera — | Sabor gourmet, Carga extra de espresso, Tipo de leche, Extra chantilly, Tetera | Como el frío, sin azúcar. |
| Latte | 63 | 65 | Las dos | Café en grano (espresso) —, Leche Entera — | Miel y canela, Carga extra de espresso, Tipo de leche, Extra chantilly, Tetera |  |
| Espresso | 42 | 45 | Las dos | Café en grano (espresso) — | Estilo del espresso, Carga extra de espresso |  |

### Chocolate y té

| Receta | Precio | Tarde | Carta | Insumos | Grupos | Nota |
|---|---|---|---|---|---|---|
| Chocolate caliente | 64 | 65 | Las dos | Chocolate Abuelita —, Leche Entera — | Malvavisco, Tipo de leche, Extra chantilly, Tetera |  |
| Té caliente | 47 | 55 | Las dos | — | Tipo de té |  |
| Chai latte | 79 | 80 | Las dos | Leche evaporada Carnation —, Saborizante de vainilla —, Canela molida —, Leche Entera — | Carga extra de espresso, Tipo de leche | Sin té. Igual que el frappé sin azúcar. Dirty chai = carga extra de espresso. |
| Chocolate helado | 68 |  | Las dos | Chocolate Abuelita —, Azúcar —, Leche Entera —, Hielo —, Jarabe de chocolate Hershey — | Tipo de leche, Extra chantilly | 1 cucharada de Abuelita, ½ de azúcar, poco hielo. |
| Chai frappé | 82 |  | Las dos | Leche evaporada Carnation —, Azúcar —, Saborizante de vainilla —, Canela molida —, Leche Entera —, Hielo — | Carga extra de espresso, Tipo de leche | Sin té. |
| Té shake helado | 71 |  | Las dos | Té Verde 1 pz, Naranja —, Limón —, Hielo — |  |  |
| Té helado | 57 |  | Las dos | Hielo — | Tipo de té |  |

### Café frío

| Receta | Precio | Tarde | Carta | Insumos | Grupos | Nota |
|---|---|---|---|---|---|---|
| Frappuchino Natural | 75 |  | Las dos | Café en grano (espresso) —, Leche Entera —, Azúcar —, Hielo — | Tipo de leche, Extra chantilly |  |
| Frappuchino Sabores | 79 | 80 | Las dos | Café en grano (espresso) —, Leche Entera —, Azúcar —, Hielo — | Sabor, Tipo de leche, Extra chantilly |  |
| Frappuchino Gourmet | 85 |  | Las dos | Café en grano (espresso) —, Leche Entera —, Azúcar —, Hielo — | Sabor gourmet, Tipo de leche, Extra chantilly |  |
| Frappuchino Moka | 82 | 85 | Las dos | Café en grano (espresso) —, Leche Entera —, Azúcar —, Hielo —, Chocolate Abuelita —, Jarabe de chocolate Hershey — | Tipo de leche, Extra chantilly |  |
| Frappuchino Selva Negra | 85 | 87 | Las dos | Café en grano (espresso) —, Leche Entera —, Azúcar —, Hielo —, Chocolate Abuelita —, Jarabe Cereza —, Jarabe de chocolate Hershey — | Tipo de leche, Extra chantilly |  |
| Vanilla Sky | 67 | 80 | Las dos | Café en grano (espresso) —, Leche Entera —, Jarabe Vainilla —, Hielo — | Tipo de leche |  |

### Bebidas frescas

| Receta | Precio | Tarde | Carta | Insumos | Grupos | Nota |
|---|---|---|---|---|---|---|
| Agua de fruta | 34 | 38 | Las dos | Azúcar — | Sabor del agua |  |
| Jarra de agua de fruta | 142 | 195 | Las dos | Azúcar — | Sabor del agua |  |
| Agua mineral | 34 | 42 | Las dos | Agua mineral — |  | La botella individual varía (600, 355 o 275 ml): poner la que más se venda. |
| Botellín de agua | 19 | 21 | Las dos | Botellín de agua 1 pz |  |  |
| Jamaicada | 48 | 50 | Las dos | Flor de Jamaica —, Azúcar —, Agua mineral —, Hielo — |  |  |
| Limonada | 48 | 50 | Las dos | Limón —, Azúcar —, Agua mineral —, Hielo — |  |  |
| Naranjada | 48 | 50 | Las dos | Naranja —, Azúcar —, Agua mineral —, Hielo — |  |  |
| Toronjada | 48 | 50 | Las dos | Toronja —, Azúcar —, Agua mineral —, Hielo — |  |  |
| Jarra de limonada | 194 | 200 | Las dos | Limón —, Azúcar —, Hielo — |  |  |
| Soda italiana | 57 | 60 | Las dos | Agua mineral —, Hielo — | Sabor de la soda | Fruta y jugo exprimido, sin jarabes. |
| Soda italiana mix | 68 | 72 | Las dos | Agua mineral —, Hielo — | Soda mix |  |
| Cherry Cola | 68 |  | Mañana | Coca-Cola —, Jarabe Cereza —, Hielo — |  |  |
| Rusa | 48 |  | Mañana | Limón —, Sal —, Hielo —, Agua mineral — | Escarchado | 50 ml de jugo de limón (se descuenta la fruta), ⅓ de tarro de hielo, completar con agua mineral. |
| Vaso de leche | 26 |  | Mañana | Leche Entera 300 ml | Tipo de leche |  |

### Refrescos

| Receta | Precio | Tarde | Carta | Insumos | Grupos | Nota |
|---|---|---|---|---|---|---|
| Coca-Cola | 40 | 42 | Las dos | Coca-Cola 355 ml |  |  |
| Coca-Cola sin azúcar | 40 | 42 | Las dos | Coca-Cola sin azúcar 355 ml |  |  |
| Sprite | 40 | 42 | Las dos | Sprite 355 ml |  |  |
| Fanta | 40 | 42 | Las dos | Fanta 355 ml |  |  |
| Sidral | 40 | 42 | Las dos | Sidral 355 ml |  |  |
| Fresca | 40 | 42 | Las dos | Fresca 355 ml |  |  |

### Jugos

| Receta | Precio | Tarde | Carta | Insumos | Grupos | Nota |
|---|---|---|---|---|---|---|
| Jugo clásico | 41 |  | Mañana | — | Jugo clásico |  |
| Jugo combinado | 47 |  | Mañana | — | Frutas del combinado (2 o más) | Cualquier fruta disponible, 2 o más: el sistema hoy sólo exige «al menos una». |
| Jugo Conga Tropical | 47 |  | Mañana | Melón —, Sandía —, Papaya —, Naranja — |  |  |
| Jugo Detox | 47 |  | Mañana | Manzana —, Espinaca —, Nopal —, Limón —, Hierbabuena —, Miel de abeja — |  | Detox/Frutopía de naranja: por confirmar. |
| Jugo Elixir | 47 |  | Mañana | Espinaca —, Apio —, Guayaba —, Naranja —, Miel de abeja — |  |  |
| Jugo Frutopía | 47 |  | Mañana | Papaya —, Fresa —, Guayaba —, Mango —, Limón —, Hierbabuena — |  | Detox/Frutopía de naranja: por confirmar. |
| Jugo Oasis | 47 |  | Mañana | Naranja —, Papaya —, Fresa —, Limón — |  |  |
| Jugo Samba | 47 |  | Mañana | Naranja —, Fresa —, Guayaba —, Miel de abeja —, Perejil — |  |  |
| Jugo Verde | 47 |  | Mañana | Naranja —, Toronja —, Perejil —, Apio —, Espinaca —, Jugo de piña (caja) — |  | 1 tetera de naranja y 1 de toronja (fruta), verdes, y se completa el vaso juguero con jugo de piña. |

### Smoothies

| Receta | Precio | Tarde | Carta | Insumos | Grupos | Nota |
|---|---|---|---|---|---|---|
| Smoothie Conga Tropical | 68 |  | Mañana | Melón —, Sandía —, Papaya —, Naranja —, Hielo — |  |  |
| Smoothie Detox | 68 |  | Mañana | Manzana —, Espinaca —, Nopal —, Limón —, Hierbabuena —, Miel de abeja —, Hielo — |  |  |
| Smoothie Elixir | 68 |  | Mañana | Espinaca —, Apio —, Guayaba —, Naranja —, Miel de abeja —, Hielo — |  |  |
| Smoothie Frutopía | 68 |  | Mañana | Papaya —, Fresa —, Guayaba —, Mango —, Limón —, Hierbabuena —, Hielo — |  |  |
| Smoothie Oasis | 68 |  | Mañana | Naranja —, Papaya —, Fresa —, Limón —, Hielo — |  |  |
| Smoothie Samba | 68 |  | Mañana | Naranja —, Fresa —, Guayaba —, Miel de abeja —, Perejil —, Hielo — |  |  |
| Smoothie Verde | 68 |  | Mañana | Naranja —, Toronja —, Perejil —, Apio —, Espinaca —, Jugo de piña (caja) —, Azúcar —, Hielo — |  | Como el jugo, más hielo, 1 cucharada de azúcar y 1 tetera (100 ml) más de jugo de piña. |
| Copa Cabana | 79 |  | Mañana | Crema de coco —, Naranja —, Hielo — | Fruta de la Copa Cabana |  |
| Smoothie Banana fresada | 81 |  | Mañana | Plátano —, Fresa —, Leche Entera —, Hielo — | Tipo de leche |  |
| Smoothie Choco-plátano | 81 |  | Mañana | Chocolate Abuelita —, Plátano —, Leche Entera —, Hielo — | Tipo de leche |  |
| Smoothie clásico | 78 |  | Mañana | Leche Entera —, Hielo — | Sabor del smoothie, Tipo de leche |  |
| Smoothie Coco, Berry, Banana | 81 |  | Mañana | Crema de coco —, Frutos rojos (congelado) —, Plátano —, Leche Entera —, Hielo — | Tipo de leche |  |
| Smoothie Frutos del bosque | 81 |  | Mañana | Frutos rojos (congelado) —, Leche Entera —, Hielo — | Tipo de leche |  |
| Malteada | 81 |  | Mañana | Helado de vainilla —, Leche Entera — | Sabor de la malteada, Tipo de leche |  |

### Cerveza

| Receta | Precio | Tarde | Carta | Insumos | Grupos | Nota |
|---|---|---|---|---|---|---|
| Corona | 38 |  | Tarde | Cerveza Corona 1 pz | Preparación, Escarchado |  |
| Corona Light | 38 |  | Tarde | Cerveza Corona Light 1 pz | Preparación, Escarchado |  |
| Victoria | 38 |  | Tarde | Cerveza Victoria 1 pz | Preparación, Escarchado |  |
| Modelo | 42 |  | Tarde | Cerveza Modelo 1 pz | Preparación, Escarchado |  |
| Negra Modelo | 42 |  | Tarde | Cerveza Negra Modelo 1 pz | Preparación, Escarchado |  |
| Ultra | 42 |  | Tarde | Cerveza Michelob Ultra 1 pz | Preparación, Escarchado |  |

### Vino

| Receta | Precio | Tarde | Carta | Insumos | Grupos | Nota |
|---|---|---|---|---|---|---|
| Botella de vino tinto de la casa | 335 |  | Tarde | Vino tinto 750 ml |  |  |
| Copa de vino tinto de la casa | 89 |  | Tarde | Vino tinto 165 ml |  | Copa estimada en 165 ml (4.5 por botella). |
| Botella de vino rosado de la casa | 365 |  | Tarde | Vino rosado 750 ml |  |  |
| Copa de vino rosado de la casa | 115 |  | Tarde | Vino rosado 165 ml |  | Copa estimada en 165 ml (4.5 por botella). |
| Botella de vino blanco de la casa | 298 |  | Tarde | Vino blanco 750 ml |  |  |
| Copa de vino blanco de la casa | 75 |  | Tarde | Vino blanco 165 ml |  | Copa estimada en 165 ml (4.5 por botella). |
| Sangría natural | 80 |  | Tarde | Hielo —, Limón —, Jarabe natural 50 ml, Agua mineral —, Vino tinto — |  | Vaso V 12 oz: hielo ¼, limón 3 shots, jarabe natural ½ tetera, mineral hasta ¾, vino completar. |
| Sangría de la casa con fresa | 85 |  | Tarde | Hielo —, Fresa —, Azúcar —, Naranja —, Agua mineral —, Vino tinto — |  | Fresa 2½ pz, azúcar 1 cuchara, naranja 1 tetera; licuar; mineral hasta ¾, vino completar. |
| Sangría con frutos rojos | 85 |  | Tarde | Hielo —, Frutos rojos (congelado) —, Azúcar —, Naranja —, Vino tinto — |  | Frutos 1 ramequín grande, azúcar 1 cuchara, naranja 1 tetera; licuar; vino completar. |
| Calimocho | 75 |  | Tarde | Hielo —, Coca-Cola 133 ml, Vino tinto 133 ml |  | Vaso V 12 oz: ¼ hielo, mitad Coca-Cola y mitad vino. |
| Copa de clericot | 85 |  | Tarde | Hielo —, Manzana —, Limón —, Jarabe natural —, Granadina 50 ml, Agua mineral —, Vino tinto — |  | Manzana/pera 2 rebanadas, limón 3 shots, mineral hasta ¾, vino completar. |
| Jarra de clericot | 325 |  | Tarde | Hielo —, Manzana —, Limón —, Jarabe natural —, Granadina —, Agua mineral —, Vino tinto — |  | Limón 1 tetera grande, granadina 2 teteras grandes, mineral hasta ⅔, vino el ⅓ restante. |

### Grupos de modificadores

| Grupo | Tipo | Obligatorio | Opciones |
|---|---|---|---|
| Tipo de leche | Única | No | Deslactosada +6 (cambia Leche Entera por Leche Deslactosada) · Light +6 (cambia Leche Entera por Leche Light) |
| Sabor | Única | Sí | Amaretto (Jarabe Amaretto —) · Vainilla (Jarabe Vainilla —) · Crema irlandesa (Jarabe Crema irlandesa —) · Caramelo (Jarabe Caramelo —) · Coco (Jarabe Coco —) |
| Sabor gourmet | Única | Sí | Cajeta (Cajeta —) · Baileys (Baileys 50 ml) · Rompope (Rompope 50 ml) · Tres leches (Leche Entera —; Leche evaporada Carnation —; Leche condensada —) |
| Extra chantilly | Varias | No | Extra chantilly +16 (Crema batida (chantilly) —) |
| Tetera | Varias | No | Tetera Carnation +17 (Leche evaporada Carnation 100 ml) · Tetera de leche +14 (Leche Entera 100 ml) |
| Miel y canela | Varias | No | Miel y canela +5 (Miel de abeja —; Canela molida —) |
| Estilo del espresso | Única | No | Macchiato (Leche Entera —) · Latte (Leche Entera —) · Panna (Crema batida (chantilly) —) |
| Carga extra de espresso | Varias | No | Carga doble +12 (Café en grano (espresso) —) |
| Malvavisco | Varias | No | Malvavisco +7 (Malvaviscos —) |
| Tipo de té | Única | Sí | Manzanilla (Té Manzanilla 1 pz) · Menta (Té Menta 1 pz) · Fresa/Mango (Té Fresa/Mango 1 pz) · Manzana/Canela (Té Manzana/Canela 1 pz) · Frutos rojos (Té Frutos rojos 1 pz) · Negro (Té Negro 1 pz) · Verde (Té Verde 1 pz) |
| Descafeinado | Única | No | Descafeinado (cambia Café molido (goteo y olla) por Café descafeinado molido) |
| Sabor del agua | Única | Sí | Fresa (Fresa —) · Limón (Limón —) · Sandía (Sandía —) · Papaya (Papaya —) · Mango (Mango —) · Guayaba (Guayaba —) · Jamaica (Flor de Jamaica —) |
| Sabor de la soda | Única | Sí | Limón (Limón —) · Naranja (Naranja —) · Toronja (Toronja —) · Melón (Melón —) · Sandía (Sandía —) · Papaya (Papaya —) · Fresa (Fresa —) · Jamaica (Flor de Jamaica —) · Guayaba (Guayaba —) |
| Soda mix | Única | Sí | Fresa-Limón (Fresa —; Limón —) · Piña-Coco (Piña —; Crema de coco —) · Fresa-Coco (Fresa —; Crema de coco —) · Fresa-Guayaba (Fresa —; Guayaba —) · Frutos del bosque (Frutos rojos (congelado) —) |
| Jugo clásico | Única | Sí | Naranja (Naranja —) · Zanahoria (Zanahoria —) · Toronja (Toronja —) |
| Frutas del combinado (2 o más) | Varias | Sí | Naranja (Naranja —) · Toronja (Toronja —) · Zanahoria (Zanahoria —) · Fresa (Fresa —) · Sandía (Sandía —) · Melón (Melón —) · Papaya (Papaya —) · Mango (Mango —) · Guayaba (Guayaba —) · Piña (Piña —) · Manzana (Manzana —) · Pera (Pera —) · Plátano (Plátano —) |
| Sabor del smoothie | Única | Sí | Fresa (Fresa —) · Vainilla (Jarabe Vainilla —) · Chocolate (Chocolate Abuelita —) |
| Sabor de la malteada | Única | Sí | Fresa (Fresa —) · Vainilla (Jarabe Vainilla —) · Chocolate (Chocolate Abuelita —; Jarabe de chocolate Hershey —) · Oreo (Galleta Oreo —; Jarabe de chocolate Hershey —) · Mazapán (Mazapán 1 pz) |
| Fruta de la Copa Cabana | Única | Sí | Fresa (Fresa —) · Mango (Mango —) |
| Preparación | Única | No | Chelada +6 (Limón —; Sal —; Hielo —) · Michelada +10 (Salsa inglesa —; Jugo Maggi —; Limón —; Sal —; Salsa Valentina —; Salsa Tabasco —) · Gringa +15 (Salsa inglesa —; Jugo Maggi —; Limón —; Sal —; Salsa Valentina —; Salsa Tabasco —; Clamato —) |
| Escarchado | Única | No | Sal (sin insumo) · Tajín (sin insumo) |

### Insumos

| Insumo | Unidad | Categoría |
|---|---|---|
| Leche Entera | ml | Lácteos |
| Leche Deslactosada | ml | Lácteos |
| Leche Light | ml | Lácteos |
| Leche evaporada Carnation | ml | Lácteos |
| Leche condensada | ml | Lácteos |
| Crema batida (chantilly) | g | Lácteos |
| Helado de vainilla | ml | Lácteos |
| Café en grano (espresso) | g | Café |
| Café molido (goteo y olla) | g | Café |
| Café descafeinado molido | g | Café |
| Jarabe Amaretto | ml | Jarabes |
| Jarabe Vainilla | ml | Jarabes |
| Jarabe Crema irlandesa | ml | Jarabes |
| Jarabe Caramelo | ml | Jarabes |
| Jarabe Coco | ml | Jarabes |
| Jarabe Cereza | ml | Jarabes |
| Saborizante de vainilla | ml | Jarabes |
| Jarabe de chocolate Hershey | ml | Jarabes |
| Granadina | ml | Jarabes |
| Jarabe natural | ml | Jarabes |
| Cajeta | g | Abarrotes |
| Baileys | ml | Licores |
| Rompope | ml | Licores |
| Chocolate Abuelita | g | Abarrotes |
| Azúcar | g | Abarrotes |
| Piloncillo | g | Abarrotes |
| Canela en vara | pz | Abarrotes |
| Canela molida | g | Abarrotes |
| Miel de abeja | ml | Abarrotes |
| Malvaviscos | g | Abarrotes |
| Galleta Oreo | pz | Abarrotes |
| Mazapán | pz | Abarrotes |
| Flor de Jamaica | g | Abarrotes |
| Crema de coco | ml | Abarrotes |
| Hielo | g | Abarrotes |
| Sal | g | Abarrotes |
| Tajín | g | Abarrotes |
| Té Manzanilla | pz | Té |
| Té Menta | pz | Té |
| Té Fresa/Mango | pz | Té |
| Té Manzana/Canela | pz | Té |
| Té Frutos rojos | pz | Té |
| Té Negro | pz | Té |
| Té Verde | pz | Té |
| Naranja | g | Frutería |
| Toronja | g | Frutería |
| Limón | g | Frutería |
| Fresa | g | Frutería |
| Sandía | g | Frutería |
| Melón | g | Frutería |
| Papaya | g | Frutería |
| Mango | g | Frutería |
| Guayaba | g | Frutería |
| Piña | g | Frutería |
| Manzana | g | Frutería |
| Pera | g | Frutería |
| Plátano | g | Frutería |
| Zanahoria | g | Verduras |
| Frutos rojos (congelado) | g | Frutería |
| Espinaca | g | Verduras |
| Apio | g | Verduras |
| Perejil | g | Verduras |
| Hierbabuena | g | Verduras |
| Nopal | pz | Verduras |
| Jugo de piña (caja) | ml | Bebidas |
| Agua mineral | ml | Bebidas |
| Botellín de agua | pz | Bebidas |
| Coca-Cola | ml | Refrescos |
| Coca-Cola sin azúcar | ml | Refrescos |
| Sprite | ml | Refrescos |
| Fanta | ml | Refrescos |
| Sidral | ml | Refrescos |
| Fresca | ml | Refrescos |
| Clamato | ml | Bebidas |
| Salsa inglesa | ml | Abarrotes |
| Jugo Maggi | ml | Abarrotes |
| Salsa Valentina | ml | Abarrotes |
| Salsa Tabasco | ml | Abarrotes |
| Cerveza Corona | pz | Cerveza |
| Cerveza Corona Light | pz | Cerveza |
| Cerveza Victoria | pz | Cerveza |
| Cerveza Modelo | pz | Cerveza |
| Cerveza Negra Modelo | pz | Cerveza |
| Cerveza Michelob Ultra | pz | Cerveza |
| Vino tinto | ml | Vino |
| Vino rosado | ml | Vino |
| Vino blanco | ml | Vino |

**Cantidades pendientes en recetas:** 235.

---

<!-- Antes: claude/DECISION_26-SEP_LA_FECHA_QUE_FALTA.md, en el proyecto de claude.ai -->

## La fecha de vencimiento que se puede borrar sola

> 26-sep-2026. Decidido por Chris. Commit `b03b4eb`. **Webhook desplegado el
> 27-sep (versión 4), comprobado contra el repo.** Continuación de
> `HALLAZGO_26-SEP_LA_SUSCRIPCION_QUE_SE_DUPLICA.md`: salió al medir la pantalla
> de pagos, no de un error reportado.
> Todo lo que este documento afirma está leído en el código o consultado en la
> base, no deducido.

### Lo que se midió antes de decidir nada

`fecha_vencimiento` es nullable desde la migración del 25-jul y la escribe
**sólo** el webhook de Stripe. En `stripe-webhook/index.ts` estaba así:

```ts
const fecha = (unix?: number | null) =>
  unix ? new Date(unix * 1000).toISOString().slice(0, 10) : null;
// ...
fecha_vencimiento: fecha(sub.current_period_end),   // en los dos caminos
```

Si `current_period_end` no viene, `fecha()` devuelve `null` — y ese `null`
**se escribe encima de la fecha buena**. Un `customer.subscription.updated`
cualquiera (un cambio de tarjeta, por ejemplo) podía dejar sin vigencia a una
cuenta que estaba perfecta.

Y del otro lado, `derivarPlan` sólo daba por vigente a una cuenta
`activo`/`moroso` **si tenía** `fecha_vencimiento`. Sin ella: no vigente →
`App.jsx` manda al paywall. **Paywall con la suscripción pagada, a la hora de
la comida, sin una sola excepción en ningún log.** El patrón de siempre: código
correcto de los dos lados y el hueco justo en medio.

#### En la base, hoy, no está pasando

Consulta de sólo lectura a `public.suscripciones`: 5 filas. Una
`activo`/`empresarial` con `fecha_vencimiento: 2027-09-26` (correcta), y cuatro
`trial`/`fundador` con `trial_hasta` ya pasado y `fecha_vencimiento` nula —que
es lo correcto para un trial. **El escenario malo no está ocurriendo.** Esto se
arregla porque el camino existe, no porque ya haya quemado a alguien.

#### El riesgo que viene por sí solo

En las versiones nuevas de la API de Stripe, `current_period_end` **dejó de
estar en la raíz de la suscripción y pasó a los items**. `stripe@17`, la que usa
el webhook, todavía lo expone en la raíz. O sea: **subir la SDK de versión
habría empezado a escribir nulls en silencio**, sin tocar una línea de nuestro
código y sin que nada avisara.

### La decisión

Se separó en dos, porque son dos decisiones distintas:

**(a) El origen.** El webhook no debe poder escribir `null` encima de una fecha
buena. Esto no se preguntó: no hay un caso en que borrar la vigencia de quien
pagó sea lo correcto.

**(b) Qué hace la caja si de todos modos se encuentra un `activo` sin fecha.**
Aquí Chris eligió, de cuatro opciones: **vigente con ventana, y avisa.**

> Se considera vigente durante unos días contados desde la última actualización
> de la fila, y la pantalla de plan avisa de que falta la fecha. No deja fuera a
> quien pagó, no regala servicio para siempre, y el aviso hace que el fallo del
> webhook se vea en vez de quedarse callado.

Las otras tres quedaron fuera por: dejar fuera a quien pagó (lo que hacía
antes), regalar servicio indefinido, o pedir una tabla de incidencias que nadie
va a mirar.

### Lo que entró

#### `src/hooks/usePlan.js` — la ventana

Ventana de **7 días**. Ancla: `updated_at`, y si no viene, `fecha_inicio` y
luego `created_at`.

**Que el ancla sea `updated_at` es lo que hace que esto funcione**, y conviene
no cambiarlo por descuido. En Postgres hay un trigger —`trg_touch_suscripciones`,
verificado: `new.updated_at := now()`— que lo pone en **cada** UPDATE. O sea que
el mismo UPDATE que borra la fecha mueve el ancla: **la ventana empieza a contar
en el instante del fallo, no en el alta del cliente.** Anclarla a `fecha_inicio`
dejaría fuera de inmediato a un cliente de hace un año, que es exactamente el
problema que se venía a resolver.

**Sin ninguna de las tres fechas, no es vigente.** Una ventana sin ancla se
recalcularía desde «ahora» en cada render: vigencia infinita, o sea la opción
que Chris descartó. Imposible en una fila nuestra —las tres columnas son NOT
NULL— pero un cache offline a medias no puede abrir la caja para siempre.

`derivarPlan` devuelve además `sinFechaVencimiento`, para que el fallo se pueda
pintar.

#### `src/features/suscripciones/BillingScreen.jsx` — el aviso

Banner en ámbar cuando `sinFechaVencimiento`: «No tenemos la fecha de tu próximo
cobro. Tu cuenta sigue abierta N días más mientras se sincroniza con Stripe.
Entra a “Administrar suscripción” para ver tu periodo real.»

La bandera sin el banner sería la mitad inútil de la decisión: la caja abierta
por cortesía y nadie enterado de que el webhook dejó de escribir.

#### `supabase/functions/stripe-webhook/index.ts` — el origen

- **`vencimientoDe(sub)`** lee `current_period_end` de la **raíz** y, si no está,
  del **máximo de los items**. Con eso, subir la SDK de versión ya no empieza a
  escribir nulls.
- En los dos caminos que escriben (`checkout.session.completed` y
  `customer.subscription.updated`), la columna **se omite** cuando no hay fecha,
  en vez de escribirse en null. En un upsert que cae en UPDATE, omitirla conserva
  lo que ya estaba.

### Pruebas

**`usePlan.test.js`: 23 pruebas, en verde. `BillingScreen.test.jsx`: 5, nuevas,
en verde.** Seis controles negativos, y los seis muerden en la prueba que dice
defenderlos:

| Mutación | Falla |
|---|---|
| quitar la ventana (`limiteTs = null`) | 4 pruebas |
| ventana anclada a «ahora» (infinita) | 2 |
| ancla en `fecha_inicio` antes que `updated_at` | 1 — la que lo afirma |
| aviso siempre prendido | 2 |
| sin ancla, abrir la caja igual | 2 |
| el banner envuelto en `{false && …}` | 4 de las 5 de BillingScreen |

Una de esas pruebas encontró un error **mío**, no del código: el primer fixture
usaba `vigente: true` con `diasRestantes: 0`, que no puede existir —el redondeo
hacia arriba de `derivarPlan` lo impide— y chocó con el «· 0 días» de la tarjeta
del plan. Queda anotado en la prueba, porque un fixture imposible es una prueba
que afirma algo falso.

**Suite completa: 71 ficheros, 1243 pruebas, 0 fallos reales.** Corrida por
grupos y aislada (ver la nota de método abajo). **Lint:** 13 errores, los mismos
react-hooks preexistentes, ninguno nuevo. **`format:check`:** verde. El edge
function no entra en `format:check` (sólo cubre `src/**` y `scripts/**`) y ya
venía sin formatear.

### El despliegue (27-sep)

`stripe-webhook` desplegado a la **versión 4**, con `verify_jwt: false`
conservado (su autenticación es la firma de Stripe, no un JWT). Después se
descargó el código **desplegado** y se comparó línea por línea con el del repo:
**idéntico, 7,951 bytes**. En el mismo paso se desplegó `create-checkout`, que
llevaba dos meses sin la guarda del cobro duplicado; eso está contado en
`HALLAZGO_26-SEP_LA_SUSCRIPCION_QUE_SE_DUPLICA.md`.

#### Lo que sigue sin probarse

**El webhook no se ha ejecutado.** Desplegado no es probado. Falta provocar un
`customer.subscription.updated` en modo prueba de Stripe y comprobar que
`fecha_vencimiento` sigue en su sitio. Eso necesita la consola de Stripe, así
que lo hace Chris.

Lo que sí se puede afirmar sin ejecutarlo: el camino por el que el null llegaba
a la base ya no existe en el código que está vivo, porque la columna sólo se
incluye cuando hay fecha. Y lo que no se puede afirmar sin ejecutarlo: que
`vencimientoDe` lea bien la forma real de la respuesta de Stripe.

### Hallazgo de paso: `npm run test:rapido` miente

No lo causó este cambio, y conviene que quede escrito.

`test:rapido` usa `--isolate=false` y devuelve **9 fallos que no existen
aislando**. Se midió cada pieza:

- `useCierreConEscape.test.jsx` **contamina** a `useConectividad.test.jsx`
  cuando comparten worker: 6 fallos de tiempo (esperas de ~1000 ms), más 2
  propios y 1 de `imports-caja.test.js`.
- Los tres pasan solos: 4/4, 10/10 y 11/11.
- Se descartó que fuera el reloj congelado de `usePlan.test.js`: el par
  `usePlan` + `useConectividad` sin aislar pasa 34/34.

Ambos ficheros culpables son anteriores a este commit, así que el script lleva
tiempo mintiendo. **El riesgo real no es la lentitud: es que esos 9 fallos
aparezcan en un script de CI o en una prisa y se persigan como una regresión
durante horas.** La velocidad de la suite sí es un problema en esta máquina
—2 núcleos, jsdom global para los 71 ficheros incluidos los de lógica pura—
pero la solución no es apagar el aislamiento.

Una salida posible, sin tocar el aislamiento: `environment: 'node'` por defecto
en `vitest.config.js` y jsdom sólo donde se renderiza (por `environmentMatchGlobs`
o una directiva por fichero). Los ficheros de `src/lib` y `src/store` pagan hoy
un jsdom que no usan.

### Nota de método: cómo se corrió la suite

La VM de la sesión tiene 2 núcleos y cada comando muere a los 3 minutos. La
suite completa, por mitades y por sextos, no cabe. Lo que sí funcionó: los 51
ficheros de lógica con `test:rapido` (y verificar aparte los 3 que fallan sólo
sin aislamiento), y los 20 de pantalla en nueve grupos de dos o tres, aislados.
Suma 71 ficheros, que es el total.

Los procesos en segundo plano **no** sirven aquí: cada llamada corre en su propio
espacio de PIDs, así que un `nohup ... &` muere al terminar la llamada y deja el
log en cero bytes. Se perdieron unos minutos averiguándolo.

### Nota de método: el `.git/index.lock` huérfano

Al commitear, git se negó: `.git/index.lock` de hacía 20 horas, cero bytes,
dejado por una llamada interrumpida. **Y ya había otro igual del 6-sep** —el
mismo tropiezo, resuelto entonces renombrándolo, que es lo que deja el fichero
ahí para siempre: en estas carpetas `mv` copia pero no puede desvincular el
original.

Lo correcto es pedir permiso de borrado y borrarlo. Si vuelve a pasar: ningún
proceso git puede sobrevivir entre llamadas, así que un lock con minutos de
antigüedad es siempre huérfano.

---

<!-- Antes: claude/REVISION_13-NOV_CODIGO_MUERTO_Y_REPETIDO.md, en el proyecto de claude.ai -->

## Revisión de código: muerto, repetido y tamaño (13-nov)

**Estado: SÓLO INFORME. No se cambió nada.** Chris, 13-nov: los ajustes se dejan
para la fase 1 de `PLAN_23-OCT_ORDEN_DE_ATAQUE.md`.

Medido sobre `71f8522` clonado de GitHub, con jscpd 4 (mínimo 8 líneas y 70
tokens), knip 5, eslint del repo y conteos propios. Alcance: `src/` sin pruebas,
126 archivos y 48,875 líneas (pruebas: 17,491; Rust: 4,942). **Fuera de la
revisión:** el Rust, las Edge Functions, y una lectura a ojo de cada archivo.

### 1 · Lo principal

Casi no hay código repetido: **0.39 % duplicado, 8 bloques**. El olor del repo
no es la repetición sino el tamaño de los componentes.

**Ahorro posible con los ajustes de §2 y §3: unas 760 líneas, alrededor del
1.5 %.** Sólo las 566 del código muerto son exactas; lo demás es estimación.

### 2 · Código muerto (se quita sin cambiar comportamiento)

Verificado con búsqueda de importadores: nadie los importa.

| Archivo | Líneas |
|---|---|
| `src/features/operacion/TurnoWidget.jsx` (ya en el traspaso §7.9) | 313 |
| `src/features/operacion/usePropineroStore.js` | 129 |
| `src/core/types.js` | 83 |
| `src/features/inventario/useInventoryStore.js` | 41 |

- **Dependencias sin import:** `framer-motion` y `recharts` (recharts sólo
  aparece en un comentario de `DashboardScreen.jsx:104` que dice que no se usa).
- **`supabaseAdminAuth`** (`src/api/supabase.js:19`): segundo cliente de
  Supabase que se crea al cargar y nadie usa. Lleva la llave pública.
- **Unas 20 exportaciones sin uso** según knip, por revisar una por una (alguna
  es para pruebas, como `_reiniciar` de `Campana.js`): `OpsCard`, `EstadoChip`,
  `TdNum`, `AVISO_YA_TIENE`, `alertaOffline`, `RECURSOS`, `TIPOS_DESCUENTO`,
  `CORTE_POR_DEFECTO`, `TABLAS_ID_CON_CARRIL`, `INTERVALO_SONDEO_MS`; de
  `Hub.js`: `emparejar`, `resumenDeRevocacion`, `revocarTodos`,
  `configurarAncho`; de `Metricas.js`: `fechaDeVenta`, `costoDeLinea`,
  `serieDeVentas`; de `LogoTermico.js`: `PUNTOS_POR_COLUMNA`, `desdeImagen`; de
  `Navegacion.js`: `MENU_GRUPOS`, `MENU_ITEMS`, `RUTAS_OPERACION`.
- **Falsos positivos de knip, no tocar:** las siete Edge Functions,
  `e2e/auth.setup.js` y `scripts/ver-papel.mjs`.

### 3 · Repetido de verdad

- **Dinero.** `dinero()` definida 6 veces con el mismo cuerpo (`InspectorMesa`,
  `DashboardScreen`, `CierreTurnoModal`, `DesgloseEfectivo`,
  `DescuentoLineaModal`, `GastosScreen`), más 51 sitios que escriben
  `minimumFractionDigits: 2, maximumFractionDigits: 2` a mano; 77
  `toLocaleString('es-MX'` en 27 archivos. Es `lib/Dinero.js` de la fase 1.
  Ahorro estimado: ~150 líneas. No encontré ninguna llamada con mínimo y sin
  máximo (la forma del fallo del tercer decimal).
- **`unir`:** 3 copias idénticas (`Ops.jsx:27`, `Adm.jsx:20`,
  `DataTable.jsx:23`).
- **`Comanda.js`:** 23 líneas iguales entre la línea 358 y la 576 (componentes
  de paquete y descuento, en ticket y pre-cuenta).
- **`RecuperarScreen.jsx:97` y `NuevaContrasenaScreen.jsx:148`:** 24 líneas
  compartidas.
- **`buscarAutorizador`:** `lib/Descuentos.js:30` y `lib/Autorizacion.js:43`,
  ya en la fase 1.

### 4 · Parece repetido y no lo es

**`round2`: 7 definiciones, dos variantes.** `lib/Metricas.js:22` y
`lib/Gastos.js:27` suman `Number.EPSILON` antes de redondear; `ModalCobro`,
`PosScreen`, `PropineroScreen`, `lib/Fiscal.js` y `lib/Nominas.js` no.
Unificarlas cambia centavos en casos límite: pide decisión y correr la
aritmética antes.

### 5 · Tamaño (no se arregla quitando líneas)

- 74 funciones de 120 líneas o más.
- Componentes de una sola función: `PosScreen` 2,982 líneas y 24 `useState`;
  `RecetasScreen` 1,787; `MesasScreen` 1,726; `ConfiguracionScreen` 1,606;
  `ModalCobro` 1,464 y 23 `useState`; `ReportesScreen` 1,366;
  `RelojChecadorScreen` 1,276. El cuerpo de `useAppStore` mide 963.
- 30 archivos arman su modal a mano con `fixed inset-0`.
- La fase 3 rehace POS, KDS y Mesas: partirlos antes es trabajar dos veces.

### 6 · Menores

- **Lint:** los 13 errores de siempre: 7 `react-hooks/set-state-in-effect`,
  4 `react-hooks/purity`, 1 `react-hooks/immutability`,
  1 `react-refresh/only-export-components`. Por archivo: `PropineroScreen` 4,
  `NominasScreen` 2, y uno en `ZonasImpresionScreen`, `RecetasScreen`,
  `ComprasScreen`, `MermasScreen`, `KdsScreen`, `PanelRondas` y `PosScreen`.
  Más 10 `eslint-disable-next-line react-hooks/exhaustive-deps`.
- **`console`:** 67 llamadas (33 `warn`, 22 `error`, 11 `log`, 1 `info`). De los
  11 `log`, 5 están en migraciones de `localDB.js`.
- **`localDB.js`:** 268 líneas clonadas porque cada versión de Dexie repite el
  esquema entero. **No tocar:** es el historial de migración de las cajas
  instaladas.
- Sin `catch` vacíos y sin `TODO` reales.

### 7 · Orden sugerido para la fase 1

1. Código muerto y las dos dependencias.
2. `lib/Dinero.js`.
3. `unir`, el bloque de `Comanda.js` y las dos pantallas de contraseña.
4. Para su fase, no ahora: `round2`, modales, componentes grandes.

---

<!-- Antes: claude/BARRIDO_14-NOV_CODIGO_Y_BASE.md, en el proyecto de claude.ai -->

## Barrido de código y base (14-nov)

> **Sólo lectura.** No se cambió nada en el repo ni en la base. Es la
> preparación de la barrida de campo, **no la sustituye**: jsdom no hace layout
> y nada de aquí mide lo que se ve en pantalla.
>
> Medido sobre `71f8522` en un clon limpio en la nube (Node 22) y contra el
> proyecto `aorrfmxduefqwlrhfzzf`. Cada número de abajo sale de una orden que
> corrió y devolvió código de salida, no del traspaso.

### 1 · Resumen

| Qué | Resultado | Contra el traspaso del 20-oct |
|---|---|---|
| Repo local | `main` = `origin/main` = `71f8522`, árbol limpio, sin locks | Antes `f0085c2`; los tres commits de pruebas ya están subidos |
| Versiones | 0.3.2 en `package.json`, `tauri.conf.json` y `Cargo.toml` | Igual |
| Etiqueta | `v0.3.2` existe en GitHub sobre `5140ede`; **el clon local sólo llega a `v0.3.1`** | Falta `git fetch --tags` |
| Suite | **79 ficheros, 1370 pruebas, 0 fallos**, EXIT=0, 47 s | Antes 75 y 1359 |
| Lint | **13 errores, 2 avisos**, EXIT=1 (corrió, no fue timeout) | Mismo número; ver §2 |
| Formato | EXIT=0 | Igual |
| Build | EXIT=0 | Igual |
| Migraciones | 47 en el repo, 47 en la base, última `20261011011135` | Igual |
| Edge Functions | 7 activas; sin diferencias encontradas contra el repo | Ver §3 |
| Advisors de seguridad | 6 avisos, todos con explicación | Ver §4 |

### 2 · Lint: el traspaso se queda corto en los archivos

El traspaso §2b dice que los 13 están en «POS, KDS, Propinero, Nóminas, Compras
y Zonas». Medido, son **nueve archivos**, no seis:

| Errores | Archivo |
|---|---|
| 4 | `operacion/PropineroScreen.jsx` |
| 2 | `rh/NominasScreen.jsx` |
| 1 | `pos/PosScreen.jsx` |
| 1 | `kds/KdsScreen.jsx` |
| 1 | `operacion/PanelRondas.jsx` |
| 1 | `compras/ComprasScreen.jsx` |
| 1 | `ajustes/ZonasImpresionScreen.jsx` |
| 1 | `catalogos/RecetasScreen.jsx` |
| 1 | `inventario/MermasScreen.jsx` |

Faltaban `PanelRondas`, `RecetasScreen` y `MermasScreen`. Consecuencia para el
plan: la fase 3 dice que «los de POS y KDS caen solos»; eso son 2 o 3 de 13.
Los otros diez no caen en ninguna fase salvo que se toquen a propósito.

### 3 · Edge Functions: lo desplegado contra el repo

Leí las siete funciones desplegadas. **No hay comparación byte a byte**: el
hash que da Supabase es del paquete compilado y no se puede cotejar con el
archivo. Lo que se hizo fue de dos niveles:

| Función | Versión | Desplegada | Último commit | Cómo se comparó |
|---|---|---|---|---|
| `stripe-webhook` | 4 | 26-sep 19:53 | 27-sep 01:05 | Código línea por línea |
| `actualizar-credencial-empleado` | 7 | 18-jul 20:17 | 18-jul 20:54 | Código línea por línea |
| `registrar-restaurante` | 5 | 5-ago 22:56 | 10-ago 17:43 | Código línea por línea |
| `customer-portal` | 1 | 25-jul 12:51 | 10-ago 17:43 | Código línea por línea |
| `create-checkout` | 4 | 26-sep 19:54 | 26-sep 04:18 | Líneas clave |
| `login-pin` | 13 | 10-ago 22:35 | 18-jul 20:54 | Líneas clave |
| `crear-empleado-auth` | 15 | 10-ago 22:35 | 10-ago 17:43 | Líneas clave |

**Por qué dos niveles:** en las cuatro primeras el commit es **posterior** al
despliegue. La fecha sola diría «arreglo sin desplegar», que es el fallo del
27-sep. No lo es: se desplegó desde el árbol de trabajo y se commiteó después.
Para afirmarlo comparé el código sin comentarios de esas cuatro contra lo
desplegado y no encontré ninguna diferencia. Las otras tres tienen el
despliegue después del commit, y ahí sólo busqué las líneas que distinguen cada
arreglo: la guarda del cobro doble (`VIVAS`, 409 `ya_tiene_suscripcion`), el
candado de correo sin confirmar, el límite de 10 fallos por IP en 15 minutos y
el límite de empleados del plan.

**Lección para el método:** la fecha del despliegue contra la del commit no
sirve en este repo, en ninguna dirección. Sólo sirve leer.

Confirmado de paso, ya conocido: `customers.create` sigue sin `name` en lo
desplegado (traspaso §7.11).

### 4 · Advisors de Supabase

**Seguridad:**

- **Cuatro funciones `SECURITY DEFINER` ejecutables por `authenticated`**
  (`decrementar_stock`, `canjear_puntos`, `registrar_visita_cliente`,
  `get_restaurante_id`). Leí la definición viva de las cuatro: las tres que
  reciben `p_restaurante_id` lo comparan con `get_restaurante_id()` y rechazan
  si no coincide, y rechazan a `anon`. **Intencional; se documenta, no se
  silencia.**
- **`login_intentos` con RLS y sin políticas.** Intencional: sólo la escriben
  las Edge Functions con `service_role`.
- **Protección de contraseñas filtradas apagada.** Pendiente de Chris desde el
  traspaso §8.

**Rendimiento** (nada urgente con el volumen de hoy): 18 llaves foráneas sin
índice, 34 índices sin usar y una política permisiva duplicada en
`categorias_gasto` para `SELECT`. Los índices «sin usar» no dicen nada con 135
ventas; se vuelven a mirar con fundadores operando.

### 5 · La base de AZUL

- 135 ventas, 0 con `total_divergente`. Una sola desde el 1-nov (5-nov).
- `franja_por_corte` en `true`, respaldo 16:00, flujo `ticket_final`.
- **Un turno abierto a nombre de Chris desde el 7-oct** (H8 en la bitácora).
- El RFC sigue siendo el de ejemplo (`ROGC010401AQ9`).
- El folio `AZULHH-V-000001` del 5-nov **no es una anomalía**: el prefijo es el
  del local más dos caracteres por aparato (`src/lib/Folio.js`), y la base ya
  tiene `AZULJ3`, `AZULKL`, `AZULHN` y otros. Es un aparato o instalación
  nueva con su primer folio.

### 6 · Lo que este barrido NO midió

- Nada de pantalla ni de impresión.
- `cargo test` (Rust) ni las E2E.
- La suite en Windows con Node 20 (la última corrida verde ahí es del 1-nov).
- Los datos de Stripe: las dos pruebas manuales del 27-sep siguen pendientes.
- Las tres funciones comparadas por líneas clave no se leyeron enteras contra
  el repo.
