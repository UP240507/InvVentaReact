// D7 (06-dic): recargar no pisa la configuración que todavía no sube.
import { describe, it, expect } from 'vitest';
import { conCambiosEnCola } from './Payload';

describe('conCambiosEnCola', () => {
  const base = { id: 1, recado_escala_seg: 120, nombre: 'AZUL' };

  it('pone encima el patch pendiente', () => {
    const r = conCambiosEnCola(base, [
      {
        tabla: 'configuracion',
        metodo: 'patch',
        data: { filtro: { id: 1 }, campos: { recado_escala_seg: 30 } },
        createdAt: 1,
      },
    ]);
    expect(r).toEqual({ id: 1, recado_escala_seg: 30, nombre: 'AZUL' });
  });

  it('en el orden en que se guardó', () => {
    const r = conCambiosEnCola(base, [
      {
        tabla: 'configuracion',
        metodo: 'patch',
        data: { campos: { recado_escala_seg: 90 } },
        createdAt: 2,
      },
      {
        tabla: 'configuracion',
        metodo: 'patch',
        data: { campos: { recado_escala_seg: 30 } },
        createdAt: 1,
      },
    ]);
    expect(r.recado_escala_seg).toBe(90);
  });

  it('ignora otras tablas y no inventa una configuración con un patch suelto', () => {
    expect(
      conCambiosEnCola(base, [
        {
          tabla: 'ventas',
          metodo: 'patch',
          data: { campos: { recado_escala_seg: 1 } },
        },
      ]),
    ).toBe(base);
    expect(
      conCambiosEnCola(null, [
        { tabla: 'configuracion', metodo: 'patch', data: { campos: { a: 1 } } },
      ]),
    ).toBeNull();
  });

  it('un upsert pendiente sin configuración en la base es la configuración', () => {
    const fila = { restaurante_id: 'r', recado_escala_seg: 60 };
    expect(
      conCambiosEnCola(null, [
        { tabla: 'configuracion', metodo: 'upsert', data: fila },
      ]),
    ).toEqual(fila);
  });
});
