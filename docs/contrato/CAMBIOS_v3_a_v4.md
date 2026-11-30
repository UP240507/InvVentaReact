# Los contratos de InvVenta: qué cambió el 30-nov, y por qué

Dos contratos, los dos en Word en esta carpeta:

- `CONTRATO_InvVenta_Hibrido_v4.docx`: el **general**, de pago, el mismo texto
  para cualquier restaurante. Sustituye al v3 del 23-ago (`docs/historial`).
- `CONTRATO_Especial_Prueba_Fundadores_InvVenta.docx`: la **prueba gratis de
  tres meses** de los 5 fundadores. El fundador que sigue firma el general con el
  plan Fundador y desde ahí se rige por él. Sustituye al borrador del 17-oct que
  vivía en el proyecto de claude.ai.

La versión buena de los dos es este `.docx`, no la de Google Docs de donde se
bajaron. Los cambios del 30-nov van con control de cambios a nombre de
«Claude», para aceptarlos o rechazarlos uno por uno. **Quien revisó no es
abogado:** lo legal y lo fiscal que queda abierto está en
`claude/LEGAL_Y_FISCAL_PARA_ABOGADO_Y_CONTADOR.md`, en el proyecto.

## Lo que cambió en los dos

**Los marcadores de Google Docs.** Donde iban nombre, domicilio y fecha decía
«Person», «Place» y «Date»: así se exportan los chips de Google Docs, y en papel
salían impresos. En el general ahora son líneas para llenar; en el de
fundadores, los corchetes que ya usaba.

**El nombre puede cambiar.** «InvVenta» puede cambiar a Xotla (del 7 al 10-dic
se revisa la caducidad de SHOTLAA). Firmar con un nombre que luego cambia no
debe invalidar nada.

**No hay XML ni pre-comprobante.** Los dos prometían exportar un
«pre-comprobante» o un «XML sin timbrar». El XML de la pantalla de Facturas es
simulado. Desde el 21-oct lo que se entrega es un reporte de ventas por periodo,
exportable, para facturar por fuera.

## Lo que cambió en el general

**Es el contrato de pago para todos, no el «Plan Fundador».** Los cuatro planes
están en la cláusula 2, con casillas para marcar plan y modalidad. El bloque de
«escalamiento a planes superiores» de la cláusula 4 se quitó porque repetía la
cláusula 2.

**Fuera la demo de 7 días.** Nadie llega por ahí: los fundadores tienen su
contrato y el registro público está cerrado desde el 19-nov (H18). Cuando se
reabra, el registro necesita sus propios términos (H19) y ahí se decide la
prueba.

**Precios.** Lo que más conviene de cada versión: el mensual del `.docx`, que es
más alto que el que se había calculado; el anual unos 4 % arriba de julio (la
inflación de octubre fue de 3.75 % y el precio queda fijo hasta 24 meses). El
descuento anual queda entre 11 % y 13 %, el «pequeño descuento» que se pidió; el
15 % del `.docx` regalaba mes y medio.

| Plan | Mensual | Anual | Descuento anual | Empleados |
| --- | ---: | ---: | ---: | ---: |
| Fundador | $390 | $4,150 | 11.3 % | 10 |
| Básico | $490 | $5,190 | 11.7 % | 10 |
| Pro | $790 | $8,290 | 12.6 % | 25 |
| Empresarial | $1,190 | $12,490 | 12.5 % | 60 |

Todo más IVA. Los add-ons se quedan como estaban: lealtad $99/$990, facturación
$199/$1,990 (ahora dice que es **opcional**), hub extra $149/$1,490 y sucursal
extra $349/$3,490.

**Precio congelado: 12 meses con pago mensual, 24 con anual.** El `.docx` daba
24 meses también al mensual.

**Multi-sucursal «cuando esté disponible».** Se queda la meta de 2 sucursales en
Empresarial y $349 por la tercera, pero no se ha probado y los primeros clientes
son restaurantes sin sucursales.

## Lo que cambió en el de fundadores

- **Fuera la telemetría.** La Séptima y el aviso de privacidad decían que se
  recaban métricas de uso. No se recaba nada, y prometer algo que no existe no
  protege a nadie. La Séptima se queda con las sugerencias del fundador.
- **Vulneraciones en 72 horas**, como en el general (Décima).
- **Al continuar** firma el contrato general con el plan Fundador ($390 al mes o
  $4,150 al año), y desde ahí la relación se rige por el general.

## Lo que el contrato dice y el sistema todavía no hace

- **Precios.** La tabla `planes` sólo tiene `precio_anual_centavos` y un
  `stripe_price_id` anual por plan, con los precios de julio. Faltan el mensual y
  los precios nuevos, en la base y en Stripe. Es cambio de modelo de datos; va en
  su propio bloque. Notas que venían de la lista de julio y siguen valiendo: los
  precios van en **centavos**; la instalación se cobra a mano por transferencia;
  el plan `fundador` se desactiva (`activo = false`) cuando ya no se acepten
  fundadores.
- **Hubs.** Se cobran $149 al mes por hub extra y Pro trae 2, pero el código no
  limita hubs, igual que no limitaba móviles. Hoy es un límite sólo de papel.
- **Exportación y borrado.** Los dos contratos prometen entregar los datos y
  borrarlos. No existe la exportación y borrar un restaurante falla: son las
  fases 5 y 6, y no se firma sin ellas.

## Antes de firmar el primero

- [ ] Aceptar o rechazar los cambios de los dos `.docx`.
- [ ] Datos del Proveedor: persona física o moral, RFC y domicilio.
- [ ] Correo y WhatsApp de soporte.
- [ ] Fases 5 y 6: exportación de datos y borrado por restaurante.
- [ ] Precios mensuales y nuevos en `planes` y en Stripe.
- [ ] Que el abogado y el contador vean `LEGAL_Y_FISCAL_PARA_ABOGADO_Y_CONTADOR.md`.
