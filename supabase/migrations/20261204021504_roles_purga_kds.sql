-- Quien PURGA rondas del KDS con su PIN (0.3.7).
--
-- Desde la 0.3.7 purgar el KDS saca de la cuenta lo que nunca se entrego, asi
-- que deja de ser un boton de cualquiera que este en la pantalla: pide el PIN
-- de alguien con `purga_kds`, un motivo, y se elige que rondas (Chris, 30-nov).
--
-- Misma trampa que con `abre_cajon` y `autoriza_arqueo`, y la misma solucion:
-- un flag nuevo en positivo llega como `undefined` a todo rol que ya tenga
-- fila en `roles_permisos` -`getCapacidades` reemplaza, no mezcla- y sin este
-- relleno nadie podria purgar. Ver src/lib/Permisos.js.
--
-- QUIEN LO RECIBE
--
-- Los encargados de area: el Chef y el Barista (Chris, 23-oct y 30-nov). No
-- el Gerente ni el Admin: es poco probable que se metan a cocinar. Va por el
-- NOMBRE del rol porque no hay otro dato que diga quien es encargado de area:
-- `gestion` separa al mando, no a la cocina, y "tiene la ruta kds" tambien lo
-- cumpliria un rol "Cocinero", que es justo el que no debe purgar. Los demas
-- roles reciben `false` explicito, para que el dato diga lo decidido.
--
-- Medido antes de aplicarla: solo AZUL tiene filas; Chef y Barista sin
-- `gestion`, Admin y Gerente con ella, nadie con la clave todavia.
--
-- No toca ninguna fila que ya tenga la clave: aguanta la segunda pasada.

update public.roles_permisos
   set capacidades = capacidades
       || jsonb_build_object('purga_kds', rol in ('Chef', 'Barista'))
 where capacidades is not null
   and not (capacidades ? 'purga_kds');
