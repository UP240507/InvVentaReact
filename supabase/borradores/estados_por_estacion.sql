-- ESTADOS POR ESTACION (0.3.21; diseno 28-dic, secciones 2 a 8 y 10)
--
-- La ronda ya va partida por estacion desde la 0.3.8. Aqui entra lo que falta
-- para que cada estacion lleve lo suyo:
--   1. en `comandas`, quien la mando y los avisos de una cancelacion;
--   2. los minutos en que "listo" pide confirmar, por estacion;
--   3. en que estaciones trabaja cada puesto;
--   4. una ronda terminada no revive, y lo cancelado no regresa;
--   5. al cerrar el turno se cierran las rondas de Mostrador;
--   6. regresar o reclasificar insumos sin contarlos dos veces.
--
-- Aguanta una segunda pasada. Se aplica ANTES de instalar la 0.3.21.

-- 1. La ronda ---------------------------------------------------------------

-- `e:12` es personal y `u:1` es el dueno: los ids de las dos tablas se pisan.
alter table public.comandas add column if not exists mandada_por text;
alter table public.comandas add column if not exists cancelacion_por_ver boolean not null default false;
alter table public.comandas add column if not exists cancelacion_por_confirmar boolean not null default false;

comment on column public.comandas.mandada_por is
  'Quien la mando (e:<staff.id> o u:<usuarios.id>). A esa persona le suena cuando queda lista.';
comment on column public.comandas.cancelacion_por_ver is
  'Se cancelo algo y la estacion todavia no toca "Visto".';
comment on column public.comandas.cancelacion_por_confirmar is
  'La comanda salio en papel y se cancelo algo: el mesero debe confirmarlo en la estacion.';

-- 2. Los minutos por estacion ----------------------------------------------

create or replace function public.minutos_por_estacion_validos(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object' and not exists (
    select 1 from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}' end) e
     where case when jsonb_typeof(e.value) = 'number'
                then (e.value #>> '{}')::numeric not between 0 and 30
                else true end);
$$;
revoke all on function public.minutos_por_estacion_validos(jsonb) from public, anon;
grant execute on function public.minutos_por_estacion_validos(jsonb) to authenticated, service_role;

alter table public.configuracion
  add column if not exists confirmar_listo_min jsonb not null default '{"Cocina": 3}';
alter table public.configuracion drop constraint if exists configuracion_confirmar_listo_valido;
alter table public.configuracion add constraint configuracion_confirmar_listo_valido
  check (public.minutos_por_estacion_validos(confirmar_listo_min));

-- 3. Donde trabaja cada puesto ----------------------------------------------

create or replace function public.capacidades_base(p_rol text) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(b -> p_rol, b -> 'Mesero')
    from (select '{"Admin":{"rutas":["*"],"ruta_inicial":"/dashboard","elevado":true,"gestion":true,"autoriza_arqueo":true,"autoriza_descuentos":true,"abre_caja":true,"abre_cajon":true,"autoriza_salidas":true,"exento_jornada":true,"exento_turno":true,"admin_config":true,"es_sistema":true,"purga_kds":false,"cobra":true,"limita_a_su_zona":false,"asigna_zonas":true,"recibe_recados_escalados":true,"purga_estaciones":["Barra"],"checa":false,"pospone_cierre":true,"estaciones":[]},"Gerente":{"rutas":["dashboard","mesas","pos","kds","propinas","ingredientes","compras","recepcion","mermas","proveedores","gastos","empleados","asistencias","nominas","clientes","reportes","facturas","zonas-produccion","auditoria","configuracion","perfil","mi-plan"],"ruta_inicial":"/dashboard","elevado":true,"gestion":true,"autoriza_arqueo":true,"autoriza_descuentos":true,"abre_caja":true,"abre_cajon":true,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":true,"admin_config":false,"es_sistema":false,"purga_kds":false,"cobra":true,"limita_a_su_zona":false,"asigna_zonas":true,"recibe_recados_escalados":true,"purga_estaciones":["Barra"],"checa":true,"pospone_cierre":true,"estaciones":[]},"Cajero":{"rutas":["pos","mesas","propinas","facturas","reportes","perfil"],"ruta_inicial":"/mesas","elevado":false,"gestion":false,"autoriza_arqueo":false,"autoriza_descuentos":false,"abre_caja":true,"abre_cajon":true,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":false,"admin_config":false,"es_sistema":false,"purga_kds":false,"cobra":true,"limita_a_su_zona":false,"asigna_zonas":false,"recibe_recados_escalados":false,"purga_estaciones":[],"checa":true,"pospone_cierre":true,"estaciones":[]},"Mesero":{"rutas":["mesas","pos","perfil"],"ruta_inicial":"/mesas","elevado":false,"gestion":false,"autoriza_arqueo":false,"autoriza_descuentos":false,"abre_caja":false,"abre_cajon":false,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":false,"admin_config":false,"es_sistema":false,"purga_kds":false,"cobra":false,"limita_a_su_zona":true,"asigna_zonas":false,"recibe_recados_escalados":false,"purga_estaciones":[],"checa":true,"pospone_cierre":false,"estaciones":[]},"Chef":{"rutas":["kds","perfil"],"ruta_inicial":"/kds","elevado":false,"gestion":false,"autoriza_arqueo":false,"autoriza_descuentos":false,"abre_caja":false,"abre_cajon":false,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":false,"admin_config":false,"es_sistema":false,"purga_kds":true,"cobra":false,"limita_a_su_zona":false,"asigna_zonas":false,"recibe_recados_escalados":false,"purga_estaciones":["Cocina"],"checa":true,"pospone_cierre":false,"estaciones":["Cocina"]},"Barista":{"rutas":["kds","perfil"],"ruta_inicial":"/kds","elevado":false,"gestion":false,"autoriza_arqueo":false,"autoriza_descuentos":false,"abre_caja":false,"abre_cajon":false,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":false,"admin_config":false,"es_sistema":false,"purga_kds":true,"cobra":false,"limita_a_su_zona":false,"asigna_zonas":false,"recibe_recados_escalados":false,"purga_estaciones":["Barra"],"checa":true,"pospone_cierre":false,"estaciones":["Barra"]}}'::jsonb as b) t;
$$;
revoke all on function public.capacidades_base(text) from public, anon, authenticated;

-- Un puesto que cada local invento y que entra directo a El Comal ("Parrillero")
-- marca donde ya purga; si no purga, en todas. Vacio lo dejaria sin trabajar.
update public.roles_permisos r
   set capacidades = r.capacidades || jsonb_build_object('estaciones',
         case
           when r.rol in ('Admin', 'Gerente', 'Cajero', 'Mesero', 'Chef', 'Barista')
             then public.capacidades_base(r.rol) -> 'estaciones'
           when r.capacidades ->> 'ruta_inicial' = '/kds'
             then case when jsonb_typeof(r.capacidades -> 'purga_estaciones') = 'array'
                        and jsonb_array_length(r.capacidades -> 'purga_estaciones') > 0
                       then r.capacidades -> 'purga_estaciones'
                       else coalesce((select c.zonas_produccion from public.configuracion c
                                       where c.restaurante_id = r.restaurante_id
                                         and jsonb_typeof(c.zonas_produccion) = 'array' limit 1),
                                     '["Cocina", "Barra"]'::jsonb) end
           else '[]'::jsonb
         end)
 where jsonb_typeof(r.capacidades) = 'object'
   and not (r.capacidades ? 'estaciones');

-- 4. La ronda terminada no revive -------------------------------------------
--
-- Cada aparato sube la ronda completa. Si la cocina marca un platillo en el
-- mismo segundo en que el mesero la cancela, el segundo en llegar pisa al
-- primero (H76). Se conserva la fila buena sin lanzar error: trabaria la cola
-- del aparato, y detras pueden venir ventas.

create or replace function public.unidades_canceladas(p_item jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select coalesce(sum(coalesce(nullif(c ->> 'unidades', '')::numeric, 0)), 0)
    from jsonb_array_elements(case when jsonb_typeof(p_item -> 'canceladas') = 'array'
                                   then p_item -> 'canceladas' else '[]'::jsonb end) c;
$$;
revoke all on function public.unidades_canceladas(jsonb) from public, anon, authenticated;

create or replace function public.cuidar_ronda() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_items jsonb;
  v_cambio boolean;
begin
  if old.estado in ('entregada', 'completada', 'cancelada')
     and new.estado is distinct from old.estado
     -- El cobro cierra lo ya entregado de su mesa.
     and not (old.estado = 'entregada' and new.estado = 'completada') then
    return old;
  end if;

  if jsonb_typeof(old.items) = 'array' and jsonb_typeof(new.items) = 'array' then
    -- La copia de un aparato que no se entero de la cancelacion: se queda con
    -- lo que ese aparato marco (el estado) y con lo cancelado de aqui.
    select jsonb_agg(case when v.item is null then n.item
                          else v.item || jsonb_build_object('estado', n.item -> 'estado') end
                     order by n.orden),
           bool_or(v.item is not null)
      into v_items, v_cambio
      from jsonb_array_elements(new.items) with ordinality n(item, orden)
      left join lateral (
        select o.item from jsonb_array_elements(old.items) o(item)
         where o.item ->> 'id' = n.item ->> 'id'
           and public.unidades_canceladas(o.item) > public.unidades_canceladas(n.item)
         limit 1) v on true;
    if v_cambio then
      new.items := v_items;
      new.cancelacion_por_ver := old.cancelacion_por_ver;
      new.cancelacion_por_confirmar := old.cancelacion_por_confirmar;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.cuidar_ronda() from public, anon, authenticated;

drop trigger if exists cuidar_ronda on public.comandas;
create trigger cuidar_ronda before update on public.comandas
  for each row execute function public.cuidar_ronda();

-- 5. Mostrador al cerrar el turno (G8) --------------------------------------
--
-- `completada` sin `entregada_en` es "sin confirmar entrega". Va en la base para
-- cubrir tambien el cierre automatico y el que se hizo sin internet. Nada de
-- aqui puede impedir que un turno cierre.

create or replace function public.cerrar_rondas_de_mostrador() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_folios text;
  v_n int;
begin
  if new.estado is distinct from 'cerrado'
     or (tg_op = 'UPDATE' and old.estado = 'cerrado')
     or new.restaurante_id is null then
    return new;
  end if;
  begin
    with cerradas as (
      update public.comandas c set estado = 'completada'
       where c.restaurante_id = new.restaurante_id
         and c.mesa_id is null
         and c.estado = 'preparando'
         and c.fecha_hora <= coalesce(new.fecha_cierre, now())
      returning c.folio, c.id)
    select count(*), string_agg(distinct coalesce(folio, id), ', ')
      into v_n, v_folios from cerradas;
    if v_n > 0 then
      insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
      values ('Sistema', 'MOSTRADOR_SIN_CONFIRMAR',
              format('Al cerrar el turno quedaban %s rondas de Mostrador sin confirmar su entrega: %s.', v_n, v_folios),
              'info', 'KDS', new.restaurante_id);
    end if;
  exception when others then
    raise warning 'cerrar_rondas_de_mostrador: %', sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function public.cerrar_rondas_de_mostrador() from public, anon, authenticated;

drop trigger if exists cerrar_rondas_de_mostrador on public.turnos;
create trigger cerrar_rondas_de_mostrador after insert or update on public.turnos
  for each row execute function public.cerrar_rondas_de_mostrador();

-- 6. Regresar o reclasificar insumos ----------------------------------------
--
-- Mandar la ronda ya desconto. `p_destino` vacio: regresa al inventario (dentro
-- del minuto). 'Merma' o 'Consumo del personal': entra y sale lo mismo, para que
-- el stock no cambie y los reportes digan a donde se fue. `p_origen` es la clave:
-- un reintento de la cola no cuenta dos veces.

create or replace function public.mover_insumos(
  p_items jsonb, p_restaurante_id uuid, p_origen text,
  p_destino text default null, p_referencia text default null, p_usuario text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_rol text := coalesce(auth.jwt() ->> 'role', '');
  v_stock numeric;
begin
  if v_rol = 'authenticated' then
    if public.get_restaurante_id() is null
       or public.get_restaurante_id() is distinct from p_restaurante_id then
      raise exception 'mover_insumos: este usuario no es de ese restaurante';
    end if;
  elsif v_rol = 'anon' then
    raise exception 'mover_insumos: no autorizado';
  end if;
  if coalesce(btrim(p_origen), '') = '' then
    raise exception 'mover_insumos: falta el origen';
  end if;
  if p_destino is not null and p_destino not in ('Merma', 'Consumo del personal') then
    raise exception 'mover_insumos: destino desconocido';
  end if;

  insert into public.stock_salidas (restaurante_id, origen)
  values (p_restaurante_id, p_origen)
  on conflict (restaurante_id, origen) do nothing;
  if not found then return; end if;

  for r in
    select (e ->> 'productoId')::bigint as pid,
           sum(coalesce(nullif(e ->> 'cantidad', '')::numeric, 0)) as cant
      from jsonb_array_elements(p_items) e
     where e ->> 'productoId' is not null
     group by 1
    having sum(coalesce(nullif(e ->> 'cantidad', '')::numeric, 0)) > 0
  loop
    update public.productos p
       set stock = coalesce(p.stock, 0) + case when p_destino is null then r.cant else 0 end
     where p.id = r.pid and p.restaurante_id = p_restaurante_id
    returning p.stock into v_stock;
    continue when not found;

    insert into public.movimientos
      (id, tipo, producto_id, cantidad, referencia, fecha, usuario,
       stock_anterior, stock_nuevo, restaurante_id)
    values
      (nextval('public.movimientos_srv_id_seq'), 'Regreso', r.pid, r.cant,
       p_referencia, now(), coalesce(p_usuario, 'POS'),
       case when p_destino is null then v_stock - r.cant else v_stock end,
       case when p_destino is null then v_stock else v_stock + r.cant end,
       p_restaurante_id);
    if p_destino is not null then
      insert into public.movimientos
        (id, tipo, producto_id, cantidad, referencia, fecha, usuario,
         stock_anterior, stock_nuevo, restaurante_id)
      values
        (nextval('public.movimientos_srv_id_seq'), p_destino, r.pid, r.cant,
         p_referencia, now(), coalesce(p_usuario, 'POS'),
         v_stock + r.cant, v_stock, p_restaurante_id);
    end if;
  end loop;
end;
$$;
revoke all on function public.mover_insumos(jsonb, uuid, text, text, text, text) from public, anon;
grant execute on function public.mover_insumos(jsonb, uuid, text, text, text, text) to authenticated, service_role;
