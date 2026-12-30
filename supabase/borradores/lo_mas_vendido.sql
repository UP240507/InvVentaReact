-- LO MAS VENDIDO (0.3.21; diseno 28-dic, secciones 9 y 10)
--
-- El POS abre en lo que mas se vende. El orden se calcula aqui, una vez por
-- turno, y los aparatos solo lo leen: si cada uno lo calculara, dos meseros
-- verian la carta en distinto orden, y se moveria con cada venta.
--
-- Aguanta una segunda pasada. Se aplica ANTES de instalar la 0.3.21.

-- 1. Donde se guarda ---------------------------------------------------------

create table if not exists public.pos_orden (
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  carta text not null check (carta in ('todo', 'matutino', 'vespertino')),
  productos jsonb not null default '[]'::jsonb,
  categorias jsonb not null default '[]'::jsonb,
  arranco boolean not null default false,
  calculado_en timestamptz not null default now(),
  primary key (restaurante_id, carta)
);
comment on table public.pos_orden is
  'El orden de La Caja por carta. Lo escribe solo la base, al abrir turno.';
comment on column public.pos_orden.productos is
  'Ids de receta en su lugar: los 10 mas vendidos, del 11 al 30, y el resto.';
comment on column public.pos_orden.arranco is
  'Ya hubo 7 dias con ventas y 100 unidades. No se vuelve a apagar.';

alter table public.pos_orden enable row level security;
revoke all on public.pos_orden from public, anon, authenticated;
grant select on public.pos_orden to authenticated;
grant all on public.pos_orden to service_role;
drop policy if exists pos_orden_lee on public.pos_orden;
create policy pos_orden_lee on public.pos_orden for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id()));

alter table public.configuracion add column if not exists pos_categoria_inicial text;
comment on column public.configuracion.pos_categoria_inicial is
  'En que categoria abre La Caja mientras no arranca "Lo mas vendido". Vacia: la primera.';

-- 2. Moverse lo menos posible ------------------------------------------------
--
-- Dentro de un bloque, quien sigue conserva su lugar y quien entra toma el
-- hueco del que salio. Un producto cambia de lugar solo si cambia de bloque.
-- `p_bloques`: tamanos; el ultimo se repite hasta acabar.

create or replace function public.acomodar_por_bloques(
  p_antes text[], p_ranking text[], p_bloques int[]
) returns text[]
language plpgsql immutable set search_path = '' as $$
declare
  v_res text[] := '{}';
  v_total int := coalesce(array_length(p_ranking, 1), 0);
  v_desde int := 1;
  v_hasta int;
  v_n int := 1;
  v_bloque text[];
  v_lugares text[];
  v_id text;
  v_pos int;
begin
  while v_desde <= v_total loop
    v_hasta := least(v_total, v_desde - 1
      + p_bloques[least(v_n, array_length(p_bloques, 1))]);
    v_bloque := p_ranking[v_desde:v_hasta];
    v_lugares := array_fill(null::text, array[v_hasta - v_desde + 1]);
    foreach v_id in array v_bloque loop
      v_pos := array_position(p_antes, v_id);
      if v_pos between v_desde and v_hasta then
        v_lugares[v_pos - v_desde + 1] := v_id;
      end if;
    end loop;
    foreach v_id in array v_bloque loop
      if array_position(v_lugares, v_id) is null then
        v_lugares[array_position(v_lugares, null)] := v_id;
      end if;
    end loop;
    v_res := v_res || v_lugares;
    v_desde := v_hasta + 1;
    v_n := v_n + 1;
  end loop;
  return v_res;
end;
$$;
revoke all on function public.acomodar_por_bloques(text[], text[], int[]) from public, anon, authenticated;

-- 3. El calculo --------------------------------------------------------------
--
-- Unidades de 30 dias, cortesias incluidas, sin los cobros repetidos anulados.
-- Por receta y no por nombre. El id de la linea trae detras la nota, la cuenta
-- parcial o la ronda atrasada (`::`, `#`, `@`): se corta ahi.

create or replace function public.calcular_pos_orden(
  p_restaurante_id uuid, p_ahora timestamptz default now()
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_carta text;
  v_franjas boolean;
  v_antes public.pos_orden;
  v_productos text[];
  v_categorias text[];
  v_dias int;
  v_unidades numeric;
  v_zona text;
begin
  select coalesce(c.franjas_activas, false), coalesce(nullif(c.zona_horaria, ''), 'America/Mexico_City')
    into v_franjas, v_zona
    from public.configuracion c where c.restaurante_id = p_restaurante_id limit 1;

  foreach v_carta in array
    case when v_franjas then array['todo', 'matutino', 'vespertino'] else array['todo'] end
  loop
    v_antes := null;
    select * into v_antes from public.pos_orden o
     where o.restaurante_id = p_restaurante_id and o.carta = v_carta;

    with lineas as (
      select regexp_replace(coalesce(nullif(i ->> 'receta_id', ''), i ->> 'id', ''),
                            '(::|#|@).*$', '') as receta,
             case when jsonb_typeof(i -> 'cantidad') = 'number'
                  then (i ->> 'cantidad')::numeric else 0 end as n,
             (v.fecha at time zone v_zona)::date as dia
        from public.ventas v
        cross join lateral jsonb_array_elements(
          case when jsonb_typeof(v.items) = 'array' then v.items else '[]'::jsonb end) i
       where v.restaurante_id = p_restaurante_id
         and v.fecha > p_ahora - interval '30 days' and v.fecha <= p_ahora
         and v.repetida_estado is distinct from 'anulada'
         and (v_carta = 'todo' or v.franja = v_carta)),
    vendido as (
      select r.id::text as id, coalesce(nullif(r.categoria, ''), 'Sin Categoría') as categoria,
             sum(l.n) as n
        from lineas l
        join public.recetas r on r.id::text = l.receta
         and r.restaurante_id = p_restaurante_id
         and r.activo is not false
         and (v_carta = 'todo' or r.franja_carta is null or r.franja_carta = v_carta)
       where l.n > 0
       group by r.id, r.categoria)
    -- En un empate se queda quien ya estaba.
    select (select array_agg(p.id order by p.n desc,
                    array_position(array(select jsonb_array_elements_text(v_antes.productos)), p.id) nulls last, p.id)
              from vendido p),
           (select array_agg(c.categoria order by c.n desc,
                    array_position(array(select jsonb_array_elements_text(v_antes.categorias)), c.categoria) nulls last, c.categoria)
              from (select categoria, sum(n) as n from vendido group by 1) c),
           (select count(distinct dia) from lineas where n > 0),
           (select coalesce(sum(n), 0) from lineas)
      into v_productos, v_categorias, v_dias, v_unidades;

    -- Un mes cerrado no borra el orden que ya se conocia.
    continue when v_productos is null;

    insert into public.pos_orden as o
      (restaurante_id, carta, productos, categorias, arranco, calculado_en)
    values (p_restaurante_id, v_carta,
      to_jsonb(public.acomodar_por_bloques(
        array(select jsonb_array_elements_text(v_antes.productos)), v_productos, array[10, 20])),
      to_jsonb(public.acomodar_por_bloques(
        array(select jsonb_array_elements_text(v_antes.categorias)), v_categorias, array[4])),
      v_dias >= 7 and v_unidades >= 100, p_ahora)
    on conflict (restaurante_id, carta) do update
      set productos = excluded.productos, categorias = excluded.categorias,
          arranco = o.arranco or excluded.arranco, calculado_en = excluded.calculado_en;
  end loop;
end;
$$;
revoke all on function public.calcular_pos_orden(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.calcular_pos_orden(uuid, timestamptz) to service_role;

-- 4. Al abrir turno ----------------------------------------------------------
--
-- Solo al nacer: reabrir uno no mueve la carta. Si la apertura subio tarde (la
-- caja abrio sin internet) tampoco: ya hay gente tocando la pantalla. Nada de
-- aqui puede impedir que un turno abra.

create or replace function public.ordenar_pos_al_abrir() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.restaurante_id is null or new.estado is distinct from 'abierto'
     or now() - new.fecha_apertura > interval '10 minutes' then
    return new;
  end if;
  begin
    perform public.calcular_pos_orden(new.restaurante_id, now());
  exception when others then
    raise warning 'ordenar_pos_al_abrir: %', sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function public.ordenar_pos_al_abrir() from public, anon, authenticated;

drop trigger if exists ordenar_pos_al_abrir on public.turnos;
create trigger ordenar_pos_al_abrir after insert on public.turnos
  for each row execute function public.ordenar_pos_al_abrir();

-- El primer orden, para no esperar a la siguiente apertura.
do $$
declare r record;
begin
  for r in select id from public.restaurantes loop
    perform public.calcular_pos_orden(r.id);
  end loop;
end $$;
