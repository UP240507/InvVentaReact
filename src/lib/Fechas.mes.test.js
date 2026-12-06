import { describe, it, expect } from 'vitest';
import { mesDe } from './Fechas';

describe('mesDe (el Propinero paga por mes)', () => {
  it('del 1 a las 23:59:59 del último día, en hora local', () => {
    const { desdeDt, hastaDt } = mesDe('2026-02-14');
    expect([
      desdeDt.getFullYear(),
      desdeDt.getMonth(),
      desdeDt.getDate(),
    ]).toEqual([2026, 1, 1]);
    expect(desdeDt.getHours()).toBe(0);
    expect([
      hastaDt.getMonth(),
      hastaDt.getDate(),
      hastaDt.getHours(),
      hastaDt.getMinutes(),
    ]).toEqual([1, 28, 23, 59]);
  });

  it('diciembre termina el 31 sin saltar de año', () => {
    const { hastaDt } = mesDe('2026-12-06');
    expect([
      hastaDt.getFullYear(),
      hastaDt.getMonth(),
      hastaDt.getDate(),
    ]).toEqual([2026, 11, 31]);
  });
});
