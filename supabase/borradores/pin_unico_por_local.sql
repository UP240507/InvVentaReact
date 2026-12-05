-- El PIN de empleado es unico por local, no entre todos los locales (H27,
-- 0.3.8).
--
-- BORRADOR: ver pin_operativo.sql. Se aplica en AZUL con el si de Chris,
-- antes de compilar, y antes de desplegar crear-empleado-auth.
--
-- QUE PASABA (medido en AZUL el 23-nov y otra vez el 05-dic)
--
-- `staff` tiene dos restricciones sobre el PIN:
--   - `uq_staff_restaurante_pin` (restaurante_id, pin) where pin is not null:
--     la que quiso el diseno; con ella login-pin busca por (local, PIN).
--   - `staff_pin_unique` (pin): global. Un local no podia darle a su empleado
--     un PIN que ya usara otro local, la alta contestaba «ya esta en uso por
--     otro empleado», y eso le decia a cualquier dueno que PIN existen en
--     otros restaurantes. Con cuatro digitos hay 10,000 para todos juntos.
--
-- QUE SE HACE (diseno 04-dic §8)
--
-- Se quita `staff_pin_unique` y se queda `uq_staff_restaurante_pin`. Nadie
-- busca un empleado solo por PIN: login-pin filtra por `restaurante_id` en
-- los dos caminos (PIN normal y PIN operativo), y el autorizador del POS
-- busca en el staff del propio local.
--
-- ORDEN: primero esta migracion, luego desplegar crear-empleado-auth. La
-- funcion nueva solo reconoce como «PIN repetido» el indice del local; si
-- se despliega antes, un choque con otro local sale como error en crudo.
--
-- Aguanta la segunda pasada: `if exists` / `if not exists`.

alter table public.staff drop constraint if exists staff_pin_unique;

-- La del local ya existe en AZUL. Se repite por si una base nace sin ella:
-- sin ninguna de las dos, dos empleados del mismo local podrian compartir
-- PIN y login-pin no sabria a quien dejar entrar.
create unique index if not exists uq_staff_restaurante_pin
  on public.staff (restaurante_id, pin)
  where pin is not null;
