-- H52 · La hora de la base y la zona del local (0.3.12).
--
-- Decidido por Chris el 07-dic; diseno aprobado el 08-dic en
-- DISENO_08-DIC_H52_HORA_DE_LA_BASE.md. Hasta hoy todo se fechaba con la
-- hora del aparato y la base guardaba lo que le llegaba: moviendo la fecha
-- del telefono se checaba manana. Lo que hace:
--
--   1. `hora_de_la_base()`: la app la consulta para anclar su reloj. Desde
--      ahi cuenta con un reloj que no cambia aunque se mueva la fecha.
--   2. `configuracion.zona_horaria`: el dia de trabajo se cuenta en la zona
--      del local, no en la del telefono. Solo la cambia quien administra.
--   3. `recibido_en` y `hora_estado` en lo que cuenta dinero o tiempo. La
--      base pone `recibido_en` y nadie lo cambia. `hora_estado`:
--        ok             lo normal;
--        sin_verificar  la app no tenia hora de la base (abrio sin red);
--        dudosa         la base la vio en el futuro;
--        ajustada       el gerente o el dueno la reviso (solo asistencias).
--   4. El trigger `sellar_hora`: pone `recibido_en`, marca `dudosa` lo que
--      llega mas de 2 minutos en el futuro y lo deja en Auditoria. Una hora
--      en el pasado NO es rara: es lo que sube tarde de la cola offline y el
--      cierre sugerido del checador.
--   5. Asistencias: hasta hoy la politica era ALL por local, asi que
--      cualquier sesion del local podia cambiar o borrar marcas. Ahora solo
--      se leen e insertan; se cambian unicamente con `ajustar_asistencia`.
--   6. `ajustar_asistencia()`: con `gestion` y motivo; deja la hora de antes
--      y la nueva en Auditoria. El PIN de gestion lo pide la app antes.
--
-- Aguanta una segunda pasada: `if not exists`, `create or replace` y
-- `drop ... if exists` antes de cada trigger y politica.

-- ── 1 · La hora de la base ────────────────────────────────────────────────

-- `clock_timestamp()` y no `now()`: `now()` es la hora en que empezo la
-- transaccion, y para anclar un reloj interesa la del momento de responder.
create or replace function public.hora_de_la_base() returns timestamptz
language sql volatile set search_path = '' as $$
  select clock_timestamp();
$$;

-- Tambien para `anon`: la pantalla del PIN ya fecha cosas antes de que haya
-- sesion, y la hora no dice nada del negocio.
revoke all on function public.hora_de_la_base() from public;
grant execute on function public.hora_de_la_base() to anon, authenticated;

-- ── 2 · La zona del local ─────────────────────────────────────────────────

alter table public.configuracion
  add column if not exists zona_horaria text not null default 'America/Mexico_City';

-- Un `check` no puede consultar `pg_timezone_names`; un trigger si. Una zona
-- mal escrita haria que todos los dias del local se contaran mal.
create or replace function public.configuracion_zona_valida() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names z
                  where z.name = new.zona_horaria) then
    raise exception 'La zona horaria "%" no existe.', new.zona_horaria
      using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function public.configuracion_zona_valida() from public, anon, authenticated;

drop trigger if exists configuracion_zona_valida on public.configuracion;
create trigger configuracion_zona_valida
  before insert or update of zona_horaria on public.configuracion
  for each row execute function public.configuracion_zona_valida();

-- La zona se suma a los campos que solo cambia quien administra (0.3.9).
create or replace function public.configuracion_campos_del_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.tiene_capacidad('admin_config') then
    return new;
  end if;
  new.horas_jornada := old.horas_jornada;
  new.recado_escala_seg := old.recado_escala_seg;
  new.pesos_por_punto := old.pesos_por_punto;
  new.recompensas := old.recompensas;
  new.zona_horaria := old.zona_horaria;
  return new;
end;
$$;

revoke all on function public.configuracion_campos_del_admin() from public, anon, authenticated;

-- ── 3 · Las columnas ──────────────────────────────────────────────────────

do $$
declare
  t text;
begin
  foreach t in array array['asistencias', 'turnos', 'ventas', 'comandas',
                           'movimientos', 'ordenes_compra', 'propinas_reparto',
                           'auditoria']
  loop
    execute format('alter table public.%I add column if not exists recibido_en timestamptz', t);
    execute format('alter table public.%I add column if not exists hora_estado text not null default %L', t, 'ok');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_hora_estado_valido');
    execute format('alter table public.%I add constraint %I check (hora_estado in (%L, %L, %L, %L))',
                   t, t || '_hora_estado_valido', 'ok', 'sin_verificar', 'dudosa', 'ajustada');
  end loop;
end;
$$;

-- ── 4 · El sello ──────────────────────────────────────────────────────────

-- Un solo trigger para las ocho tablas. Los argumentos son las columnas de
-- hora de cada una (turnos tiene dos: apertura y cierre).
create or replace function public.sellar_hora() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_nueva jsonb := to_jsonb(new);
  v_vieja jsonb;
  v_col text;
  v_hora timestamptz;
  v_dudosa text;
  v_ajuste boolean := coalesce(current_setting('invventa.ajuste_hora', true), '') = 'si';
begin
  if tg_op = 'UPDATE' then
    v_vieja := to_jsonb(old);
    new.recibido_en := old.recibido_en;
  else
    new.recibido_en := now();
  end if;

  -- Lo unico que la app puede mandar es `ok` o `sin_verificar`; `dudosa` la
  -- pone la base y `ajustada` solo el ajuste.
  if not v_ajuste and new.hora_estado not in ('ok', 'sin_verificar') then
    new.hora_estado := 'ok';
  end if;

  foreach v_col in array tg_argv loop
    continue when v_nueva ->> v_col is null;
    -- En un UPDATE solo cuenta una hora que cambio.
    continue when tg_op = 'UPDATE' and (v_vieja ->> v_col) is not distinct from (v_nueva ->> v_col);
    v_hora := (v_nueva ->> v_col)::timestamptz;
    if v_hora > now() + interval '2 minutes' then
      v_dudosa := v_col;
    end if;
  end loop;

  if v_dudosa is not null and not v_ajuste then
    new.hora_estado := 'dudosa';
    -- En auditoria misma no se escribe otra fila: la marca basta.
    if tg_table_name <> 'auditoria' then
      insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
      values ('Sistema', 'HORA_IMPOSIBLE',
              format('Llego a %s (id %s) con %s = %s, y la base marcaba %s. Quedo como hora dudosa.',
                     tg_table_name, v_nueva ->> 'id', v_dudosa,
                     to_char((v_nueva ->> v_dudosa)::timestamptz at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS "UTC"'),
                     to_char(now() at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS "UTC"')),
              'warning', 'Reloj', new.restaurante_id);
    end if;
  end if;

  -- Una marca que ya se reviso o se marco no vuelve a `ok` por una escritura
  -- cualquiera (un reintento de la cola, un upsert): solo con el ajuste.
  if tg_op = 'UPDATE' and not v_ajuste
     and old.hora_estado in ('sin_verificar', 'dudosa', 'ajustada')
     and new.hora_estado = 'ok' then
    new.hora_estado := old.hora_estado;
  end if;

  return new;
end;
$$;

revoke all on function public.sellar_hora() from public, anon, authenticated;

drop trigger if exists sellar_hora on public.asistencias;
create trigger sellar_hora before insert or update on public.asistencias
  for each row execute function public.sellar_hora('fecha_hora');

drop trigger if exists sellar_hora on public.turnos;
create trigger sellar_hora before insert or update on public.turnos
  for each row execute function public.sellar_hora('fecha_apertura', 'fecha_cierre');

drop trigger if exists sellar_hora on public.ventas;
create trigger sellar_hora before insert or update on public.ventas
  for each row execute function public.sellar_hora('fecha');

drop trigger if exists sellar_hora on public.comandas;
create trigger sellar_hora before insert or update on public.comandas
  for each row execute function public.sellar_hora('fecha_hora', 'entregada_en');

drop trigger if exists sellar_hora on public.movimientos;
create trigger sellar_hora before insert or update on public.movimientos
  for each row execute function public.sellar_hora('fecha');

drop trigger if exists sellar_hora on public.ordenes_compra;
create trigger sellar_hora before insert or update on public.ordenes_compra
  for each row execute function public.sellar_hora('fecha');

drop trigger if exists sellar_hora on public.propinas_reparto;
create trigger sellar_hora before insert or update on public.propinas_reparto
  for each row execute function public.sellar_hora('creado_en');

drop trigger if exists sellar_hora on public.auditoria;
create trigger sellar_hora before insert or update on public.auditoria
  for each row execute function public.sellar_hora('fecha');

-- ── 5 · Asistencias: se leen e insertan, no se cambian ────────────────────

drop policy if exists tenant_asistencias on public.asistencias;

drop policy if exists asistencias_lee on public.asistencias;
create policy asistencias_lee on public.asistencias for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id()));

drop policy if exists asistencias_inserta on public.asistencias;
create policy asistencias_inserta on public.asistencias for insert to authenticated
  with check (restaurante_id = (select public.get_restaurante_id()));

-- Sin politica de update ni de delete: la RLS no deja cambiar ninguna fila.
-- El permiso de UPDATE se queda a proposito: la 0.3.11 sube las marcas con
-- upsert (INSERT ... ON CONFLICT DO UPDATE), que pide ese permiso aunque la
-- fila sea nueva. Quitarlo dejaria sin checar a todo telefono que no se haya
-- actualizado; la RLS ya impide el cambio.
revoke all on public.asistencias from public, anon;
revoke delete, truncate, references, trigger on public.asistencias from authenticated;
grant select, insert, update on public.asistencias to authenticated;

-- ── 6 · El ajuste ─────────────────────────────────────────────────────────

create or replace function public.ajustar_asistencia(
  p_id bigint,
  p_fecha_hora timestamptz,
  p_motivo text
) returns public.asistencias
language plpgsql security definer set search_path = '' as $$
declare
  v_rest uuid := public.get_restaurante_id();
  v_fila public.asistencias;
  v_quien text;
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_antes timestamptz;
begin
  if v_rest is null or not public.tiene_capacidad('gestion') then
    raise exception 'Ajustar una marca del reloj pide permiso de gestion.'
      using errcode = '42501';
  end if;
  if char_length(v_motivo) < 5 then
    raise exception 'Escribe el motivo del ajuste (al menos 5 letras).'
      using errcode = '22023';
  end if;
  if p_fecha_hora is not null and p_fecha_hora > now() + interval '2 minutes' then
    raise exception 'La hora nueva no puede estar en el futuro.'
      using errcode = '22023';
  end if;

  select * into v_fila from public.asistencias a
   where a.id = p_id and a.restaurante_id = v_rest
   for update;
  if not found then
    raise exception 'Esa marca no existe en este local.' using errcode = 'P0002';
  end if;
  v_antes := v_fila.fecha_hora;

  select coalesce(
           (select u.nombre from public.usuarios u where u.auth_id = auth.uid() limit 1),
           (select s.nombre from public.staff s where s.auth_id = auth.uid() limit 1),
           'Sin nombre')
    into v_quien;

  perform set_config('invventa.ajuste_hora', 'si', true);
  update public.asistencias a
     set fecha_hora = coalesce(p_fecha_hora, a.fecha_hora),
         hora_estado = 'ajustada'
   where a.id = p_id
  returning * into v_fila;
  perform set_config('invventa.ajuste_hora', '', true);

  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values (v_quien, 'AJUSTE_HORA_ASISTENCIA',
          format('Marca %s de %s (%s): %s. Motivo: %s',
                 p_id, v_fila.empleado_nombre, v_fila.tipo,
                 case when p_fecha_hora is null
                      then 'se reviso y se dejo la misma hora'
                      else 'la hora cambio de '
                           || to_char(v_antes at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS')
                           || ' a ' || to_char(p_fecha_hora at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS "UTC"')
                 end,
                 v_motivo),
          'warning', 'Reloj', v_rest);

  return v_fila;
end;
$$;

revoke all on function public.ajustar_asistencia(bigint, timestamptz, text) from public, anon;
grant execute on function public.ajustar_asistencia(bigint, timestamptz, text) to authenticated;
