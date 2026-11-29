// src/lib/Avisos.js
// ─────────────────────────────────────────────────────────────────────────────
// LA PILA DE AVISOS (0.3.5, H30, decidido con Chris el 28-nov)
//
// Hasta la 0.3.4 la app guardaba UN solo aviso y le ponía un reloj de 3.5 s
// que lo borraba. Eran dos fallos en dos líneas: el aviso nuevo reemplazaba al
// anterior, y el reloj del viejo borraba al nuevo antes de tiempo (uno a los
// 0 s y otro a los 3 s: el segundo se iba a los 3.5 s). Por eso el de «cambio
// sincronizado», que salía tras cada acción, se comía a todos los demás.
//
// Aquí está la regla, sin pantalla ni almacén:
//
//  - **Hasta 3 a la vista.** Si llega un cuarto, sale el más viejo.
//  - **Cada uno con su tiempo**, según lo que dice: una confirmación se lee de
//    un vistazo; una advertencia pide pensar; un error se queda hasta que
//    alguien lo toque, porque es el aviso que tiene que creerse cuando sí
//    importa y no puede irse solo mientras el cajero mira a otro lado.
//  - **Sin duplicados:** el mismo aviso mientras se ve (un doble toque) no se
//    repite; se le reinicia el tiempo.
//  - **Las confirmaciones se pueden apagar por aparato**, las advertencias y
//    los errores no. Apagar un error es justo lo que deja al dueño sin
//    enterarse el día que algo no se guardó.
// ─────────────────────────────────────────────────────────────────────────────

export const MAX_AVISOS = 3;

export const TIPOS_AVISO = ['success', 'info', 'warning', 'error'];

// `null` = no se va solo.
const TIEMPOS = { success: 3500, info: 3500, warning: 6000, error: null };

/** El tipo que se pinta: cualquier cosa rara cae en informativo. */
export function tipoDeAviso(tipo) {
  return TIPOS_AVISO.includes(tipo) ? tipo : 'info';
}

/** Cuántos ms se queda a la vista; `null` si espera a que lo toquen. */
export function tiempoDeAviso(tipo) {
  return TIEMPOS[tipoDeAviso(tipo)];
}

/** ¿Es de los que se pueden apagar? Sólo confirmaciones e informativos. */
export function esConfirmacion(tipo) {
  const t = tipoDeAviso(tipo);
  return t === 'success' || t === 'info';
}

/** ¿Se enseña en este aparato? */
export function seMuestraAviso(tipo, confirmacionesEncendidas) {
  return confirmacionesEncendidas !== false || !esConfirmacion(tipo);
}

/**
 * Mete un aviso en la pila. Devuelve la pila nueva, el id que quedó a la vista
 * (el del aviso repetido, si ya estaba) y los ids que salieron por exceso,
 * para que quien lleve los relojes los suelte.
 */
export function agregarAviso(lista = [], aviso) {
  const pila = Array.isArray(lista) ? lista : [];
  const tipo = tipoDeAviso(aviso?.type);
  const repetido = pila.find((a) => a.msg === aviso?.msg && a.type === tipo);
  if (repetido) return { lista: pila, id: repetido.id, fuera: [] };

  const nueva = [...pila, { id: aviso.id, msg: aviso.msg, type: tipo }];
  const sobran = Math.max(0, nueva.length - MAX_AVISOS);
  return {
    lista: nueva.slice(sobran),
    id: aviso.id,
    fuera: nueva.slice(0, sobran).map((a) => a.id),
  };
}

/** Saca un aviso de la pila por su id. */
export function quitarAviso(lista = [], id) {
  return (Array.isArray(lista) ? lista : []).filter((a) => a.id !== id);
}

// ── EL INTERRUPTOR, POR APARATO ─────────────────────────────────────────────
// Se guarda en el aparato y no en la base: el mesero que no quiere ver
// confirmaciones en su teléfono no se las apaga a la caja. Sin almacenamiento
// (modo privado, un WebView raro) se queda encendido: es lo seguro.
export const LLAVE_CONFIRMACIONES = 'avisos_confirmacion';

export function leerConfirmaciones() {
  try {
    return localStorage.getItem(LLAVE_CONFIRMACIONES) !== '0';
  } catch {
    return true;
  }
}

export function guardarConfirmaciones(encendidas) {
  try {
    localStorage.setItem(LLAVE_CONFIRMACIONES, encendidas ? '1' : '0');
  } catch {
    /* sin almacenamiento: dura lo que dure la pestaña */
  }
}
