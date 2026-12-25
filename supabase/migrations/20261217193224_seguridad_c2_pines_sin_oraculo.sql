-- C2 (revisión de seguridad 17-dic-2026)
-- 1) Nadie con sesión lee la llave HMAC del local.
drop policy if exists pin_llaves_lee_gestion on public.pin_llaves;
revoke select on public.pin_llaves from authenticated;

-- 2) Gerencia sigue viendo quién tiene PIN, pero ya no el hash.
revoke select on public.pines from authenticated;
grant select (id, restaurante_id, staff_id, usuario_id, tipo, updated_at) on public.pines to authenticated;

-- 3) Freno a los cambios de PIN, para que poner_pin no sirva para adivinar PINs ajenos.
create table if not exists public.pin_cambios (
  id bigint generated always as identity primary key,
  auth_id uuid not null,
  restaurante_id uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists pin_cambios_auth_fecha on public.pin_cambios (auth_id, created_at desc);
alter table public.pin_cambios enable row level security;
revoke all on public.pin_cambios from anon, authenticated;

CREATE OR REPLACE FUNCTION public.poner_pin(p_tabla text, p_id bigint, p_tipo text, p_pin text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
  v_rid uuid := public.get_restaurante_id();
  v_su_rid uuid;
  v_auth uuid;
  v_hora integer;
  v_dia integer;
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

  -- Freno: 20 cambios por hora y 60 por día por cuenta.
  select count(*) filter (where c.created_at > now() - interval '1 hour'),
         count(*)
    into v_hora, v_dia
    from public.pin_cambios c
   where c.auth_id = auth.uid() and c.created_at > now() - interval '1 day';
  if v_hora >= 20 or v_dia >= 60 then
    raise exception 'Demasiados cambios de PIN. Intenta mas tarde.' using errcode = 'P0429';
  end if;

  perform public.guardar_pin_interno(
    v_rid,
    case when p_tabla = 'staff' then p_id end,
    case when p_tabla = 'usuarios' then p_id end,
    p_tipo, p_pin);

  delete from public.pin_cambios where created_at < now() - interval '2 days';
  insert into public.pin_cambios (auth_id, restaurante_id) values (auth.uid(), v_rid);
end;
$function$;

-- 4) verificar_pin: además del freno de 5 seguidos, un tope de 30 fallos por día.
CREATE OR REPLACE FUNCTION public.verificar_pin(p_pin text)
 RETURNS TABLE(tabla text, id bigint, tipo text) LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
  v_rid uuid := public.get_restaurante_id();
  v_espera integer;
  v_ultimos boolean[];
  v_ultimo timestamptz;
  v_fallos_dia integer;
  v_hash text;
  v_tabla text;
  v_id bigint;
  v_tipo text;
begin
  if v_rid is null then
    raise exception 'Sin sesion.' using errcode = '42501';
  end if;
  -- El freno: 5 fallos seguidos y la sesion espera. Un PIN equivocado no dice
  -- de quien era, asi que se lee por quien pregunta.
  v_espera := case when public.tiene_capacidad('elevado') then 30 else 60 end;
  select array_agg(t.exito), max(t.created_at) into v_ultimos, v_ultimo
    from (select i.exito, i.created_at from public.pin_intentos i
           where i.auth_id = auth.uid()
           order by i.created_at desc limit 5) t;
  if coalesce(array_length(v_ultimos, 1), 0) = 5
     and not (true = any (v_ultimos))
     and v_ultimo > now() - make_interval(secs => v_espera) then
    raise exception 'Demasiados intentos. Espera % segundos.', v_espera using errcode = 'P0429';
  end if;

  select count(*) into v_fallos_dia from public.pin_intentos i
   where i.auth_id = auth.uid() and not i.exito
     and i.created_at > now() - interval '1 day';
  if v_fallos_dia >= 30 then
    raise exception 'PIN bloqueado por hoy. Pide ayuda a gerencia.' using errcode = 'P0429';
  end if;

  v_hash := public.hash_pin(v_rid, btrim(coalesce(p_pin, '')));
  select case when p.staff_id is not null then 'staff' else 'usuarios' end,
         coalesce(p.staff_id, p.usuario_id), p.tipo
    into v_tabla, v_id, v_tipo
    from public.pines p
    left join public.staff s on s.id = p.staff_id
   where p.restaurante_id = v_rid and p.hash = v_hash
     and (p.staff_id is null or coalesce(s.activo, true))
   limit 1;

  delete from public.pin_intentos where created_at < now() - interval '2 days';
  insert into public.pin_intentos (auth_id, exito) values (auth.uid(), v_id is not null);

  if v_id is not null then
    return query select v_tabla, v_id, v_tipo;
  end if;
end;
$function$;