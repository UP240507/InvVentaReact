-- Las capacidades nuevas de la 0.3.8 (diseno 04-dic, §2).
--
-- BORRADOR: se aplica en AZUL justo antes de compilar la 0.3.8 (Chris,
-- 04-dic), y entonces pasa a migrations/ con su sello. Ver pin_operativo.sql.
--
-- La 0.3.8 pregunta por seis cosas que hoy ningun rol dice:
--
--   cobra                     ve y usa «Cobrar», en mesa y en Mostrador (H35).
--                             Admin, Gerente, Cajero y Capitan (D4, y B del
--                             03-dic: el Capitan cobra).
--   limita_a_su_zona          solo comanda las mesas de sus zonas. Mesero.
--   asigna_zonas              reasigna zonas durante el turno. Admin, Gerente.
--   recibe_recados_escalados  le llega el recado que nadie atendio. Admin,
--                             Gerente. Flags propios y no `gestion`, para
--                             poder darselos a un Capitan sin darle la
--                             administracion (Chris, 04-dic).
--   purga_estaciones          en que estaciones purga su PIN. Chef: Cocina.
--                             Barista, Gerente y Admin: Barra. En la cocina
--                             solo el Chef (D13 y A, 03-dic).
--   checa                     marca en el reloj. Todos salvo el Admin; el
--                             Gerente si checa (D12).
--
-- POR QUE `purga_estaciones` Y NO CAMBIAR `purga_kds`
--
-- El diseno decia que `purga_kds` pasaba de si/no a lista. Pero la 0.3.7 que
-- esta en el piso lee `purga_kds === true`: con ['Cocina'] el Chef dejaria de
-- poder purgar desde el momento de aplicar esto hasta instalar la 0.3.8, el
-- mismo hueco que hubo del 02 al 03-dic. Con una clave nueva, `purga_kds`
-- sigue igual, la 0.3.7 no ve nada distinto, y esta migracion se puede
-- aplicar cuando sea.
--
-- POR QUE RELLENO
--
-- `getCapacidades` reemplaza, no mezcla: una clave en positivo que falta llega
-- como `undefined` y se lee como no. Sin esto, con la 0.3.8 nadie cobraria ni
-- checaria. Por eso se aplica antes de compilar.
--
-- Va por el NOMBRE del rol, como `roles_purga_kds`: no hay otro dato que diga
-- quien es encargado de cada cosa. `checa` va por `es_sistema` (el Admin), para
-- que un rol inventado por el local cheque, como checa hoy todo el que no es
-- Admin. Los demas roles inventados reciben el no explicito: el dato dice lo
-- decidido y el local lo cambia en Roles y Permisos.
--
-- Cada clave se pone solo donde falta: aguanta la segunda pasada y no pisa lo
-- que un local ya haya cambiado a mano.

update public.roles_permisos
   set capacidades = capacidades || jsonb_build_object(
         'cobra', rol in ('Admin', 'Gerente', 'Cajero', 'Capitán de Meseros'))
 where capacidades is not null
   and not (capacidades ? 'cobra');

update public.roles_permisos
   set capacidades = capacidades || jsonb_build_object(
         'limita_a_su_zona', rol = 'Mesero')
 where capacidades is not null
   and not (capacidades ? 'limita_a_su_zona');

update public.roles_permisos
   set capacidades = capacidades || jsonb_build_object(
         'asigna_zonas', rol in ('Admin', 'Gerente'))
 where capacidades is not null
   and not (capacidades ? 'asigna_zonas');

update public.roles_permisos
   set capacidades = capacidades || jsonb_build_object(
         'recibe_recados_escalados', rol in ('Admin', 'Gerente'))
 where capacidades is not null
   and not (capacidades ? 'recibe_recados_escalados');

update public.roles_permisos
   set capacidades = capacidades || jsonb_build_object(
         'purga_estaciones',
         case
           when rol = 'Chef' then '["Cocina"]'::jsonb
           when rol in ('Barista', 'Gerente', 'Admin') then '["Barra"]'::jsonb
           else '[]'::jsonb
         end)
 where capacidades is not null
   and not (capacidades ? 'purga_estaciones');

update public.roles_permisos
   set capacidades = capacidades || jsonb_build_object(
         'checa', not coalesce((capacidades ->> 'es_sistema')::boolean, false))
 where capacidades is not null
   and not (capacidades ? 'checa');
