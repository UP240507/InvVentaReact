import { describe, it, expect } from 'vitest';
import { camposQueCambiaron } from './Payload';

describe('camposQueCambiaron (D7: la configuración sube sólo lo que cambió)', () => {
  it('sólo las columnas distintas, con el valor nuevo', () => {
    expect(
      camposQueCambiaron(
        { id: 1, restaurante_id: 'r', iva: 16, nombre: 'AZUL' },
        { id: 1, restaurante_id: 'r', iva: 16, nombre: 'AZUL Centro' },
      ),
    ).toEqual({ nombre: 'AZUL Centro' });
  });

  it('un jsonb igual con otro objeto no es un cambio; uno distinto sí', () => {
    const antes = { zonas: { Barra: 'Barra' }, asignaciones_zona: { A: 1 } };
    expect(
      camposQueCambiaron(antes, {
        zonas: { Barra: 'Barra' },
        asignaciones_zona: { A: 2 },
      }),
    ).toEqual({ asignaciones_zona: { A: 2 } });
  });

  it('nunca manda la llave, el restaurante ni campos derivados', () => {
    expect(
      camposQueCambiaron(
        { id: 1, restaurante_id: 'r' },
        { id: 2, restaurante_id: 's', _vista: 1 },
      ),
    ).toEqual({});
  });

  it('una columna nueva o puesta en null cuenta como cambio', () => {
    expect(camposQueCambiaron({ a: 1 }, { a: null, b: 'x' })).toEqual({
      a: null,
      b: 'x',
    });
  });
});
