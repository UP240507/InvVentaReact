import { describe, it, expect } from 'vitest';
import { propinasPagadasDelTurno } from './Arqueo';

describe('propinasPagadasDelTurno (D8)', () => {
  it('suma lo pagado de la caja de ese turno, una vez por reparto', () => {
    const repartos = [
      { id: 'a', turno_pago_id: 'T1', pagado_de_caja: '120.50' },
      { id: 'a', turno_pago_id: 'T1', pagado_de_caja: '120.50' },
      { id: 'b', turno_pago_id: 'T1', pagado_de_caja: 79.5 },
      { id: 'c', turno_pago_id: 'T2', pagado_de_caja: 500 },
      { id: 'd', turno_pago_id: null, pagado_de_caja: 0 },
    ];
    expect(propinasPagadasDelTurno(repartos, 'T1')).toBe(200);
  });

  it('sin turno, o sin repartos, es cero', () => {
    expect(propinasPagadasDelTurno([], 'T1')).toBe(0);
    expect(
      propinasPagadasDelTurno(
        [{ id: 'a', turno_pago_id: 'T1', pagado_de_caja: 5 }],
        null,
      ),
    ).toBe(0);
  });
});
