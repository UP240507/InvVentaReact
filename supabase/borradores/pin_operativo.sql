-- El PIN operativo: el salvavidas del dueno y del gerente (0.3.8).
--
-- BORRADOR: vive en supabase/borradores/ y no en migrations/ porque todavia no
-- se aplica en AZUL, y el nombre de una migracion lleva el sello con que quedo
-- aplicada. `npm run base:local` aplica los borradores sobre el esquema base.
-- Al aplicarlo en AZUL (con el si de Chris) pasa a migrations/ con su sello.
--
-- QUE ES (decisiones D9 a D11 y E, F del 03-dic; diseno 04-dic §4)
--
-- Un segundo PIN en el registro que ya tiene cada uno: `staff` para el gerente
-- y los cargos administrativos que operan, `usuarios` para el dueno. Con el se
-- entra a las pantallas de mesero, con las capacidades de su puesto. Lo pone
-- cada quien en Mi perfil (Chris, 04-dic). Al dar de baja a alguien deja de
-- servir con el, porque login-pin rechaza al inactivo.
--
-- POR QUE SEIS DIGITOS EXACTOS
--
-- La pantalla del PIN pide seis (`LoginEmpleadosScreen`, PIN_LEN). Uno de
-- cuatro no se podria teclear.
--
-- POR QUE UN DISPARADOR Y NO UN INDICE UNICO
--
-- La regla es «unico en el local contra los dos PIN de todos»: un PIN operativo
-- no puede coincidir con el PIN de nadie (ni con el propio), ni con otro PIN
-- operativo, y viven en dos columnas de `staff` y en `usuarios`. Un indice
-- unico no cruza columnas ni tablas. `pin_acceso` es el nombre viejo de `pin`
-- y en AZUL vale lo mismo en las seis filas (medido el 05-dic): cuenta como
-- PIN, y que una fila tenga los dos iguales no es choque.
--
-- Aguanta la segunda pasada: `if not exists`, `or replace` y los disparadores
-- se quitan antes de crearse.

alter table public.staff add column if not exists pin_operativo text;
alter table public.usuarios add column if not exists pin_operativo text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'staff_pin_operativo_formato') then
    alter table public.staff add constraint staff_pin_operativo_formato
      check (pin_operativo is null or pin_operativo ~ '^[0-9]{6}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'usuarios_pin_operativo_formato') then
    alter table public.usuarios add constraint usuarios_pin_operativo_formato
      check (pin_operativo is null or pin_operativo ~ '^[0-9]{6}$');
  end if;
end $$;

-- ¿Alguien del local, salvo la fila (tabla, id), usa este PIN en cualquiera de
-- sus columnas? `contra_propio` pide contar tambien los PIN de la misma fila:
-- un PIN operativo no puede ser el PIN normal de su dueno.
create or replace function public.pin_ocupado(
  p_restaurante uuid, p_pin text, p_tabla text, p_id bigint, p_contra_propio boolean
) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff s
     where s.restaurante_id = p_restaurante
       and (p_pin in (s.pin, s.pin_acceso, s.pin_operativo))
       and (p_tabla <> 'staff' or s.id <> p_id
            or (p_contra_propio and p_pin in (s.pin, s.pin_acceso)))
  ) or exists (
    select 1 from public.usuarios u
     where u.restaurante_id = p_restaurante
       and u.pin_operativo = p_pin
       and (p_tabla <> 'usuarios' or u.id <> p_id)
  );
$$;

create or replace function public.verificar_pin_operativo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.pin_operativo is not null
     and (tg_op = 'INSERT' or new.pin_operativo is distinct from old.pin_operativo)
     and public.pin_ocupado(new.restaurante_id, new.pin_operativo, tg_table_name, new.id, true)
  then
    raise exception 'Ese PIN ya lo usa alguien del local.' using errcode = '23505';
  end if;

  -- Un PIN normal nuevo no puede pisar el PIN operativo de nadie.
  if tg_table_name = 'staff' then
    if new.pin is not null
       and (tg_op = 'INSERT' or new.pin is distinct from old.pin)
       and (new.pin = new.pin_operativo or exists (
             select 1 from public.staff s
              where s.restaurante_id = new.restaurante_id and s.id <> new.id
                and s.pin_operativo = new.pin
             union all
             select 1 from public.usuarios u
              where u.restaurante_id = new.restaurante_id
                and u.pin_operativo = new.pin))
    then
      raise exception 'Ese PIN ya lo usa alguien del local.' using errcode = '23505';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists staff_pin_operativo on public.staff;
create trigger staff_pin_operativo
  before insert or update of pin, pin_operativo on public.staff
  for each row execute function public.verificar_pin_operativo();

drop trigger if exists usuarios_pin_operativo on public.usuarios;
create trigger usuarios_pin_operativo
  before insert or update of pin_operativo on public.usuarios
  for each row execute function public.verificar_pin_operativo();

-- Nadie las llama a mano: la de disparador la llama el disparador, y
-- `pin_ocupado` diria a cualquiera si un PIN existe en otro local.
revoke all on function public.pin_ocupado(uuid, text, text, bigint, boolean) from public, anon, authenticated;
revoke all on function public.verificar_pin_operativo() from public, anon, authenticated;
