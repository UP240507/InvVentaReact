// H52 (D3): el reloj de este aparato no coincide con el de la base.
//
// No bloquea nada (lo operativo, sin fricción): la app ya está usando la hora
// de la base. Sólo lo dice, para que alguien corrija la hora del teléfono, y
// el rastro ya quedó en Auditoría. Va encima de todo, en cualquier pantalla,
// porque lo ve el mesero en su teléfono y no sólo quien mira la barra del
// administrador.
import { Clock } from 'lucide-react';
import { useEstadoDelReloj } from '../hooks/useRelojDeLaBase';

export default function AvisoReloj() {
  const { relojDistinto } = useEstadoDelReloj();
  if (!relojDistinto) return null;
  return (
    <div
      role="status"
      className="fixed top-0 inset-x-0 z-[60] flex items-center justify-center gap-2 px-3 py-1 text-[11px] font-bold bg-adm-warn text-adm-bg"
    >
      <Clock className="w-3.5 h-3.5 shrink-0" />
      La hora de este teléfono no coincide; se usa la de la base.
    </div>
  );
}
