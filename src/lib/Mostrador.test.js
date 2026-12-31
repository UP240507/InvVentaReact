// El pedido de Mostrador que espera en la caja (0.3.22) vive en `mesas`, pero no
// es una mesa: ni ocupa lugar ni se cuenta.
import { describe, it, expect } from 'vitest';
import {
  avisoPorCobrar,
  mesasDelSalon,
  pedidoDeMostrador,
  pedidosDeMostrador,
} from './Mostrador';

const pedido = pedidoDeMostrador({
  items: [],
  subtotal: 0,
  total: 55,
  usuario: 'Diego Ruiz',
});
const mesa = { id: 1, nombre: '11', orden_actual: null };

describe('el pedido de Mostrador', () => {
  it('se aparta de las mesas del salón', () => {
    expect(mesasDelSalon([mesa, pedido])).toEqual([mesa]);
    expect(pedidosDeMostrador([mesa, pedido])).toEqual([pedido]);
    expect(pedido).toMatchObject({ capacidad: 0, estado: 'por_cobrar' });
  });
});

describe('avisoPorCobrar', () => {
  const titulo = (nuevas, pedidos) =>
    avisoPorCobrar({ nuevas, pedidos })?.title;
  it('no llama mesa a un pedido de Mostrador', () => {
    expect(titulo(1, 0)).toBe('¡Mesa pidiendo la cuenta!');
    expect(titulo(1, 1)).toBe('¡Pedido de Mostrador por cobrar!');
    expect(titulo(2, 2)).toBe('¡2 pedidos de Mostrador por cobrar!');
    expect(titulo(2, 1)).toBe('¡2 cuentas por cobrar!');
  });
  it('sin nada nuevo, o si bajaron, no avisa', () => {
    expect(titulo(0, 0)).toBeUndefined();
    expect(titulo(-1, 0)).toBeUndefined();
  });
});
