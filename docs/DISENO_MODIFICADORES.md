# Modificadores — los tres casos

> **Movido del proyecto de claude.ai al repo el 30-nov**, porque describe
> código que ya existe. El estado que dice abajo es el de su fecha; lo que
> falte está en `claude/PENDIENTES_23-NOV_TODO_LO_QUE_FALTA.md`.

> Anotado 14-ago-2026 (noche). **Sin construir.** Se revisa el lunes 17, y va ANTES del punto 8 de `PENDIENTE_LUNES.md`.
> Contexto: §8c de `CONTEXTO_TRASPASO.md`.

## 1 · El problema

«Modificador» está nombrando tres funciones distintas. Lo que se construyó el 14-ago cubre bien la primera y se ahoga en la segunda.

Origen de la observación (Chris, 14-ago): un latte lleva entera, deslactosada o de almendra — tres opciones, cerrado. A unos chilaquiles se les puede agregar casi cualquier ingrediente del catálogo. El mismo modelo no puede servir a los dos.

## 2 · Los tres casos

| | **Configuración** | **Extra / agregar** | **Quitar** |
|---|---|---|---|
| Ejemplo | latte con leche de almendra | chilaquiles con arrachera | chilaquiles sin cebolla |
| Qué es | propiedad del platillo | otro producto vendible colgado de la línea | negación de un renglón de la receta |
| Candidatos | 2–5, curados a mano | casi todo el catálogo vendible | **sale de la receta, no se configura** |
| Precio | no suma (o fijo y pequeño) | **suma el suyo** | no suma **ni resta** |
| Inventario | descuenta la receta de la opción elegida | **descuenta su propia receta** | **puede** no descontar — ver §4 |
| Obligatorio | a veces sí | nunca | nunca |
| Coste de configurar | alto: crear grupo + atar en Recetas | medio: marcar productos agregables, una vez | **cero** |
| Estado hoy | construido y funcionando | no existe | no existe |

**Lo importante de la tabla es la última fila de configuración.** Quitar no necesita catálogo, ni grupos, ni atarse en Recetas: los candidatos son los ingredientes de la receta, que ya están capturados. Es el caso más barato de construir y el que menos curva de aprendizaje añade (cf. punto 9 del lunes).

## 3 · Por qué separar, y por qué el tope de 5 no era la solución

Limitar el grupo a 5 opciones trata el síntoma. El problema no es el tamaño sino que dos funciones comparten pantalla. Separadas: el latte tiene su grupo de tres, y **los chilaquiles no necesitan grupo ninguno** — necesitan un buscador sobre productos marcados como agregables.

El modelo «extra = producto vendible» **ya está asumido río abajo**, en el diseño de consumos de personal: *chilaquiles con arrachera, 140 el cliente, 33,75 el trabajador (45 del extra × 0,75), y del inventario salen las dos cosas completas*. Eso sólo tiene sentido si la arrachera es un producto con precio y receta propios. Faltaba decirlo río arriba.

## 4 · Quitar: la parte que no es obvia

Chris (14-ago): *marcar para quitar del plato, no descontar del stock y no sumar precio.* Correcto en las tres, con un matiz en la del stock.

**«No descontar» no vale para todo ingrediente.** Depende de cuándo se gasta:

- **Porcionado al plato** (cebolla picada encima, aguacate en rebanadas, un huevo): si no se sirve, no se gasta. No descontar es correcto **y mejora** la exactitud del inventario.
- **Ya incorporado en un lote** (la cebolla molida de la salsa preparada por la mañana): el descuento ocurrió al producir el lote, no al vender el plato. No descontar aquí no corrige nada — y «sin cebolla» probablemente ni siquiera sea posible de servir. Si la pantalla lo ofrece, promete algo que la cocina no puede cumplir.
- **Servido aparte** («la cebolla por separado»): no es quitar. Se gasta igual. Es una nota, no una quita.

Aplicar «no descontar» a ciegas produce un inventario que dice tener más cebolla de la que hay, y lo dice sin quejarse. Es el patrón §3 otra vez, construido a propósito esta vez.

**Dónde vive la decisión: en el ingrediente, no en una regla global.** Una bandera por ingrediente de receta — «se puede quitar» / «al quitarlo, no descuenta» — con defecto por categoría y excepción por ingrediente. **Mismo patrón, misma pantalla y misma filosofía que `cobrable_personal` (§8 del traspaso): `IngredientesScreen`, no pantalla nueva.** Si las dos banderas van juntas, el trabajo de capturarlas se hace una sola vez.

**Dónde importa de verdad el descuento.** En unidades de peso o volumen (gramos de cebolla) el impacto es ruido y no justifica gran cosa. En unidades de **pieza** —huevo, tortilla, aguacate— la diferencia es un entero y se nota en el conteo físico. Y huevo y tortilla son justamente ingredientes centrales en AZUL (§8). Si hay que acotar el alcance, acotarlo ahí: quitar descuenta-o-no sólo en ingredientes por pieza; en el resto, descontar siempre y no complicarlo.

**Precio: no suma ni resta, y es lo correcto.** Quitar no baja el precio en un restaurante. Si alguien alguna vez quiere que sí, es una decisión de negocio de AZUL, no una carencia técnica — que la pidan explícitamente antes de construirla.

## 5 · Dos cosas que hay que verificar, no asumir (conducta §3)

1. **¿Las opciones de grupo ya son referencias a `productos`?** Lo parecen: las tres de «Tipo de leche» apuntan a un producto — mal, al mismo, pero *apuntan*. Si es así, media escalera hacia «extra = producto vendible» ya está puesta y la separación es mucho más barata de lo que aparenta. Mirar esto **antes** de diseñar el esquema.
2. **¿Las quitas entran en `firmaDeLinea()`?** Tienen que entrar. Si no, chilaquiles normales y chilaquiles sin cebolla se funden en «2x» y la cocina saca dos iguales — exactamente el bug que ya se previó para término medio / bien cocido. La firma ya resuelve esto si se le pasa la selección completa; falta confirmar que las quitas van dentro.

## 6 · Impresión y KDS

Las quitas **no** se pintan igual que los agregados. Un «SIN X» que se lee como un ingrediente más es un plato devuelto. Y hay un caso que no es preferencia sino seguridad: *sin cacahuate*, *sin lácteos*. En el KDS y en la comanda, las quitas van destacadas y visualmente distintas de las líneas de agregado.

`Comanda.js` ya sabe imprimir sublíneas y el KDS ya las pinta en grande — la pieza que falta es la distinción, no el mecanismo.

## 7 · Orden propuesto para el lunes

1. Verificar los dos puntos de §5. Puede cambiar el coste de todo lo demás.
2. Separar **configuración** de **extra** en el modelo. Es lo que desbloquea el punto 8 (precio y stock), que a su vez desbloquea consumos (§10 del lunes).
3. **Quitar** va después: es el más barato y el más independiente, y no bloquea a nadie.
4. Decidir con AZUL si «quitar» merece la bandera de inventario o basta con que sea informativo para la cocina. Preguntarlo **después** de la prueba del sábado, con el sistema delante.
