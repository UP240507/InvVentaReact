-- La plantilla de PIN para el hub, solo a la caja (H58, decidido el 24-dic).
--
-- C2 (17-dic) quito a todos el select de `pin_llaves` y de `pines.hash`: con
-- los dos se prueban PINs sin pasar por ningun freno. Pero eso era justo lo
-- que leia la caja para mandarle la plantilla al hub, que contesta los PIN sin
-- internet. Desde el 17-dic la caja ya no podia actualizarla.
--
-- Esta funcion la entrega solo cuando quien pregunta es, a la vez:
--   * la cuenta del dueno (fila de `usuarios`, no de `staff`): un gerente con
--     `gestion` puede declararse caja desde su telefono, el dueno no presta
--     su cuenta a un telefono;
--   * una sesion registrada como caja de su local (`cajas`, 0.3.10);
--   * una sesion que no se abrio con PIN operativo (`sesiones_operativas`, C1).
-- Cada entrega queda en auditoria.

create or replace function public.plantilla_de_pines_para_caja()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_rid uuid := public.get_restaurante_id();
  v_sesion uuid := public.sesion_actual();
  v_dueno text;
  v_llave text;
  v_pines jsonb;
begin
  if v_rid is null or v_sesion is null or not public.sesion_viva() then
    raise exception 'Sin sesion.' using errcode = '42501';
  end if;

  select coalesce(u.nombre, u.username, 'Dueno') into v_dueno
    from public.usuarios u
   where u.auth_id = auth.uid() and u.restaurante_id = v_rid
   limit 1;
  if not found then
    raise exception 'La plantilla de PIN solo va a la caja del dueno.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.cajas c
                  where c.session_id = v_sesion and c.restaurante_id = v_rid) then
    raise exception 'Este aparato no esta registrado como caja.' using errcode = '42501';
  end if;

  if exists (select 1 from public.sesiones_operativas so
              where so.session_id = v_sesion) then
    raise exception 'Una sesion de PIN operativo no recibe la plantilla.' using errcode = '42501';
  end if;

  -- La llave es bytea; como texto sale igual que la leia la caja por la API
  -- ('\x...'), que es lo que espera el hub.
  select l.llave::text into v_llave from public.pin_llaves l where l.restaurante_id = v_rid;
  if v_llave is null then
    raise exception 'El local no tiene llave de PIN.' using errcode = 'P0002';
  end if;

  -- Un empleado dado de baja ya no abre nada; el dueno no se da de baja asi.
  select coalesce(jsonb_agg(jsonb_build_object(
           'hash', p.hash,
           'tabla', case when p.staff_id is not null then 'staff' else 'usuarios' end,
           'id', coalesce(p.staff_id, p.usuario_id),
           'tipo', p.tipo)), '[]'::jsonb)
    into v_pines
    from public.pines p
    left join public.staff s on s.id = p.staff_id
   where p.restaurante_id = v_rid
     and (p.staff_id is null or coalesce(s.activo, true));

  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values (v_dueno, 'PLANTILLA_PIN_A_LA_CAJA',
          format('La caja recibio la plantilla de PIN (%s PIN).', jsonb_array_length(v_pines)),
          'info', 'Seguridad', v_rid);

  return jsonb_build_object('llave', v_llave, 'pines', v_pines);
end;
$$;

revoke all on function public.plantilla_de_pines_para_caja() from public;
revoke all on function public.plantilla_de_pines_para_caja() from anon;
grant execute on function public.plantilla_de_pines_para_caja() to authenticated;
