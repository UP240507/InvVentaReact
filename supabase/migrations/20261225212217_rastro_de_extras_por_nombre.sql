-- EL RASTRO DE LOS EXTRAS QUE SE QUITAN Y SE VUELVEN A PONER (H62, 25-dic)
--
-- `precios_con_candado` comparaba los extras por `id_opcion`. En Modificadores
-- no se puede editar una opcion: para cambiarle el precio se quita y se agrega
-- otra vez, y nace con id nuevo. El trigger la veia como opcion nueva y no
-- anotaba nada. Lo encontro la barrida de la 0.3.14: "Carga doble" cambio de
-- id y en Auditoria no quedo renglon.
--
-- Solo se rehace la funcion. El candado y los triggers no cambian. Aguanta una
-- segunda pasada: es un create or replace y un revoke.

create or replace function public.rastro_de_carta() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_quien text;
  v_accion text;
  v_detalles text;
  v_partes text[] := '{}';
  r record;
begin
  -- Al borrar un restaurante entero (la purga) sus recetas caen en cascada:
  -- ya no hay local al que anotarle nada, y el insert tumbaria el borrado.
  if not exists (select 1 from public.restaurantes x where x.id = old.restaurante_id) then
    return null;
  end if;

  if tg_table_name = 'recetas' then
    if tg_op = 'DELETE' then
      v_accion := 'RECETA_BORRADA';
      v_detalles := format('Se borró %s (%s).', old.nombre,
                           public.precio_en_texto(old.precio_venta));
    else
      if new.precio_venta is distinct from old.precio_venta then
        v_partes := v_partes || format('de %s a %s',
          public.precio_en_texto(old.precio_venta),
          public.precio_en_texto(new.precio_venta));
      end if;
      if new.precio_vespertino is distinct from old.precio_vespertino then
        v_partes := v_partes || format('en la tarde, de %s a %s',
          public.precio_en_texto(old.precio_vespertino),
          public.precio_en_texto(new.precio_vespertino));
      end if;
      if cardinality(v_partes) > 0 then
        v_accion := 'CAMBIO_PRECIO';
        v_detalles := format('%s: %s.', new.nombre, array_to_string(v_partes, '; '));
      end if;
      -- Archivar y cambiar el precio a la vez no pasa en la pantalla, pero si
      -- pasa, caben los dos en un renglon.
      if old.activo is distinct from false and new.activo is false then
        v_accion := coalesce(v_accion, 'RECETA_ARCHIVADA');
        v_detalles := concat_ws(' ', v_detalles,
                                format('Se archivó %s.', new.nombre));
      end if;
    end if;
  elsif tg_op = 'UPDATE' then
    -- Los extras viven dentro de `opciones`. Primero se comparan por su id. La
    -- pantalla no edita una opcion: se quita y se agrega otra vez, con id
    -- nuevo. Por eso las que se quedan sin pareja se buscan por nombre; si hay
    -- dos con el mismo nombre, se emparejan en el orden de la lista. Una de
    -- nombre nuevo, o una quitada, no es un cambio de precio. El texto que no
    -- sea numero se lee como cero: un dato raro no puede impedir guardar.
    for r in
      with crudas as (
        select 'antes' as lado, x.o, x.n
          from jsonb_array_elements(
                 case when jsonb_typeof(old.opciones) = 'array'
                      then old.opciones else '[]'::jsonb end) with ordinality x(o, n)
        union all
        select 'despues', x.o, x.n
          from jsonb_array_elements(
                 case when jsonb_typeof(new.opciones) = 'array'
                      then new.opciones else '[]'::jsonb end) with ordinality x(o, n)
      ), ops as (
        select lado, n, o->>'id_opcion' as id, btrim(o->>'nombre') as nombre,
               lower(btrim(o->>'nombre')) as clave,
               case when o->>'precio_extra' ~ '^-?[0-9]+(\.[0-9]+)?$'
                    then (o->>'precio_extra')::numeric else 0 end as precio
          from crudas
      ), sueltas as (
        select o.*, row_number() over (partition by o.lado, o.clave order by o.n) as turno
          from ops o
         where not exists (select 1 from ops p where p.lado <> o.lado and p.id = o.id)
      ), parejas as (
        select d.n, d.nombre, a.precio as antes, d.precio as despues
          from ops d join ops a on a.id = d.id
         where d.lado = 'despues' and a.lado = 'antes'
        union all
        select d.n, d.nombre, a.precio, d.precio
          from sueltas d join sueltas a on a.clave = d.clave and a.turno = d.turno
         where d.lado = 'despues' and a.lado = 'antes'
      )
      select nombre, antes, despues from parejas
       where antes is distinct from despues
       order by n
    loop
      v_partes := v_partes || format('%s de %s a %s', r.nombre,
        public.precio_en_texto(r.antes), public.precio_en_texto(r.despues));
    end loop;
    if cardinality(v_partes) > 0 then
      v_accion := 'CAMBIO_PRECIO';
      v_detalles := format('Extras de %s: %s.', new.nombre,
                           array_to_string(v_partes, '; '));
    end if;
  end if;

  if v_accion is null then
    return null;
  end if;

  select coalesce(
           (select u.nombre from public.usuarios u where u.auth_id = auth.uid() limit 1),
           (select s.nombre from public.staff s where s.auth_id = auth.uid() limit 1),
           'Base')
    into v_quien;

  insert into public.auditoria (usuario, accion, detalles, nivel, modulo, restaurante_id)
  values (v_quien, v_accion, v_detalles, 'warning', 'Recetas', old.restaurante_id);
  return null;
end;
$$;
revoke all on function public.rastro_de_carta() from public, anon, authenticated;
