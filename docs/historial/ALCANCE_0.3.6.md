# Alcance de la 0.3.6: lo que dejó la barrida de la 0.3.4 (28-nov)

> **Bajó del proyecto de claude.ai el 03-dic**, al salir la 0.3.7. La 0.3.6
> se publicó el 28-nov (`v0.3.6` en `f6fea75`) y su barrida, el bloque G de
> `BARRIDA_0.3.3.md` (en esta misma carpeta), salió con los 9 pasos en verde.
> Lo de abajo es el texto tal como estaba en el proyecto.

> **Estado (28-nov): programada y lista para compilar.** `main` en `ee416c4`
> en la máquina de Chris, limpia y en LF; `origin` en `faab8b1`, así que faltan
> los cinco commits de abajo. **La 0.3.5 no se compiló**: la 0.3.6 la incluye
> entera y le suma una cosa de H32. La barrida de la 0.3.4 (bloque F de
> `BARRIDA_0.3.3.md`) salió bien salvo f3 y f4, que no eran fallos de lo
> programado sino dos hallazgos de fondo: H30 y H31. Todo decidido con Chris el
> 28-nov. Nada toca la base ni el modelo de datos.

## 1 · Los commits

| Commit | Qué |
|---|---|
| `d64d795` | H30: los avisos son una pila en vez de uno solo que se pisa, con un interruptor por aparato en Mi perfil |
| `90d9ca1` | H31: en el teléfono la línea del carrito va en dos renglones y el nombre ya no se corta |
| `1682346` | La versión pasa a 0.3.5 (no se compiló) |
| `dc8c4ca` | H32, la parte que se tapa ya: la sesión de PIN que nace sin turno caduca con el turno que cierra después |
| `ee416c4` | La versión pasa a 0.3.6 en los cinco sitios |

## 2 · Lo decidido

**H30, los avisos** (Chris eligió las cuatro opciones recomendadas):

- **La pila:** hasta 3 a la vista, el más nuevo arriba; si llega un cuarto,
  sale el más viejo. Si el mismo aviso llega mientras se ve, no se repite: se
  reinicia su tiempo.
- **El tiempo de cada aviso:**
  - éxito e informativo: 3.5 s;
  - advertencia: 6 s;
  - error: se queda hasta cerrarlo con su ✕.
- **El interruptor:** por aparato, guardado en `localStorage`
  (`avisos_confirmacion`) y no en la base. Va en Mi perfil → «En este aparato»
  → «Avisos de confirmación» y apaga **sólo** las confirmaciones y los
  informativos. La descripción dice siempre lo que se deja de ver.
  Advertencias y errores salen siempre. Antes de decidir se midió que los
  siete roles de AZUL tienen `perfil` en sus rutas.
- **Dónde salen:** en el teléfono, arriba, bajo la barra y a todo lo ancho. En
  la caja, arriba a la derecha, como antes. La pila deja pasar los toques,
  salvo en los errores.
- **El título de error** pasa de «Acción no permitida» a «Error». Los demás
  títulos no cambian.
- **El código:** la regla vive en `src/lib/Avisos.js`, el almacén sólo lleva
  los relojes y la pantalla es `src/components/PilaAvisos.jsx`. Las 182
  llamadas a `showToast` no cambian.

**H31, la línea del carrito:**

- **En el teléfono:** el nombre ocupa todo el ancho. Debajo va un renglón con
  el +/− a la izquierda y nota, % y bote a la derecha, todos de 44 px (H5).
- **En la caja:** igual que antes. Los envoltorios nuevos son `contents`, así
  que hay un solo juego de botones para las dos superficies.
- **Además:** `break-words` en el nombre, y nombre accesible para −, + y bote.

**H32, la sesión que nace sin turno:**

- **El caso:** desde el 01-sep la sesión de PIN caduca al cerrar el turno en
  el que se abrió. Una que se abría sin turno (`turnoId` en null) no caducaba
  nunca.
- **La regla nueva:** caduca con el primer turno que se **cierra después** de
  su entrada. Quien entró antes de abrir la caja sigue todo el turno. Un turno
  cerrado antes de su entrada, o sin fecha de cierre, no la toca. La fecha que
  llega sin zona se lee en UTC.
- **Lo demás de H32** (cortar la sesión de la app de los teléfonos y pausar la
  impresión al cerrar el turno; «Revocar» que corte las dos) está decidido
  para la fase 2.

## 3 · Cómo se comprobó

- **Controles negativos:**
  - **`useAppStore.avisos.test.js`, con relojes falsos:** las seis pruebas
    fallan con el almacén de `faab8b1`, cada una por lo que hacía el código
    viejo. La prueba lee también el campo `toast` de antes, para no fallar
    sólo porque el campo cambió de nombre.
  - **`PilaAvisos.test.jsx`:** el componente es nuevo, así que el control va
    por mutación. Fueron cuatro cambios y cada uno tumba su prueba: sin el
    orden inverso, con el título viejo, con la pila abajo en el teléfono, y
    con el interruptor sin guardar.
  - **H31:** la prueba del teléfono falla con el `PosScreen` de `d64d795`. La
    de la caja vigila que esa superficie no cambie.
  - **H32:** la prueba de caducidad falla con `1682346`. La de la fecha sin
    zona fija la zona en `America/Mexico_City`, porque en una máquina en UTC
    las dos lecturas coinciden; quitar la `Z` del arreglo la tumba.
- **Las clases existen:** `contents`, `w-11`, `h-11`, `top-16` e `inset-x-3`
  están en el CSS compilado.
- **Suite completa:** 99 archivos y 1498 pruebas. Lint en los 13 de base, con
  las 2 advertencias de siempre; formato y build en verde.
- **Sin medir:** cómo se ven la pila y el renglón nuevo en la caja y en el
  teléfono. Es el bloque G de la barrida.

## 4 · Encontrado de paso, sin arreglar

- **El «Modo visual» de Mi perfil** es otro interruptor hecho a mano, que se
  suma a los de Recetas y Permisos (D2). Pasa a `Interruptor` en la fase 4.

## 5 · Lo que le toca a Chris

1. **`git push origin main`.**
2. **Compilar y publicar** con `compilar.ps1` y después
   `npm run publicar -- "<nota>"`. Nota propuesta: «Los avisos ya no se pisan
   entre sí y los de error se quedan hasta cerrarlos; en el teléfono el nombre
   del producto se lee completo en la comanda; la sesión abierta sin turno ya
   no se queda dentro para siempre.»
3. **El bloque G** de la página «Barrida 0.3.3 de AZUL».
