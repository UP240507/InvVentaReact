import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { primerosPasos, NOMBRE_DE_PLANTILLA } from './PrimerosPasos';

const nuevo = {
  cargado: true,
  esDueno: true,
  tienePin: false,
  configuracion: { nombre_empresa: NOMBRE_DE_PLANTILLA },
};
const hechos = (datos) =>
  primerosPasos(datos)
    .filter((p) => p.hecho)
    .map((p) => p.id);

describe('primerosPasos', () => {
  it('un local nuevo los ve todos, primero lo básico, sin ninguno hecho', () => {
    expect(primerosPasos(nuevo).map((p) => [p.bloque, p.id])).toEqual([
      ['basica', 'nombre'],
      ['basica', 'ticket'],
      ['basica', 'pin'],
      ['local', 'carta'],
      ['local', 'mesas'],
      ['local', 'personal'],
      ['local', 'venta'],
      ['local', 'corte'],
    ]);
    expect(hechos(nuevo)).toEqual([]);
  });

  it('se palomean con lo que ya hay', () => {
    expect(
      hechos({
        ...nuevo,
        tienePin: true,
        configuracion: {
          nombre_empresa: 'La Fonda',
          direccion: 'Calle 1',
          telefono: '55',
        },
        recetas: [{ id: 1 }],
        mesas: [{ id: 1, nombre: 'Mesa 1' }],
        staff: [{ id: 1 }],
        ventas: [{ id: 1 }],
        turnos: [{ id: 1, estado: 'abierto' }],
      }),
    ).toEqual([
      'nombre',
      'ticket',
      'pin',
      'carta',
      'mesas',
      'personal',
      'venta',
    ]);
  });

  it('el nombre de la plantilla no cuenta como nombre (H102)', () => {
    const con = (nombre_empresa) =>
      hechos({ ...nuevo, configuracion: { nombre_empresa } });
    expect(con(NOMBRE_DE_PLANTILLA)).toEqual([]);
    expect(con('  ')).toEqual([]);
    expect(con('La Fonda')).toEqual(['nombre']);
    // Si la plantilla cambia de texto y esto no, el paso nacería palomeado.
    const sql = readFileSync('supabase/seed/plantilla_local.sql', 'utf8');
    expect(sql).toContain(`'${NOMBRE_DE_PLANTILLA}',`);
  });

  it('con un corte hecho no salen: AZUL no los ve', () => {
    const turnos = [{ estado: 'abierto' }, { estado: 'cerrado' }];
    expect(primerosPasos({ ...nuevo, turnos })).toBeNull();
  });

  it('antes de que la base conteste no salen: vacío no es nuevo', () => {
    expect(primerosPasos({ ...nuevo, cargado: false })).toBeNull();
  });

  it('sin internet no da por puesto ni por faltante el PIN', () => {
    const pin = primerosPasos({ ...nuevo, tienePin: null }).find(
      (p) => p.id === 'pin',
    );
    expect(pin.hecho).toBe(false);
    expect(pin.detalle).toMatch(/Sin internet/);
  });

  it('al gerente no se le pide el PIN del dueño', () => {
    const ids = primerosPasos({ ...nuevo, esDueno: false }).map((p) => p.id);
    expect(ids).not.toContain('pin');
  });
});
