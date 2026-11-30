# Alcance del inventario: producción, unidades y costeo

> **Movido del proyecto de claude.ai al repo el 30-nov**, porque describe
> código que ya existe. El estado que dice abajo es el de su fecha; lo que
> falte está en `claude/PENDIENTES_23-NOV_TODO_LO_QUE_FALTA.md`.

> Pregunta de Chris, 14-ago-2026 noche. Hallazgos verificados en el repo esa misma noche, no asumidos.
>
> **Veredicto 1 — Producción: NO se construye.** Cerrado, ver §3.
> **Veredicto 2 — Conversión de unidades: SUBE de prioridad.** No es comodidad; es la entrada del costeo. Ver §4.

## 1 · Lo que hay hoy, comprobado

| Pieza | Dónde | Qué hace realmente |
|---|---|---|
| `construirDeltasStock` | `src/lib/Inventario.js:12` | Expande cada platillo a sus **insumos canónicos** y acumula por producto. **Un nivel.** |
| `esPaquete` / `resolverComponentesPaquete` / `expandirInsumosPaquete` | `src/lib/Inventario.js:55-117` | Expansión de un producto en componentes (combos). Maquinaria reutilizable. |
| `merma` de receta | `RecetasScreen.jsx:101`, `:1139` | `rendimiento = 1 - merma/100`, aplicado **al costo**: encarece el insumo. **No toca stock.** |
| Mermas por evento | `MermasScreen.jsx` | Alta/baja manual de stock, `stock_anterior`/`stock_nuevo`, auditable, con caducidad. **Sí toca stock.** |
| Compras | `src/features/compras/ComprasScreen.jsx` | Orden de compra por líneas: `cantidad` + `precio_unitario`, **en la unidad del producto** (`:498`, `:577`). |
| Recepción | `src/features/compras/RecepcionScreen.jsx:80-105` | Suma al stock y **recalcula costo promedio ponderado**, escribiéndolo en `producto.precio`. |
| `unidad` | `src/core/types.js:33` | String libre: `'kg'`, `'pzas'`, `'lt'`. **No hay unidad de compra vs. unidad de uso, ni factor de empaque.** |
| Producción como lote | — | **No existe.** Ni `preparacion`, ni `subreceta`, ni `conversion`, ni orden de producción. |

Ojo con el nombre: «producción» en `PosScreen.jsx:210` **no** es producción de inventario — es el gate de *mesa → A Producción*, mandar a cocina.

**La separación ya estaba pensada.** Comentario literal en `Inventario.js`: *«La merma NO se descuenta aquí (es del módulo de Mermas; evita doble conteo)»*. Que la pérdida sea evento manual y no cálculo automático ya es una decisión tomada y escrita.

## 2 · La cadena de costeo, entera

```
ComprasScreen: cantidad + precio_unitario (en unidad del producto)
        ↓
RecepcionScreen: stock += cantidad
                 producto.precio = promedio ponderado(costo viejo, costo nuevo)
        ↓
RecetasScreen: costo del platillo = (producto.precio / rendimiento) × cantidad de receta
        ↓
        precio de venta y margen
```

**Nada en esta cadena valida la unidad.** El número que se teclea en recepción entra al promedio ponderado sin que nada lo cuestione.

## 3 · Producción: cerrado, no se construye

**a) El total consumido ya es correcto.** Si los chilaquiles llevan 80 g de tomate a través de la salsa, descontar 80 g al vender da el mismo tomate gastado que producir la salsa y consumirla. La producción no mejora el *cuánto*: mejora el *cuándo* y el *dónde está el físico*. Ese beneficio sólo se cobra contra un conteo físico.

**b) Confirmado por Chris (14-ago): en AZUL el conteo físico se hace muy poco y nunca a conciencia.** Sin conteo, producción no tiene contra qué demostrar que sirve. La decisión se toma sola.

**c) El dato no se captura solo.** Producción exige registrar cada olla. En una cocina real eso no ocurre a las 7 de la mañana, y una tabla que nadie alimenta deja el inventario **peor**: un número que dice saber y no sabe. §3 elevado a módulo.

**d) El efecto económico ya está aproximado.** `merma %` absorbe la pérdida sistemática de preparación vía costo; `MermasScreen` recoge la pérdida por evento con auditoría.

**La puerta no se cierra.** Una subreceta es conceptualmente un paquete: un producto cuya receta se expande en otros, y `expandirInsumosPaquete` ya hace esa expansión. El día que haga falta, expansión recursiva con corte de ciclos y límite de profundidad reutiliza lo que existe. Lo único a evitar mientras tanto: **no enterrar suposiciones de «un solo nivel» en código nuevo.**

**Disparador para reabrir:** que AZUL empiece a contar y el conteo no cuadre de forma sistemática en un ingrediente concreto. Eso da el número que justifica el módulo y además dice por dónde empezar.

## 4 · Unidades: no es comodidad, es la entrada del costeo

Caso real (Chris): **la naranja se compra por arpilla de 30 kg; el huevo por caja de x kg.**

Hoy, con `naranja.unidad = 'kg'`, recibir una arpilla obliga a teclear `cantidad = 30` y `precio_unitario = precio_de_la_arpilla / 30` — **una división hecha a mano**. Y ese número no se queda en la recepción: entra al **costo promedio ponderado** (`RecepcionScreen.jsx:87-105`), de ahí al costo de todos los platillos que lleven naranja, de ahí al margen.

Por qué es peor de lo que parece:

- **Es silencioso.** Nada valida la unidad ni el orden de magnitud. Un 1500 donde iba 50 se promedia sin quejarse.
- **Se amplifica y persiste.** El promedio ponderado no olvida: un error se diluye lentamente a lo largo de muchas recepciones en vez de corregirse.
- **Corregirlo es caro a propósito.** Comentario en `RecepcionScreen.jsx:146`: la recepción *«movió stock y costos; corregirla es otra operación, no un "editar fila"»*.
- **Y aquí el argumento que le da la vuelta a §3b:** precisamente **porque no hay conteo físico, nada corrige nunca el inventario contra la realidad.** No hay red debajo. Cuanto menos cuentan, **más** importa que la entrada sea exacta.

**Arreglo propuesto (barato, localizado):** empaque + factor en la línea de compra — «1 arpilla = 30 kg» —, y que el sistema derive `cantidad` y `precio_unitario`. Tecleas 1 arpilla y su precio; el sistema divide. El empaque conviene que cuelgue de la relación **proveedor–producto**, no del producto: cada proveedor empaca distinto.

### El huevo es el caso difícil, y no es el mismo problema

Hay **dos clases de conversión** y no cuestan lo mismo:

- **Misma magnitud** (arpilla → kg, caja → lt): factor fijo y exacto. Puro ahorro de tecleo, riesgo cero. Es el caso de la naranja.
- **Peso → cuenta** (caja de huevo en kg → huevos que la receta usa de uno en uno): **el factor no es fijo.** Un huevo no pesa siempre lo mismo. Cualquier kg→piezas es un promedio que miente un poco, y el error se acumula porque el consumo es discreto y de alto volumen.

**Recomendación: la unidad de inventario debe ser la unidad de consumo.** Si la receta cuenta piezas, inventaría piezas y captura el empaque como «1 caja = 360 piezas» (un conteo fijo, no un peso). El kg de la factura queda como dato del proveedor. Lo que no hay que hacer es mantener las dos magnitudes y creer que ambas cuadran.

**El huevo ya salió como caso difícil tres veces** — consumo de personal (§8 del traspaso), quitar del plato (`DISENO_MODIFICADORES.md` §4) y ahora unidades. Conviene adoptarlo como **caso de prueba canónico** del lado del inventario, igual que la arrachera lo es para extras.

## 5 · Idea para después, no ahora

Como no cuentan «a conciencia», un inventario general periódico no va a ocurrir. Lo que sí puede ocurrir es un **conteo rápido de 5 ingredientes clave** en dos minutos, sobre los caros o los que más se roban. Vale más que un conteo total que nunca se hace — y es lo que daría la evidencia para reabrir §3.

## 6 · Pendiente de integración

Enlazar desde §7 de `CONTEXTO_TRASPASO.md` y desde `docs/PENDIENTE_LUNES.md` al trasladar el punto 11 el lunes.
