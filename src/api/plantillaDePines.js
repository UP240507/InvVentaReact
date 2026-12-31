// La caja le pasa al hub la plantilla de PIN (0.3.9, decisiones S2 y S3).
//
// Sólo la caja de escritorio la baja, con la sesión del dueño. Desde el 24-dic
// (H58) la regla también está en la base: `plantilla_de_pines_para_caja`
// contesta sólo a la cuenta del dueño en una sesión registrada como caja.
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

/**
 * La respuesta de `plantilla_de_pines_para_caja` en la forma de `armarCarga`.
 * La base ya deja fuera a los dados de baja; `armarCarga` lo vuelve a mirar
 * con la plantilla de staff del aparato, por si la baja llegó aquí antes.
 */
export function cargaDeLaBase(respuesta, staff = []) {
  const pines = (respuesta?.pines || []).map((p) => ({
    hash: p.hash,
    staff_id: p.tabla === 'staff' ? p.id : null,
    usuario_id: p.tabla === 'usuarios' ? p.id : null,
    tipo: p.tipo,
  }));
  return armarCarga({ llave: respuesta?.llave, pines, staff });
}

/**
 * @param {Array}   opciones.staff
 * @param {boolean} opciones.staffCargado  la base ya contestó quién trabaja
 *   aquí. Un local que empieza no tiene empleados, y el dueño solo también
 *   tiene que poder firmar sin internet (H93).
 */
export async function enviarPlantillaAlHub({
  staff = [],
  staffCargado = false,
} = {}) {
  if (!enTauri()) return { ok: false, error: 'sólo en la caja' };
  // Sin la plantilla de staff cargada, todos los empleados parecerían de
  // baja y el hub se quedaría vacío, pisando la copia buena que tenía.
  if (!(staff || []).length && !staffCargado)
    return { ok: false, error: 'sin plantilla de staff' };
  // Desde C2 (17-dic) nadie lee `pines.hash` ni `pin_llaves`: la plantilla la
  // da una función que sólo contesta a la caja registrada del dueño (H58).
  const { data, error } = await supabase.rpc('plantilla_de_pines_para_caja');
  if (error || !data?.llave) {
    return {
      ok: false,
      error: 'no se pudo leer la plantilla de PIN',
      codigo: error?.code,
    };
  }
  return cargarPinesEnHub(cargaDeLaBase(data, staff));
}
