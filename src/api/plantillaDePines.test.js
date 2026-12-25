import { describe, it, expect } from 'vitest';
import { armarCarga, cargaDeLaBase } from './plantillaDePines';

describe('armarCarga', () => {
  it('lleva a quien está de alta y al dueño; no al que se dio de baja', () => {
    const c = armarCarga({
      llave: '\\xabcd',
      staff: [
        { id: 1, activo: true },
        { id: 2, activo: false },
      ],
      pines: [
        { hash: 'a', staff_id: 1, usuario_id: null, tipo: 'acceso' },
        { hash: 'b', staff_id: 2, usuario_id: null, tipo: 'acceso' },
        { hash: 'c', staff_id: null, usuario_id: 9, tipo: 'operativo' },
      ],
    });
    expect(c.llave).toBe('\\xabcd');
    expect(c.pines).toEqual([
      { hash: 'a', tabla: 'staff', id: 1, tipo: 'acceso' },
      { hash: 'c', tabla: 'usuarios', id: 9, tipo: 'operativo' },
    ]);
  });
});

describe('cargaDeLaBase', () => {
  it('traduce la respuesta de la función de la caja y vuelve a quitar bajas', () => {
    const c = cargaDeLaBase(
      {
        llave: '\\xabcd',
        pines: [
          { hash: 'a', tabla: 'staff', id: 1, tipo: 'acceso' },
          { hash: 'b', tabla: 'staff', id: 2, tipo: 'acceso' },
          { hash: 'c', tabla: 'usuarios', id: 9, tipo: 'operativo' },
        ],
      },
      [
        { id: 1, activo: true },
        { id: 2, activo: false },
      ],
    );
    expect(c).toEqual({
      llave: '\\xabcd',
      pines: [
        { hash: 'a', tabla: 'staff', id: 1, tipo: 'acceso' },
        { hash: 'c', tabla: 'usuarios', id: 9, tipo: 'operativo' },
      ],
    });
  });
});
