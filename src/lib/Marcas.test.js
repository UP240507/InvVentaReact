// H52: qué marcas del reloj hay que revisar.
import { describe, it, expect } from 'vitest';
import { porRevisar } from './Marcas';

const marcas = [
  { id: 1, empleado_id: 7, hora_estado: 'ok' },
  { id: 2, empleado_id: 7, hora_estado: 'sin_verificar' },
  { id: 3, empleado_id: '8', hora_estado: 'dudosa' },
  { id: 4, empleado_id: 8, hora_estado: 'ajustada' },
  { id: 5, empleado_id: 9 }, // de antes de la 0.3.12: no trae estado
];

describe('porRevisar', () => {
  it('sólo las sin verificar y las dudosas; las revisadas ya no', () => {
    expect(porRevisar(marcas).map((m) => m.id)).toEqual([2, 3]);
  });

  it('por empleado, comparando el id como texto', () => {
    expect(porRevisar(marcas, '7').map((m) => m.id)).toEqual([2]);
    expect(porRevisar(marcas, 8).map((m) => m.id)).toEqual([3]);
  });

  it('sin lista, nada', () => {
    expect(porRevisar(undefined)).toEqual([]);
  });
});
