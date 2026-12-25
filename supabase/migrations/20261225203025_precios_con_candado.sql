-- Quien cambia recetas, precios y extras, y el rastro que deja (0.3.14, H56).
--
-- Decidido por Chris el 24-dic (DECISIONES_24-DIC_SUBIR_PRECIOS_EN_MASA.md,
-- D7 y D8; diseno del mismo dia, parte 1). La 0.3.9 puso capacidad a ocho
-- tablas y estas dos se quedaron con la politica de siempre: cualquier sesion
-- del local podia cambiar un precio o borrar una receta desde la consola del
-- telefono, aunque la pantalla estuviera cerrada.
--
--   1. Leer sigue abierto al local (el POS lo necesita). Escribir pide la ruta
--      de la pantalla que lo hace, como `configuracion` en la 0.3.9.
--   2. El rastro lo escribe la base y no la pantalla: asi queda venga de donde
--      venga el cambio.
--
-- Aguanta una segunda pasada: drop if exists + create, y create or replace.

-- ── 1 · Quien escribe ──────────────────────────────────────────────────────

drop policy if exists tenant_recetas on public.recetas;
drop policy if exists recetas_lee on public.recetas;
drop policy if exists recetas_escribe on public.recetas;
create policy recetas_lee on public.recetas for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id()));
create policy recetas_escribe on public.recetas for all to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.tiene_ruta('recetas')))
  with check (restaurante_id = (select public.get_restaurante_id())
              and (select public.tiene_ruta('recetas')));

drop policy if exists tenant_modificadores on public.modificadores;
drop policy if exists modificadores_lee on public.modificadores;
drop policy if exists modificadores_escribe on public.modificadores;
create policy modificadores_lee on public.modificadores for select to authenticated
  using (restaurante_id = (select public.get_restaurante_id()));
create policy modificadores_escribe on public.modificadores for all to authenticated
  using (restaurante_id = (select public.get_restaurante_id())
         and (select public.tiene_ruta('modificadores')))
  with check (restaurante_id = (select public.get_restaurante_id())
              and (select public.tiene_ruta('modificadores')));

-- ── 2 · El rastro ──────────────────────────────────────────────────────────

-- «$34», «$34.50» o «sin precio». Los precios de AZUL son pesos enteros y dos
-- ceros de mas en cada renglon solo estorban al leer.
create or replace function public.precio_en_texto(p numeric) returns text
language sql immutable set search_path = '' as $$
  select case
           when p is null then 'sin precio'
           when p = trunc(p) then '$' || trunc(p)::text
           else '$' || to_char(p, 'FM9999999990.00')
         end;
$$;
revoke all on function public.precio_en_texto(numeric) from public, anon, authenticated;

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
    -- Los extras viven dentro de `opciones`. Se comparan por su id; una opcion
    -- nueva o quitada no es un cambio de precio. El texto que no sea numero se
    -- lee como cero: un dato raro no puede impedir guardar el grupo.
    for r in
      select d.nombre, a.precio as antes, d.precio as despues
        from (select o->>'id_opcion' as id, o->>'nombre' as nombre,
                     case when o->>'precio_extra' ~ '^-?[0-9]+(\.[0-9]+)?$'
                          then (o->>'precio_extra')::numeric else 0 end as precio
                from jsonb_array_elements(
                  case when jsonb_typeof(new.opciones) = 'array'
                       then new.opciones else '[]'::jsonb end) o) d
        join (select o->>'id_opcion' as id,
                     case when o->>'precio_extra' ~ '^-?[0-9]+(\.[0-9]+)?$'
                          then (o->>'precio_extra')::numeric else 0 end as precio
                from jsonb_array_elements(
                  case when jsonb_typeof(old.opciones) = 'array'
                       then old.opciones else '[]'::jsonb end) o) a using (id)
       where a.precio is distinct from d.precio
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

drop trigger if exists rastro_de_carta on public.recetas;
create trigger rastro_de_carta after update or delete on public.recetas
  for each row execute function public.rastro_de_carta();

drop trigger if exists rastro_de_carta on public.modificadores;
create trigger rastro_de_carta after update on public.modificadores
  for each row execute function public.rastro_de_carta();
