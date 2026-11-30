# Captura rápida de recetas

> **Movido del proyecto de claude.ai al repo el 30-nov**, porque describe
> código que ya existe. El estado que dice abajo es el de su fecha; lo que
> falte está en `claude/PENDIENTES_23-NOV_TODO_LO_QUE_FALTA.md`.

> Pregunta de Chris, 14-ago-2026 noche. **Mejora de producto: se construye el lunes 17, no antes de la prueba.**
> Diagnóstico verificado sobre `src/features/catalogos/RecetasScreen.jsx` (1350 líneas) esa misma noche.

## 1 · Los cinco cuellos, comprobados

| # | Cuello | Evidencia |
|---|---|---|
| 1 | **No existe duplicar** | Cero coincidencias de `duplicar`, `clonar`, `plantilla`, `copiar` o `csv` en el archivo. |
| 2 | **El selector de insumo no busca** | `<select>` nativo (`:1052`) que lista todos los productos activos. Su placeholder dice **«Buscar insumo en almacén…»** y no filtra nada. |
| 3 | **Cero teclado** | `onKeyDown` / `onKeyPress` no aparecen ni una vez. Por ingrediente: ratón al select → teclear cantidad → ratón al botón «Agregar». |
| 4 | **La merma siempre ocupa sitio** | Campo `% Merma` fijo en la fila (`:1082`) aunque casi siempre valga 0. |
| 5 | **No hay importación** | Sin carga masiva de ninguna clase. |

El nº 2 es el patrón §3 llevado a la interfaz: **promete algo que no hace**. Mismo defecto que el selector de `ancho_papel`, sólo que aquí el que se lo cree es el usuario.

## 2 · Orden propuesto, por retorno frente a coste

### 2.1 · Duplicar receta — primero, y con diferencia

Las recetas van en familias: todos los tacos comparten tortilla, cebolla y cilantro y cambian la proteína; todos los lattes comparten leche y café. Ocho recetas de tacos deberían ser **una captura y siete cambios de un renglón**.

Diseño: botón «Duplicar» en la fila de la lista → abre el modal con todo copiado y el nombre con sufijo, **sin guardar**. El usuario ajusta y guarda él.

- **No guardar automáticamente el duplicado.** Un botón que crea filas solo llena el catálogo de basura, y limpiarlo cuesta más que capturar.
- **`codigo_pos` no se copia** — se deja vacío o marcado como pendiente.
- ⚠️ **Verificar antes:** si `codigo_pos` tiene restricción de unicidad en la base, copiarlo revienta el guardado; si no la tiene, copiarlo crea dos recetas con el mismo código y el POS elige mal **en silencio**. Las dos ramas importan, hay que mirar el esquema.

### 2.2 · Combobox con filtro por texto

Sustituir el `<select>` por input + lista filtrada. No es una función nueva: es **cumplir la promesa que el placeholder ya hace**.

⚠️ Antes de priorizarlo, **medir cuántos insumos activos tiene AZUL hoy**. Con 30 el `<select>` es tolerable y esto baja de prioridad; con 300 es lo primero de todo. Priorizar por el número real, no por intuición.

Ojo con la tablet: la caja sirve la app por LAN y el catálogo puede editarse desde ahí. El teclado en pantalla se come media vista — aun así filtrar gana a desplazar una persiana de cien.

### 2.3 · Enter encadena

Enter en el campo de cantidad = «Agregar» + devolver el foco al buscador. Coste bajísimo y **multiplica** el efecto de 2.2: juntos convierten la captura en algo que se hace sin soltar el teclado. Por separado valen la mitad.

### 2.4 · Merma plegada

Mostrarla sólo si es distinta de 0, o detrás de un icono. Menor, pero limpia la fila y quita una decisión que casi nadie toma.

### 2.5 · Importación — la de producto

**Vía recomendada: pegar desde hoja de cálculo.** Un `textarea` donde se pega TSV copiado de Excel. Sin dependencias, sin selector de archivos (que en Tauri es una piedra más), y en México el catálogo casi siempre ya vive en un Excel o una libreta.

**Lo difícil no es el parseo: es resolver los nombres a productos existentes.** Una importación que crea «Queso fresco» junto al «queso fresco» que ya estaba destruye el inventario **en silencio** — dos renglones para el mismo físico, ninguno de los dos correcto, y ni un error. Es §3 otra vez.

Por eso la importación va **en dos fases, sin excepción**:

1. Se pega → el sistema muestra una tabla de conciliación: **encontrado** / **no encontrado** / **ambiguo** (coincidencia parcial).
2. El usuario resuelve cada caso (atar al existente, crear nuevo, descartar) y **luego** confirma.

**Nunca crear ingredientes en silencio.** Esa regla es el diseño; el resto es formulario.

### 2.6 · Plantillas por tipo de negocio — después

Taquería, cafetería, fonda: un catálogo semilla que el usuario ajusta. Es lo que convierte el alta de un cliente nuevo de días en una tarde. **No antes de tener 2.5**, porque una plantilla es una importación con los datos ya puestos.

## 3 · Por qué esto no es ergonomía interna

El objetivo declarado del proyecto es que cualquiera pueda tener el sistema, **«desde un puesto de tacos hasta cualquier cadena»**. La carga inicial del catálogo es la **primera barrera de adopción de cualquier POS**: si el taquero tiene que capturar 60 recetas a mano antes de vender el primer taco, no llega al primer taco.

Reparto de papeles: **duplicar acelera al que ya está dentro; importación y plantillas son las que dejan entrar al que todavía no.** Los dos hacen falta, pero resuelven problemas distintos y no compiten.

## 4 · Verificar antes de construir (§3)

1. **¿`codigo_pos` es único en la base?** Decide el comportamiento de duplicar (§2.1).
2. **¿Cuántos insumos activos tiene AZUL?** Decide la prioridad del combobox (§2.2).
3. **¿El modal de recetas se usa en tablet?** Cambia el diseño del combobox.
4. **¿Soft Restaurant deja exportar el catálogo?** AZUL ya lo tiene capturado ahí. Si hay exportación, es la fuente natural de la primera importación — y de paso convierte la migración en argumento de venta. Si no la hay, la importación se diseña contra Excel a secas.

## 5 · Ámbito

`RecetasScreen.jsx` son 1350 líneas y la 0.2.3 está compilada o por compilar. Nada de esto se toca antes de la prueba del sábado: obligaría a recompilar, reinstalar en la caja y estrenar código sin rodar en una prueba de campo. Va después del CI del lunes.
