-- Seguridad 0.3.9 · migracion B: fuera los PIN en claro.
--
-- NO SE APLICA CON LA 0.3.9. Va cuando todos los aparatos del local ya
-- tienen la 0.3.9 (diseno del 05-dic, §8). Hasta entonces la 0.3.8 sigue
-- comparando el PIN en el aparato, y el puente de la migracion A le copia a
-- `pines` lo que todavia escriba en claro.
--
-- Vive en `borradores/despues/` y no en `borradores/` porque
-- `npm run base:local` aplica todo `.sql` de `borradores/` en cada
-- reconstruccion, y esta no debe entrar sola.
--
-- Antes de moverla a `borradores/`:
--   1. `scripts/base-local.mjs` lee los PIN del local de prueba de
--      `staff.pin` para escribir `.env.e2e`. Tiene que sacarlos de otro
--      lado (fijos en el script, por ejemplo), o la base local se cae.
--   2. Ninguna cola de sincronizacion vieja con filas de `staff` de la 0.3.8
--      (traen `pin`): PostgREST rechazaria la columna y la fila se atoraria.
--
-- Que hace:
--   1. Comprueba que cada PIN en claro esta en `pines` con su hash. Si
--      alguno no, se detiene sin tocar nada: quitar la columna lo perderia.
--   2. Quita lo que solo existia para el PIN en claro: los disparadores
--      puente y de unicidad, `puente_pin_en_claro`, `verificar_pin_operativo`,
--      `pin_ocupado` y el indice `uq_staff_restaurante_pin` (la unicidad la
--      lleva `pines`).
--   3. `poner_pin` deja de vaciar las columnas en claro.
--   4. Quita `staff.pin`, `staff.pin_acceso`, `staff.pin_operativo` y
--      `usuarios.pin_operativo`.
--
-- Aguanta una segunda pasada: la comprobacion mira si las columnas existen,
-- y todo lo demas es `if exists` o `create or replace`.

-- ── 1 · Que no se pierda ningun PIN ───────────────────────────────────────
do $$
declare
  v_faltan int := 0;
  v_n int;
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'staff'
                and column_name = 'pin') then
    execute $q$
      select count(*) from public.staff s
       where s.restaurante_id is not null
         and coalesce(s.pin, s.pin_acceso) is not null
         and not exists (
           select 1 from public.pines p
            where p.staff_id = s.id and p.tipo = 'acceso'
              and p.hash = public.hash_pin(s.restaurante_id, coalesce(s.pin, s.pin_acceso)))
    $q$ into v_n;
    v_faltan := v_faltan + v_n;
  end if;

  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'staff'
                and column_name = 'pin_operativo') then
    execute $q$
      select count(*) from public.staff s
       where s.restaurante_id is not null and s.pin_operativo is not null
         and not exists (
           select 1 from public.pines p
            where p.staff_id = s.id and p.tipo = 'operativo'
              and p.hash = public.hash_pin(s.restaurante_id, s.pin_operativo))
    $q$ into v_n;
    v_faltan := v_faltan + v_n;
  end if;

  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'usuarios'
                and column_name = 'pin_operativo') then
    execute $q$
      select count(*) from public.usuarios u
       where u.restaurante_id is not null and u.pin_operativo is not null
         and not exists (
           select 1 from public.pines p
            where p.usuario_id = u.id and p.tipo = 'operativo'
              and p.hash = public.hash_pin(u.restaurante_id, u.pin_operativo))
    $q$ into v_n;
    v_faltan := v_faltan + v_n;
  end if;

  if v_faltan > 0 then
    raise exception 'Hay % PIN en claro que no estan en pines. No se quita nada.', v_faltan;
  end if;
end;
$$;

-- ── 2 · Lo que solo servia al PIN en claro ────────────────────────────────
drop trigger if exists staff_puente_pin on public.staff;
drop trigger if exists usuarios_puente_pin on public.usuarios;
drop trigger if exists staff_pin_operativo on public.staff;
drop trigger if exists usuarios_pin_operativo on public.usuarios;
drop function if exists public.puente_pin_en_claro();
drop function if exists public.verificar_pin_operativo();
drop function if exists public.pin_ocupado(uuid, text, text, bigint, boolean);
drop index if exists public.uq_staff_restaurante_pin;

-- ── 3 · poner_pin sin columnas en claro ───────────────────────────────────
-- La misma de la migracion A sin el bloque de la transicion. Las
-- comprobaciones (local, tipo, `gestion` u operativo propio) no cambian.
create or replace function public.poner_pin(p_tabla text, p_id bigint, p_tipo text, p_pin text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rid uuid := public.get_restaurante_id();
  v_su_rid uuid;
  v_auth uuid;
begin
  if v_rid is null then
    raise exception 'Sin sesion.' using errcode = '42501';
  end if;
  if p_tipo is null or p_tipo not in ('acceso', 'operativo') then
    raise exception 'Tipo de PIN desconocido.' using errcode = '22023';
  end if;
  if p_tabla = 'staff' then
    select restaurante_id, auth_id into v_su_rid, v_auth from public.staff where id = p_id;
  elsif p_tabla = 'usuarios' then
    if p_tipo <> 'operativo' then
      raise exception 'Una cuenta con contrasena solo lleva PIN operativo.' using errcode = '22023';
    end if;
    select restaurante_id, auth_id into v_su_rid, v_auth from public.usuarios where id = p_id;
  else
    raise exception 'Tabla desconocida.' using errcode = '22023';
  end if;
  if v_su_rid is distinct from v_rid then
    raise exception 'No existe en tu local.' using errcode = '42501';
  end if;
  if not public.tiene_capacidad('gestion')
     and not (p_tipo = 'operativo' and v_auth = auth.uid()) then
    raise exception 'Sin permiso para cambiar ese PIN.' using errcode = '42501';
  end if;

  perform public.guardar_pin_interno(
    v_rid,
    case when p_tabla = 'staff' then p_id end,
    case when p_tabla = 'usuarios' then p_id end,
    p_tipo, p_pin);
end;
$$;

revoke all on function public.poner_pin(text, bigint, text, text) from public, anon;
grant execute on function public.poner_pin(text, bigint, text, text) to authenticated;

-- ── 4 · Las columnas ──────────────────────────────────────────────────────
alter table public.staff drop column if exists pin;
alter table public.staff drop column if exists pin_acceso;
alter table public.staff drop column if exists pin_operativo;
alter table public.usuarios drop column if exists pin_operativo;
