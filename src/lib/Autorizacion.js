/**
 * Autorizacion.js — quién puede autorizar una excepción, y con qué PIN.
 *
 * ── POR QUÉ EXISTE ──────────────────────────────────────────────────────────
 * El sistema tiene varias excepciones que alguien con mando autoriza tecleando
 * SU PIN: un descuento (de ticket o de producto), una salida antes de cumplir
 * jornada, reabrir una cuenta impresa, firmar el cierre, abrir el cajón y
 * desbloquear el KDS. Todas hacen exactamente la misma pregunta, y desde la
 * fase 1 (23-nov) la responde sólo esta función: la copia de `Descuentos.js`
 * se retiró.
 *
 * Las pantallas no la llaman directo: pasan por `api/autorizar.js`, que es
 * asíncrona para que en la fase 2 el PIN se compruebe fuera del teléfono sin
 * tocar las pantallas.
 *
 * La comprobación tiene tres partes, y cada una se puede escribir a medias:
 *
 *   1. Que el rol tenga la CAPACIDAD que se pide.
 *   2. Que el empleado siga ACTIVO. Es la que más fácil se olvida, y la que
 *      importa: un encargado despedido no debería seguir autorizando descuentos
 *      con el PIN que se sabe de memoria.
 *   3. Que el PIN sea de esa persona. Desde la 0.3.9 eso no se decide aquí:
 *      el aparato ya no tiene los PIN, le pregunta a la caja o a la base de
 *      quién es (`api/verificarPin.js`) y aquí llega la persona. De un
 *      empleado sólo autoriza el PIN de acceso: el operativo es para entrar
 *      a trabajar, no para firmar. El dueño es la excepción (H93): su cuenta
 *      vive en `usuarios`, entra con contraseña y el PIN que pone en su
 *      Perfil es el único que tiene, así que ése firma.
 *
 * Con tres copias, la que diverge es siempre la 2 — porque es la única cuyo
 * fallo no se nota probando: todo funciona, sólo que autoriza alguien que ya no
 * trabaja aquí.
 *
 * Puro: sin React, sin stores, sin red.
 */

import { getCapacidades, tieneFlag } from './Permisos';
import { puedePurgar } from './Estaciones';

/** Dígitos mínimos de un PIN que autoriza. Los de AZUL tienen de 4 a 6. */
export const PIN_MINIMO = 4;

/** ¿Sigue de alta? Tolerante con los `false` que llegan como texto o como 0. */
export function empleadoActivo(s) {
  return s?.activo !== false && s?.activo !== 'false' && s?.activo !== 0;
}

/**
 * El dueño del PIN de `usuarios`.
 *
 * La base sólo enseña esa fila a su dueño y a quien tiene `gestion`: en la
 * caja de un cajero no hay ficha que buscar, y no por eso deja de ser el
 * dueño, que ya lo dijo quien comprobó el PIN. Ahí firma como «Dueño». El rol
 * es Admin porque es el único con que nacen esas cuentas.
 */
function fichaDelDueno(persona, usuarios) {
  const u = (usuarios || []).find((x) => String(x?.id) === String(persona.id));
  return {
    ...u,
    id: persona.id,
    nombre: u?.nombre || 'Dueño',
    rol: u?.rol || 'Admin',
  };
}

/** La ficha de esa persona, si su PIN es de los que firman. */
function fichaDe(persona, staff, usuarios) {
  if (persona?.tabla === 'usuarios') return fichaDelDueno(persona, usuarios);
  if (!persona || persona.tabla !== 'staff') return null;
  if ((persona.tipo || 'acceso') !== 'acceso') return null;
  return (
    (staff || []).find((s) => String(s?.id) === String(persona.id)) || null
  );
}

/**
 * Quien tecleó el PIN, si además tiene la capacidad pedida y sigue de alta.
 *
 * @param {object}  opciones
 * @param {Array}   opciones.staff
 * @param {Array}   opciones.usuarios  las cuentas del dueño que se alcanzan a ver
 * @param {Array}   opciones.roles_permisos
 * @param {object}  opciones.persona  `{ tabla, id, tipo }`, de `verificarPin`
 * @param {string}  opciones.flag  capacidad exigida, p. ej. `autoriza_descuentos`
 * @returns {object|null} su ficha, o `null` si nadie encaja
 */
export function buscarAutorizador({
  staff = [],
  usuarios = [],
  roles_permisos = [],
  persona = null,
  flag = '',
} = {}) {
  if (!flag) return null;
  const s = fichaDe(persona, staff, usuarios);
  if (!s || !empleadoActivo(s)) return null;
  const rol = s?.rol || s?.puesto || '';
  return tieneFlag(getCapacidades(rol, roles_permisos), flag) ? s : null;
}

/**
 * Quién autoriza una purga (0.3.8, la purga por estación): el dueño de ese
 * PIN tiene que purgar TODAS las estaciones de las rondas elegidas. No es un
 * flag sí/no como los demás, por eso no pasa por `buscarAutorizador`. Ver
 * `lib/Estaciones.js`.
 *
 * @returns {object|null} el empleado, o `null` si nadie encaja
 */
export function buscarAutorizadorDePurga({
  staff = [],
  usuarios = [],
  roles_permisos = [],
  persona = null,
  rondas = [],
} = {}) {
  if (!(rondas || []).length) return null;
  const s = fichaDe(persona, staff, usuarios);
  if (!s || !empleadoActivo(s)) return null;
  const rol = s?.rol || s?.puesto || '';
  return puedePurgar(getCapacidades(rol, roles_permisos), rondas) ? s : null;
}

/**
 * ¿La sesión actual ya puede autorizar sin pedir PIN a nadie?
 *
 * Se usa para no poner fricción a quien ya tiene el mando: el dueño que aplica
 * un descuento no debería teclear su propio PIN para autorizarse a sí mismo.
 */
export function sesionAutoriza({
  usuario = null,
  roles_permisos = [],
  flag = '',
} = {}) {
  if (!flag) return false;
  const rol = usuario?.rol || usuario?.puesto || '';
  return tieneFlag(getCapacidades(rol, roles_permisos), flag);
}
