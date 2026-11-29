# Barrida de campo de la 0.3.2 (fase 0), en cuatro bloques

> **Reescrita el 14-nov; primera pasada de Chris el 17-nov** (resultados al
> final). La lista del 2-nov estaba pensada como una sola sesión larga, y eso
> no cabe entre atender mesas. Ahora son cuatro bloques independientes de 5 a
> 10 minutos.
>
> **Para palomear desde el teléfono:** artefacto «Barrida 0.3.2 de AZUL»
> (`aee34dba-ecc7-42a5-be18-fab65f77f64c`). Lo marcado ahí lo lee Claude
> directamente.
>
> **Cómo se usa:**
> - **La mesa de prueba es la 11**, siempre.
> - **No anotas horas ni folios.** Me dices «hice el bloque A» y yo saco ventas,
>   movimientos y Auditoría de la base.
> - **Sólo me reportas lo que nada más ven tus ojos:** lo marcado con 👁.
> - Lo que falle se anota, no se arregla en el momento.
> - Productos baratos y pocos: las ventas de prueba quedan en los reportes.

## Antes del primer bloque (una sola vez)

- [ ] 👁 Todas las cajas y teléfonos en **0.3.2**.
- [ ] Abrir turno.

## Bloque A · 5 min · cualquier rato muerto · EL QUE IMPORTA

Una sola cuenta en la mesa 11, dos líneas.

1. **Línea 1: un latte con «Tipo de leche» deslactosada y un extra con precio.**
2. **Línea 2: cualquier cosa barata, cantidad 2.**
3. Manda las dos a producción.
4. **Reabre la línea 1 y ponle una nota.**
   - [ ] 👁 El precio de la línea **no** sube otra vez.
5. **Baja la línea 2 de 2 a 1.**
   - [ ] 👁 Sale el aviso nuevo («…el gerente puede dejarlo en Cortesía con el
     botón %…»).
6. **En esa línea 2, pulsa % → Cortesía con el PIN del gerente.**
   - [ ] 👁 La línea queda en $0. **Es el punto más importante (H3).**
7. Imprime la pre-cuenta y cobra.
   - [ ] 👁 El total es **el mismo** en el carrito, la pre-cuenta y el ticket.

Lo que reviso yo: la venta sin divergencia, leche deslactosada y no entera en
`movimientos`, y el descuento en Auditoría con el nombre del gerente.

## Bloque B · 10 min · cualquier rato

1. En la mesa 11, pide algo barato y mándalo a producción.
2. **Traspasa** esa línea ya enviada a la mesa 12.
3. **Purga el KDS** con esa ronda pendiente. Después abre la mesa en el POS.
   - [ ] 👁 ¿Sigue cobrando lo purgado? Se espera que sí (H2).
4. **Junta** dos mesas libres.
5. Cobra **una opción con dos insumos** (Tres leches).
6. Cobra **una receta sin insumos con un modificador**.
   - [ ] 👁 Se vende y se cobra sin aviso de error de sincronización.
7. (Opcional, H1) Imprime la cuenta de la mesa 11.
   - [ ] 👁 ¿El botón «Traspasar» sigue apareciendo? Se espera que sí.
8. **Deja las mesas libres al terminar.**

## Bloque C · al cierre · pegado al corte

1. **Antes del corte, pasadas las 2:00:**
   - [ ] 👁 La caja sigue con la carta y los precios de la mañana.
2. Cobra un **agua de fruta**.
   - [ ] 👁 Cobra **$34**.
3. Deja la mesa 11 abierta e intenta el corte.
   - [ ] 👁 Dice qué mesas están abiertas y «Confirmar Cierre» **no** se activa.
4. Cierra esa mesa y haz el corte normal.
   - [ ] 👁 En **todas** las cajas y teléfonos cambia a la carta de la tarde
     **sin recargar**.
5. Cobra otro **agua de fruta**.
   - [ ] 👁 Cobra **$38**.
6. - [ ] 👁 El botón «Carta de la mañana / de la tarde» deja vender de la otra
     carta.

## Bloque D · sin clientes

1. **Edita un empleado** desde la caja con el PIN del gerente.
2. **Recetas:** filtro «Pendientes», edita una cantidad en su lugar.
   - [ ] 👁 Enter salta a la siguiente.
3. **Mermas: «Se terminó (uso en barra)»**.
   - [ ] 👁 Da de baja una botella con un toque.
4. ~~Recepción de algo con empaque~~: **se quita.** Chris, 17-nov: en AZUL no
   hay ningún insumo que se pida así.

## Cuándo se cierra la fase 0

Cuando los cuatro bloques estén hechos y no quede ningún bloqueante.

## Resultados

### Primera pasada · 17-nov, tarde (19:28 a 19:59)

Lo que Chris marcó, cruzado con la base. Turno abierto a las 19:28 por Chris
(fondo $1,888.50); ventas `AZULHH-V-000002` a `000005`.

| Bloque | Lo que vio Chris | Lo que dijo la base | Veredicto |
|---|---|---|---|
| Antes | ✓ todo en 0.3.2 | | ✓ |
| A · nota sin subir precio | ✗ | Extras de la venta: $22 = $6 + $16, sin duplicar. La nota no se pudo poner porque la línea ya estaba enviada | **No probado**, ver H13 |
| A · aviso al bajar | ✓ | La línea siguió en cantidad 2: bajarla no se deja, que es lo que el aviso explica | ✓ |
| A · cortesía en $0 | ✓ | `DESCUENTO_PRODUCTO` de Jugo a las 19:30, autorizó Chris. **Pero la venta cobró los dos jugos a precio completo** | **No cuadra**, ver H3 |
| A · total igual en los tres | ✓ | 87 + 2 × 40 = 167; + 16.70 de propina = 183.70, el total de la venta | Depende de H3 |
| A · deslactosada | (base) | En la línea, la deslactosada sustituye a la entera. **Ninguna de las dos salió de inventario:** la cantidad de leche del Latte está en 0, pendiente | **No medible** hasta llenar la receta |
| B · traspaso | (base) | `TRASPASO_MESA` de 11 a 12, «1x Espresso (1 en cocina)» | ✓ |
| B · purga | ✓ sigue cobrando | `KDS_PURGADO` de 6 rondas; la mesa 12 cobró el Espresso purgado ($45, `000005`) | ✓ (H2 confirmado) |
| B · juntar | (base) | `MESAS_JUNTADAS`: 11 (Salón 1) con A (Terraza) | ✓, pero ver H9 |
| B · Tres leches | (base) | Capuchino Gourmet con Tres leches: los tres insumos van en la línea, **con cantidad 0**; no salió nada | **No medible** hasta llenar la receta |
| B · sin insumos con modificador | ✓ | Se cobró Café de olla **sin modificador** (`000004`) | **No probado** el caso con modificador |
| B · Traspasar con cuenta impresa | ✓ aparece | | ✓ (H1 confirmado) |
| C · antes del corte (3 puntos) | sin marcar | | **Pendiente** |
| C · carta cambia al cortar | ✓ | **No hubo corte:** ningún `CIERRE_TURNO` desde el 14-nov, y el turno sigue abierto. Todas las ventas ya eran `vespertino` por la hora | **No probado** |
| C · agua de fruta $38 | ✓ | Ninguna venta de agua de fruta | Visto en pantalla, sin venta |
| C · botón de la otra carta | ✓ | | ✓ |
| D · empleado | (base) | `EDICIÓN_EMPLEADO` de Diego Perez a nombre de Chris (Admin), no «Administrador». No se usó el PIN del gerente | ✓ en lo que mide |
| D · Recetas y Mermas | ✓ (probado antes) | | ✓ |

**La fase 0 no se cierra con esta pasada.** Lo que falta:

1. **Explicar H3.** Es el único resultado que puede ser bloqueante.
2. **El bloque C entero, en la mañana**, con un corte de verdad.
3. **La receta sin insumos con modificador.**
4. **Lo de inventario (deslactosada, Tres leches)** sólo se puede medir cuando
   esas recetas tengan cantidad. Se puede dejar para después de la fase 0:
   la sustitución sí quedó bien escrita en la línea.

Hallazgos nuevos de esta pasada: H9 a H13 en
`HALLAZGOS_PARA_LA_REVISION_DE_FLUJO.md`.
