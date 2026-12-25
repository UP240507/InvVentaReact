-- C1 (revisión de seguridad 17-dic-2026): una sesión abierta con PIN operativo
-- recibe las capacidades de Mesero, no las del rol de la cuenta (dueño/Admin).
create table if not exists public.sesiones_operativas (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  creada_en timestamptz not null default now()
);
alter table public.sesiones_operativas enable row level security;
revoke all on public.sesiones_operativas from anon, authenticated;

CREATE OR REPLACE FUNCTION public.capacidades_de_sesion()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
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
           when yo.restaurante_id is null or not yo.activo
                or not public.sesion_viva() then '{}'::jsonb
           -- Sesión de PIN operativo: pantallas de mesero, permisos de Mesero.
           when exists (select 1 from public.sesiones_operativas so
                         where so.session_id = public.sesion_actual()) then
             coalesce(
               (select rp.capacidades from public.roles_permisos rp
                 where rp.restaurante_id = yo.restaurante_id and rp.rol = 'Mesero'
                 limit 1),
               public.capacidades_base('Mesero'))
           else coalesce(
             (select rp.capacidades from public.roles_permisos rp
               where rp.restaurante_id = yo.restaurante_id and rp.rol = yo.rol
               limit 1),
             public.capacidades_base(yo.rol))
         end
    from yo;
$function$;