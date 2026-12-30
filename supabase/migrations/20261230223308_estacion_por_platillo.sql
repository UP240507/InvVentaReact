-- ESTACION POR PLATILLO (0.3.21; pedido por Chris el 30-dic)
--
-- La estacion se reparte por categoria. Algunos postres salen de la barra y
-- otros de la cocina, y partir la categoria en dos cambiaria la carta que ve
-- el cliente por como se trabaja atras. Aqui van solo las excepciones.
--
-- Va en `configuracion` junto a `enrutamiento` y no en `recetas`: se decide en
-- la misma pantalla y se guarda de una vez, sin reescribir recetas.
--
-- Aguanta una segunda pasada. Se aplica ANTES de instalar la 0.3.21.

alter table public.configuracion
  add column if not exists enrutamiento_platillos jsonb not null default '{}'::jsonb;
alter table public.configuracion drop constraint if exists configuracion_enrutamiento_platillos_objeto;
alter table public.configuracion add constraint configuracion_enrutamiento_platillos_objeto
  check (jsonb_typeof(enrutamiento_platillos) = 'object');
comment on column public.configuracion.enrutamiento_platillos is
  'Los platillos que no salen en la estacion de su categoria: {id de receta: estacion}.';
