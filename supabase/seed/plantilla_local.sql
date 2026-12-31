-- ─── PLANTILLA DE LOCAL NUEVO ───────────────────────────────────────────────
--
-- Lo minimo con lo que un restaurante deberia nacer para no empezar en cero:
-- los siete roles con sus capacidades, y una configuracion con las unidades y
-- las categorias ya decididas.
--
-- POR QUE ESTO ES UN ARCHIVO Y NO "LAS FILAS QUE QUEDARON EN AZUL"
--
-- Chris pidio (23-ago) dejar una plantilla base al limpiar AZUL. Conservar las
-- filas serviria una vez; esto sirve siempre y ademas se puede leer, discutir y
-- corregir. Una plantilla que es "lo que quedo" no se sabe si es una decision o
-- un residuo -que es exactamente lo que paso con los diez insumos de prueba y
-- sus tres formas de escribir litro-.
--
-- Y hace barato algo que llevaba semanas pendiente: crear el TENANT DESECHABLE
-- para las E2E de flujo, que hoy escriben en el local vivo.
--
-- USO
--   1. Crear la fila del local en `restaurantes` y anotar su id.
--   2. Sustituir :rid por ese id en todo el archivo.
--   3. Correrlo entero, en una transaccion.
--
-- Lo que este archivo NO trae, a proposito: recetas, insumos, mesas,
-- proveedores y empleados. Eso es el local concreto, no la plantilla.

begin;

-- ── 1 · Los siete roles ─────────────────────────────────────────────────────
--
-- Copiados de los de AZUL, que llevan meses funcionando y estan probados en la
-- practica. La forma importa: `getCapacidades` REEMPLAZA la base cuando el rol
-- tiene fila propia, NO mezcla. Por eso cada rol lleva su lista de rutas
-- completa y sus flags explicitos: un flag que falta no hereda, llega
-- `undefined` -y ese fue el fallo que dicto el diseno del KDS-.
--
-- La ultima linea de cada rol son los flags de la 0.3.8 (diseno 04-dic, §2),
-- con los valores que reparte la migracion `roles_capacidades_0_3_8`.
--
-- `abre_cajon` y `autoriza_arqueo` faltaban hasta el 31-dic (H43): AZUL los
-- recibio por relleno y un local nuevo no pasa por ellos, asi que ahi nadie
-- podia firmar su primer corte. Una prueba compara estas filas con
-- `CAPACIDADES_BASE` para que no vuelva a faltar una capacidad.
--
-- Desde la 0.3.9 una ruta que guarda algo exige la capacidad que la RLS pide
-- para su tabla (Permisos: `admin_config`; Empleados, Nominas y Auditoria:
-- `gestion`). Por eso el Gerente no trae Permisos y el Capitan no trae
-- Empleados ni Permisos: las verian sin poder guardar.

insert into public.roles_permisos (restaurante_id, rol, capacidades) values
(:rid, 'Admin', '{
  "rutas": ["*"], "ruta_inicial": "/dashboard",
  "elevado": true, "gestion": true, "abre_caja": true, "es_sistema": true,
  "admin_config": true, "exento_turno": true, "exento_jornada": true,
  "autoriza_salidas": true, "autoriza_descuentos": true,
  "abre_cajon": true, "autoriza_arqueo": true,
  "cobra": true, "limita_a_su_zona": false, "asigna_zonas": true,
  "recibe_recados_escalados": true, "purga_estaciones": ["Barra"], "checa": false,
  "pospone_cierre": true, "estaciones": [] }'::jsonb),

(:rid, 'Gerente', '{
  "rutas": ["dashboard","mesas","pos","kds","propinas","ingredientes","compras",
            "recepcion","mermas","proveedores","empleados","asistencias",
            "nominas","clientes","reportes","facturas",
            "zonas-produccion","auditoria","configuracion","perfil","mi-plan"],
  "ruta_inicial": "/dashboard",
  "elevado": true, "gestion": true, "abre_caja": true, "es_sistema": false,
  "admin_config": false, "exento_turno": true, "exento_jornada": false,
  "autoriza_salidas": false, "autoriza_descuentos": true,
  "abre_cajon": true, "autoriza_arqueo": true,
  "cobra": true, "limita_a_su_zona": false, "asigna_zonas": true,
  "recibe_recados_escalados": true, "purga_estaciones": ["Barra"], "checa": true,
  "pospone_cierre": true, "estaciones": [] }'::jsonb),

(:rid, 'Capitán de Meseros', '{
  "rutas": ["dashboard","mesas","pos","propinas","asistencias",
            "configuracion","perfil"],
  "ruta_inicial": "/dashboard",
  "elevado": false, "gestion": false, "abre_caja": true, "es_sistema": false,
  "admin_config": false, "exento_turno": true, "exento_jornada": true,
  "autoriza_salidas": true, "autoriza_descuentos": true,
  "abre_cajon": true, "autoriza_arqueo": false,
  "cobra": true, "limita_a_su_zona": false, "asigna_zonas": false,
  "recibe_recados_escalados": false, "purga_estaciones": [], "checa": true,
  "pospone_cierre": false, "estaciones": [] }'::jsonb),

(:rid, 'Cajero', '{
  "rutas": ["pos","mesas","propinas","perfil"], "ruta_inicial": "/mesas",
  "elevado": false, "gestion": false, "abre_caja": true, "es_sistema": false,
  "admin_config": false, "exento_turno": false, "exento_jornada": false,
  "autoriza_salidas": false, "autoriza_descuentos": false,
  "abre_cajon": true, "autoriza_arqueo": false,
  "cobra": true, "limita_a_su_zona": false, "asigna_zonas": false,
  "recibe_recados_escalados": false, "purga_estaciones": [], "checa": true,
  "pospone_cierre": true, "estaciones": [] }'::jsonb),

(:rid, 'Mesero', '{
  "rutas": ["mesas","pos","perfil"], "ruta_inicial": "/mesas",
  "elevado": false, "gestion": false, "abre_caja": false, "es_sistema": false,
  "admin_config": false, "exento_turno": false, "exento_jornada": false,
  "autoriza_salidas": false, "autoriza_descuentos": false,
  "abre_cajon": false, "autoriza_arqueo": false,
  "cobra": false, "limita_a_su_zona": true, "asigna_zonas": false,
  "recibe_recados_escalados": false, "purga_estaciones": [], "checa": true,
  "pospone_cierre": false, "estaciones": [] }'::jsonb),

(:rid, 'Chef', '{
  "rutas": ["kds","perfil"], "ruta_inicial": "/kds",
  "elevado": false, "gestion": false, "abre_caja": false, "es_sistema": false,
  "admin_config": false, "exento_turno": false, "exento_jornada": false,
  "autoriza_salidas": false, "autoriza_descuentos": false,
  "purga_kds": true,
  "abre_cajon": false, "autoriza_arqueo": false,
  "cobra": false, "limita_a_su_zona": false, "asigna_zonas": false,
  "recibe_recados_escalados": false, "purga_estaciones": ["Cocina"], "checa": true,
  "pospone_cierre": false, "estaciones": ["Cocina"] }'::jsonb),

(:rid, 'Barista', '{
  "rutas": ["kds","perfil"], "ruta_inicial": "/kds",
  "elevado": false, "gestion": false, "abre_caja": false, "es_sistema": false,
  "admin_config": false, "exento_turno": false, "exento_jornada": false,
  "autoriza_salidas": false, "autoriza_descuentos": false,
  "purga_kds": true,
  "abre_cajon": false, "autoriza_arqueo": false,
  "cobra": false, "limita_a_su_zona": false, "asigna_zonas": false,
  "recibe_recados_escalados": false, "purga_estaciones": ["Barra"], "checa": true,
  "pospone_cierre": false, "estaciones": ["Barra"] }'::jsonb);

-- ── 2 · La configuracion ────────────────────────────────────────────────────
--
-- LAS UNIDADES SON UNA DECISION, NO UNA LISTA
--
-- La regla que las gobierna: **la unidad de inventario debe ser la unidad de
-- consumo** (ver docs/DISENO_ALCANCE_INVENTARIO.md). Si la receta gasta piezas
-- de nopal, el nopal se inventaria en piezas aunque se compre por kilo; el
-- factor de compra vive en la linea de la orden, no en la unidad del insumo.
--
-- La lista va sin sinonimos a proposito. En AZUL, con DIEZ insumos, ya convivian
-- `L` con `lt` y `pz` con `pza`: dos insumos que son lo mismo y no se pueden
-- sumar, sin que nada de error. Con doscientos, eso es el inventario partido.
--
-- Si hace falta una unidad nueva, se anade AQUI y se piensa una vez, en vez de
-- teclearla distinta cada vez que alguien captura un insumo.
--
-- Y desde el 06-oct son solo tres: g, ml y pz, la unidad MAS PEQUENA de cada
-- cosa. Es la que piensa quien prepara (la tarjeta dice 100 ml, no 0.1 L) y
-- quita los decimales de las porciones, donde nacen los errores de magnitud.
-- Caja, bolsa y paquete son como se COMPRA, no como se consume: van en el
-- empaque de la linea de compra.
--
-- LAS CATEGORIAS SON DOS LISTAS, NO UNA
--
-- `categorias` son las del MENU: las que agrupan los platillos en el POS y las
-- que `ZonasImpresionScreen` enruta a cocina o a barra. `categorias_insumo` son
-- las del ALMACEN: las que ofrece la pantalla de insumos.
--
-- Hasta el 01-sep esta plantilla sembraba las de ALMACEN en la columna del
-- MENU, que es la que lee la pantalla de zonas: un local nuevo habria abierto
-- zonas de impresion y habria visto «Abarrotes» y «Limpieza» como cosas que
-- enrutar a la plancha. Ver la migracion
-- 20260902030723_configuracion_categorias_insumo.sql.
--
-- Las del almacen valen para cualquier local y por eso vienen decididas. Las
-- del menu son la identidad del negocio -una taqueria no tiene «Desayunos»-,
-- asi que las cuatro de abajo son un PUNTO DE PARTIDA para editar en Ajustes,
-- no una lista cerrada. Lo que importa no es cuales sean, sino que se decidan
-- ANTES de capturar doscientas recetas.

insert into public.configuracion (
  restaurante_id, nombre_empresa, iva, mensaje_ticket,
  unidades, categorias, enrutamiento, categorias_insumo, denominaciones,
  flujo_cuenta,
  franjas_activas, franja_corte
) values (
  :rid,
  'Nombre del local',          -- se cambia en Ajustes al dar de alta
  0.16,
  '¡Gracias por su preferencia!',
  '["g","ml","pz"]'::jsonb,
  -- Menu (POS y zonas de impresion): punto de partida, se edita en Ajustes.
  '["Desayunos","Platos fuertes","Bebidas","Postres"]'::jsonb,
  -- A que estacion sale cada una. Sin esto todo cae en Cocina y la barra no se
  -- entera de los cafes (H96). Las dos estaciones son las de fabrica.
  '{"Desayunos":"Cocina","Platos fuertes":"Cocina","Postres":"Cocina","Bebidas":"Barra"}'::jsonb,
  -- Almacen (pantalla de insumos): valen para cualquier local.
  '["Abarrotes","Carnes","Lácteos","Frutas y verduras","Bebidas","Limpieza"]'::jsonb,
  -- Con que se cuenta el efectivo en apertura y cierre. Dos grupos porque asi
  -- los agrupa quien cuenta. Que el 20 este en los dos no es un error: hay
  -- billete de 20 y moneda de 20.
  '{"billetes":[1000,500,200,100,50,20],"monedas":[20,10,5,2,1,0.5]}'::jsonb,
  -- Un solo papel: la cuenta que se lleva el cliente ES el comprobante y lleva
  -- folio. El otro flujo (`precuenta_y_ticket`) existe para quien ya trabaja
  -- asi, pero para un local nuevo dos papeles es papel de mas.
  'ticket_final',
  -- `precios_incluyen_iva` NO va aqui: la columna no existe en la base (medido
  -- el 23-nov, H26). La caja y el servidor lo leen con `?? true` / `coalesce
  -- (..., true)`, asi que el precio de la carta ya trae IVA, que es lo que esta
  -- plantilla queria. Si la columna debe existir es decision aparte.
  -- Franjas apagadas: un local de un solo turno no tiene por que enterarse de
  -- que esto existe.
  false,
  '16:00'
);

-- ── 3 · Lo que hay que hacer a mano despues ─────────────────────────────────
--
--   * Datos fiscales: razon social y RFC. **Sin inventar uno de ejemplo**: en
--     AZUL quedo `ROGC010401AQ9`, que no corresponde a la razon social, y ese
--     dato se imprime como emisor en cada ticket.
--   * Los empleados, con PIN de verdad.
--   * Las mesas del local.
--   * El menu y los insumos.
--
-- Las categorias de gasto NO se siembran: son globales y ya existen (Renta,
-- Servicios, Nomina, Mantenimiento...), compartidas por todos los locales.

commit;
