-- SUBIR PRECIOS EN MASA (fase 3; diseno del 24-dic, partes 2.3 a 2.6)
--
-- Un boton solo para el dueno: ve la lista con precio de hoy y precio nuevo,
-- la corrige y la aplica entera. Se puede deshacer.
--
--   1. `es_sesion_del_dueno` y `contrasena_reciente`: quien puede.
--   2. `subidas_precios`: una fila por subida, con el precio de antes y el
--      nuevo de cada producto. Solo la lee el dueno y nadie la escribe directo.
--   3. `rastro_de_carta`: se calla durante una subida (un renglon, no noventa).
--   4. `subir_precios` y `deshacer_subida_precios`: todo o nada.
--   5. `recetas` y `modificadores` entran a realtime (H57): los demas aparatos
--      se enteran de que el catalogo cambio.
--
-- Aguanta una segunda pasada: `create or replace`, `if not exists` y
-- `drop policy if exists`.

-- ── 1 · Quien puede ───────────────────────────────────────────────────────

-- El dueno es la fila de `usuarios`, no el rol Admin: en un local puede haber
-- un empleado con ese rol. Una sesion abierta con PIN operativo no cuenta,
-- aunque sea la cuenta del dueno (C1).
create or replace function public.es_sesion_del_dueno() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.sesion_viva()
     and exists (select 1 from public.usuarios u
                  where u.auth_id = auth.uid()
                    and u.restaurante_id is not null
                    and u.restaurante_id = public.get_restaurante_id())
     and not exists (select 1 from public.sesiones_operativas so
                      where so.session_id = public.sesion_actual());
$$;
revoke all on function public.es_sesion_del_dueno() from public, anon;
grant execute on function public.es_sesion_del_dueno() to authenticated;

-- Hace cuanto se tecleo la contrasena de ESTA sesion. Lo dice el token (`amr`),
-- que firma Auth: renovar el token no cambia esa hora.
create or replace function public.contrasena_reciente(p_minutos int default 5)
returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1
      from jsonb_array_elements(
             case when jsonb_typeof(auth.jwt() -> 'amr') = 'array'
                  then auth.jwt() -> 'amr' else '[]'::jsonb end) a
     where a ->> 'method' = 'password'
       and a ->> 'timestamp' ~ '^[0-9]{1,12}$'
       and to_timestamp((a ->> 'timestamp')::bigint)
           > now() - make_interval(mins => p_minutos));
$$;
revoke all on function public.contrasena_reciente(int) from public, anon, authenticated;

-- ── 2 · Lo que se guarda ──────────────────────────────────────────────────

create table if not exists public.subidas_precios (
  -- El id lo pone la pantalla: si se cae la red y se repite, es la misma.
  id uuid primary key,
  -- El orden para deshacer. La fecha sola podria empatar.
  orden bigint generated always as identity,
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  creada_en timestamptz not null default now(),
  hecha_por text not null,
  motivo text not null,
  regla text not null,
  productos int not null,
  precios int not null,
  -- [{tipo, id, opcion, nombre, campo, antes, despues}]
  cambios jsonb not null,
  deshecha_en timestamptz,
  deshecha_por text,
  motivo_deshacer text,
  -- Los que ya no tenian el precio de la subida: no se tocaron.
  sin_regresar jsonb
);
create index if not exists subidas_precios_local
  on public.subidas_precios (restaurante_id, orden desc);

alter table public.subidas_precios enable row level security;
revoke all on public.subidas_precios from public, anon, authenticated;
grant select on public.subidas_precios to authenticated;

drop policy if exists subidas_precios_lee on public.subidas_precios;
create policy subidas_precios_lee on public.subidas_precios
  for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.es_sesion_del_dueno()));

-- ── 3 · El rastro por producto se calla durante una subida ────────────────

create or replace function public.rastro_de_carta() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_quien text;
  v_accion text;
  v_detalles text;
  v_partes text[] := '{}';
  r record;
begin
  -- Una subida en masa deja UN renglon en Auditoria, no noventa: lo escribe
  -- `subir_precios`, que prende esta marca solo dentro de su transaccion.
  if current_setting('invventa.en_subida', true) = 'si' then
    return null;
  end if;

  -- Al borrar un restaurante entero (la purga) sus recetas caen en cascada:
  -- ya no hay local al que anotarle nada, y el insert tumbaria el borrado.
  if not exists (select 1 from public.restaurantes x where x.id = old.restaurante_id) then
    return null;
  end if;

  if tg_table_name = 'recetas' then
    if tg_op = 'DELETE' then
      v_accion := 'RECETA_BORRADA';
      v_detalles := format('Se borró %s (%s).', old.nombre,
                           public.precio_en_texto(old.precio_venta));
    else
      if new.precio_venta is distinct from old.precio_venta then
        v_partes := v_partes || format('de %s a %s',
          public.precio_en_texto(old.precio_venta),
          public.precio_en_texto(new.precio_venta));
      end if;
      if new.precio_vespertino is distinct from old.precio_vespertino then
        v_partes := v_partes || format('en la tarde, de %s a %s',
          public.precio_en_texto(old.precio_vespertino),
          public.precio_en_texto(new.precio_vespertino));
      end if;
      if cardinality(v_partes) > 0 then
        v_accion := 'CAMBIO_PRECIO';
        v_detalles := format('%s: %s.', new.nombre, array_to_string(v_partes, '; '));
      end if;
      -- Archivar y cambiar el precio a la vez no pasa en la pantalla, pero si
      -- pasa, caben los dos en un renglon.
      if old.activo is distinct from false and new.activo is false then
        v_accion := coalesce(v_accion, 'RECETA_ARCHIVADA');
        v_detalles := concat_ws(' ', v_detalles,
                                format('Se archivó %s.', new.nombre));
      end if;
    end if;
  elsif tg_op = 'UPDATE' then
    -- Los extras viven dentro de `opciones`. Primero se comparan por su id. La
    -- pantalla no edita una opcion: se quita y se agrega otra vez, con id
    -- nuevo. Por eso las que se quedan sin pareja se buscan por nombre; si hay
    -- dos con el mismo nombre, se emparejan en el orden de la lista. Una de
    -- nombre nuevo, o una quitada, no es un cambio de precio. El texto que no
    -- sea numero se lee como cero: un dato raro no puede impedir guardar.
    for r in
      with crudas as (
        select 'antes' as lado, x.o, x.n
          from jsonb_array_elements(
                 case when jsonb_typeof(old.opciones) = 'array'
                      then old.opciones else '[]'::jsonb end) with ordinality x(o, n)
        union all
        select 'despues', x.o, x.n
          from jsonb_array_elements(
                 case when jsonb_typeof(new.opciones) = 'array'
                      then new.opciones else '[]'::jsonb end) with ordinality x(o, n)
      ), ops as (
        select lado, n, o->>'id_opcion' as id, btrim(o->>'nombre') as nombre,
               lower(btrim(o->>'nombre')) as clave,
               case when o->>'precio_extra' ~ '^-?[0-9]+(\.[0-9]+)?$'
                    then (o->>'precio_extra')::numeric else 0 end as precio
          from crudas
      ), sueltas as (
        select o.*, row_number() over (partition by o.lado, o.clave order by o.n) as turno
          from ops o
         where not exists (select 1 from ops p where p.lado <> o.lado and p.id = o.id)
      ), parejas as (
        select d.n, d.nombre, a.precio as antes, d.precio as despues
          from ops d join ops a on a.id = d.id
         where d.lado = 'despues' and a.lado = 'antes'
        union all
        select d.n, d.nombre, a.precio, d.precio
          from sueltas d join sueltas a on a.clave = d.clave and a.turno = d.turno
         where d.lado = 'despues' and a.lado = 'antes'
      )
      select nombre, antes, despues from parejas
       where antes is distinct from despues
       order by n
    loop
      v_partes := v_partes || format('%s de %s a %s', r.nombre,
        public.precio_en_texto(r.antes), public.precio_en_texto(r.despues));
    end loop;
    if cardinality(v_partes) > 0 then
      v_accion := 'CAMBIO_PRECIO';
      v_detalles := format('Extras de %s: %s.', new.nombre,
                           array_to_string(v_partes, '; '));
    end if;
  end if;

  if v_accion is null then
    return null;
  end if;

  select coalesce(
           (select u.nombre from public.usuarios u where u.auth_id = auth.uid() limit 1),
           (select s.nombre from public.staff s where s.auth_id = auth.uid() limit 1),
           'Base')
    into v_quien;

  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values (v_quien, v_accion, v_detalles, 'warning', 'Recetas', old.restaurante_id);
  return null;
end;
$$;
revoke all on function public.rastro_de_carta() from public, anon, authenticated;

-- ── 4 · Subir y deshacer ──────────────────────────────────────────────────

-- El precio que hay ahora en la base para un cambio, o null si ya no existe.
-- Un extra se busca por su id dentro del grupo; con dos opciones del mismo id
-- no se sabe cual es, y cuenta como que ya no esta.
create or replace function public.precio_de_carta(p_rid uuid, p_cambio jsonb)
returns numeric
language sql stable set search_path = '' as $$
  select case
    when p_cambio ->> 'tipo' = 'receta' then
      (select case p_cambio ->> 'campo'
                when 'precio_venta' then r.precio_venta
                when 'precio_vespertino' then r.precio_vespertino end
         from public.recetas r
        where r.restaurante_id = p_rid and r.id = (p_cambio ->> 'id')::bigint)
    when p_cambio ->> 'tipo' = 'extra' then
      (select case when count(*) = 1 then max(
                case when o ->> 'precio_extra' ~ '^[0-9]+(\.[0-9]+)?$'
                     then (o ->> 'precio_extra')::numeric end) end
         from public.modificadores m,
              jsonb_array_elements(case when jsonb_typeof(m.opciones) = 'array'
                                        then m.opciones else '[]'::jsonb end) o
        where m.restaurante_id = p_rid and m.id = (p_cambio ->> 'id')::bigint
          and o ->> 'id_opcion' = p_cambio ->> 'opcion')
  end;
$$;
revoke all on function public.precio_de_carta(uuid, jsonb) from public, anon, authenticated;

-- Escribe la lista. `p_lado` dice que precio poner: 'despues' al subir,
-- 'antes' al deshacer.
create or replace function public.poner_precios(p_rid uuid, p_cambios jsonb, p_lado text)
returns void
language plpgsql set search_path = '' as $$
begin
  perform set_config('invventa.en_subida', 'si', true);

  update public.recetas r
     set precio_venta = coalesce(c.venta, r.precio_venta),
         precio_vespertino = coalesce(c.tarde, r.precio_vespertino)
    from (select (x ->> 'id')::bigint as id,
                 max((x ->> p_lado)::numeric) filter (where x ->> 'campo' = 'precio_venta') as venta,
                 max((x ->> p_lado)::numeric) filter (where x ->> 'campo' = 'precio_vespertino') as tarde
            from jsonb_array_elements(p_cambios) x
           where x ->> 'tipo' = 'receta'
           group by 1) c
   where r.id = c.id and r.restaurante_id = p_rid;

  -- Solo cambia `precio_extra` de esas opciones: el orden, los insumos y lo
  -- demas del grupo se quedan como estan.
  update public.modificadores m
     set opciones = (
           select jsonb_agg(
                    case when c.precio is null then o.v
                         else o.v || jsonb_build_object('precio_extra', c.precio) end
                    order by o.n)
             from jsonb_array_elements(m.opciones) with ordinality o(v, n)
             left join (select x ->> 'opcion' as opcion, (x ->> p_lado)::numeric as precio
                          from jsonb_array_elements(p_cambios) x
                         where x ->> 'tipo' = 'extra'
                           and (x ->> 'id')::bigint = m.id) c
               on c.opcion = o.v ->> 'id_opcion')
   where m.restaurante_id = p_rid
     and m.id in (select (x ->> 'id')::bigint
                    from jsonb_array_elements(p_cambios) x
                   where x ->> 'tipo' = 'extra');

  perform set_config('invventa.en_subida', '', true);
end;
$$;
revoke all on function public.poner_precios(uuid, jsonb, text) from public, anon, authenticated;

-- Quien es, y las dos puertas: la cuenta del dueno y la contrasena recien
-- puesta. Devuelve su nombre.
create or replace function public.exigir_dueno_con_contrasena() returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_nombre text;
begin
  if not public.es_sesion_del_dueno() then
    raise exception 'Solo la cuenta del dueno sube precios en masa.' using errcode = '42501';
  end if;
  if not public.contrasena_reciente(5) then
    raise exception 'Hay que poner la contrasena otra vez.' using errcode = '42501';
  end if;
  select coalesce(u.nombre, u.username, 'Dueño') into v_nombre
    from public.usuarios u where u.auth_id = auth.uid()
     and u.restaurante_id = public.get_restaurante_id() limit 1;
  return v_nombre;
end;
$$;
revoke all on function public.exigir_dueno_con_contrasena() from public, anon, authenticated;

-- Contesta {ok:true, productos, precios} o {ok:false, cambiaron:[...]} si
-- algun precio ya no es el que el dueno reviso. En ese caso no sube ninguno.
create or replace function public.subir_precios(
  p_id uuid, p_motivo text, p_regla text, p_cambios jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_quien text := public.exigir_dueno_con_contrasena();
  v_rid uuid := public.get_restaurante_id();
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_regla text := btrim(coalesce(p_regla, ''));
  v_ya public.subidas_precios;
  v_cambiaron jsonb;
  v_productos int;
  v_precios int;
begin
  if p_id is null then
    raise exception 'Falta el id de la subida.' using errcode = '22023';
  end if;
  if v_motivo = '' or length(v_motivo) > 300 then
    raise exception 'Falta el motivo.' using errcode = '22023';
  end if;
  if length(v_regla) > 60 then
    raise exception 'La regla es muy larga.' using errcode = '22023';
  end if;

  -- Una subida a la vez por local: dos toques seguidos no se cruzan.
  perform pg_advisory_xact_lock(hashtextextended('subidas_precios:' || v_rid::text, 0));

  select * into v_ya from public.subidas_precios where id = p_id;
  if found then
    if v_ya.restaurante_id <> v_rid then
      raise exception 'Ese id ya esta usado.' using errcode = '22023';
    end if;
    return jsonb_build_object('ok', true, 'repetida', true,
      'productos', v_ya.productos, 'precios', v_ya.precios);
  end if;

  if jsonb_typeof(p_cambios) is distinct from 'array'
     or jsonb_array_length(p_cambios) = 0
     or jsonb_array_length(p_cambios) > 5000 then
    raise exception 'La lista de precios no es valida.' using errcode = '22023';
  end if;
  -- Aqui solo se sube. Bajar es deshacer, o la receta una por una.
  if exists (
    select 1 from jsonb_array_elements(p_cambios) x
     where not coalesce(
       x ->> 'id' ~ '^[0-9]{1,18}$'
       and ((x ->> 'tipo' = 'receta' and x ->> 'campo' in ('precio_venta', 'precio_vespertino'))
            or (x ->> 'tipo' = 'extra' and x ->> 'campo' = 'precio_extra'
                and x ->> 'opcion' is not null))
       and x ->> 'antes' ~ '^[0-9]{1,9}(\.[0-9]+)?$'
       and x ->> 'despues' ~ '^[0-9]{1,9}(\.[0-9]{1,2})?$', false))
  then
    raise exception 'La lista de precios no es valida.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_cambios) x
              where (x ->> 'antes')::numeric <= 0
                 or (x ->> 'despues')::numeric <= (x ->> 'antes')::numeric) then
    raise exception 'Un precio nuevo no es mayor que el de hoy.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_cambios) x
              group by x ->> 'tipo', (x ->> 'id')::bigint, x ->> 'opcion', x ->> 'campo'
             having count(*) > 1) then
    raise exception 'Un precio viene dos veces.' using errcode = '22023';
  end if;

  -- Se apartan las filas antes de comparar: nadie las cambia entre la
  -- comparacion y la escritura.
  perform 1 from public.recetas r
    where r.restaurante_id = v_rid
      and r.id in (select (x ->> 'id')::bigint from jsonb_array_elements(p_cambios) x
                    where x ->> 'tipo' = 'receta')
    order by r.id for update;
  perform 1 from public.modificadores m
    where m.restaurante_id = v_rid
      and m.id in (select (x ->> 'id')::bigint from jsonb_array_elements(p_cambios) x
                    where x ->> 'tipo' = 'extra')
    order by m.id for update;

  select jsonb_agg(x || jsonb_build_object('ahora', h.ahora)) into v_cambiaron
    from jsonb_array_elements(p_cambios) x
   cross join lateral (select public.precio_de_carta(v_rid, x) as ahora) h
   where h.ahora is distinct from (x ->> 'antes')::numeric;
  if v_cambiaron is not null then
    return jsonb_build_object('ok', false, 'cambiaron', v_cambiaron);
  end if;

  perform public.poner_precios(v_rid, p_cambios, 'despues');

  select count(distinct (x ->> 'tipo', x ->> 'id', x ->> 'opcion')), count(*)
    into v_productos, v_precios
    from jsonb_array_elements(p_cambios) x;

  insert into public.subidas_precios
    (id, restaurante_id, hecha_por, motivo, regla, productos, precios, cambios)
  values (p_id, v_rid, v_quien, v_motivo, v_regla, v_productos, v_precios, p_cambios);

  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values (v_quien, 'SUBIDA_PRECIOS',
          format('Subió %s a %s %s. Motivo: %s',
                 case when v_regla = '' then 'precios' else v_regla end, v_productos,
                 case when v_productos = 1 then 'producto' else 'productos' end, v_motivo),
          'warning', 'Recetas', v_rid);

  return jsonb_build_object('ok', true, 'repetida', false,
    'productos', v_productos, 'precios', v_precios);
end;
$$;
revoke all on function public.subir_precios(uuid, text, text, jsonb) from public, anon;
grant execute on function public.subir_precios(uuid, text, text, jsonb) to authenticated;

-- Deshace la ultima subida viva. Solo regresa los precios que siguen siendo
-- los que puso la subida: lo corregido despues no se toca y se devuelve en
-- `sin_regresar`.
create or replace function public.deshacer_subida_precios(p_id uuid, p_motivo text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_quien text := public.exigir_dueno_con_contrasena();
  v_rid uuid := public.get_restaurante_id();
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_s public.subidas_precios;
  v_regresan jsonb;
  v_quedan jsonb;
begin
  if v_motivo = '' or length(v_motivo) > 300 then
    raise exception 'Falta el motivo.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('subidas_precios:' || v_rid::text, 0));

  select * into v_s from public.subidas_precios
   where id = p_id and restaurante_id = v_rid;
  if not found then
    raise exception 'Esa subida no existe.' using errcode = 'P0002';
  end if;
  if v_s.deshecha_en is not null then
    return jsonb_build_object('ok', true, 'repetida', true,
      'sin_regresar', coalesce(v_s.sin_regresar, '[]'::jsonb));
  end if;
  -- De la mas nueva a la mas vieja: deshacer una de en medio dejaria precios
  -- que nadie eligio.
  if exists (select 1 from public.subidas_precios s
              where s.restaurante_id = v_rid and s.deshecha_en is null
                and s.orden > v_s.orden) then
    raise exception 'Primero hay que deshacer la subida mas reciente.' using errcode = '22023';
  end if;

  perform 1 from public.recetas r
    where r.restaurante_id = v_rid
      and r.id in (select (x ->> 'id')::bigint from jsonb_array_elements(v_s.cambios) x
                    where x ->> 'tipo' = 'receta')
    order by r.id for update;
  perform 1 from public.modificadores m
    where m.restaurante_id = v_rid
      and m.id in (select (x ->> 'id')::bigint from jsonb_array_elements(v_s.cambios) x
                    where x ->> 'tipo' = 'extra')
    order by m.id for update;

  select coalesce(jsonb_agg(x) filter (where h.ahora = (x ->> 'despues')::numeric), '[]'::jsonb),
         coalesce(jsonb_agg(x || jsonb_build_object('ahora', h.ahora))
                    filter (where h.ahora is distinct from (x ->> 'despues')::numeric), '[]'::jsonb)
    into v_regresan, v_quedan
    from jsonb_array_elements(v_s.cambios) x
   cross join lateral (select public.precio_de_carta(v_rid, x) as ahora) h;

  perform public.poner_precios(v_rid, v_regresan, 'antes');

  update public.subidas_precios
     set deshecha_en = now(), deshecha_por = v_quien,
         motivo_deshacer = v_motivo, sin_regresar = v_quedan
   where id = p_id;

  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values (v_quien, 'SUBIDA_PRECIOS_DESHECHA',
          format('Deshizo la subida de %s a %s %s. Regresaron %s de %s precios. Motivo: %s',
                 case when v_s.regla = '' then 'precios' else v_s.regla end, v_s.productos,
                 case when v_s.productos = 1 then 'producto' else 'productos' end,
                 jsonb_array_length(v_regresan), v_s.precios, v_motivo),
          'warning', 'Recetas', v_rid);

  return jsonb_build_object('ok', true, 'repetida', false, 'sin_regresar', v_quedan);
end;
$$;
revoke all on function public.deshacer_subida_precios(uuid, text) from public, anon;
grant execute on function public.deshacer_subida_precios(uuid, text) to authenticated;

-- ── 5 · El catalogo entra a realtime (H57) ────────────────────────────────

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['recetas', 'modificadores'] loop
      if not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime'
                        and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
