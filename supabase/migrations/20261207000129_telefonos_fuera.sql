-- H32 · Al cerrar el turno, los telefonos quedan fuera (0.3.10).
--
-- Decidido por Chris el 28-nov y el 06-dic; diseno en
-- DISENO_06-DIC_H32_TELEFONOS_Y_COLA.md. Lo que hace:
--
--   1. `sesion_actual()` y `sesion_viva()`: la sesion de Auth de quien llama
--      y si sigue existiendo. Borrar una sesion no invalida el token de
--      acceso que ya se emitio (vale hasta su hora), asi que la RLS tiene que
--      preguntar por la sesion, no solo por el usuario.
--   2. `get_restaurante_id()` y `capacidades_de_sesion()` no reconocen una
--      sesion cortada. Van las dos porque casi toda la RLS (las politicas
--      tenant_*) solo compara el restaurante: con la revision solo en las
--      capacidades, un telefono cortado seguiria escribiendo mesas y comandas
--      durante la hora de su token.
--   3. `cajas`: cada instalacion de escritorio registra su sesion. Al cerrar
--      el turno esas sesiones no caen. Una fila por caja: un restaurante con
--      dos cajas tiene dos (Chris, D2).
--   4. El trigger del cierre: cuando un turno queda cerrado, se borran las
--      sesiones de las cuentas de staff del restaurante, menos las de la
--      cuenta del dueno (la fila de `usuarios`, D4), las de las cajas y la
--      de quien cierra: detras del cierre suben su arqueo y su auditoria, y
--      la app lo saca en cuanto su cola queda vacia. Deja el conteo en
--      Auditoria.
--   5. `revocaciones`: «Revocar» en La Antena inserta una fila por la cola y
--      el trigger cierra esa sesion (D5). La fila es el rastro.
--
-- Por que borrar en `auth.sessions` y no otra cosa: es lo que hace el propio
-- Auth al cerrar sesion, y se lleva en cascada los refresh tokens. `postgres`
-- tiene permiso (medido en AZUL el 06-dic con has_table_privilege).
--
-- Aguanta una segunda pasada: `create or replace`, `if not exists` y
-- `drop ... if exists` antes de cada trigger y politica.

-- ── 1 · La sesion de quien llama ──────────────────────────────────────────

create or replace function public.sesion_actual() returns uuid
language sql stable set search_path = '' as $$
  -- Un claim que no es uuid (un token raro) cuenta como «sin sesion», no
  -- como error: un error aqui tumbaria toda la RLS de esa peticion.
  select case
           when (auth.jwt() ->> 'session_id') ~
                '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
           then (auth.jwt() ->> 'session_id')::uuid
         end;
$$;

create or replace function public.sesion_viva() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s
     where s.id = public.sesion_actual()
       and s.user_id = auth.uid()
  );
$$;

revoke all on function public.sesion_actual() from public, anon;
revoke all on function public.sesion_viva() from public, anon;
grant execute on function public.sesion_actual() to authenticated;
grant execute on function public.sesion_viva() to authenticated;

-- ── 2 · La RLS no reconoce una sesion cortada ─────────────────────────────

create or replace function public.get_restaurante_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select restaurante_id from (
    select restaurante_id, 1 as prio from public.usuarios where auth_id = auth.uid()
    union all
    select restaurante_id, 2 as prio from public.staff    where auth_id = auth.uid()
  ) t
  where restaurante_id is not null
    and public.sesion_viva()
  order by prio
  limit 1;
$$;

create or replace function public.capacidades_de_sesion() returns jsonb
language sql stable security definer set search_path = '' as $$
  with yo as (
    select restaurante_id, rol, true as activo, 1 as prio
      from public.usuarios where auth_id = auth.uid()
    union all
    select restaurante_id, rol, coalesce(activo, true), 2
      from public.staff where auth_id = auth.uid()
    order by prio
    limit 1
  )
  select case
           when yo.restaurante_id is null or not yo.activo
                or not public.sesion_viva() then '{}'::jsonb
           else coalesce(
             (select rp.capacidades from public.roles_permisos rp
               where rp.restaurante_id = yo.restaurante_id and rp.rol = yo.rol
               limit 1),
             public.capacidades_base(yo.rol))
         end
    from yo;
$$;

-- ── 3 · Las cajas ─────────────────────────────────────────────────────────

create table if not exists public.cajas (
  session_id uuid primary key,
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  nombre text,
  registrada_por uuid not null default auth.uid(),
  creada_en timestamptz not null default now()
);

alter table public.cajas enable row level security;
revoke all on public.cajas from public, anon, authenticated;
grant select, insert, update on public.cajas to authenticated;

-- Se escribe por la cola con upsert. Solo la propia sesion, en su
-- restaurante y con `gestion`: un mesero no puede declararse caja.
drop policy if exists cajas_lee on public.cajas;
create policy cajas_lee on public.cajas for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.tiene_capacidad('gestion')));

drop policy if exists cajas_registra on public.cajas;
create policy cajas_registra on public.cajas for insert to authenticated
  with check (session_id = (select public.sesion_actual())
              and restaurante_id = (select public.get_restaurante_id())
              and (select public.tiene_capacidad('gestion')));

drop policy if exists cajas_actualiza on public.cajas;
create policy cajas_actualiza on public.cajas for update to authenticated
  using (session_id = (select public.sesion_actual()))
  with check (session_id = (select public.sesion_actual())
              and restaurante_id = (select public.get_restaurante_id())
              and (select public.tiene_capacidad('gestion')));

-- Al registrar una caja se olvidan las filas de sesiones que ya no existen
-- (la caja cerro sesion y volvio a entrar): asi la tabla no crece sin fin.
create or replace function public.cajas_limpia() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.cajas c
   where c.restaurante_id = new.restaurante_id
     and c.session_id <> new.session_id
     and not exists (select 1 from auth.sessions s where s.id = c.session_id);
  return new;
end;
$$;

revoke all on function public.cajas_limpia() from public, anon, authenticated;

drop trigger if exists cajas_limpia on public.cajas;
create trigger cajas_limpia after insert on public.cajas
  for each row execute function public.cajas_limpia();

-- ── 4 · El corte al cerrar el turno ───────────────────────────────────────

create or replace function public.turno_cerrado_saca_telefonos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_cortadas int := 0;
  v_cajas int := 0;
  v_dueno int := 0;
begin
  -- Solo la transicion a cerrado. Un turno que llega ya cerrado (se abrio y
  -- se cerro sin red) entra como INSERT y tambien corta.
  if new.estado is distinct from 'cerrado'
     or (tg_op = 'UPDATE' and old.estado = 'cerrado')
     or new.restaurante_id is null then
    return new;
  end if;

  with cortadas as (
    delete from auth.sessions s
     where s.user_id in (select st.auth_id from public.staff st
                          where st.restaurante_id = new.restaurante_id
                            and st.auth_id is not null)
       and s.user_id not in (select u.auth_id from public.usuarios u
                              where u.restaurante_id = new.restaurante_id
                                and u.auth_id is not null)
       and s.id not in (select c.session_id from public.cajas c
                         where c.restaurante_id = new.restaurante_id)
       -- Quien cierra no cae aqui: detras del cierre suben su arqueo y su
       -- auditoria, y sin sesion moririan por RLS. La app lo saca en cuanto
       -- su cola queda vacia (useTelefonosFuera).
       and s.id is distinct from public.sesion_actual()
    returning 1
  )
  select count(*) into v_cortadas from cortadas;

  select count(*) into v_cajas
    from public.cajas c join auth.sessions s on s.id = c.session_id
   where c.restaurante_id = new.restaurante_id;

  select count(*) into v_dueno
    from auth.sessions s
   where s.user_id in (select u.auth_id from public.usuarios u
                        where u.restaurante_id = new.restaurante_id
                          and u.auth_id is not null);

  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values ('Sistema', 'CIERRE_SESIONES',
          format('Al cerrar el turno se cerraron %s sesiones de telefono. Siguen dentro: %s cajas y %s sesiones del dueno.',
                 v_cortadas, v_cajas, v_dueno),
          'info', 'CAJA', new.restaurante_id);

  return new;
end;
$$;

revoke all on function public.turno_cerrado_saca_telefonos() from public, anon, authenticated;

drop trigger if exists turno_cerrado_saca_telefonos on public.turnos;
create trigger turno_cerrado_saca_telefonos
  after insert or update of estado on public.turnos
  for each row execute function public.turno_cerrado_saca_telefonos();

-- ── 5 · Revocar un telefono ───────────────────────────────────────────────

create table if not exists public.revocaciones (
  id uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  session_id uuid,
  dispositivo text,
  revocado_por text,
  cerradas int not null default 0,
  creada_en timestamptz not null default now()
);

alter table public.revocaciones enable row level security;
revoke all on public.revocaciones from public, anon, authenticated;
grant select, insert on public.revocaciones to authenticated;

drop policy if exists revocaciones_lee on public.revocaciones;
create policy revocaciones_lee on public.revocaciones for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.tiene_capacidad('gestion')));

drop policy if exists revocaciones_inserta on public.revocaciones;
create policy revocaciones_inserta on public.revocaciones for insert to authenticated
  with check (restaurante_id = (select public.get_restaurante_id())
              and (select public.tiene_capacidad('gestion')));

-- Solo cierra la sesion si es de una cuenta de ESE restaurante: con el id de
-- sesion de otro local no se tumba a nadie. `cerradas` dice si encontro algo
-- (un telefono que nunca le paso su sesion al hub, o que ya habia caido).
create or replace function public.revocacion_cierra_sesion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_n int := 0;
begin
  if new.session_id is not null then
    with cerradas as (
      delete from auth.sessions s
       where s.id = new.session_id
         and (s.user_id in (select st.auth_id from public.staff st
                             where st.restaurante_id = new.restaurante_id)
              or s.user_id in (select u.auth_id from public.usuarios u
                                where u.restaurante_id = new.restaurante_id))
      returning 1
    )
    select count(*) into v_n from cerradas;
  end if;
  new.cerradas := v_n;
  return new;
end;
$$;

revoke all on function public.revocacion_cierra_sesion() from public, anon, authenticated;

drop trigger if exists revocacion_cierra_sesion on public.revocaciones;
create trigger revocacion_cierra_sesion before insert on public.revocaciones
  for each row execute function public.revocacion_cierra_sesion();
