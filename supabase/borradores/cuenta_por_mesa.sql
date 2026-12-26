-- LA CUENTA POR MESA (H42, 0.3.17; diseno del 25-dic)
--
-- La cuenta de una mesa no tenia identidad: vivia en `mesas.orden_actual` y se
-- borraba al cobrar. Un telefono atrasado podia cobrar otra vez lo que otro
-- aparato ya habia cobrado, y nada lo sabia.
--
--   1. Columnas. La cuenta viaja en `orden_actual` (cuenta_id, abierta_en,
--      abierta_por, cobros) y cada venta la lleva consigo.
--   2. `marcar_cobro_repetido`: dos ventas de la misma cuenta que no se
--      conocian. La segunda en llegar entra completa y queda pendiente. NUNCA
--      se rechaza: el dinero pudo entrar de verdad, y ademas la cola toma un
--      23505 en `ventas` como "ya habia subido" y la borraria en silencio.
--   3. `cuidar_cuenta_de_mesa`: un aparato atrasado no revive lo cobrado ni
--      borra la cuenta de quien se sento despues.
--   4. `resolver_cobro_repetido`: un gerente con PIN, o el dueno con su
--      contrasena. En la caja la sesion ES la del dueno aunque opere el cajero:
--      la sesion sola no prueba nada.
--   5. `ventas` entra a realtime (H64): la caja se entera de lo que se cobra en
--      los telefonos sin recargar.
--
-- Sin `cuenta_id` nada de esto actua: la 0.3.16 sigue igual.
-- Aguanta una segunda pasada.

-- ── 1 · Columnas ──────────────────────────────────────────────────────────

alter table public.mesas add column if not exists cuenta_soltada uuid;

alter table public.ventas
  add column if not exists cuenta_id uuid,
  add column if not exists cobros_previos bigint[] not null default '{}',
  add column if not exists cuenta_folio text,
  add column if not exists mesa_abierta_en timestamptz,
  add column if not exists mesa_abierta_por text,
  add column if not exists comensales integer,
  add column if not exists repetida_de bigint,
  add column if not exists repetida_estado text,
  add column if not exists repetida_nota text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ventas_repetida_estado_valido') then
    alter table public.ventas add constraint ventas_repetida_estado_valido
      check (repetida_estado in ('pendiente', 'cobrada', 'anulada'));
  end if;
end $$;

create index if not exists ventas_cuenta_idx
  on public.ventas (restaurante_id, cuenta_id) where cuenta_id is not null;

comment on column public.ventas.cobros_previos is
  'Ventas de la misma cuenta que el aparato conocia al cobrar. Dos ventas que no se conocen son un cobro repetido.';
comment on column public.ventas.repetida_estado is
  'Solo lo escribe la base. pendiente: falta revisarla. cobrada: revisada, si entro dinero. anulada: no entro dinero, no cuenta en ningun total.';
comment on column public.mesas.cuenta_soltada is
  'La cuenta que se cerro al dejar libre la mesa. Quien libera dice cual suelta, y asi un aparato atrasado no borra la cuenta siguiente.';

-- ── 2 · El cobro repetido ─────────────────────────────────────────────────

create or replace function public.marcar_cobro_repetido() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Lo que mande la app aqui no cuenta.
  new.repetida_de := null;
  new.repetida_estado := null;
  new.repetida_nota := null;
  new.cobros_previos := coalesce(new.cobros_previos, '{}');
  if new.cuenta_id is null then
    return new;
  end if;

  -- Dos aparatos subiendo a la vez no se verian entre si.
  perform pg_advisory_xact_lock(hashtextextended(new.cuenta_id::text, 0));

  select v.id into new.repetida_de
    from public.ventas v
   where v.restaurante_id = new.restaurante_id
     and v.cuenta_id = new.cuenta_id
     and v.id <> new.id
     and v.repetida_estado is distinct from 'anulada'
     and not (v.id = any (new.cobros_previos))
     and not (new.id = any (v.cobros_previos))
     -- Dos papeles parciales distintos se pueden cobrar a la vez: lo que lleva
     -- cada uno se decidio al imprimirlo.
     and not (v.cuenta_folio is not null and new.cuenta_folio is not null
              and v.cuenta_folio <> new.cuenta_folio)
   order by (v.repetida_estado is not null), v.id
   limit 1;

  if new.repetida_de is not null then
    new.repetida_estado := 'pendiente';
  end if;
  return new;
end;
$$;
revoke all on function public.marcar_cobro_repetido() from public, anon, authenticated;

drop trigger if exists marcar_cobro_repetido on public.ventas;
create trigger marcar_cobro_repetido
  before insert on public.ventas
  for each row execute function public.marcar_cobro_repetido();

-- El rastro va en un AFTER: un upsert que choca dispara el BEFORE sin insertar.
create or replace function public.anotar_cobro_repetido() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_otra public.ventas;
begin
  select * into v_otra from public.ventas v where v.id = new.repetida_de;
  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values (coalesce(new.usuario, 'Sistema'), 'COBRO_REPETIDO',
          format('El folio %s ($%s) cobra una cuenta que ya tenía el folio %s ($%s). Falta revisar si entró dinero en los dos.',
                 new.folio, new.total, v_otra.folio, v_otra.total),
          'critical', 'POS', new.restaurante_id);
  return null;
end;
$$;
revoke all on function public.anotar_cobro_repetido() from public, anon, authenticated;

drop trigger if exists anotar_cobro_repetido on public.ventas;
create trigger anotar_cobro_repetido
  after insert on public.ventas
  for each row when (new.repetida_estado = 'pendiente')
  execute function public.anotar_cobro_repetido();

-- La regla de la 0.3.9 (un UPDATE solo mueve copias_impresas y reparto_id)
-- sigue igual; se abre nada mas para `resolver_cobro_repetido`.
create or replace function public.ventas_solo_cambia_lo_permitido() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null
     or coalesce(current_setting('invventa.resuelve_repetido', true), '') = 'si' then
    return new;
  end if;
  new := jsonb_populate_record(old, jsonb_build_object(
    'copias_impresas', new.copias_impresas,
    'reparto_id', new.reparto_id));
  return new;
end;
$$;
revoke all on function public.ventas_solo_cambia_lo_permitido() from public, anon, authenticated;

-- ── 3 · La mesa que escribe un aparato atrasado ───────────────────────────

-- El id de una linea sin lo que se le agrega al partirla: `#folio` (cuenta
-- parcial), `::desc-` (descuento a unas unidades) y `@` (ronda atrasada).
create or replace function public.linea_base(p_id text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(split_part(split_part(p_id, '#', 1), '@', 1), '::desc-.*$', '');
$$;

create or replace function public.numero_o_cero(p text) returns numeric
language sql immutable set search_path = '' as $$
  select case when p ~ '^-?[0-9]+(\.[0-9]+)?$' then p::numeric else 0 end;
$$;

-- Quita de `p_items` lo que ya se cobro en `p_ventas` y lo que ya esta en otra
-- mesa (`p_mudadas`), unidad por unidad.
create or replace function public.lineas_sin_cobrar(
  p_items jsonb, p_ventas bigint[], p_mudadas jsonb default '[]')
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_falta jsonb;
  v_out jsonb := '[]'::jsonb;
  v_it jsonb;
  v_clave text;
  v_cant numeric;
  v_quita numeric;
  v_col text;
begin
  select coalesce(jsonb_object_agg(k, c), '{}'::jsonb) into v_falta
    from (select public.linea_base(i ->> 'id') k,
                 sum(public.numero_o_cero(i ->> 'cantidad')) c
            from (select v.items from public.ventas v
                   where v.id = any (p_ventas) and jsonb_typeof(v.items) = 'array'
                  union all
                  select coalesce(p_mudadas, '[]'::jsonb)) x
           cross join lateral jsonb_array_elements(x.items) i
           where i ->> 'id' is not null
           group by 1) t;

  for v_it in select i from jsonb_array_elements(
      case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) i
  loop
    v_clave := public.linea_base(v_it ->> 'id');
    v_cant := public.numero_o_cero(v_it ->> 'cantidad');
    v_quita := least(v_cant, public.numero_o_cero(v_falta ->> v_clave));
    if v_quita > 0 then
      v_falta := jsonb_set(v_falta, array[v_clave],
                           to_jsonb(public.numero_o_cero(v_falta ->> v_clave) - v_quita));
      -- Lo cobrado ya estaba enviado y entregado: sale de las tres cuentas.
      foreach v_col in array array['cantidad_enviada', 'cantidad_entregada'] loop
        if v_it ? v_col then
          v_it := jsonb_set(v_it, array[v_col],
            to_jsonb(greatest(0, public.numero_o_cero(v_it ->> v_col) - v_quita)));
        end if;
      end loop;
      v_it := jsonb_set(v_it, '{cantidad}', to_jsonb(v_cant - v_quita));
    end if;
    if public.numero_o_cero(v_it ->> 'cantidad') > 0 then
      v_out := v_out || jsonb_build_array(v_it);
    end if;
  end loop;
  return v_out;
end;
$$;

-- Junta dos versiones de la misma cuenta. De una linea que esta en las dos se
-- queda la de mas unidades: perder comida servida es peor que tener que
-- quitarla a mano.
create or replace function public.juntar_lineas(p_base jsonb, p_otras jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  with todas as (
    select i, o, 1 as lado from jsonb_array_elements(coalesce(p_base, '[]')) with ordinality b(i, o)
    union all
    select i, o, 2 from jsonb_array_elements(coalesce(p_otras, '[]')) with ordinality n(i, o)
  ), elegidas as (
    select distinct on (i ->> 'id') i,
           min(lado * 100000 + o) over (partition by i ->> 'id') as lugar
      from todas
     order by i ->> 'id', public.numero_o_cero(i ->> 'cantidad') desc, lado
  )
  select coalesce(jsonb_agg(i order by lugar), '[]'::jsonb) from elegidas;
$$;

-- Subtotal y total de unas lineas, con el mismo criterio que
-- `verificar_total_venta`. Es lo que ensena el mapa; el cobro recalcula.
create or replace function public.totales_de_lineas(p_items jsonb, p_local uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with cfg as (
    select coalesce(public.numero_o_cero(nullif(to_jsonb(c) ->> 'iva', '')), 0.16) as iva,
           coalesce((to_jsonb(c) ->> 'precios_incluyen_iva')::boolean, true) as incluye
      from public.configuracion c where c.restaurante_id = p_local limit 1
  ), bruto as (
    select coalesce(sum(case i -> 'descuento' ->> 'tipo'
             when 'cortesia' then 0
             when 'porcentaje' then x.linea * (1 - least(100, greatest(0, x.valor)) / 100)
             when 'monto' then greatest(0, x.linea - x.valor)
             else x.linea end), 0) as b
      from jsonb_array_elements(p_items) i
     cross join lateral (
       select public.numero_o_cero(i ->> 'cantidad')
              * public.numero_o_cero(coalesce(nullif(i ->> 'precio_venta', ''), i ->> 'precio')) as linea,
              public.numero_o_cero(i -> 'descuento' ->> 'valor') as valor) x
  )
  select jsonb_build_object(
           'subtotal', round(case when coalesce(cfg.incluye, true) then b / (1 + coalesce(cfg.iva, 0.16)) else b end, 2),
           'total', round(case when coalesce(cfg.incluye, true) then b else b * (1 + coalesce(cfg.iva, 0.16)) end, 2))
    from bruto left join cfg on true;
$$;

revoke all on function public.linea_base(text) from public, anon, authenticated;
revoke all on function public.numero_o_cero(text) from public, anon, authenticated;
revoke all on function public.lineas_sin_cobrar(jsonb, bigint[], jsonb) from public, anon, authenticated;
revoke all on function public.juntar_lineas(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.totales_de_lineas(jsonb, uuid) from public, anon, authenticated;

create or replace function public.cuidar_cuenta_de_mesa() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_llega uuid := nullif(new.orden_actual ->> 'cuenta_id', '')::uuid;
  v_viva uuid := nullif(old.orden_actual ->> 'cuenta_id', '')::uuid;
  v_hija uuid;
  v_ventas bigint[];
  v_cobradas bigint[];
  v_conoce bigint[];
  v_conocia bigint[];
  v_mudada jsonb;
  v_sobra jsonb;
  v_items jsonb;
  v_orden jsonb;
begin
  -- Liberar: hay que decir que cuenta se suelta.
  if new.orden_actual is null or jsonb_typeof(new.orden_actual) = 'null' then
    if v_viva is not null and new.cuenta_soltada is distinct from v_viva then
      new.orden_actual := old.orden_actual;
      new.estado := old.estado;
      new.comensales_reales := old.comensales_reales;
      new.mesa_principal_id := old.mesa_principal_id;
      new.cuenta_soltada := old.cuenta_soltada;
    end if;
    return new;
  end if;

  if v_llega is null then
    return new;
  end if;

  -- La cuenta que sigue a una ya cerrada. El id sale del de la cerrada: si el
  -- aparato atrasado sube dos cambios, los dos caen en la misma.
  v_hija := md5(v_llega::text || ':sigue')::uuid;

  select coalesce(array_agg(v.id), '{}'),
         coalesce(array_agg(v.id) filter (where v.repetida_estado is distinct from 'pendiente'), '{}')
    into v_ventas, v_cobradas
    from public.ventas v
   where v.restaurante_id = new.restaurante_id
     and v.cuenta_id in (v_llega, v_hija)
     and v.repetida_estado is distinct from 'anulada';

  select coalesce(array_agg(x::bigint), '{}') into v_conoce
    from jsonb_array_elements_text(
      case when jsonb_typeof(new.orden_actual -> 'cobros') = 'array'
           then new.orden_actual -> 'cobros' else '[]'::jsonb end) x
   where x ~ '^[0-9]{1,18}$';

  -- La cuenta se pudo ir completa a otra mesa (un traspaso) sin que este
  -- aparato se enterara. El traspaso suelta primero el origen, asi que al
  -- llegar al destino ya no esta en ningun otro lado.
  if v_viva is distinct from v_llega then
    select m.orden_actual -> 'items' into v_mudada
      from public.mesas m
     where m.restaurante_id = new.restaurante_id and m.id <> new.id
       and m.orden_actual ->> 'cuenta_id' = v_llega::text
     limit 1;
  end if;

  if v_mudada is null and v_ventas <@ v_conoce
     and (v_viva is null or v_viva in (v_llega, v_hija)) then
    return new;  -- al dia: es el camino de siempre
  end if;

  -- Atrasado, o dos aparatos sin red que abrieron la misma mesa: una mesa
  -- nunca cambia de cuenta sin soltar antes la que tenia. De lo que trae se
  -- queda solo lo que nadie ha cobrado.
  v_sobra := public.lineas_sin_cobrar(new.orden_actual -> 'items',
    array(select unnest(v_cobradas) except select unnest(v_conoce)), v_mudada);

  if v_viva is not null and v_viva not in (v_llega, v_hija) then
    -- Ya hay otra gente. Lo nuevo no se pierde (puede estar en cocina) ni se
    -- les cobra callado: entra por confirmar, con un id que no choca.
    select coalesce(jsonb_agg(
             i || jsonb_build_object(
               'id', public.linea_base(i ->> 'id') || '@' || left(v_llega::text, 8),
               'receta_id', coalesce(i -> 'receta_id', i -> 'id'),
               'por_confirmar', true)), '[]'::jsonb)
      into v_sobra
      from jsonb_array_elements(v_sobra) i
     -- La que ya se quito o se cobro no vuelve a entrar. Si sigue ahi, cuenta
     -- la version con mas unidades (`juntar_lineas`).
     where not coalesce(old.orden_actual -> 'atrasadas', '[]'::jsonb)
               ? (public.linea_base(i ->> 'id') || '@' || left(v_llega::text, 8))
        or exists (select 1 from jsonb_array_elements(old.orden_actual -> 'items') o
                    where o ->> 'id' = public.linea_base(i ->> 'id') || '@' || left(v_llega::text, 8));
    v_items := public.juntar_lineas(old.orden_actual -> 'items', v_sobra);
    v_orden := old.orden_actual
      || jsonb_build_object('items', v_items, 'atrasadas',
           coalesce(old.orden_actual -> 'atrasadas', '[]'::jsonb)
           || coalesce((select jsonb_agg(i -> 'id') from jsonb_array_elements(v_sobra) i), '[]'::jsonb));
    new.estado := old.estado;
  elsif v_viva is not null then
    -- La misma cuenta: cada version se limpia de lo que no conocia y se juntan.
    select coalesce(array_agg(x::bigint), '{}') into v_conocia
      from jsonb_array_elements_text(
        case when jsonb_typeof(old.orden_actual -> 'cobros') = 'array'
             then old.orden_actual -> 'cobros' else '[]'::jsonb end) x
     where x ~ '^[0-9]{1,18}$';
    v_items := public.juntar_lineas(
      public.lineas_sin_cobrar(old.orden_actual -> 'items',
        array(select unnest(v_cobradas) except select unnest(v_conocia))),
      v_sobra);
    v_orden := old.orden_actual || jsonb_build_object('items', v_items, 'cobros', to_jsonb(v_ventas));
    new.estado := old.estado;
  else
    v_items := v_sobra;
    v_orden := jsonb_build_object(
      'cuenta_id', v_hija, 'items', v_items, 'cobros', to_jsonb(v_ventas),
      'abierta_en', to_jsonb(now()), 'abierta_por', new.orden_actual -> 'abierta_por');
    new.estado := 'ocupada';
  end if;

  if jsonb_array_length(v_items) = 0 and v_viva is distinct from null then
    -- Entre los dos aparatos ya se cobro todo.
    new.orden_actual := null;
    new.estado := 'libre';
    new.comensales_reales := 0;
    new.cuenta_soltada := v_viva;
    return new;
  end if;
  if jsonb_array_length(v_items) = 0 then
    new.orden_actual := null;
    new.estado := case when old.estado in ('ocupada', 'por_cobrar') then 'libre' else old.estado end;
    new.comensales_reales := 0;
    new.cuenta_soltada := old.cuenta_soltada;
    return new;
  end if;

  new.orden_actual := v_orden || public.totales_de_lineas(v_items, new.restaurante_id);
  new.cuenta_soltada := old.cuenta_soltada;

  if v_viva is distinct from v_llega and v_viva is distinct from v_hija
     and jsonb_array_length(v_sobra) > 0
     -- El segundo cambio del mismo aparato atrasado no trae nada nuevo.
     and v_items is distinct from old.orden_actual -> 'items' then
    insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
    values ('Sistema', 'RONDA_ATRASADA',
            format('%s: un aparato sin conexión mandó %s a una cuenta que no es la de esa mesa. %s',
                   new.nombre,
                   (select string_agg((i ->> 'cantidad') || 'x ' || (i ->> 'nombre'), ', ')
                      from jsonb_array_elements(v_sobra) i),
                   case when v_viva is null then 'Se abrió una cuenta nueva.'
                        else 'La mesa ya tenía otra cuenta: quedó por confirmar.' end),
            'warning', 'Mesas', new.restaurante_id);
  end if;
  return new;
end;
$$;
revoke all on function public.cuidar_cuenta_de_mesa() from public, anon, authenticated;

drop trigger if exists cuidar_cuenta_de_mesa on public.mesas;
create trigger cuidar_cuenta_de_mesa
  before update on public.mesas
  for each row execute function public.cuidar_cuenta_de_mesa();

-- ── 4 · Resolver un cobro repetido ────────────────────────────────────────

-- `p_venta` es la marcada; `p_anula`, cual de las dos no entro (o null: entro
-- dinero en las dos). Llamarla otra vez cambia la decision, y asi se deshace.
--
-- Un PIN equivocado se CONTESTA, no se lanza: una excepcion desharia tambien
-- la fila de `pin_intentos` y el freno nunca llegaria a frenar.
create or replace function public.resolver_cobro_repetido(
  p_venta bigint, p_anula bigint, p_motivo text, p_pin text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_local uuid := public.get_restaurante_id();
  -- Quien trae PIN responde con su PIN. Si no, en los cinco minutos despues de
  -- que el dueno entra a la caja cualquiera resolveria con su permiso.
  v_dueno boolean := coalesce(p_pin, '') = ''
    and public.es_sesion_del_dueno() and public.contrasena_reciente(5);
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_quien text;
  v_marcada public.ventas;
  v_otra public.ventas;
  v_v public.ventas;
  v_estado text;
  v_cerrado boolean := false;
  v_propina boolean := false;
  v_visita public.crm_visitas;
  v_p record;
begin
  if v_local is null or not public.sesion_viva() then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if char_length(v_motivo) < 5 then
    raise exception 'Escribe el motivo (al menos 5 letras).' using errcode = '22023';
  end if;

  select * into v_marcada from public.ventas v
   where v.id = p_venta and v.restaurante_id = v_local and v.repetida_de is not null
     for update;
  if not found then
    raise exception 'Ese cobro no está marcado como repetido.' using errcode = 'P0002';
  end if;
  select * into v_otra from public.ventas v
   where v.id = v_marcada.repetida_de and v.restaurante_id = v_local
     for update;
  if p_anula is not null and p_anula not in (v_marcada.id, v_otra.id) then
    raise exception 'Sólo se puede anular uno de los dos cobros.' using errcode = '22023';
  end if;

  -- Mover un corte ya firmado es del dueno. Cuenta el turno de la venta que se
  -- anula o que se recupera; si entro dinero en las dos, el de la marcada.
  select exists (select 1 from public.turnos t
                  where t.estado = 'cerrado'
                    and t.id in (
                      select v.turno_id from public.ventas v
                       where v.id in (v_marcada.id, v_otra.id)
                         and (v.id = coalesce(p_anula, v_marcada.id)
                              or v.repetida_estado = 'anulada')))
    into v_cerrado;

  if v_dueno then
    select u.nombre into v_quien from public.usuarios u where u.auth_id = auth.uid() limit 1;
  elsif v_cerrado then
    return jsonb_build_object('ok', false, 'causa', 'dueno');
  else
    select * into v_p from public.verificar_pin(p_pin) limit 1;
    if v_p.id is not null and v_p.tabla = 'staff' and v_p.tipo = 'acceso' then
      select s.nombre into v_quien
        from public.staff s
       where s.id = v_p.id
         and coalesce((coalesce(
               (select rp.capacidades from public.roles_permisos rp
                 where rp.restaurante_id = v_local and rp.rol = s.rol limit 1),
               public.capacidades_base(s.rol)) -> 'gestion') = 'true'::jsonb, false);
    end if;
    if v_quien is null then
      return jsonb_build_object('ok', false, 'causa', 'pin');
    end if;
  end if;

  perform set_config('invventa.resuelve_repetido', 'si', true);
  foreach v_v in array array[v_otra, v_marcada] loop
    v_estado := case when v_v.id = p_anula then 'anulada'
                     when v_v.id = v_marcada.id then 'cobrada'
                     else null end;
    continue when v_estado is not distinct from v_v.repetida_estado;
    update public.ventas
       set repetida_estado = v_estado,
           repetida_nota = case when v_estado = 'anulada' then concat_ws(': ', v_quien, v_motivo) end
     where id = v_v.id;

    if v_estado = 'anulada' then
      v_propina := v_propina or (v_v.reparto_id is not null and coalesce(v_v.propina, 0) > 0);
      -- La visita, el gasto y los puntos que dio este cobro.
      delete from public.crm_visitas c
       where c.restaurante_id = v_local and c.venta_id = v_v.id
      returning * into v_visita;
      if found then
        update public.clientes c
           set visitas = greatest(0, coalesce(c.visitas, 0) - 1),
               total_gastado = greatest(0, coalesce(c.total_gastado, 0) - v_visita.total),
               puntos_lealtad = greatest(0, coalesce(c.puntos_lealtad, 0) - v_visita.puntos)
         where c.id = v_visita.cliente_id and c.restaurante_id = v_local;
      end if;
    elsif v_v.repetida_estado = 'anulada' and v_v.cliente_id is not null then
      perform public.registrar_visita_cliente(v_v.id, v_v.cliente_id, v_local, v_v.total);
    end if;
  end loop;
  perform set_config('invventa.resuelve_repetido', '', true);

  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values (coalesce(v_quien, 'Dueño'), 'COBRO_REPETIDO_RESUELTO',
          format('Folios %s ($%s) y %s ($%s): %s%s Motivo: %s',
                 v_otra.folio, v_otra.total, v_marcada.folio, v_marcada.total,
                 case when p_anula is null then 'entró dinero en los dos.'
                      when p_anula = v_marcada.id then format('se anuló %s.', v_marcada.folio)
                      else format('se anuló %s.', v_otra.folio) end,
                 case when v_cerrado and p_anula is not null
                      then ' El corte de ese turno ya estaba firmado y no se cambió: contaba ese dinero.'
                      else '' end,
                 v_motivo),
          'warning', 'POS', v_local);

  return jsonb_build_object(
    'ok', true, 'por', v_quien, 'propina_repartida', v_propina,
    'ventas', (select jsonb_agg(to_jsonb(v)) from public.ventas v
                where v.id in (v_marcada.id, v_otra.id)));
end;
$$;
revoke all on function public.resolver_cobro_repetido(bigint, bigint, text, text) from public, anon;
grant execute on function public.resolver_cobro_repetido(bigint, bigint, text, text) to authenticated;

-- ── 5 · Las ventas llegan solas a los demas aparatos (H64) ────────────────

do $$
begin
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public'
                    and tablename = 'ventas') then
    alter publication supabase_realtime add table public.ventas;
  end if;
end $$;
