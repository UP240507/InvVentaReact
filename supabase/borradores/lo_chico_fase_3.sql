-- LO CHICO DE LA FASE 3 (0.3.22; diseno del 28-dic, parte 10)
--
--   1. `folios_reservados.cuenta_id`: de que cuenta era el papel (H72).
--   2. `productos.baja_en`: en que estacion se da de baja por pieza.
--   3. `ordenes_compra.correcciones` y `corregir_recepcion`: corregir una
--      entrada sin borrar la original, con el costo promedio al dia.
--   4. `dar_de_baja_insumo`: "Se termino" en El Comal.
--
-- Aguanta una segunda pasada: `if not exists` y `create or replace`.

-- 1 y 2. Columnas -------------------------------------------------------------

alter table public.folios_reservados add column if not exists cuenta_id uuid;
alter table public.productos add column if not exists baja_en text;
alter table public.ordenes_compra
  add column if not exists correcciones jsonb not null default '[]'::jsonb;

comment on column public.folios_reservados.cuenta_id is
  'La cuenta que se imprimio. Vacio en los papeles de antes de la 0.3.22.';
comment on column public.productos.baja_en is
  'Estacion donde se da de baja por pieza ("Se termino"). Vacio: en ninguna.';
comment on column public.ordenes_compra.correcciones is
  'Cada correccion de la entrada: antes, despues, quien, por que y cuando.';

-- 3. Corregir una recepcion ---------------------------------------------------
--
-- En la base y no en el aparato: la pantalla solo sabe la existencia que leyo,
-- y si en ese momento se vende algo, una de las dos cuentas se perderia.
--
-- Costo promedio: se corrige solo sobre lo que queda de esa entrada. Lo ya
-- vendido no se recalcula, porque esas ventas ya se reportaron con su costo.
--
-- `p_renglones`: [{indice, cantidad, costo}], con el lugar del renglon en la
-- orden: el mismo insumo puede venir dos veces.

create or replace function public.corregir_recepcion(
  p_orden bigint, p_id uuid, p_renglones jsonb, p_motivo text, p_pin text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_local uuid := public.get_restaurante_id();
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_o public.ordenes_compra;
  v_quien text;
  v_p record;
  v_items jsonb;
  v_it jsonb;
  v_cambios jsonb := '[]'::jsonb;
  v_partes text[] := '{}';
  v_tocados bigint[] := '{}';
  v_prod public.productos;
  r record;
  v_cant numeric; v_cant2 numeric;
  v_costo numeric; v_costo2 numeric;
  v_stock numeric; v_stock2 numeric;
  v_prom numeric; v_prom2 numeric;
  v_valor numeric;
  v_importe numeric; v_importe2 numeric;
  v_dif numeric := 0;
  v_sub numeric; v_iva numeric; v_total numeric;
begin
  if v_local is null or not public.sesion_viva() then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'Falta el id de la corrección.' using errcode = '22023';
  end if;
  if char_length(v_motivo) < 5 then
    raise exception 'Escribe el motivo (al menos 5 letras).' using errcode = '22023';
  end if;
  if jsonb_typeof(p_renglones) is distinct from 'array' or jsonb_array_length(p_renglones) = 0 then
    raise exception 'No hay nada que corregir.' using errcode = '22023';
  end if;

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

  select * into v_o from public.ordenes_compra o
   where o.id = p_orden and o.restaurante_id = v_local
     for update;
  if not found then
    raise exception 'Esa recepción no existe.' using errcode = 'P0002';
  end if;
  if v_o.estado is distinct from 'completada' then
    raise exception 'Esa orden todavía no se recibe.' using errcode = '22023';
  end if;

  -- Se repitio la llamada (se cayo la red al contestar): ya esta aplicada.
  if exists (select 1 from jsonb_array_elements(v_o.correcciones) c
              where c ->> 'id' = p_id::text) then
    return jsonb_build_object('ok', true, 'por', v_quien, 'orden', to_jsonb(v_o),
      'productos', (select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb)
                      from public.productos p
                     where p.restaurante_id = v_local
                       and p.id::text in (select i ->> 'id_producto'
                                            from jsonb_array_elements(v_o.items) i)));
  end if;

  v_items := v_o.items;
  -- En orden de insumo, para que dos correcciones a la vez no se traben entre si.
  for r in
    select (e ->> 'indice')::int as indice,
           (e ->> 'cantidad')::numeric as cantidad,
           (e ->> 'costo')::numeric as costo
      from jsonb_array_elements(p_renglones) e
     order by v_items -> (e ->> 'indice')::int ->> 'id_producto', 1
  loop
    v_it := case when r.indice >= 0 then v_items -> r.indice end;
    if v_it is null then
      raise exception 'Ese renglón no está en la orden.' using errcode = '22023';
    end if;
    -- NaN es mayor que todo en Postgres: por eso el tope.
    if r.cantidad is null or r.costo is null
       or not (r.cantidad >= 0 and r.cantidad < 1e9)
       or not (r.costo >= 0 and r.costo < 1e9) then
      raise exception 'La cantidad y el costo tienen que ser números.' using errcode = '22023';
    end if;
    v_cant := coalesce((v_it ->> 'cantidad')::numeric, 0);
    v_cant2 := round(r.cantidad, 3);
    v_costo := coalesce((v_it ->> 'precio_unitario')::numeric, 0);
    v_costo2 := r.costo;
    continue when v_cant2 = v_cant and v_costo2 = v_costo;
    if v_costo2 = 0 and v_costo <> 0 then
      raise exception 'El costo no puede ser cero.' using errcode = '22023';
    end if;

    select * into v_prod from public.productos p
     where p.id::text = v_it ->> 'id_producto' and p.restaurante_id = v_local
       for update;
    if found then
      v_stock := coalesce(v_prod.stock, 0);
      v_prom := coalesce(v_prod.precio, 0);
      v_stock2 := round(v_stock + v_cant2 - v_cant, 3);
      -- La recepcion toma un costo en cero como "no viene" y deja el promedio.
      v_valor := v_stock * v_prom
        + least(v_stock, v_cant)
          * (coalesce(nullif(v_costo2, 0), v_prom) - coalesce(nullif(v_costo, 0), v_prom))
        + (v_cant2 - v_cant) * coalesce(nullif(v_costo2, 0), v_prom);
      -- Sin existencia no hay que promediar: manda el costo corregido, como en
      -- la recepcion. Un valor negativo sale de quitar mas de lo que valia.
      v_prom2 := case when v_stock <= 0 or v_stock2 <= 0 or v_valor <= 0
                      then coalesce(nullif(v_costo2, 0), v_prom)
                      else round(v_valor / v_stock2, 6) end;
      update public.productos p set stock = v_stock2, precio = v_prom2
       where p.id = v_prod.id and p.restaurante_id = v_local;
      insert into public.movimientos
        (id, tipo, producto_id, cantidad, referencia, fecha, usuario,
         stock_anterior, stock_nuevo, restaurante_id)
      values
        (nextval('public.movimientos_srv_id_seq'), 'Corrección de entrada', v_prod.id,
         v_cant2 - v_cant,
         format('OC: %s | %s', coalesce(v_o.numero, v_o.id::text), v_motivo),
         now(), v_quien, v_stock, v_stock2, v_local);
      v_tocados := v_tocados || v_prod.id;
    end if;

    v_importe := coalesce((v_it ->> 'total')::numeric, round(v_cant * v_costo, 2));
    v_importe2 := round(v_cant2 * v_costo2, 2);
    v_dif := v_dif + v_importe2 - v_importe;
    v_cambios := v_cambios || jsonb_build_object(
      'indice', r.indice, 'id_producto', v_it -> 'id_producto', 'nombre', v_prod.nombre,
      'cantidad_antes', v_cant, 'cantidad', v_cant2,
      'costo_antes', v_costo, 'costo', v_costo2,
      'total_antes', v_importe, 'total', v_importe2,
      'renglon_antes', v_it);
    v_partes := v_partes || format('%s: %s a %s',
      coalesce(v_prod.nombre, 'insumo borrado'),
      format('%s x $%s', trim_scale(v_cant), trim_scale(round(v_costo, 4))),
      format('%s x $%s', trim_scale(v_cant2), trim_scale(round(v_costo2, 4))));
    -- El empaque (2 arpillas a $450) ya no cuadra con lo corregido.
    v_items := jsonb_set(v_items, array[r.indice::text],
      (v_it - 'empaque' - 'empaques' - 'factor' - 'precio_empaque')
      || jsonb_build_object('cantidad', v_cant2, 'precio_unitario', v_costo2,
                            'total', v_importe2));
  end loop;

  if jsonb_array_length(v_cambios) = 0 then
    raise exception 'No cambiaste nada.' using errcode = '22023';
  end if;

  -- El IVA conserva la proporcion con que se guardo la orden.
  v_sub := coalesce(nullif(v_o.subtotal, 0), v_o.total, 0);
  v_iva := case when coalesce(v_o.subtotal, 0) > 0
                then round((v_sub + v_dif) * coalesce(v_o.iva, 0) / v_o.subtotal, 2)
                else coalesce(v_o.iva, 0) end;
  v_total := round(v_sub + v_dif + v_iva, 2);
  update public.ordenes_compra o
     set items = v_items,
         subtotal = round(v_sub + v_dif, 2),
         iva = v_iva,
         total = v_total,
         correcciones = o.correcciones || jsonb_build_object(
           'id', p_id, 'fecha', now(), 'usuario', v_quien, 'motivo', v_motivo,
           'total_antes', v_o.total, 'total', v_total, 'renglones', v_cambios)
   where o.id = v_o.id and o.restaurante_id = v_local
  returning * into v_o;

  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values (v_quien, 'RECEPCION_CORREGIDA',
          format('%s: %s. Motivo: %s', coalesce(v_o.numero, v_o.id::text),
                 array_to_string(v_partes, '; '), v_motivo),
          'warning', 'Compras', v_local);

  return jsonb_build_object('ok', true, 'por', v_quien, 'orden', to_jsonb(v_o),
    'productos', (select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb)
                    from public.productos p
                   where p.restaurante_id = v_local and p.id = any(v_tocados)));
end;
$$;
revoke all on function public.corregir_recepcion(bigint, uuid, jsonb, text, text)
  from public, anon;
grant execute on function public.corregir_recepcion(bigint, uuid, jsonb, text, text)
  to authenticated;

-- 4. "Se termino" -------------------------------------------------------------
--
-- Deja el mismo movimiento que "Uso en barra" de Mermas (`Salida`): es consumo,
-- no perdida. Va por la cola, asi que sirve sin internet; `p_origen` es la
-- clave: un reintento no descuenta dos veces. El renglon de Auditoria sale de
-- aqui y no del aparato para que sea el mismo hecho.

create or replace function public.dar_de_baja_insumo(
  p_producto bigint, p_cantidad numeric, p_origen text, p_estacion text,
  p_usuario text default null, p_deshacer boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_local uuid := public.get_restaurante_id();
  v_origen text := btrim(coalesce(p_origen, ''));
  v_quien text := coalesce(nullif(btrim(p_usuario), ''), 'El Comal');
  v_mueve numeric;
  v_nombre text;
  v_stock numeric;
begin
  if v_local is null or not public.sesion_viva() then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if v_origen = '' then
    raise exception 'dar_de_baja_insumo: falta el origen' using errcode = '22023';
  end if;
  if p_cantidad is null or not (p_cantidad > 0 and p_cantidad < 1e6) then
    raise exception 'dar_de_baja_insumo: cantidad' using errcode = '22023';
  end if;
  -- Solo se deshace lo que si se dio de baja.
  if p_deshacer and not exists (select 1 from public.stock_salidas s
                                 where s.restaurante_id = v_local and s.origen = v_origen) then
    return;
  end if;
  insert into public.stock_salidas (restaurante_id, origen)
  values (v_local, v_origen || case when p_deshacer then ':deshacer' else '' end)
  on conflict (restaurante_id, origen) do nothing;
  if not found then return; end if;

  v_mueve := case when p_deshacer then p_cantidad else -p_cantidad end;
  update public.productos p set stock = coalesce(p.stock, 0) + v_mueve
   where p.id = p_producto and p.restaurante_id = v_local
  returning p.nombre, p.stock into v_nombre, v_stock;
  if not found then return; end if;

  insert into public.movimientos
    (id, tipo, producto_id, cantidad, referencia, fecha, usuario,
     stock_anterior, stock_nuevo, restaurante_id)
  values
    (nextval('public.movimientos_srv_id_seq'),
     case when p_deshacer then 'Regreso' else 'Salida' end, p_producto, p_cantidad,
     case when p_deshacer then '[Uso en barra] Se deshizo' else '[Uso en barra] Se terminó' end,
     now(), v_quien, v_stock - v_mueve, v_stock, v_local);
  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values (v_quien, case when p_deshacer then 'BAJA_DESHECHA' else 'INSUMO_TERMINADO' end,
          format('%s: %s de %s (%s).',
                 case when p_deshacer then 'Se deshizo la baja' else 'Se terminó' end,
                 trim_scale(p_cantidad), v_nombre, coalesce(p_estacion, 'sin estación')),
          'info', 'Inventario', v_local);
end;
$$;
revoke all on function public.dar_de_baja_insumo(bigint, numeric, text, text, text, boolean)
  from public, anon;
grant execute on function public.dar_de_baja_insumo(bigint, numeric, text, text, text, boolean)
  to authenticated;
