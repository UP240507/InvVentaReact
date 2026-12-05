// La caja le pasa al hub la plantilla de PIN (0.3.9, decisiones S2 y S3).
//
// Sólo la caja de escritorio la baja: corre con la sesión del dueño, que puede
// leer `pines` y `pin_llaves` (sólo `gestion`). La RLS se los dejaría también
// al teléfono de un gerente; la app no se los pide: la regla es por aparato
// aquí y por capacidad en la base.
//
// Se manda completa cada vez (no por cambios sueltos): así una baja o un PIN
// quitado no se quedan vivos en el hub.
import { supabase } from './supabase';
import { cargarPinesEnHub, enTauri } from '../lib/Hub';
import { empleadoActivo } from '../lib/Autorizacion';

/** La carga para el hub, sin red de por medio: se prueba sola. */
export function armarCarga({ llave, pines = [], staff = [] }) {
  const activos = new Set(
    (staff || []).filter(empleadoActivo).map((s) => String(s.id)),
  );
  return {
    llave,
    pines: (pines || [])
      // Un empleado dado de baja ya no abre nada. El dueño (`usuarios`) no
      // se da de baja así.
      .filter((p) => p.usuario_id != null || activos.has(String(p.staff_id)))
      .map((p) => ({
        hash: p.hash,
        tabla: p.staff_id != null ? 'staff' : 'usuarios',
        id: Number(p.staff_id ?? p.usuario_id),
        tipo: p.tipo,
      })),
  };
}

export async function enviarPlantillaAlHub({ staff = [] } = {}) {
  if (!enTauri()) return { ok: false, error: 'sólo en la caja' };
  // Sin la plantilla de staff cargada, todos los empleados parecerían de
  // baja y el hub se quedaría vacío, pisando la copia buena que tenía.
  if (!(staff || []).length) return { ok: false, error: 'sin plantilla de staff' };
  const [llaves, pines] = await Promise.all([
    supabase.from('pin_llaves').select('llave').limit(1),
    supabase.from('pines').select('hash, staff_id, usuario_id, tipo'),
  ]);
  if (llaves.error || pines.error || !llaves.data?.[0]?.llave) {
    return { ok: false, error: 'no se pudo leer la plantilla de PIN' };
  }
  return cargarPinesEnHub(
    armarCarga({ llave: llaves.data[0].llave, pines: pines.data, staff }),
  );
}
