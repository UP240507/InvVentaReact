/**
 * autorizar.js — la puerta por la que las pantallas piden que alguien con mando
 * autorice algo con su PIN.
 *
 * Asíncrona desde el 23-nov justo para este día: desde la 0.3.9 el PIN no se
 * compara en el aparato, se pregunta (`verificarPin`, a la caja o a la base) y
 * eso se espera. Las siete pantallas que la usan no cambiaron.
 *
 * Devuelve la ficha de quien autoriza, o `null` si nadie con esa capacidad
 * tiene ese PIN. No lanza por un PIN equivocado: es un caso normal. Tampoco
 * por el freno: lo avisa con un toast (cuántos segundos faltan) y devuelve
 * `null`, para que ninguna pantalla tenga que aprender a atraparlo.
 */
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../features/auth/useAuthStore';
import {
  buscarAutorizador,
  buscarAutorizadorDePurga,
} from '../lib/Autorizacion';
import { getCapacidades, tieneFlag } from '../lib/Permisos';
import { verificarPin, PinFrenado } from './verificarPin';

async function quienEs(pin) {
  const { roles_permisos } = useAppStore.getState();
  const rol = useAuthStore.getState().user?.rol || '';
  const elevado = tieneFlag(getCapacidades(rol, roles_permisos), 'elevado');
  try {
    return await verificarPin(pin, { elevado });
  } catch (e) {
    const showToast = useAppStore.getState().showToast;
    if (e instanceof PinFrenado) {
      showToast?.(e.message, 'error');
    } else {
      showToast?.(
        'No se pudo comprobar el PIN. Revisa la red o la caja.',
        'error',
      );
    }
    return null;
  }
}

export async function autorizar({ pin, flag }) {
  const persona = await quienEs(pin);
  const { staff, usuarios, roles_permisos } = useAppStore.getState();
  return buscarAutorizador({ staff, usuarios, roles_permisos, persona, flag });
}

/** Quién autoriza purgar estas rondas: ver `buscarAutorizadorDePurga`. */
export async function autorizarPurga({ pin, rondas }) {
  const persona = await quienEs(pin);
  const { staff, usuarios, roles_permisos } = useAppStore.getState();
  return buscarAutorizadorDePurga({
    staff,
    usuarios,
    roles_permisos,
    persona,
    rondas,
  });
}
