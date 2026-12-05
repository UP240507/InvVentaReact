-- El recado: un mesero le avisa al de otra zona que su mesa lo necesita
-- (0.3.8).
--
-- BORRADOR: ver pin_operativo.sql. Se aplica en AZUL con el si de Chris,
-- antes de compilar.
--
-- QUE ES (D8 y D del 03-dic; diseno 04-dic §6 y §11.5)
--
-- Un mini chat de mensajes fijos: «Quiere ordenar», «Pide la cuenta», «Le
-- falta algo», «Le llama», mas un texto libre opcional. Le llega al mesero de
-- la zona. Si la zona no tiene mesero, o su mesero no tiene entrada abierta,
-- le llega directo a quien tenga `recibe_recados_escalados`; y si su mesero no
-- lo atiende en `configuracion.recado_escala_seg` (120 s), tambien.
--
-- POR QUE LA ESCALA NO VIVE AQUI
--
-- No hay servidor que vigile el reloj: cada aparato ve la hora del recado y
-- decide si ya le toca verlo. Asi funciona sin red, y la tabla solo guarda lo
-- que paso. `para_id` es a quien iba; nulo es «directo a los escalados».
--
-- POR QUE NO SE BORRA
--
-- El recado atendido queda en el historial del turno (D, 03-dic): por eso
-- `authenticated` no tiene DELETE. Atender es un UPDATE de `atendido_en` y
-- `atendido_por`.
--
-- El id lo pone el aparato (`crypto.randomUUID`), como todo lo que se escribe
-- por la cola: el recado tiene que poder pasarse sin red.
--
-- Aguanta la segunda pasada: `if not exists` en todo, la politica y la
-- publicacion se comprueban antes de crearse.

create table if not exists public.recados (
  id             uuid primary key default gen_random_uuid(),
  restaurante_id uuid        not null references public.restaurantes(id),
  turno_id       uuid,
  mesa_id        uuid,
  -- El nombre y la zona como estaban al pasarlo: el historial no debe cambiar
  -- si manana la mesa se renombra o se mueve de zona.
  mesa_nombre    text,
  zona           text,
  tipo           text        not null
                 check (tipo in ('ordenar', 'cuenta', 'falta', 'llama', 'otro')),
  texto          text        check (texto is null or length(texto) <= 200),
  de_nombre      text,
  para_id        bigint,
  created_at     timestamptz not null default now(),
  atendido_en    timestamptz,
  atendido_por   text
);

create index if not exists recados_por_turno
  on public.recados (restaurante_id, turno_id, created_at);

alter table public.recados enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename  = 'recados'
       and policyname = 'tenant_recados'
  ) then
    create policy tenant_recados on public.recados
      for all to authenticated
      using (restaurante_id = public.get_restaurante_id())
      with check (restaurante_id = public.get_restaurante_id());
  end if;
end $$;

-- Los grants por rol, uno por uno: `revoke from public` no toca los que
-- `authenticated` trae de fabrica (ver proveedor_producto, 03-sep).
revoke all    on public.recados from public;
revoke all    on public.recados from anon;
revoke delete, references, trigger, truncate
              on public.recados from authenticated;
grant select, insert, update on public.recados to authenticated;

-- Llega por el canal de realtime que ya escuchan todos los aparatos.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'recados')
  then
    alter publication supabase_realtime add table public.recados;
  end if;
end $$;

-- Cuanto espera un recado antes de escalarse. Chris dijo «1:30 o 2»; se deja
-- en 120 y se cambia en Ajustes.
alter table public.configuracion
  add column if not exists recado_escala_seg integer not null default 120;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'configuracion_recado_escala_seg_check'
  ) then
    alter table public.configuracion
      add constraint configuracion_recado_escala_seg_check
      check (recado_escala_seg between 30 and 1800);
  end if;
end $$;

comment on table public.recados is
  'Recados entre meseros (0.3.8): un mensaje fijo para el mesero de la zona '
  'de una mesa. Se escala en el aparato, no aqui. No se borra: es el '
  'historial del turno.';
