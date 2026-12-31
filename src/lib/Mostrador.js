// El pedido de Mostrador que toma quien no cobra (0.3.22).
//
// El mesero lo arma y lo manda a la caja. Viaja como una fila de `mesas` por
// cobrar, porque las mesas ya resuelven lo difícil: el aviso a la caja, la cola
// sin internet, el freno del corte y el cobro repetido. No es una mesa del
// salón: no tiene lugares, no se junta ni se traspasa, y se borra al cobrarla.
//
// La marca va en su cuenta y no en el nombre: una mesa puede llamarse
// "Mostrador".
import { conCuenta } from './Cuenta';
import { nuevoUuid } from './Uuid';

export const esMostrador = (mesa) => mesa?.orden_actual?.mostrador === true;

/** Las mesas de verdad: lo único que se cuenta, se junta y se acomoda. */
export const mesasDelSalon = (mesas) =>
  (mesas || []).filter((m) => !esMostrador(m));

/** Los pedidos que esperan en la caja, el más viejo primero. */
export const pedidosDeMostrador = (mesas) =>
  (mesas || [])
    .filter(esMostrador)
    .sort((a, b) =>
      String(a.orden_actual.abierta_en).localeCompare(
        String(b.orden_actual.abierta_en),
      ),
    );

export function pedidoDeMostrador({ items, subtotal, total, usuario }) {
  const quien = String(usuario || '').trim();
  return {
    id: nuevoUuid(),
    // Con el nombre de quien lo tomó: puede haber varios esperando.
    nombre: quien ? `Mostrador · ${quien.split(/\s+/)[0]}` : 'Mostrador',
    zona: null,
    capacidad: 0,
    comensales_reales: 0,
    estado: 'por_cobrar',
    orden_actual: {
      ...conCuenta(null, { usuario: quien || null }),
      mostrador: true,
      items,
      subtotal,
      total,
    },
  };
}

/** El aviso a la caja de lo que acaba de quedar por cobrar, o null. */
export function avisoPorCobrar({ nuevas, pedidos }) {
  if (nuevas <= 0) return null;
  const msg = 'Revisa el mapa de mesas.';
  if (nuevas > 1) {
    const todos = pedidos >= nuevas;
    return {
      title: `¡${nuevas} ${todos ? 'pedidos de Mostrador' : 'cuentas'} por cobrar!`,
      msg,
    };
  }
  return pedidos > 0
    ? { title: '¡Pedido de Mostrador por cobrar!', msg }
    : {
        title: '¡Mesa pidiendo la cuenta!',
        msg: `Una mesa acaba de solicitar su cobro. ${msg}`,
      };
}
