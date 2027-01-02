-- EL ALMACEN NO SE PISA (H77 y H85; diseno del 02-ene)
--
-- Recepcion, Mermas y la edicion de un insumo escribian la existencia completa
-- que veia la pantalla, y borraban lo que otros aparatos habian vendido desde
-- que esa pantalla la leyo. Ahora el aparato dice que paso y la cuenta se hace
-- aqui, como ya la hacian las ventas.
--
--   1. `ordenes_compra.recibida_en` y `recibida_por`: para decirle al segundo
--      aparato quien la recibio.
--   2. `recibir_orden`: existencia, costo, movimientos, orden y Auditoria.
--   3. `ajustar_insumo`: mermas, altas y "Se termino" desde Mermas.
--   4. `contar_insumo`: la existencia corregida a mano. Manda lo contado (A1).
--
-- Las tres se pueden repetir sin aplicar dos veces: usan `stock_salidas`.
-- Aguanta una segunda pasada: `if not exists` y `create or replace`.

-- 1. Quien la recibio ---------------------------------------------------------

alter table public.ordenes_compra add column if not exists recibida_en timestamptz;
alter table public.ordenes_compra add column if not exists recibida_por text;
comment on column public.ordenes_compra.recibida_en is
  'Cuando entro la mercancia. Vacio en lo recibido antes de recibir_orden.';
comment on column public.ordenes_compra.recibida_por is
  'Quien puso su PIN para recibirla.';

-- Una cantidad para leerse: 12,500.5
create or replace function public.cantidad_legible(p numeric) returns text
language sql immutable set search_path = '' as $$
  select rtrim(to_char(round(coalesce(p, 0), 3), 'FM999,999,999,990.999'), '.');
$$;
revoke all on function public.cantidad_legible(numeric) from public, anon, authenticated;

-- 2. Recibir una orden --------------------------------------------------------
--
-- Va por la cola: sirve sin internet. `p_fecha` es la hora en que se recibio y
-- no la hora en que subio; la existencia y el costo se calculan al llegar.
--
-- Contesta una fila. `ya_recibida` quiere decir que otro aparato la recibio
-- antes y aqui no se movio nada. Un reintento de la misma llamada (`p_id`)
-- contesta que no, para que nadie vea un aviso por su propia recepcion.

create or replace function public.recibir_orden(
  p_orden bigint, p_id text, p_usuario text default null,
  p_fecha timestamptz default null, p_hora_estado text default 'ok',
  p_franja text default null
) returns table(numero text, ya_recibida boolean, por text, recibida timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_local uuid := public.get_restaurante_id();
  v_quien text := coalesce(nullif(btrim(p_usuario), ''), 'Administrador');
  v_fecha timestamptz := coalesce(p_fecha, now());
  v_o public.ordenes_compra;
  v_prod public.productos;
  v_proveedor text;
  v_cant numeric; v_costo numeric;
  v_antes numeric; v_stock numeric; v_prom numeric;
  r record;
begin
  if v_local is null or not public.sesion_viva() then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_id), '') = '' then
    raise exception 'recibir_orden: falta el id' using errcode = '22023';
  end if;

  select * into v_o from public.ordenes_compra o
   where o.id = p_orden and o.restaurante_id = v_local
     for update;
  if not found then
    raise exception 'Esa orden no existe.' using errcode = '22023';
  end if;

  if exists (select 1 from public.stock_salidas s
              where s.restaurante_id = v_local and s.origen = 'OC-' || p_orden || ':' || p_id) then
    return query select v_o.numero, false, v_o.recibida_por, v_o.recibida_en;
    return;
  end if;
  -- El segundo `exists` cubre a un aparato atrasado que regreso la orden a
  -- pendiente al guardarla entera: la mercancia ya entro.
  if v_o.estado = 'completada'
     or exists (select 1 from public.stock_salidas s
                 where s.restaurante_id = v_local and s.origen = 'OC-' || p_orden) then
    update public.ordenes_compra o set estado = 'completada'
     where o.id = p_orden and o.restaurante_id = v_local and o.estado is distinct from 'completada';
    return query select v_o.numero, true, v_o.recibida_por, v_o.recibida_en;
    return;
  end if;
  insert into public.stock_salidas (restaurante_id, origen)
  values (v_local, 'OC-' || p_orden), (v_local, 'OC-' || p_orden || ':' || p_id);

  -- En orden de insumo, para que dos recepciones a la vez no se traben.
  for r in
    select e.it, e.n from jsonb_array_elements(coalesce(v_o.items, '[]'::jsonb))
           with ordinality e(it, n)
     order by e.it ->> 'id_producto', e.n
  loop
    select * into v_prod from public.productos p
     where p.id::text = r.it ->> 'id_producto' and p.restaurante_id = v_local
       for update;
    continue when not found;

    -- La misma cuenta que `recepcionDeLinea` de lib/Costos.js, que es la que
    -- ensena la pantalla sin internet. Un costo en cero es "no viene".
    v_antes := coalesce(v_prod.stock, 0);
    v_prom := coalesce(v_prod.precio, 0);
    v_cant := coalesce(nullif(r.it ->> 'cantidad', '')::numeric, 0);
    v_costo := coalesce(nullif(nullif(r.it ->> 'precio_unitario', '')::numeric, 0), v_prom);
    v_stock := round(v_antes + v_cant, 3);
    v_prom := round(case when v_stock <= 0 then v_prom
                         when v_antes <= 0 then v_costo
                         else (v_antes * v_prom + v_cant * v_costo) / v_stock end, 6);

    update public.productos p set stock = v_stock, precio = v_prom
     where p.id = v_prod.id and p.restaurante_id = v_local;
    insert into public.movimientos
      (id, tipo, producto_id, cantidad, referencia, fecha, usuario, franja,
       hora_estado, stock_anterior, stock_nuevo, restaurante_id)
    values
      (nextval('public.movimientos_srv_id_seq'), 'Entrada', v_prod.id, v_cant,
       format('OC: %s | Costo Ingreso: $%s', coalesce(v_o.numero, v_o.id::text), trim_scale(v_costo)),
       v_fecha, v_quien, p_franja, coalesce(p_hora_estado, 'ok'), v_antes, v_stock, v_local);
  end loop;

  update public.ordenes_compra o
     set estado = 'completada', recibida_en = v_fecha, recibida_por = v_quien
   where o.id = p_orden and o.restaurante_id = v_local;

  select p.nombre into v_proveedor from public.proveedores p
   where p.id = v_o.proveedor_id and p.restaurante_id = v_local;
  insert into public.auditoria
    (usuario, accion, detalles, nivel, modulo, fecha, hora_estado, restaurante_id)
  values (v_quien, 'RECEPCION_MERCANCIA',
          format('Se recibió %s de %s: %s insumos, $%s.', coalesce(v_o.numero, v_o.id::text),
                 coalesce(v_proveedor, nullif(v_o.proveedor, ''), 'Sin proveedor'),
                 jsonb_array_length(coalesce(v_o.items, '[]'::jsonb)),
                 to_char(coalesce(v_o.total, 0), 'FM999,999,999,990.00')),
          'info', 'COMPRAS', v_fecha, coalesce(p_hora_estado, 'ok'), v_local);

  return query select v_o.numero, false, v_quien, v_fecha;
end;
$$;
revoke all on function public.recibir_orden(bigint, text, text, timestamptz, text, text)
  from public, anon;
grant execute on function public.recibir_orden(bigint, text, text, timestamptz, text, text)
  to authenticated;

-- 3. Mermas y altas -----------------------------------------------------------
--
-- `p_cantidad` siempre es positiva: el tipo dice para donde va. Puede dejar la
-- existencia en negativo, igual que una venta: lo que se tiro, se tiro (A4).

create or replace function public.ajustar_insumo(
  p_producto bigint, p_cantidad numeric, p_tipo text, p_etiqueta text,
  p_motivo text, p_origen text, p_usuario text default null,
  p_fecha timestamptz default null, p_hora_estado text default 'ok',
  p_franja text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_local uuid := public.get_restaurante_id();
  v_origen text := btrim(coalesce(p_origen, ''));
  v_quien text := coalesce(nullif(btrim(p_usuario), ''), 'Administrador');
  v_fecha timestamptz := coalesce(p_fecha, now());
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_mueve numeric;
  v_p public.productos;
begin
  if v_local is null or not public.sesion_viva() then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if v_origen = '' then
    raise exception 'ajustar_insumo: falta el origen' using errcode = '22023';
  end if;
  -- NaN es mayor que todo en Postgres: por eso el tope.
  if p_cantidad is null or not (p_cantidad > 0 and p_cantidad < 1e9) then
    raise exception 'ajustar_insumo: cantidad' using errcode = '22023';
  end if;
  if p_tipo is null or p_tipo not in ('Merma', 'Salida', 'Ajuste') then
    raise exception 'ajustar_insumo: tipo desconocido' using errcode = '22023';
  end if;

  insert into public.stock_salidas (restaurante_id, origen)
  values (v_local, v_origen)
  on conflict (restaurante_id, origen) do nothing;
  if not found then return; end if;

  v_mueve := round(case when p_tipo = 'Ajuste' then p_cantidad else -p_cantidad end, 3);
  update public.productos p set stock = round(coalesce(p.stock, 0) + v_mueve, 3)
   where p.id = p_producto and p.restaurante_id = v_local
  returning * into v_p;
  if not found then
    raise exception 'Ese insumo no existe.' using errcode = '22023';
  end if;

  insert into public.movimientos
    (id, tipo, producto_id, cantidad, referencia, fecha, usuario, franja,
     hora_estado, stock_anterior, stock_nuevo, restaurante_id)
  values
    (nextval('public.movimientos_srv_id_seq'), p_tipo, p_producto, abs(v_mueve),
     format('[%s] %s', p_etiqueta, v_motivo),
     v_fecha, v_quien, p_franja, coalesce(p_hora_estado, 'ok'),
     v_p.stock - v_mueve, v_p.stock, v_local);
  insert into public.auditoria
    (usuario, accion, detalles, nivel, modulo, fecha, hora_estado, restaurante_id)
  values (v_quien,
          case when p_tipo = 'Salida' then 'SE_TERMINO_EN_BARRA' else 'AJUSTE_INVENTARIO' end,
          rtrim(format('%s: %s %s de %s. Había %s, quedan %s.%s', p_etiqueta,
                 public.cantidad_legible(abs(v_mueve)), v_p.unidad, v_p.nombre,
                 public.cantidad_legible(v_p.stock - v_mueve), public.cantidad_legible(v_p.stock),
                 case when v_motivo <> '' then ' Motivo: ' || v_motivo else '' end)),
          case when p_tipo = 'Salida' then 'info' else 'warning' end,
          'INVENTARIO', v_fecha, coalesce(p_hora_estado, 'ok'), v_local);
end;
$$;
revoke all on function public.ajustar_insumo(bigint, numeric, text, text, text, text, text, timestamptz, text, text)
  from public, anon;
grant execute on function public.ajustar_insumo(bigint, numeric, text, text, text, text, text, timestamptz, text, text)
  to authenticated;

-- 4. Corregir la existencia a mano --------------------------------------------
--
-- Fija lo contado: quien cuenta ve lo que hay, y eso ya trae descontado lo que
-- se vendio. No va por la cola: un conteo que sube horas despues ya no es
-- cierto, y borraria lo vendido entre medio.

create or replace function public.contar_insumo(
  p_producto bigint, p_contado numeric, p_id uuid, p_usuario text default null,
  p_franja text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_local uuid := public.get_restaurante_id();
  v_quien text := coalesce(nullif(btrim(p_usuario), ''), 'Administrador');
  v_contado numeric := round(p_contado, 3);
  v_antes numeric;
  v_p public.productos;
begin
  if v_local is null or not public.sesion_viva() then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'contar_insumo: falta el id' using errcode = '22023';
  end if;
  if v_contado is null or not (v_contado >= 0 and v_contado < 1e9) then
    raise exception 'La existencia tiene que ser un número, de cero para arriba.' using errcode = '22023';
  end if;
  select * into v_p from public.productos p
   where p.id = p_producto and p.restaurante_id = v_local
     for update;
  if not found then
    raise exception 'Ese insumo no existe.' using errcode = '22023';
  end if;
  v_antes := coalesce(v_p.stock, 0);

  insert into public.stock_salidas (restaurante_id, origen)
  values (v_local, 'CONTEO-' || p_id)
  on conflict (restaurante_id, origen) do nothing;
  if not found or v_antes = v_contado then
    return jsonb_build_object('ok', true, 'producto', to_jsonb(v_p));
  end if;

  update public.productos p set stock = v_contado
   where p.id = p_producto and p.restaurante_id = v_local
  returning * into v_p;
  insert into public.movimientos
    (id, tipo, producto_id, cantidad, referencia, fecha, usuario, franja,
     stock_anterior, stock_nuevo, restaurante_id)
  values
    (nextval('public.movimientos_srv_id_seq'), 'Ajuste', p_producto, abs(v_contado - v_antes),
     'Edición manual del insumo', now(), v_quien, p_franja, v_antes, v_contado, v_local);
  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values (v_quien, 'AJUSTE_INVENTARIO',
          format('Edición manual de %s. Había %s %s, quedan %s %s.', v_p.nombre,
                 public.cantidad_legible(v_antes), v_p.unidad,
                 public.cantidad_legible(v_contado), v_p.unidad),
          'warning', 'INVENTARIO', v_local);
  return jsonb_build_object('ok', true, 'producto', to_jsonb(v_p));
end;
$$;
revoke all on function public.contar_insumo(bigint, numeric, uuid, text, text)
  from public, anon;
grant execute on function public.contar_insumo(bigint, numeric, uuid, text, text)
  to authenticated;
