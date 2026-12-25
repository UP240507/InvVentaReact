// src/lib/Asistencias.dentro.test.js
//
// `estaDentro` es la regla de la pared y del reloj (H54): lo último que marcó
// la persona es una entrada de hace 18 h o menos. No mira el día, porque el
// turno de noche cruza la medianoche y la pared no puede sacar al cajero a las
// 0:05.
import { describe, it, expect } from 'vitest';
import { estaDentro, entradaActiva, HORAS_PARA_OLVIDO } from './Asistencias';

const marca = (tipo, y, m, d, hh, mm = 0, empleado_id = '7') => ({
  empleado_id,
  tipo,
  fecha_hora: new Date(y, m - 1, d, hh, mm, 0).toISOString(),
});
const en = (y, m, d, hh, mm = 0) => new Date(y, m - 1, d, hh, mm, 0);

describe('estaDentro', () => {
  it('LA QUE IMPORTA: el turno de noche sigue dentro pasada la medianoche', () => {
    const filas = [marca('entrada', 2026, 12, 12, 22, 0)];
    const ahora = en(2026, 12, 13, 0, 30);
    expect(estaDentro(filas, 7, { ahora })).toEqual(filas[0]);
    // La regla vieja, por día, lo daba por fuera: es la que no puede usar la
    // pared.
    expect(entradaActiva(filas, 7, '2026-12-13')).toBeNull();
  });

  it('a las 18 h justas sigue dentro; pasado el corte, ya no', () => {
    const filas = [marca('entrada', 2026, 12, 12, 8, 0)];
    expect(HORAS_PARA_OLVIDO).toBe(18);
    expect(estaDentro(filas, 7, { ahora: en(2026, 12, 13, 2, 0) })).not.toBeNull();
    expect(estaDentro(filas, 7, { ahora: en(2026, 12, 13, 2, 1) })).toBeNull();
  });

  it('si lo último fue una salida, está fuera', () => {
    const filas = [
      marca('entrada', 2026, 12, 12, 12, 0),
      marca('salida', 2026, 12, 12, 20, 0),
    ];
    expect(estaDentro(filas, 7, { ahora: en(2026, 12, 12, 21, 0) })).toBeNull();
  });

  it('vuelve a entrar después de una salida', () => {
    const filas = [
      marca('entrada', 2026, 12, 12, 9, 0),
      marca('salida', 2026, 12, 12, 13, 0),
      marca('entrada', 2026, 12, 12, 17, 0),
    ];
    expect(estaDentro(filas, 7, { ahora: en(2026, 12, 12, 18, 0) })).toEqual(
      filas[2],
    );
  });

  it('no confunde a otra persona ni deja ganar una fecha corrupta', () => {
    const filas = [
      marca('entrada', 2026, 12, 12, 9, 0, '8'),
      { empleado_id: '7', tipo: 'entrada', fecha_hora: 'no-es-fecha' },
    ];
    expect(estaDentro(filas, 7, { ahora: en(2026, 12, 12, 10, 0) })).toBeNull();
    expect(estaDentro(null, 7)).toBeNull();
  });
});
