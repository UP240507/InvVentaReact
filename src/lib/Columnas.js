/**
 * Columnas.js — lo que la app pide de `staff` y `usuarios` (0.3.9).
 *
 * Hasta la 0.3.8 se pedían con `select('*')`, y con eso cada aparato bajaba
 * los PIN en claro de toda la plantilla (`pin`, `pin_acceso`,
 * `pin_operativo`) y los guardaba en Dexie y en `localStorage`. Desde la
 * 0.3.9 el PIN vive con hash en `pines` y la app ya no lo pide nunca, aunque
 * la base todavía tenga esas columnas hasta la migración B.
 *
 * Por eso aquí la lista va escrita a mano. Una columna nueva en `staff` o en
 * `usuarios` hay que añadirla aquí para que llegue a la app; lo que nunca
 * debe entrar es un PIN. Lo vigila `Columnas.test.js`.
 */
export const COLUMNAS_STAFF = [
  'id',
  'created_at',
  'nombre',
  'puesto',
  'telefono',
  'salario_base',
  'activo',
  'fecha_ingreso',
  'email',
  'restaurante_id',
  'rol',
  'auth_id',
  'tipo_sueldo',
].join(',');

export const COLUMNAS_USUARIOS = [
  'id',
  'username',
  'nombre',
  'rol',
  'avatar',
  'portada',
  'auth_id',
  'restaurante_id',
].join(',');

/** Lo que nunca sale de la base hacia un aparato. */
export const CAMPOS_DE_PIN = ['pin', 'pin_acceso', 'pin_operativo'];

/** Una fila sin sus PIN, para lo que ya venía guardado de la 0.3.8. */
export function sinPin(fila) {
  if (!fila || typeof fila !== 'object') return fila;
  const limpia = { ...fila };
  for (const c of CAMPOS_DE_PIN) delete limpia[c];
  return limpia;
}
