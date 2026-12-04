# Barrida de campo de la 0.3.3 a la 0.3.7, bloques A a O

> **Cerrada el 03-dic y archivada aquí desde el proyecto de claude.ai.**
> Cubre de la 0.3.3 a la 0.3.7 en quince bloques, de la A a la O (25-nov a
> 03-dic); los resultados de cada uno están al final. Lo que dieron los bloques
> H a N vive en la bitácora del proyecto (H34 a H42). La página donde se
> palomea, «Barridas de versiones» (`b1e7d68a-6d6b-434b-bf30-a685650009b1`),
> sigue viva para las barridas que vengan.

> **Escrita el 25-nov**, con la 0.3.3 compilada el 24-nov y el turno de AZUL
> abierto por Chris a las 13:37. Sale de `ALCANCE_0.3.3.md` §5 más lo que quedó
> pendiente de `BARRIDA_0.3.2.md` (el corte y la receta sin insumos con
> modificador). Mismo formato que la de la 0.3.2: bloques independientes de 5
> minutos, salvo el del corte.
>
> **Para palomear desde el teléfono:** artefacto «Barrida 0.3.3 de AZUL»
> (`b1e7d68a-6d6b-434b-bf30-a685650009b1`). Lo marcado ahí lo lee Claude
> directamente.
>
> **Cómo se usa:**
> - **La mesa de prueba es la 11**, siempre. Producto barato: un botellín de
>   agua ($19).
> - **No anotas horas ni folios.** Me dices «hice el bloque A» y yo saco ventas,
>   movimientos y Auditoría de la base.
> - **Sólo me reportas lo que nada más ven tus ojos:** lo marcado con 👁.
> - Lo que falle se anota, no se arregla en el momento.
> - **Ya anotado, no hace falta reportarlo:** D1 a D4 de
>   `DECISION_13-NOV_DISENO_VISUAL.md` §9 (vista previa del ticket, interruptor
>   fuera de su carril, las dos cruces del buscador, flechas de scroll) y H28
>   (la sugerencia de propina no se imprime).

Datos medidos para esta lista el 25-nov: el agua de fruta cuesta $34 en la
mañana y $38 en la tarde; sólo 3 de 93 productos tienen código (Capuchino
natural `CAP NAT`, Jugo `J NARA`, Pizza `HAM-01`); recetas sin insumos con
modificador: Té caliente, Jugo clásico y Jugo combinado. La versión se ve en La
Antena; la caja **no busca la actualización sola al arrancar**.

## Antes del primer bloque (una sola vez)

- [ ] En cada caja: La Antena → Actualizaciones → «Buscar actualizaciones» →
  «Instalar y reiniciar». 👁 «Versión instalada: 0.3.3» en todas.
- [ ] 👁 En La Antena, «App que reciben los dispositivos: Compilada el
  24/11/2026» en la noche. Si dice octubre, los teléfonos siguen en la 0.3.2.
- El turno ya está abierto.

## Bloque A · 5 min · EL QUE IMPORTA · la cortesía y la cuenta

1. Mesa 11: un botellín con cantidad 2, en una línea. Mándalo a producción.
2. % → Cortesía → «¿A cuántas de las 2?» 1 → PIN del gerente.
   - [ ] 👁 Dos renglones: uno en cortesía y otro a precio normal.
3. Sal a La Mesa y vuelve a la mesa 11.
   - [ ] 👁 **Los dos renglones siguen, con la cortesía (H3).**
4. En la caja, otro botellín sin mandar. Desde un teléfono, manda algo a la
   mesa 11.
   - [ ] 👁 En la caja, el botellín sin mandar sigue en pantalla.
5. Manda todo. «Imprimir cuenta» → «¿Cuántas personas?» 3.
6. Reabre la cuenta con el PIN del gerente.
   - [ ] 👁 Pide el PIN y lo acepta.
7. «Imprimir cuenta» otra vez.
   - [ ] 👁 El cuadro sale con 3.
8. Cobra en efectivo con un billete de $200.
   - [ ] 👁 El ticket dice «Recibido» y «Cambio» bien y no cobra la cortesía.

Lo que reviso yo: venta sin divergencia; descuento en Auditoría con el nombre
del gerente; `REAPERTURA_CUENTA`; 3 personas; `ventas.efectivo` = recibido
menos cambio (H15).

## Bloque B · 5 min · formas de pago y cortesías

1. Mesa 11: un Té caliente con un modificador, cobrado con dos pagos en
   efectivo.
   - [ ] 👁 Se cobra sin aviso de error de sincronización (pendiente de la
     0.3.2).
2. Mesa 11: un botellín, mandado, en Cortesía entero. La cuenta queda en $0;
   cóbrala.
   - [ ] 👁 Se cierra con el botón de siempre, sin capturar pago (H14).
   - [ ] 👁 El cajón no se abre y el ticket dice «Pago: CORTESIA».
3. Mesa 11: un botellín, mandado, en Cortesía y luego % → «Quitar». Cóbralo.
   - [ ] 👁 Vuelve a su precio.
4. En % → Cortesía, teclea sólo 3 dígitos de PIN.
   - [ ] 👁 «Autorizar» se queda apagado.

Lo que reviso yo: el Té como `efectivo` y no `mixto`; la de $0 como
`cortesia`, sin movimiento de cajón; `DESCUENTO_PRODUCTO_QUITADO`.

## Bloque C · 5 min · el buscador y los nombres (sin cobrar)

1. En La Caja, buscador: «cafe».
   - [ ] 👁 Filtra al escribir, en todas las categorías, y encuentra lo que
     lleva acento.
2. «cap nat».
   - [ ] 👁 Encuentra el Capuchino natural por su código.
3. Con el cursor en el buscador: Enter, F9, Escape.
   - [ ] 👁 Enter no agrega, F9 no cobra, Escape borra.
4. En un teléfono, el buscador.
   - [ ] 👁 El campo se ve entero y el teclado no tapa los resultados.
5. Menú de la caja y pestañas del teléfono.
   - [ ] 👁 Cada lugar dice su carta y, debajo, su nombre real.
6. Ctrl+K: «diablito», luego «recepción».
   - [ ] 👁 El mismo lugar con los dos nombres.
7. POS y KDS.
   - [ ] 👁 «La Caja» y «El Comal», con su nombre real debajo.
8. «Plegar menú» abajo del menú; Ctrl+B dos veces.
   - [ ] 👁 Pliega y despliega con los dos.
9. En un teléfono: cerrar sesión; después `/registro` al final de la
   dirección.
   - [ ] 👁 No hay «Crear restaurante», y `/registro` regresa al inicio de
     sesión (H18).

Lo que reviso yo: que no aparezca un sexto restaurante.

## Bloque D · 5 min · los PIN de encargado (fase 1), sin clientes

1. La Tabla: abrir el cajón sin venta con PIN.
   - [ ] 👁 Pide el PIN y lo acepta (si el cajón sigue averiado, basta con
     eso).
2. ~~El Comal: «Desbloquear con PIN», gerente.~~ **No aplica en AZUL**
   (corregido el 25-nov): el candado sólo sale si un rol tiene
   `kds_solo_lectura` o `kds_estacion_fija`, y en AZUL ninguno los tiene
   (medido). Claude lo escribió sin revisarlo.
3. El Reloj: abrir la plantilla con el PIN del gerente.
   - [ ] 👁 La abre.
4. Opcional, sólo si alguien de verdad se va antes: salida anticipada con el
   PIN de Admin.
   - [ ] 👁 Pide el PIN y la registra.
5. Cualquier pantalla con dinero y su ticket.
   - [ ] 👁 Los importes se ven igual que en la 0.3.2.

Lo que reviso yo: `CAJON_ABIERTO`, `KDS_DESBLOQUEADO`,
`CONSULTA_PLANTILLA_ACTIVA` y `SALIDA_ANTICIPADA` con el nombre de quien puso
el PIN.

## Bloque E · al cierre de la mañana · el corte (pendiente desde la 0.3.2)

1. Antes del corte, pasadas las 2:00.
   - [ ] 👁 Sigue la carta y los precios de la mañana.
2. Un agua de fruta.
   - [ ] 👁 $34.
3. Mesa 11 abierta, intenta el corte.
   - [ ] 👁 Dice qué mesas están abiertas y «Confirmar Cierre» no se activa.
4. Cierra la mesa y haz el corte con el PIN de arqueo.
   - [ ] 👁 Pide el PIN de arqueo y lo acepta.
5. Cuenta el cajón antes de declarar.
   - [ ] 👁 **Lo que espera el corte es lo que hay en el cajón (H15).**
6. Después del corte.
   - [ ] 👁 Cajas y teléfonos cambian a la carta de la tarde sin recargar.
7. Otro agua de fruta.
   - [ ] 👁 $38.
8. Botón «Carta de la mañana / de la tarde».
   - [ ] 👁 Deja vender de la otra carta.

Lo que reviso yo: la aritmética del corte corrida (fondo más efectivo menos
cambios), `CIERRE_TURNO` con quien puso el PIN, las dos aguas sin divergencia y
con su franja.

## Cuándo se cierra la fase 0

Cuando los seis bloques estén hechos y no quede ningún bloqueante. Lo de
inventario (la deslactosada y el Tres leches) sigue sin poder medirse hasta que
esas recetas tengan cantidad; no detiene el cierre.

## Resultados

### Primera pasada · 25-nov, 13:37 a 14:18

Turno abierto por Chris a las 13:37 (fondo $1,888.50) y cerrado a las 14:18.
Ventas `AZULHH-V-000010` a `000014` y `AZUL8D-V-000001` (la de $0, cobrada en
otro aparato). Todo lo de Chris en ✓ salvo el KDS. Cruzado con la base:

| Bloque | Lo que vio Chris | Lo que dijo la base | Veredicto |
|---|---|---|---|
| Antes | ✓ cajas y teléfonos en 0.3.3 | | ✓ |
| A · cortesía a 1 de 2 | ✓ | `DESCUENTO_PRODUCTO` «Botellín de agua (1 de 2): Cortesía · autorizó Chris» | ✓ |
| A · sigue al volver (H3) | ✓ | La venta `000010` trae el botellín de cortesía aparte y **no lo cobra**: 34 + 2 × 19 + 26 = $98 | **✓ H3 cerrado** |
| A · lo no mandado | ✓ | El Vaso de leche del teléfono y los botellines de la caja, en la misma venta | ✓ |
| A · reabrir con PIN | ✓ | Dos `REAPERTURA_CUENTA` (Chris y Sairi) | ✓ |
| A · personas en 3 | ✓ | `ventas` no guarda las personas: sólo en pantalla | ✓ (visto) |
| A · recibido y cambio | ✓ | Cobrado con $200; `efectivo` = **$98**, no $200 | **✓ H15 cerrado** |
| B · sin insumos con modificador | ✓ | `000011`, Té caliente $47 + $4.70 de propina, sin divergencia; **dos billetes y `efectivo`, no `mixto`** | ✓ (pendiente de la 0.3.2, cerrado) |
| B · cuenta de $0 | ✓ ✓ | `AZUL8D-V-000001`, `cortesia`, total 0, **sin `CAJON_ABIERTO`** | **✓ H14 cerrado** |
| B · quitar cortesía | ✓ | `DESCUENTO_PRODUCTO_QUITADO` a las 14:01; `000012` cobró el botellín a $19 | ✓ |
| B · PIN de 3 | ✓ | | ✓ |
| C · buscador, nombres, plegar, registro | ✓ (9 de 9) | Siguen 5 restaurantes | ✓ |
| D · cajón | ✓ | `CAJON_ABIERTO` manual por Sairi | ✓ |
| D · KDS | ✗ | Sin `KDS_DESBLOQUEADO`. **El paso estaba mal planteado:** en AZUL nadie ve el candado | No aplica |
| D · plantilla y salida anticipada | ✓ ✓ | `CONSULTA_PLANTILLA_ACTIVA` (Sairi) y `SALIDA_ANTICIPADA` de Diego, autorizó Beto | ✓ |
| D · dinero igual | ✓ | | ✓ |
| E · carta de mañana, $34, corte bloqueado, PIN de arqueo | ✓ | `000013` y `000014` a $34, `matutino`, sin divergencia; `ARQUEO_DECLARADO` firmado por Sairi | ✓ |
| E · el corte cuadra (H15) | ✓ | Esperado **$2,106.20** = 1,888.50 + 98 + 51.70 + 34 + 34 (corrido). Contado $2,106.50; diferencia de $0.30 al contar | **✓** |
| E · carta cambia sin recargar, botón de la otra carta | ✓ | | ✓ |
| E · agua a $38 | ✓ | A las 14:18 no había ninguna venta después del corte. **A las 14:29, `000015`: agua de fruta a $38, `vespertino`, sin divergencia** | ✓ |

**Lo nuevo de esta pasada:**

1. **H29** (bitácora): reimprimir el ticket desde el cuadro de cobro del POS
   deja «1 cambio sin sincronizar» permanente (`PGRST204`, columna
   `cambio_entregado`). Viene del 21-ago, no de la 0.3.3. **El dinero de esa
   venta está bien en la base**; lo único que no subió es el contador de
   copias.
2. **Observación de Chris, no fallo:** si la caja se queda en una categoría de
   la otra carta y se esconde esa carta, la cuadrícula se queda vacía. Chris:
   «entiendo la lógica, no está mal, sólo es cuestión de adaptarse». Candidato
   para la fase 4 (al esconder la carta, saltar a la primera categoría de la
   vigente).

**La barrida de la 0.3.3 queda cerrada sin bloqueantes.** Lo de inventario
(deslactosada, Tres leches) sigue sin medirse hasta que las recetas tengan
cantidad; no detiene el cierre.

**Chris, 25-nov, después de la pasada:** H29 y dos detalles que vio en el
teléfono van a una **0.3.4** inmediata (`ALCANCE_0.3.4.md`): el aviso de
«cambio sincronizado» que salta para todo, y el bloque «COMANDA PARA / 11» que
gasta espacio en el carrito. Se barren en el bloque F de la misma página.
**La fase 0 se cierra cuando pase el bloque F.**

### Bloque F · la 0.3.4

1. En cada caja: La Antena → «Buscar actualizaciones» → «Instalar y
   reiniciar».
   - [ ] 👁 «Versión instalada: 0.3.4» y los teléfonos reciben la app nueva.
2. Cobra un botellín en la caja; en el ticket, «Reimprimir». Mira Auditoría.
   - [ ] 👁 **No aparece «cambios sin sincronizar» (H29).**
3. Al cobrar, mira la pantalla y la barra de arriba (en La Caja, su
   encabezado).
   - [ ] 👁 No salta «1 cambio sincronizado» en medio; la frase de arriba se
     ilumina en verde y se apaga.
4. En el teléfono, la comanda de la mesa 11.
   - [ ] 👁 Junto a la ✕ dice «Mesa 11» y ya no está el bloque «COMANDA PARA».
5. En el teléfono, la barra de arriba y el encabezado de La Caja.
   - [ ] 👁 Sólo el icono de la nube, sin texto que empuje lo demás.

Lo que reviso yo: el contador de copias de la venta reimpresa en la base y la
cola de errores vacía.

## Bloques H a L · lo que quedaba del checklist de la 0.2.8 (30-nov)

Chris decidió el 30-nov qué sigue valiendo de los bloques nunca barridos de la
0.2.8 (`docs/historial/CHECKLIST_VERIFICACION.md`); lo demás se movió a su
fase en `PENDIENTES` §2. La base de AZUL se va a borrar antes de que los
fundadores prueben de verdad, así que las ventas de prueba no estorban. Los
pasos, en la misma página, bloques H a L.

- **H · la caja sin internet (§3).** Cable del proveedor fuera, la red del local
  viva. Venta en la caja → «Sin confirmar» 1; reiniciar la caja → «Por adoptar»
  sigue en 0. Venta desde un teléfono, revocarlo → «Por adoptar» 1;
  reconectar y «Recuperar ahora» → todo en 0. Reviso: cada venta una vez, con
  su salida de inventario.
- **I · seis ventas sin red (§3).** Teléfono en modo avión, seis cobros (uno con
  modificador, otro con nota), quitar el modo avión y cronometrar el vaciado;
  El Comal abierto en otro aparato. Reviso: seis ventas, una salida por venta,
  cola de errores vacía.
- **J · el corte Z y el vale (§7).** «Imprimir Z» por la térmica, «En curso»,
  papel contra pantalla, dos clics dos papeles, impresora apagada avisa; vale
  de propina. Reviso: `VALE_PROPINA_IMPRESO`.
- **K · gastos y modificadores (§9e, §9).** Abre en «Del turno»; los 3 sin
  clasificar en las dos pestañas; el total no cambia con la pestaña;
  clasificar uno; los chips «En N platillos».
- **L · las franjas (§9k).** El selector cambia cifras; apagadas no queda rastro
  y el agua de fruta cobra $34; encenderlas otra vez. Reviso: matutino más
  vespertino no pasa del día.

## Bloques M y N · la 0.3.7 y lo que quedó sin medir (02-dic)

Chris pidió el 02-dic meter a la barrida los hallazgos pendientes: los tres
arreglados en la 0.3.7 y lo que la bitácora deja sin medir y sólo se ve en el
local. Lo que se podía medir en código o en la base (H11 en parte, H20, H36)
se midió y quedó en la bitácora. Los pasos, en la misma página.

- **M · la 0.3.7 (H38, H37, H34).** Instalar en todo. Con la caja cerrada,
  «Cobrar» en la caja y en el teléfono con sesión de Admin: avisa y no cobra.
  Con turno: tres ventas en modo avión, nube ámbar; quitar el modo avión sin
  tocar nada y cronometrar hasta que se vacía, sin rojo. Cable del proveedor
  fuera, un cobro en la caja, reconectar: «por sincronizar» vuelve a 0 sin
  recargar. Otra vez sin cable: cobro en el teléfono, modo avión, revocarlo;
  reconectar y «Recuperar ahora» → todo en 0; el teléfono revive sin rojo.
  Reviso: cada venta una vez, con turno y salida de inventario, la reserva del
  folio adoptada, ninguna venta sin turno y la cola de errores vacía.
- **N · sin medir.** Los + y − del carrito en la caja (H5); una venta de
  Mostrador en El Comal, marcarla lista, y preguntarle a la barra si lo hace
  (H11); «Confirm email» en Supabase (H17); volver a sacar las capturas de
  distribución (H40). Reviso: el estado de esa ronda de Mostrador.

## Bloque O · la otra mitad de la 0.3.7 (03-dic)

Lo que trajo la 0.3.7 de la sesión del 28-nov al 30-nov y no se barrió en el
bloque M: la distribución, lo entregado, el traspaso, la purga y la
cancelación (`ALCANCE_0.3.7.md`). Unos 15 minutos, mesas 11 y 12, botellín.
Los pasos, en la misma página.

**Antes:** recargar la caja y El Comal, para que lean `purga_kds` (la
migración se aplicó el 03-dic).

1. En el teléfono, La Caja, mesa 11: un botellín.
   - [ ] 👁 «Botellín de agua» y su precio en el mismo renglón; los botones
     debajo.
   - [ ] 👁 «A Producción» y «Pedir Cuenta» en un renglón cada uno, sin «F2» ni
     «F4».
2. En la caja (laptop), la mesa 11.
   - [ ] 👁 Arriba del carrito, un solo renglón: el gorro y «Mesa 11».
   - [ ] 👁 La línea igual que en el teléfono: nombre y precio arriba, botones
     abajo.
3. Mándalo a producción desde el teléfono. Con el botellín en negativo sale
   «Revisión de inventario».
   - [ ] 👁 El título no se parte en tres; el desplegable no se sale de la
     tarjeta y se lee el renglón del stock.
   - [ ] 👁 Dice «Volver a la comanda» y «Mandar de todas formas». Mándalo.
4. La línea, ronda por ronda.
   - [ ] 👁 Recién mandado: «En cocina: 1».
   - [ ] 👁 Márcalo listo en El Comal: la línea dice «Listo: 1».
   - [ ] 👁 «Entregar» en el panel de rondas: «Entregado: 1».
   - [ ] 👁 Recarga el teléfono: sigue «Entregado: 1».
5. Otro botellín en la mesa 11, mandado y sin marcar listo. La Mesa →
   «Traspasar Artículos» de la 11.
   - [ ] 👁 El entregado se puede elegir; el nuevo sale apagado con «sigue en
     cocina».
   - [ ] 👁 «Seleccionar Todo» no elige nada y dice qué botellín falta.
   - [ ] Traspasa sólo el entregado a la 12.
6. El Comal → «Purgar».
   - [ ] 👁 Salen la ronda de la 11 y las de Mostrador viejas (H11), ninguna
     marcada.
   - [ ] Elige sólo la de la 11, escribe un motivo, PIN de Admin.
   - [ ] 👁 «Sin permiso para purgar».
   - [ ] Con el PIN del Chef o del Barista.
   - [ ] 👁 Se purga; la cuenta de la 11 ya no trae ese botellín y la 12 sigue
     igual.
   - [ ] Opcional: purga las de Mostrador viejas con el motivo «Mostrador ya
     cobrado (H11)».
7. La Caja, mesa 12: otro botellín, mandado. En el panel de rondas, «Cancelar
   ronda» con motivo.
   - [ ] 👁 Con el PIN del mesero dice «sin permiso».
   - [ ] 👁 Con el del gerente, el botellín sale de la cuenta.
8. En el teléfono, El Comal.
   - [ ] 👁 Arriba una fila de íconos, sin «Esc»; Cocina y Barra a todo el
     ancho.
9. Cobra la 11 y la 12.

Lo que reviso yo: `cantidad_entregada` en la `orden_actual` de la 11; que el
traspaso no mudó ninguna ronda; `KDS_PURGADO` con quién autorizó, el motivo y
lo que salió de la cuenta; `CANCELACION_COMANDA` igual; las rondas canceladas
con su motivo; y que las dos ventas no cobren lo purgado ni lo cancelado.

## Resultados de los bloques F a O

Leídos de la base de la página (colección `bloques`) y cruzados con la base de
AZUL. Lo que falló en los bloques F a N se convirtió en hallazgo; su detalle
está en la bitácora del proyecto o, si ya se cerró, en
`HALLAZGOS_RESUELTOS.md` de esta carpeta.

| Bloque | Fecha | Resultado | Qué salió |
|---|---|---|---|
| F · la 0.3.4 | 28-nov | 7 de 9 | f3 y f4 no eran fallos de lo programado: **H30** (los avisos se pisan) y **H31** (el nombre se corta en el teléfono), arreglados en la 0.3.6 |
| G · la 0.3.6 | 28 y 29-nov | 9 de 9 | Las capturas de distribución de Chris dieron la primera mitad de la 0.3.7 |
| H · la caja sin internet | 01-dic | 4 de 5 | h5: **H34** («Recuperar ahora» sin permiso en `folios_reservados`); además **H35** (el mesero cobra en Mostrador) y la recuperación de la conexión, a la fase 3 |
| I · seis ventas sin red | 01-dic | 2 de 4 | **H37** (las ventas sin red no subieron solas) |
| J · el corte Z y el vale | 01-dic | 5 de 6 | **H36** (el corte del día no sale en La Libreta) |
| K · gastos y modificadores | 01-dic | 2 de 5 | No había gastos sin clasificar a la vista: **H39** (La Cartera sin selector de fechas) |
| L · las franjas | 01-dic | 4 de 4 | |
| M · la 0.3.7 (H38, H37, H34) | 02-dic | 8 de 8 | H34, H37 y H38 cerrados; de paso, **H42** (un teléfono con la mesa vieja cobró dos veces) |
| N · sin medir | 02 y 03-dic | 2 de 2 | H5 y H11 medidos; «Confirm email» encendido (H17); las capturas de H40, en la fase 4 |
| O · la otra mitad de la 0.3.7 | 03-dic | 16 de 16 | **H2 cerrado**; ver abajo |

### Bloque O · 03-dic, 20:30 a 20:43

Todo lo de Chris en ✓, sin notas («realmente no hubo nada malo o raro»).
Cruzado con la base:

| Paso | Lo que vio Chris | Lo que dijo la base | Veredicto |
|---|---|---|---|
| 1 a 3 · distribución y aviso de inventario | ✓ (5 de 5) | | ✓ (visto) |
| 4 · en cocina, listo, entregado, sobrevive a recargar | ✓ (3 de 3) | Ronda `AZULHH-C-000030` (1 Jugo, `linea_id` puesto) en `entregada`. La venta `AZULHH-V-000034` lleva el Jugo con `cantidad_enviada` 1 y `cantidad_entregada` 1 | ✓ |
| 5 · el traspaso frena lo que sigue en cocina | ✓ ✓ | **Sin `TRASPASO_MESA`**: no se ejecutó el traspaso, sólo se vio el cuadro. Lo de «no muda rondas» queda cubierto por las pruebas, no medido en campo | ✓ (visto) |
| 6 · la purga | ✓ (3 de 3) | `KDS_PURGADO` de Yesenia (Chef), 20:40: «1 ronda(s): 11 (AZULHH-C-000031). Motivo: Cambiaron por un vaso de agua. Salió de la cuenta: 11: 1x Botellín de agua». La ronda en `cancelada` con «(purgó Yesenia)» | ✓ |
| 6 · las de Mostrador viejas | (opcional) | `KDS_PURGADO` de Yesenia, 20:32: las 12 rondas de Mostrador (`AZULHH-V-000020` a `000033`, `AZUL3N-V-000002` y `000003`). Motivo «Ya se entregó»; sin «Salió de la cuenta»: ninguna cuenta tocada | ✓ |
| 7 · cancelar desde el POS | ✓ ✓ | Se hizo en la 11, no en la 12, con un segundo Jugo de la misma línea: `CANCELACION_COMANDA`, 20:41, «Ronda AZULHH-C-000032 cancelada; autorizó Sairi. Motivo: algo. Salió de la cuenta: 1x Jugo» | ✓ |
| 8 · El Comal en el teléfono | ✓ | | ✓ (visto) |
| 9 · cobrar | | `AZULHH-V-000034`, mesa 11, $48: **sólo el Jugo entregado**. Ni el botellín purgado ni el Jugo cancelado. La línea cuadra: 2 enviados y 1 entregado, sale 1, quedan 1 y 1 | **✓ H2 cerrado** |

**Con el bloque O se cierra esta barrida.** La 0.3.7 queda barrida entera; lo
único sin medir en campo es la ejecución del traspaso con la regla nueva (se
vio el cuadro, no se traspasó).
