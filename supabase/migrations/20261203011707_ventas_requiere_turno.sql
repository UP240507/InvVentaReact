-- Ninguna venta sin turno (H38, barrida del 01-dic).
--
-- AZULHH-V-000029 se cobro en la caja con turno_id vacio, entre un cierre y
-- la siguiente apertura: una venta que ningun corte Z espera. Chris, 02-dic:
-- "nadie debe de cobrar sin turno abierto". La app ya no deja cobrar sin caja
-- abierta (6ced9cb); esto cierra el paso a cualquier version vieja que siga
-- instalada en algun aparato. Una venta rechazada aqui cae en la cola muerta
-- de ese aparato, en rojo: se ve, que es lo que se quiere.
--
-- La base no puede exigir que el turno este ABIERTO: una venta cobrada sin
-- red llega despues, a veces con su turno ya cerrado. Lo que si exige es que
-- la venta diga a que turno pertenece.
--
-- NOT VALID: no revisa las ventas que ya existen (49 sin turno al 02-dic, de
-- pruebas; la base se borra antes del arranque formal). Si se edita una de
-- esas, tambien la rechaza. Al arrancar con la base limpia se puede correr
-- VALIDATE CONSTRAINT.
--
-- Nadie borra turnos (ni la app ni funciones de la base), asi que el
-- ON DELETE SET NULL de ventas_turno_id_fkey no choca con esto; si un dia
-- alguien borra un turno con ventas, esta restriccion lo detiene.
--
-- Aguanta la segunda pasada.

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'ventas_requiere_turno'
      and conrelid = 'public.ventas'::regclass
  ) then
    alter table public.ventas
      add constraint ventas_requiere_turno check (turno_id is not null) not valid;
  end if;
end $$;
