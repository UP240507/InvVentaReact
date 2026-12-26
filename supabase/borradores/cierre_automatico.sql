-- El cierre automatico del turno (H8, H65, 0.3.19).
--
-- BORRADOR: se aplica en AZUL con el si de Chris, y entonces pasa a
-- migrations/ con su sello.
--
-- Decidido por Chris el 14-nov y el 25-dic; diseno aprobado el 25-dic en
-- DISENO_25-DIC_CIERRE_AUTOMATICO_DEL_TURNO.md. Lo que hace:
--
--   1. Columnas en `turnos`. El estado sigue siendo `cerrado`: es lo que
--      buscan el disparador que saca a los telefonos y la carta de la tarde.
--      "Por revisar" no se guarda: es un cierre automatico sin firma.
--   2. `configuracion.horario`: por dia ("0" es domingo), hasta dos turnos
--      {abre, sale}. Lista vacia es descanso; NULL, que nadie lo ha capturado,
--      y entonces nada se cierra solo. Lo cambia quien tiene `gestion`.
--   3. `pospone_cierre` en los roles, con relleno.
--   4. `turno_protegido`: un aparato atrasado no reabre un turno cerrado
--      (H65), lo firmado no se reescribe y un cierre automatico que llega
--      tarde no pisa un corte normal ni un conteo.
--   5. `lectura_para_cierre`: el ultimo movimiento y las mesas abiertas.
--   6. `resolver_cobro_repetido`: el turno cerrado solo y sin firmar lo puede
--      resolver un gerente, no solo el dueno (D3).
--
-- La 0.3.18 no nota nada: no manda ninguna de estas columnas y nadie se cierra
-- solo sin la app nueva y sin horario. Lo unico que cambia desde ya es el 4.
-- Aguanta una segunda pasada.

-- ── 1 · El turno ──────────────────────────────────────────────────────────

alter table public.turnos
  add column if not exists cierre_automatico boolean not null default false,
  add column if not exists cierre_ejecutado_en timestamptz,
  add column if not exists pospuesto_hasta timestamptz,
  add column if not exists contado_por text,
  add column if not exists contado_en timestamptz,
  add column if not exists reabierto_en timestamptz,
  add column if not exists reabierto_por text;

comment on column public.turnos.cierre_automatico is 'Lo cerro la caja sola, sin arqueo. Sin arqueo_autorizado_por queda por revisar.';
comment on column public.turnos.cierre_ejecutado_en is 'Cuando se cerro de verdad. fecha_cierre lleva la hora en que le tocaba.';

-- ── 2 · El horario ────────────────────────────────────────────────────────

create or replace function public.horario_valido(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  v_dia text;
  v_lista jsonb;
  v_b jsonb;
  v_hora constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
begin
  if p is null then return true; end if;
  if jsonb_typeof(p) <> 'object' then return false; end if;
  for v_dia, v_lista in select k, v from jsonb_each(p) as x(k, v) loop
    if v_dia !~ '^[0-6]$' or jsonb_typeof(v_lista) <> 'array'
       or jsonb_array_length(v_lista) > 2 then
      return false;
    end if;
    for v_b in select e from jsonb_array_elements(v_lista) as y(e) loop
      if coalesce(v_b ->> 'abre', '') !~ v_hora or coalesce(v_b ->> 'sale', '') !~ v_hora
         or v_b ->> 'abre' = v_b ->> 'sale' then
        return false;
      end if;
    end loop;
    -- Con dos turnos, el primero acaba antes de que abra el segundo. HH:MM se
    -- ordena igual como texto que como hora.
    if jsonb_array_length(v_lista) = 2
       and not (v_lista -> 0 ->> 'abre' < v_lista -> 0 ->> 'sale'
                and v_lista -> 0 ->> 'sale' <= v_lista -> 1 ->> 'abre') then
      return false;
    end if;
  end loop;
  return true;
end;
$$;
revoke all on function public.horario_valido(jsonb) from public, anon;
-- El `check` corre con los permisos de quien guarda.
grant execute on function public.horario_valido(jsonb) to authenticated, service_role;

alter table public.configuracion add column if not exists horario jsonb;
alter table public.configuracion drop constraint if exists configuracion_horario_valido;
alter table public.configuracion
  add constraint configuracion_horario_valido check (public.horario_valido(horario));

-- El horario pide `gestion`: el Capitan tiene la ruta de Configuracion y no lo
-- cambia (D12). El Gerente no tiene `admin_config`, por eso va aparte.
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
  if not public.tiene_capacidad('gestion') then
    new.horario := old.horario;
  end if;
  return new;
end;
$$;
revoke all on function public.configuracion_campos_del_admin() from public, anon, authenticated;

-- ── 3 · Quien pospone ─────────────────────────────────────────────────────

-- `getCapacidades` reemplaza, no mezcla: sin el relleno nadie podria posponer
-- y no daria error. Solo donde falta, para no pisar lo que cambio el local.
update public.roles_permisos
   set capacidades = capacidades || jsonb_build_object(
         'pospone_cierre', rol in ('Admin', 'Gerente', 'Cajero'))
 where capacidades is not null
   and not (capacidades ? 'pospone_cierre');

create or replace function public.capacidades_base(p_rol text) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(b -> p_rol, b -> 'Mesero')
    from (select '{"Admin":{"rutas":["*"],"ruta_inicial":"/dashboard","elevado":true,"gestion":true,"autoriza_arqueo":true,"autoriza_descuentos":true,"abre_caja":true,"abre_cajon":true,"autoriza_salidas":true,"exento_jornada":true,"exento_turno":true,"admin_config":true,"es_sistema":true,"purga_kds":false,"cobra":true,"limita_a_su_zona":false,"asigna_zonas":true,"recibe_recados_escalados":true,"purga_estaciones":["Barra"],"checa":false,"pospone_cierre":true},"Gerente":{"rutas":["dashboard","mesas","pos","kds","propinas","ingredientes","compras","recepcion","mermas","proveedores","gastos","empleados","asistencias","nominas","clientes","reportes","facturas","zonas-produccion","auditoria","configuracion","perfil","mi-plan"],"ruta_inicial":"/dashboard","elevado":true,"gestion":true,"autoriza_arqueo":true,"autoriza_descuentos":true,"abre_caja":true,"abre_cajon":true,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":true,"admin_config":false,"es_sistema":false,"purga_kds":false,"cobra":true,"limita_a_su_zona":false,"asigna_zonas":true,"recibe_recados_escalados":true,"purga_estaciones":["Barra"],"checa":true,"pospone_cierre":true},"Cajero":{"rutas":["pos","mesas","propinas","facturas","reportes","perfil"],"ruta_inicial":"/mesas","elevado":false,"gestion":false,"autoriza_arqueo":false,"autoriza_descuentos":false,"abre_caja":true,"abre_cajon":true,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":false,"admin_config":false,"es_sistema":false,"purga_kds":false,"cobra":true,"limita_a_su_zona":false,"asigna_zonas":false,"recibe_recados_escalados":false,"purga_estaciones":[],"checa":true,"pospone_cierre":true},"Mesero":{"rutas":["mesas","pos","perfil"],"ruta_inicial":"/mesas","elevado":false,"gestion":false,"autoriza_arqueo":false,"autoriza_descuentos":false,"abre_caja":false,"abre_cajon":false,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":false,"admin_config":false,"es_sistema":false,"purga_kds":false,"cobra":false,"limita_a_su_zona":true,"asigna_zonas":false,"recibe_recados_escalados":false,"purga_estaciones":[],"checa":true,"pospone_cierre":false},"Chef":{"rutas":["kds","perfil"],"ruta_inicial":"/kds","elevado":false,"gestion":false,"autoriza_arqueo":false,"autoriza_descuentos":false,"abre_caja":false,"abre_cajon":false,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":false,"admin_config":false,"es_sistema":false,"purga_kds":true,"cobra":false,"limita_a_su_zona":false,"asigna_zonas":false,"recibe_recados_escalados":false,"purga_estaciones":["Cocina"],"checa":true,"pospone_cierre":false},"Barista":{"rutas":["kds","perfil"],"ruta_inicial":"/kds","elevado":false,"gestion":false,"autoriza_arqueo":false,"autoriza_descuentos":false,"abre_caja":false,"abre_cajon":false,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":false,"admin_config":false,"es_sistema":false,"purga_kds":true,"cobra":false,"limita_a_su_zona":false,"asigna_zonas":false,"recibe_recados_escalados":false,"purga_estaciones":["Barra"],"checa":true,"pospone_cierre":false}}'::jsonb as b) t;
$$;
revoke all on function public.capacidades_base(text) from public, anon, authenticated;

-- ── 4 · El turno cerrado se queda cerrado ─────────────────────────────────

create or replace function public.turno_protegido() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_que text;
begin
  if old.estado <> 'cerrado' then
    -- Posponer solo avanza: la copia de otro aparato no lo regresa.
    new.pospuesto_hasta := greatest(new.pospuesto_hasta, old.pospuesto_hasta);
    return new;
  end if;

  if new.estado = 'abierto' then
    -- Reabrir (D7): solo un cierre automatico, sin contar ni firmar, con una
    -- marca de reapertura nueva y sin otro turno abierto. Lo demas es la copia
    -- vieja de un aparato que no se entero del cierre.
    if old.cierre_automatico
       and old.contado_en is null
       and old.arqueo_autorizado_por is null
       and new.reabierto_en is distinct from old.reabierto_en
       and new.reabierto_en > old.fecha_cierre
       and not exists (select 1 from public.turnos t
                        where t.restaurante_id = old.restaurante_id
                          and t.id <> old.id and t.estado = 'abierto') then
      new.fecha_cierre := null;
      new.cierre_automatico := false;
      new.cierre_ejecutado_en := null;
      return new;
    end if;
    v_que := 'quiso reabrirlo';
  elsif old.arqueo_autorizado_por is not null then
    -- El reintento de la misma tarea no es noticia.
    if new.efectivo_declarado is not distinct from old.efectivo_declarado
       and new.efectivo_esperado is not distinct from old.efectivo_esperado
       and new.ventas_totales is not distinct from old.ventas_totales
       and new.arqueo_autorizado_por is not distinct from old.arqueo_autorizado_por then
      return old;
    end if;
    v_que := 'quiso cambiar un corte ya firmado';
  elsif new.cierre_automatico and new.contado_en is null
        and (not old.cierre_automatico or old.contado_en is not null) then
    v_que := 'lo cerro solo cuando ya estaba cerrado';
  else
    return new;
  end if;

  -- Se conserva la fila buena y no se lanza error: trabaria la cola del
  -- aparato, y detras de esta tarea pueden venir ventas.
  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values ('Sistema', 'TURNO_PROTEGIDO',
          format('Turno %s: un aparato atrasado %s. Se dejo como estaba.', old.id, v_que),
          'warning', 'CAJA', old.restaurante_id);
  return old;
end;
$$;
revoke all on function public.turno_protegido() from public, anon, authenticated;

drop trigger if exists turno_protegido on public.turnos;
create trigger turno_protegido before update on public.turnos
  for each row execute function public.turno_protegido();

-- ── 5 · Lo que la caja pregunta antes de cerrar ───────────────────────────

-- Movimiento (D9) es lo que toca una cuenta o el cajon. No cuentan recepciones,
-- mermas, el checador ni entrar a la app. Una hora en el futuro (un aparato mal
-- puesto) se ignora: contarla dejaria el turno abierto hasta que llegue.
create or replace function public.lectura_para_cierre(p_turno uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_local uuid := public.get_restaurante_id();
  v_t public.turnos;
  v_tope timestamptz := now() + interval '2 minutes';
  v_ultimo timestamptz;
begin
  select * into v_t from public.turnos t
   where t.id = p_turno and t.restaurante_id = v_local;
  if not found then return null; end if;

  select max(x.f) into v_ultimo from (
    select max(v.fecha) as f from public.ventas v
     where v.restaurante_id = v_local and v.turno_id = p_turno and v.fecha <= v_tope
    union all
    select max(c.fecha_hora) from public.comandas c
     where c.restaurante_id = v_local
       and c.fecha_hora between v_t.fecha_apertura and v_tope
    union all
    select max(p.creado_en) from public.propinas_reparto p
     where p.restaurante_id = v_local and p.turno_pago_id = p_turno and p.creado_en <= v_tope
    union all
    select max(a.fecha) from public.auditoria a
     where a.restaurante_id = v_local
       and a.fecha between v_t.fecha_apertura and v_tope
       and a.accion in ('CANCELACION_COMANDA', 'KDS_PURGADO', 'TRASPASO_MESA',
             'MESAS_JUNTADAS', 'MESA_LIBERADA', 'CUENTA_IMPRESA',
             'REAPERTURA_CUENTA', 'CUENTA_PARCIAL_DESHECHA',
             'DESCUENTO_PRODUCTO', 'DESCUENTO_PRODUCTO_QUITADO',
             'RONDA_ATRASADA_CONFIRMADA', 'RONDA_ATRASADA_QUITADA',
             'COBRO_TICKET', 'CAJON_ABIERTO')
  ) x;

  return jsonb_build_object(
    'estado', v_t.estado,
    'pospuesto_hasta', v_t.pospuesto_hasta,
    'movimiento', v_ultimo,
    'mesas', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'nombre', m.nombre)
                              order by m.nombre), '[]'::jsonb)
                from public.mesas m
               where m.restaurante_id = v_local and m.estado in ('ocupada', 'por_cobrar')));
end;
$$;
revoke all on function public.lectura_para_cierre(uuid) from public, anon;
grant execute on function public.lectura_para_cierre(uuid) to authenticated;

-- ── 6 · Un cobro repetido en un turno sin firmar ──────────────────────────

-- Igual que en `cuenta_por_mesa`, salvo lo que cuenta como corte firmado.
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
                    -- Cerrado solo y sin firmar: el corte aun no existe (D3).
                    and not (t.cierre_automatico and t.arqueo_autorizado_por is null)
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
