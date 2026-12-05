-- Seguridad de la 0.3.9: el PIN sale de los aparatos y la RLS pasa a ser por
-- rol (decisiones S1-S6 y diseno del 05-dic, migracion A).
--
-- BORRADOR: vive en supabase/borradores/ hasta aplicarse en AZUL con el si de
-- Chris; entonces pasa a migrations/ con el sello con que quedo aplicada.
--
-- QUE PASABA (medido el 05-dic en AZUL)
--
--   - Los PIN estaban en claro en staff.pin, staff.pin_acceso y los dos
--     pin_operativo, y todo aparato bajaba la plantilla entera con ellos.
--   - La contrasena de Auth de cada empleado operativo era `pin.<PIN>.<id>`:
--     con la llave publica se podia probar PIN directo contra Auth, sin pasar
--     por el limite de login-pin.
--   - La RLS de staff, roles_permisos, nominas, configuracion, restaurantes,
--     usuarios, ventas y auditoria era una sola politica ALL por local:
--     cualquier sesion del local leia y escribia todo.
--
-- QUE SE HACE
--
--   1. Capacidades de la sesion en SQL (tiene_capacidad, tiene_ruta), con el
--      mismo respaldo que `getCapacidades` en la app cuando el rol no tiene
--      fila (CAPACIDADES_BASE, copiado aqui; una prueba de Vitest ata las dos
--      copias).
--   2. pin_llaves (una llave HMAC por local) y pines (hash por persona y
--      tipo). El hash es HMAC-SHA256(llave, pin): el mismo PIN da el mismo
--      hash, asi que la unicidad por local (H27) sigue siendo un indice.
--      Nadie escribe pines directo: poner_pin y el puente de la transicion.
--   3. verificar_pin (para el aparato sin caja) con freno: 5 fallos seguidos
--      y la sesion espera 60 s, 30 s si su rol es `elevado` (Chris, 05-dic).
--      buscar_pin_servidor para login-pin.
--   4. La RLS por rol (diseno §5). ventas: un UPDATE solo puede cambiar
--      copias_impresas y reparto_id; lo demas se queda como estaba.
--      configuracion: jornada, recado, puntos y recompensas, solo admin_config.
--   5. Las cuentas de Auth de @staff.invventa.app pasan a una contrasena
--      aleatoria que no guarda nadie. login-pin entra por generateLink.
--
-- TRANSICION: hasta la migracion B, los PIN en claro siguen ahi para la
-- 0.3.8. Un disparador puente copia a `pines` lo que la 0.3.8 escriba, y
-- poner_pin vacia el PIN en claro de la persona que cambia.
--
-- ORDEN EN AZUL: esta migracion y, en el mismo momento, desplegar login-pin y
-- crear-empleado-auth (la contrasena vieja deja de servir).
--
-- Aguanta la segunda pasada: if not exists, or replace, drop ... if exists.

-- ── 1 · Capacidades de la sesion ───────────────────────────────────────────

create or replace function public.capacidades_base(p_rol text) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(b -> p_rol, b -> 'Mesero')
    from (select '{"Admin":{"rutas":["*"],"ruta_inicial":"/dashboard","elevado":true,"gestion":true,"autoriza_arqueo":true,"autoriza_descuentos":true,"abre_caja":true,"abre_cajon":true,"autoriza_salidas":true,"exento_jornada":true,"exento_turno":true,"admin_config":true,"es_sistema":true,"purga_kds":false,"cobra":true,"limita_a_su_zona":false,"asigna_zonas":true,"recibe_recados_escalados":true,"purga_estaciones":["Barra"],"checa":false},"Gerente":{"rutas":["dashboard","mesas","pos","kds","propinas","ingredientes","compras","recepcion","mermas","proveedores","gastos","empleados","asistencias","nominas","clientes","reportes","facturas","zonas-produccion","auditoria","configuracion","perfil","mi-plan"],"ruta_inicial":"/dashboard","elevado":true,"gestion":true,"autoriza_arqueo":true,"autoriza_descuentos":true,"abre_caja":true,"abre_cajon":true,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":true,"admin_config":false,"es_sistema":false,"purga_kds":false,"cobra":true,"limita_a_su_zona":false,"asigna_zonas":true,"recibe_recados_escalados":true,"purga_estaciones":["Barra"],"checa":true},"Cajero":{"rutas":["pos","mesas","propinas","facturas","reportes","perfil"],"ruta_inicial":"/mesas","elevado":false,"gestion":false,"autoriza_arqueo":false,"autoriza_descuentos":false,"abre_caja":true,"abre_cajon":true,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":false,"admin_config":false,"es_sistema":false,"purga_kds":false,"cobra":true,"limita_a_su_zona":false,"asigna_zonas":false,"recibe_recados_escalados":false,"purga_estaciones":[],"checa":true},"Mesero":{"rutas":["mesas","pos","perfil"],"ruta_inicial":"/mesas","elevado":false,"gestion":false,"autoriza_arqueo":false,"autoriza_descuentos":false,"abre_caja":false,"abre_cajon":false,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":false,"admin_config":false,"es_sistema":false,"purga_kds":false,"cobra":false,"limita_a_su_zona":true,"asigna_zonas":false,"recibe_recados_escalados":false,"purga_estaciones":[],"checa":true},"Chef":{"rutas":["kds","perfil"],"ruta_inicial":"/kds","elevado":false,"gestion":false,"autoriza_arqueo":false,"autoriza_descuentos":false,"abre_caja":false,"abre_cajon":false,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":false,"admin_config":false,"es_sistema":false,"purga_kds":true,"cobra":false,"limita_a_su_zona":false,"asigna_zonas":false,"recibe_recados_escalados":false,"purga_estaciones":["Cocina"],"checa":true},"Barista":{"rutas":["kds","perfil"],"ruta_inicial":"/kds","elevado":false,"gestion":false,"autoriza_arqueo":false,"autoriza_descuentos":false,"abre_caja":false,"abre_cajon":false,"autoriza_salidas":false,"exento_jornada":false,"exento_turno":false,"admin_config":false,"es_sistema":false,"purga_kds":true,"cobra":false,"limita_a_su_zona":false,"asigna_zonas":false,"recibe_recados_escalados":false,"purga_estaciones":["Barra"],"checa":true}}'::jsonb as b) t;
$$;

create or replace function public.capacidades_de_sesion() returns jsonb
language sql stable security definer set search_path = '' as $$
  with yo as (
    select restaurante_id, rol, true as activo, 1 as prio
      from public.usuarios where auth_id = auth.uid()
    union all
    select restaurante_id, rol, coalesce(activo, true), 2
      from public.staff where auth_id = auth.uid()
    order by prio
    limit 1
  )
  select case
           when yo.restaurante_id is null or not yo.activo then '{}'::jsonb
           else coalesce(
             (select rp.capacidades from public.roles_permisos rp
               where rp.restaurante_id = yo.restaurante_id and rp.rol = yo.rol
               limit 1),
             public.capacidades_base(yo.rol))
         end
    from yo;
$$;

create or replace function public.tiene_capacidad(p_flag text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((public.capacidades_de_sesion() -> p_flag) = 'true'::jsonb, false);
$$;

create or replace function public.tiene_ruta(p_ruta text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (public.capacidades_de_sesion() -> 'rutas') ? p_ruta
    or (public.capacidades_de_sesion() -> 'rutas') ? '*',
    false);
$$;

revoke all on function public.capacidades_base(text) from public, anon, authenticated;
revoke all on function public.capacidades_de_sesion() from public, anon;
revoke all on function public.tiene_capacidad(text) from public, anon;
revoke all on function public.tiene_ruta(text) from public, anon;
grant execute on function public.capacidades_de_sesion() to authenticated;
grant execute on function public.tiene_capacidad(text) to authenticated;
grant execute on function public.tiene_ruta(text) to authenticated;

-- ── 2 · Llaves y hashes ─────────────────────────────────────────────────────

create table if not exists public.pin_llaves (
  restaurante_id uuid primary key references public.restaurantes(id) on delete cascade,
  llave bytea not null default extensions.gen_random_bytes(32),
  created_at timestamptz not null default now()
);

create table if not exists public.pines (
  id bigint generated always as identity primary key,
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  staff_id bigint references public.staff(id) on delete cascade,
  usuario_id bigint references public.usuarios(id) on delete cascade,
  tipo text not null check (tipo in ('acceso', 'operativo')),
  hash text not null,
  updated_at timestamptz not null default now(),
  constraint pines_una_persona check (num_nonnulls(staff_id, usuario_id) = 1),
  -- Una cuenta de `usuarios` entra con contrasena: solo lleva PIN operativo.
  constraint pines_usuario_solo_operativo check (usuario_id is null or tipo = 'operativo')
);

-- H27: unico en el local, acceso y operativo juntos. Sustituye al indice
-- (restaurante_id, pin) y a `verificar_pin_operativo` cuando se quiten (B).
create unique index if not exists pines_hash_por_local on public.pines (restaurante_id, hash);
create unique index if not exists pines_staff_tipo on public.pines (staff_id, tipo) where staff_id is not null;
create unique index if not exists pines_usuario_tipo on public.pines (usuario_id, tipo) where usuario_id is not null;

create table if not exists public.pin_intentos (
  id bigint generated always as identity primary key,
  auth_id uuid not null,
  exito boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists pin_intentos_auth_fecha on public.pin_intentos (auth_id, created_at desc);

alter table public.pin_llaves enable row level security;
alter table public.pines enable row level security;
alter table public.pin_intentos enable row level security;

revoke all on public.pin_llaves from public, anon, authenticated;
revoke all on public.pines from public, anon, authenticated;
revoke all on public.pin_intentos from public, anon, authenticated;
-- Solo lectura, y solo `gestion` (S3). La app ademas solo los baja en la caja
-- de escritorio, que es la que se los pasa al hub.
grant select on public.pin_llaves to authenticated;
grant select on public.pines to authenticated;

drop policy if exists pin_llaves_lee_gestion on public.pin_llaves;
create policy pin_llaves_lee_gestion on public.pin_llaves for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.tiene_capacidad('gestion')));

drop policy if exists pines_lee_gestion on public.pines;
create policy pines_lee_gestion on public.pines for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.tiene_capacidad('gestion')));

create or replace function public.hash_pin(p_restaurante uuid, p_pin text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_llave bytea;
begin
  insert into public.pin_llaves (restaurante_id) values (p_restaurante)
    on conflict (restaurante_id) do nothing;
  select llave into v_llave from public.pin_llaves where restaurante_id = p_restaurante;
  return encode(extensions.hmac(convert_to(p_pin, 'UTF8'), v_llave, 'sha256'), 'hex');
end;
$$;

-- El nucleo: guarda (o quita, con PIN vacio) el hash de una persona. Sin
-- comprobar permisos: eso lo hace quien la llama.
create or replace function public.guardar_pin_interno(
  p_restaurante uuid, p_staff bigint, p_usuario bigint, p_tipo text, p_pin text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_pin text := nullif(btrim(coalesce(p_pin, '')), '');
begin
  if v_pin is null then
    delete from public.pines
     where tipo = p_tipo
       and ((p_staff is not null and staff_id = p_staff)
         or (p_usuario is not null and usuario_id = p_usuario));
    return;
  end if;
  if p_tipo = 'operativo' and v_pin !~ '^[0-9]{6}$' then
    raise exception 'El PIN operativo son 6 digitos.' using errcode = '22023';
  end if;
  -- Los de acceso viejos tienen de 4 a 6; las altas nuevas piden 6 en la app.
  if p_tipo = 'acceso' and v_pin !~ '^[0-9]{4,6}$' then
    raise exception 'El PIN son de 4 a 6 digitos.' using errcode = '22023';
  end if;
  begin
    if p_staff is not null then
      insert into public.pines (restaurante_id, staff_id, tipo, hash)
      values (p_restaurante, p_staff, p_tipo, public.hash_pin(p_restaurante, v_pin))
      on conflict (staff_id, tipo) where staff_id is not null
      do update set hash = excluded.hash, updated_at = now();
    else
      insert into public.pines (restaurante_id, usuario_id, tipo, hash)
      values (p_restaurante, p_usuario, p_tipo, public.hash_pin(p_restaurante, v_pin))
      on conflict (usuario_id, tipo) where usuario_id is not null
      do update set hash = excluded.hash, updated_at = now();
    end if;
  exception when unique_violation then
    raise exception 'Ese PIN ya lo usa alguien del local.' using errcode = '23505';
  end;
end;
$$;

revoke all on function public.hash_pin(uuid, text) from public, anon, authenticated;
revoke all on function public.guardar_pin_interno(uuid, bigint, bigint, text, text) from public, anon, authenticated;

-- ── 3 · Lo que llama la app y login-pin ────────────────────────────────────

-- Pone o quita un PIN. Con `gestion`, el de cualquiera del local; sin ella,
-- solo el operativo propio (el salvavidas, desde Mi perfil).
create or replace function public.poner_pin(p_tabla text, p_id bigint, p_tipo text, p_pin text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rid uuid := public.get_restaurante_id();
  v_su_rid uuid;
  v_auth uuid;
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

  -- Transicion: el PIN en claro de esa persona se vacia para que la 0.3.8 no
  -- siga autorizando con el viejo. La bandera evita que el puente lo lea.
  perform set_config('invventa.pin_por_funcion', '1', true);
  if p_tabla = 'staff' and p_tipo = 'acceso' then
    update public.staff set pin = null, pin_acceso = null where id = p_id;
  elsif p_tabla = 'staff' then
    update public.staff set pin_operativo = null where id = p_id;
  else
    update public.usuarios set pin_operativo = null where id = p_id;
  end if;
  perform set_config('invventa.pin_por_funcion', '', true);

  perform public.guardar_pin_interno(
    v_rid,
    case when p_tabla = 'staff' then p_id end,
    case when p_tabla = 'usuarios' then p_id end,
    p_tipo, p_pin);
end;
$$;

-- El camino del aparato sin caja: «de quien es este PIN». Devuelve la
-- persona solo si sigue de alta. No decide si puede autorizar: eso lo hace
-- la app con las capacidades.
-- Devuelve tambien el tipo: el reloj abre en modo operativo con el PIN
-- operativo, y las autorizaciones solo valen con el de acceso, como en 0.3.8.
drop function if exists public.verificar_pin(text);
create or replace function public.verificar_pin(p_pin text)
returns table (tabla text, id bigint, tipo text)
language plpgsql security definer set search_path = '' as $$
declare
  v_rid uuid := public.get_restaurante_id();
  v_espera integer;
  v_ultimos boolean[];
  v_ultimo timestamptz;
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

  v_hash := public.hash_pin(v_rid, btrim(coalesce(p_pin, '')));
  select case when p.staff_id is not null then 'staff' else 'usuarios' end,
         coalesce(p.staff_id, p.usuario_id), p.tipo
    into v_tabla, v_id, v_tipo
    from public.pines p
    left join public.staff s on s.id = p.staff_id
   where p.restaurante_id = v_rid and p.hash = v_hash
     and (p.staff_id is null or coalesce(s.activo, true))
   limit 1;

  delete from public.pin_intentos where created_at < now() - interval '1 day';
  insert into public.pin_intentos (auth_id, exito) values (auth.uid(), v_id is not null);

  if v_id is not null then
    return query select v_tabla, v_id, v_tipo;
  end if;
end;
$$;

-- Para login-pin (service_role): quien es el PIN en ese local y de que tipo.
create or replace function public.buscar_pin_servidor(p_restaurante uuid, p_pin text)
returns table (tabla text, id bigint, tipo text)
language sql security definer set search_path = '' as $$
  select case when p.staff_id is not null then 'staff' else 'usuarios' end,
         coalesce(p.staff_id, p.usuario_id), p.tipo
    from public.pines p
   where p.restaurante_id = p_restaurante
     and p.hash = public.hash_pin(p_restaurante, btrim(coalesce(p_pin, '')))
   limit 1;
$$;

-- Mi perfil: que PIN tiene puestos quien llama (para decir «PIN operativo
-- puesto» sin leer `pines`, que sin `gestion` no se ve).
create or replace function public.mis_pines() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.tipo order by p.tipo), '{}')
    from public.pines p
   where p.staff_id in (select s.id from public.staff s where s.auth_id = auth.uid())
      or p.usuario_id in (select u.id from public.usuarios u where u.auth_id = auth.uid());
$$;

-- Mi perfil: cada quien cambia su telefono. Antes subia la fila entera de
-- staff, y con la RLS por rol solo `gestion` escribe staff.
create or replace function public.mi_telefono(p_telefono text) returns void
language sql security definer set search_path = '' as $$
  update public.staff set telefono = nullif(btrim(coalesce(p_telefono, '')), '')
   where auth_id = auth.uid();
$$;

revoke all on function public.poner_pin(text, bigint, text, text) from public, anon;
revoke all on function public.verificar_pin(text) from public, anon;
revoke all on function public.buscar_pin_servidor(uuid, text) from public, anon, authenticated;
revoke all on function public.mi_telefono(text) from public, anon;
revoke all on function public.mis_pines() from public, anon;
grant execute on function public.mis_pines() to authenticated;
grant execute on function public.poner_pin(text, bigint, text, text) to authenticated;
grant execute on function public.verificar_pin(text) to authenticated;
grant execute on function public.buscar_pin_servidor(uuid, text) to service_role;
-- crear-empleado-auth guarda el PIN del alta con el nucleo (corre como service_role).
grant execute on function public.guardar_pin_interno(uuid, bigint, bigint, text, text) to service_role;
grant execute on function public.mi_telefono(text) to authenticated;

-- ── 4 · El puente de la transicion y el llenado ───────────────────────────

create or replace function public.puente_pin_en_claro() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('invventa.pin_por_funcion', true), '') = '1'
     or new.restaurante_id is null then
    return new;
  end if;
  if tg_table_name = 'staff' then
    if tg_op = 'INSERT' or new.pin is distinct from old.pin
       or new.pin_acceso is distinct from old.pin_acceso then
      perform public.guardar_pin_interno(new.restaurante_id, new.id, null, 'acceso',
                                         coalesce(new.pin, new.pin_acceso));
    end if;
    if tg_op = 'INSERT' or new.pin_operativo is distinct from old.pin_operativo then
      perform public.guardar_pin_interno(new.restaurante_id, new.id, null, 'operativo',
                                         new.pin_operativo);
    end if;
  elsif tg_op = 'INSERT' or new.pin_operativo is distinct from old.pin_operativo then
    perform public.guardar_pin_interno(new.restaurante_id, null, new.id, 'operativo',
                                       new.pin_operativo);
  end if;
  return new;
end;
$$;
revoke all on function public.puente_pin_en_claro() from public, anon, authenticated;

drop trigger if exists staff_puente_pin on public.staff;
create trigger staff_puente_pin
  after insert or update of pin, pin_acceso, pin_operativo on public.staff
  for each row execute function public.puente_pin_en_claro();

drop trigger if exists usuarios_puente_pin on public.usuarios;
create trigger usuarios_puente_pin
  after insert or update of pin_operativo on public.usuarios
  for each row execute function public.puente_pin_en_claro();

insert into public.pin_llaves (restaurante_id)
  select id from public.restaurantes
  on conflict (restaurante_id) do nothing;

do $$
declare
  r record;
begin
  for r in select id, restaurante_id, coalesce(pin, pin_acceso) as acceso, pin_operativo
             from public.staff where restaurante_id is not null loop
    if r.acceso is not null then
      perform public.guardar_pin_interno(r.restaurante_id, r.id, null, 'acceso', r.acceso);
    end if;
    if r.pin_operativo is not null then
      perform public.guardar_pin_interno(r.restaurante_id, r.id, null, 'operativo', r.pin_operativo);
    end if;
  end loop;
  for r in select id, restaurante_id, pin_operativo from public.usuarios
            where restaurante_id is not null and pin_operativo is not null loop
    perform public.guardar_pin_interno(r.restaurante_id, null, r.id, 'operativo', r.pin_operativo);
  end loop;
end $$;

-- ── 5 · La RLS por rol ──────────────────────────────────────────────────────
--
-- Cada `tenant_*` de estas tablas era ALL y para `public` (anon incluido).
-- Ahora una por comando, para `authenticated`, y todas conservan el local.

drop policy if exists tenant_roles_permisos on public.roles_permisos;
drop policy if exists roles_permisos_lee on public.roles_permisos;
drop policy if exists roles_permisos_escribe on public.roles_permisos;
create policy roles_permisos_lee on public.roles_permisos for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id()));
create policy roles_permisos_escribe on public.roles_permisos for all to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.tiene_capacidad('admin_config')))
  with check (restaurante_id = (select public.get_restaurante_id())
              and (select public.tiene_capacidad('admin_config')));

drop policy if exists tenant_staff on public.staff;
drop policy if exists staff_lee on public.staff;
drop policy if exists staff_escribe on public.staff;
create policy staff_lee on public.staff for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id()));
create policy staff_escribe on public.staff for all to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.tiene_capacidad('gestion')))
  with check (restaurante_id = (select public.get_restaurante_id())
              and (select public.tiene_capacidad('gestion')));

drop policy if exists tenant_nominas on public.nominas;
drop policy if exists nominas_gestion on public.nominas;
create policy nominas_gestion on public.nominas for all to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.tiene_capacidad('gestion')))
  with check (restaurante_id = (select public.get_restaurante_id())
              and (select public.tiene_capacidad('gestion')));

drop policy if exists tenant_configuracion on public.configuracion;
drop policy if exists configuracion_lee on public.configuracion;
drop policy if exists configuracion_inserta on public.configuracion;
drop policy if exists configuracion_actualiza on public.configuracion;
create policy configuracion_lee on public.configuracion for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id()));
create policy configuracion_inserta on public.configuracion for insert to authenticated
  with check (restaurante_id = (select public.get_restaurante_id())
              and (select public.tiene_ruta('configuracion')));
create policy configuracion_actualiza on public.configuracion for update to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.tiene_ruta('configuracion')))
  with check (restaurante_id = (select public.get_restaurante_id())
              and (select public.tiene_ruta('configuracion')));

drop policy if exists tenant_restaurantes on public.restaurantes;
drop policy if exists restaurantes_lee on public.restaurantes;
drop policy if exists restaurantes_actualiza on public.restaurantes;
create policy restaurantes_lee on public.restaurantes for select to authenticated
  using (id = (select public.get_restaurante_id()));
create policy restaurantes_actualiza on public.restaurantes for update to authenticated
  using (id = (select public.get_restaurante_id())
         and (select public.tiene_capacidad('admin_config')))
  with check (id = (select public.get_restaurante_id())
              and (select public.tiene_capacidad('admin_config')));

drop policy if exists tenant_usuarios on public.usuarios;
drop policy if exists usuarios_lee on public.usuarios;
drop policy if exists usuarios_escribe on public.usuarios;
create policy usuarios_lee on public.usuarios for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (auth_id = (select auth.uid()) or (select public.tiene_capacidad('gestion'))));
create policy usuarios_escribe on public.usuarios for all to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.tiene_capacidad('gestion')))
  with check (restaurante_id = (select public.get_restaurante_id())
              and (select public.tiene_capacidad('gestion')));

drop policy if exists tenant_ventas on public.ventas;
drop policy if exists ventas_lee on public.ventas;
drop policy if exists ventas_inserta on public.ventas;
drop policy if exists ventas_actualiza on public.ventas;
create policy ventas_lee on public.ventas for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id()));
create policy ventas_inserta on public.ventas for insert to authenticated
  with check (restaurante_id = (select public.get_restaurante_id()));
create policy ventas_actualiza on public.ventas for update to authenticated
  using (restaurante_id = (select public.get_restaurante_id()))
  with check (restaurante_id = (select public.get_restaurante_id()));

drop policy if exists tenant_auditoria on public.auditoria;
drop policy if exists auditoria_lee on public.auditoria;
drop policy if exists auditoria_inserta on public.auditoria;
create policy auditoria_lee on public.auditoria for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.tiene_capacidad('gestion')));
create policy auditoria_inserta on public.auditoria for insert to authenticated
  with check (restaurante_id = (select public.get_restaurante_id()));

-- ventas: la reimpresion y el Propinero suben la fila entera con `upsert`.
-- En vez de rechazarla (y dejar el cambio muerto en la cola por una columna
-- que el servidor calculo distinto, como `divergencia`), lo que no sean esas
-- dos columnas se queda como estaba. Sin sesion (servidor, migraciones) pasa.
create or replace function public.ventas_solo_cambia_lo_permitido() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  new := jsonb_populate_record(old, jsonb_build_object(
    'copias_impresas', new.copias_impresas,
    'reparto_id', new.reparto_id));
  return new;
end;
$$;
drop trigger if exists ventas_solo_cambia_lo_permitido on public.ventas;
create trigger ventas_solo_cambia_lo_permitido
  before update on public.ventas
  for each row execute function public.ventas_solo_cambia_lo_permitido();

-- configuracion: la pantalla ya deja estos campos solo al Admin; la base lo
-- sostiene. Mismo criterio que ventas: se conserva el valor, no se rechaza
-- el guardado entero.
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
  return new;
end;
$$;
revoke all on function public.ventas_solo_cambia_lo_permitido() from public, anon, authenticated;
revoke all on function public.configuracion_campos_del_admin() from public, anon, authenticated;
drop trigger if exists configuracion_campos_del_admin on public.configuracion;
create trigger configuracion_campos_del_admin
  before update on public.configuracion
  for each row execute function public.configuracion_campos_del_admin();

-- ── 6 · La caja se entera cuando cambia un PIN ─────────────────────────────

do $$
begin
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public'
                    and tablename = 'pines') then
    alter publication supabase_realtime add table public.pines;
  end if;
end $$;

-- ── 7 · Contrasenas aleatorias (S1) ────────────────────────────────────────
--
-- Solo las cuentas sinteticas de los operativos. Nadie guarda la nueva:
-- login-pin entra por generateLink. En una segunda pasada se vuelve a
-- sortear, que da lo mismo.
update auth.users
   set encrypted_password = extensions.crypt(
         encode(extensions.gen_random_bytes(32), 'hex'), extensions.gen_salt('bf'))
 where email like 'emp.%@staff.invventa.app';
