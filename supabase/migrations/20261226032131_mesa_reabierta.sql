-- LA MESA QUE SE ABRIO DOS VECES (H66, barrida de la 0.3.17)
--
-- Dos aparatos abren la misma mesa, uno de ellos sin red. Si lo del segundo
-- subia antes del cobro, entraba "por confirmar"; si subia despues, la mesa ya
-- estaba libre y se reabria callada. Ahora entra igual en los dos casos.
--
-- Se reconoce por la hora: la cuenta que llega se abrio ANTES del cobro de otra
-- cuenta en esa mesa. `orden_actual.reabierta` lo recuerda, porque el mismo
-- aparato puede traer mas cambios en la cola, hechos sin saberlo.
--
-- Solo reemplaza `cuidar_cuenta_de_mesa` (migracion cuenta_por_mesa). La app no
-- cambia: ya ensena y resuelve `por_confirmar`. Aguanta una segunda pasada.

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
  v_abierta text := new.orden_actual ->> 'abierta_en';
  v_reabre boolean := false;
  v_repite boolean := false;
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

  -- H66: la mesa esta libre, pero esta cuenta se abrio antes de que se cobrara
  -- otra en la misma mesa. Son dos aparatos que la abrieron a la vez y uno
  -- llega tarde. Quien se sienta despues abre despues del cobro y no cae aqui.
  -- Un traspaso trae una cuenta vieja a proposito: acaba de soltarla otra mesa.
  if v_viva is null and v_ventas <@ v_conoce and v_abierta ~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d' then
    v_reabre := exists (
        select 1 from public.ventas v
         where v.restaurante_id = new.restaurante_id
           and v.mesa = new.id
           and v.cuenta_id is distinct from v_llega
           and v.cuenta_id is distinct from v_hija
           and v.repetida_estado is distinct from 'anulada'
           and v.fecha > v_abierta::timestamptz)
      and not exists (
        select 1 from public.mesas m
         where m.restaurante_id = new.restaurante_id and m.id <> new.id
           and m.cuenta_soltada = v_llega);
  end if;
  -- Otro cambio del mismo aparato, hecho antes de saber que su cuenta quedo por
  -- confirmar: no trae la marca. Sin esto borraria el aviso.
  v_repite := coalesce(v_viva = v_llega and old.orden_actual ? 'reabierta'
                       and not new.orden_actual ? 'reabierta', false);

  if not v_reabre and not v_repite
     and v_mudada is null and v_ventas <@ v_conoce
     and (v_viva is null or v_viva in (v_llega, v_hija)) then
    return new;  -- al dia: es el camino de siempre
  end if;

  -- Atrasado, o dos aparatos sin red que abrieron la misma mesa: una mesa
  -- nunca cambia de cuenta sin soltar antes la que tenia. De lo que trae se
  -- queda solo lo que nadie ha cobrado.
  v_sobra := public.lineas_sin_cobrar(new.orden_actual -> 'items',
    array(select unnest(v_cobradas) except select unnest(v_conoce)), v_mudada);

  if v_reabre or v_repite or (v_viva is not null and v_viva not in (v_llega, v_hija)) then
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
    if v_repite then
      -- Lo que ese aparato cobro entre un cambio y otro ya no se debe.
      select coalesce(array_agg(x::bigint), '{}') into v_conocia
        from jsonb_array_elements_text(
          case when jsonb_typeof(old.orden_actual -> 'cobros') = 'array'
               then old.orden_actual -> 'cobros' else '[]'::jsonb end) x
       where x ~ '^[0-9]{1,18}$';
    end if;
    v_items := public.juntar_lineas(
      case when v_repite then public.lineas_sin_cobrar(old.orden_actual -> 'items',
             array(select unnest(v_cobradas) except select unnest(v_conocia)))
           else old.orden_actual -> 'items' end,
      v_sobra);
    v_orden := case when v_reabre then new.orden_actual || '{"reabierta": true}'::jsonb
                    else old.orden_actual end
      || case when v_reabre or v_repite
              then jsonb_build_object('cobros', to_jsonb(v_ventas)) else '{}'::jsonb end
      || jsonb_build_object('items', v_items, 'atrasadas',
           coalesce(old.orden_actual -> 'atrasadas', '[]'::jsonb)
           || coalesce((select jsonb_agg(i -> 'id') from jsonb_array_elements(v_sobra) i), '[]'::jsonb));
    new.estado := case when v_reabre then 'ocupada' else old.estado end;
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

  if (v_repite or v_viva is distinct from v_llega) and v_viva is distinct from v_hija
     and jsonb_array_length(v_sobra) > 0
     -- El segundo cambio del mismo aparato atrasado no trae nada nuevo.
     and v_items is distinct from old.orden_actual -> 'items' then
    insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
    values ('Sistema', 'RONDA_ATRASADA',
            format(case when v_reabre or v_repite
                     then '%s: un aparato sin conexión la abrió antes de que se cobrara y mandó %s. %s'
                     else '%s: un aparato sin conexión mandó %s a una cuenta que no es la de esa mesa. %s' end,
                   new.nombre,
                   (select string_agg((i ->> 'cantidad') || 'x ' || (i ->> 'nombre'), ', ')
                      from jsonb_array_elements(v_sobra) i),
                   case when v_reabre or v_repite then 'La mesa ya se había cobrado: quedó por confirmar.'
                        when v_viva is null then 'Se abrió una cuenta nueva.'
                        else 'La mesa ya tenía otra cuenta: quedó por confirmar.' end),
            'warning', 'Mesas', new.restaurante_id);
  end if;
  return new;
end;
$$;
revoke all on function public.cuidar_cuenta_de_mesa() from public, anon, authenticated;
