/**
 * PrimerosPasos.js — por dónde empieza un restaurante nuevo (H95).
 *
 * Un local recién dado de alta abre en un Dashboard en ceros que no dice qué
 * sigue. Estos son los seis pasos hasta el primer corte.
 *
 * No se guarda nada: cada palomita sale de lo que ya existe (platillos, mesas,
 * personal, ventas, turnos). Así no hay una bandera que se quede atrás de la
 * realidad, y un local que ya hizo un corte no los ve nunca, sin migración.
 *
 * Puro: sin React, sin stores, sin red.
 */
import { mesasDelSalon } from './Mostrador';

/**
 * @param {object}  datos
 * @param {boolean} datos.cargado   la base ya contestó. Antes, las listas
 *   vacías son una carga a medias y no un local nuevo.
 * @param {boolean} datos.esDueno   la sesión es la cuenta del dueño: sólo a
 *   ella se le pide su PIN
 * @param {boolean|null} datos.tienePin  `null`: no se sabe (sin internet)
 * @returns {null|Array<{id:string, titulo:string, detalle:string, hecho:boolean, opcional?:boolean}>}
 *   `null` cuando no toca enseñarlos
 */
export function primerosPasos({
  cargado = false,
  esDueno = false,
  tienePin = null,
  recetas = [],
  mesas = [],
  staff = [],
  ventas = [],
  turnos = [],
} = {}) {
  if (!cargado) return null;
  // El primer corte es la meta: con uno hecho, el local ya sabe trabajar.
  if ((turnos || []).some((t) => t?.estado === 'cerrado')) return null;

  const hay = (lista) => (lista || []).length > 0;
  return [
    {
      id: 'carta',
      titulo: 'Arma tu carta',
      detalle: 'Con nombre y precio basta; los ingredientes van después.',
      hecho: hay(recetas),
    },
    {
      id: 'mesas',
      titulo: 'Acomoda tus mesas',
      detalle: 'Ponles el nombre o el número con que las conocen.',
      hecho: hay(mesasDelSalon(mesas || [])),
    },
    ...(esDueno
      ? [
          {
            id: 'pin',
            titulo: 'Pon tu PIN',
            detalle:
              tienePin === null
                ? 'Con él firmas el corte. Sin internet no se puede ver si ya lo tienes.'
                : 'Seis dígitos. Con él firmas el corte y autorizas.',
            hecho: tienePin === true,
          },
        ]
      : []),
    {
      id: 'personal',
      titulo: 'Da de alta a tu personal',
      detalle: 'Si trabajas solo, sáltate este paso.',
      hecho: hay(staff),
      opcional: true,
    },
    {
      id: 'venta',
      titulo: 'Abre la caja y cobra tu primera cuenta',
      detalle: 'Cuenta el efectivo con que empiezas y vende.',
      hecho: hay(ventas),
    },
    {
      id: 'corte',
      titulo: 'Haz tu primer corte',
      detalle: 'Al cerrarlo, esta lista desaparece.',
      hecho: false,
    },
  ];
}
