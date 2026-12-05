-- Cada mesero, su area: la asignacion de zonas vive en el turno (0.3.8).
--
-- BORRADOR: ver pin_operativo.sql. Se aplica en AZUL con el si de Chris,
-- antes de compilar: la 0.3.8 escribe estas columnas al abrir la caja y al
-- reasignar, y sin ellas la subida del turno fallaria.
--
-- POR QUE EN EL TURNO (D6 y C, 03-dic; diseno 04-dic §5)
--
-- En AZUL las zonas rotan y la asignacion se rehace cada dia. En
-- Configuracion solo cabe una, y se perdia quien llevaba que zona cada dia.
-- `configuracion.asignaciones_zona` se queda como el valor de arranque de un
-- local nuevo; al abrir la caja se copia la del ultimo turno.
--
--   asignaciones_zona  {zona: id del mesero}; un mesero puede llevar varias.
--   zonas_prestadas    {zona: id de su dueno} mientras otro la cubre (el que
--                      se va a comer); con un toque se regresan.
--
-- Las dos son de la fila del turno, asi que heredan su RLS de tenant y sus
-- permisos: no hacen falta politicas nuevas.

alter table public.turnos add column if not exists asignaciones_zona jsonb;
alter table public.turnos add column if not exists zonas_prestadas jsonb;

-- LAS ENTRADAS DEL RELOJ, EN VIVO
--
-- Una zona cuyo mesero no tiene entrada abierta la toca cualquiera (D7): asi
-- nunca queda una mesa sin atender. Para saberlo, el telefono de cada mesero
-- necesita las entradas de los demas, y hasta hoy `asistencias` solo se leia
-- al iniciar sesion: el mesero que llego temprano veria para siempre «libre»
-- la zona del que llego despues. Se suma a la publicacion de realtime, como
-- `turnos` y `mesas`; los eventos pasan por la RLS de tenant de la tabla.
-- Comprobado antes de anadir, para aguantar la segunda pasada.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'asistencias')
  then
    alter publication supabase_realtime add table public.asistencias;
  end if;
end $$;
