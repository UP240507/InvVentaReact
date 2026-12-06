-- Las propinas que paga la caja se restan del corte (D8, 0.3.10).
--
-- Decidido por Chris el 06-dic: las propinas de tarjeta y transferencia las
-- paga la caja en efectivo, para que no se retrasen, y las de efectivo entran
-- a la caja y tambien se reparten. Todo lo que se reparte sale de la caja, asi
-- que el efectivo esperado del corte tiene que bajar en lo pagado. Hasta hoy
-- el Propinero registraba el reparto sin decir de donde salio el dinero, y el
-- corte no se enteraba: cada reparto pagado de la caja salia como faltante.
--
-- Que hace:
--   1. `propinas_reparto.pagado_de_caja`: cuanto de ese reparto salio de la
--      caja. Cero si se registro sin turno abierto (pagado fuera de la caja).
--   2. `propinas_reparto.turno_pago_id`: el turno de cuya caja salio. Es el
--      abierto al registrar, sea cual sea el periodo que se reparte (turno,
--      dia, semana, mes o rango).
--   3. `turnos.propinas_pagadas`: lo que se resto en el cierre, para que el
--      corte Z que se reimprime despues diga lo mismo que la pantalla.
--
-- Aguanta una segunda pasada: todo es `add column if not exists`.

alter table public.propinas_reparto
  add column if not exists pagado_de_caja numeric(12,2) not null default 0;

-- Sin llave foranea, a proposito: el reparto sube por la cola, y si el turno
-- se abrio sin red y su fila todavia no subio, la llave rechazaria el reparto
-- (23503) y la cola lo mandaria a la muerta. Es un dato del corte, no una
-- relacion que la base tenga que hacer cumplir.
alter table public.propinas_reparto
  add column if not exists turno_pago_id uuid;

create index if not exists propinas_reparto_turno_pago_idx
  on public.propinas_reparto (turno_pago_id);

alter table public.turnos
  add column if not exists propinas_pagadas numeric(12,2) not null default 0;
