// src/lib/Avisos.test.js
// La regla de la pila de avisos (H30, 0.3.5). Ver el encabezado de Avisos.js.
import { describe, it, expect } from 'vitest';
import {
  MAX_AVISOS,
  agregarAviso,
  quitarAviso,
  tiempoDeAviso,
  tipoDeAviso,
  seMuestraAviso,
} from './Avisos';

const meter = (lista, id, msg, type = 'success') =>
  agregarAviso(lista, { id, msg, type });

describe('agregarAviso', () => {
  it('apila en vez de reemplazar', () => {
    let r = meter([], 1, 'Traspaso completado');
    r = meter(r.lista, 2, 'Corte Z enviado a la impresora.');
    expect(r.lista.map((a) => a.msg)).toEqual([
      'Traspaso completado',
      'Corte Z enviado a la impresora.',
    ]);
  });

  it(`a la vista hay ${MAX_AVISOS} como mucho: sale el más viejo`, () => {
    let r = { lista: [] };
    for (let i = 1; i <= 4; i++) r = meter(r.lista, i, `aviso ${i}`);
    expect(r.lista.map((a) => a.id)).toEqual([2, 3, 4]);
    expect(r.fuera).toEqual([1]);
  });

  it('el mismo aviso mientras se ve no se repite', () => {
    let r = meter([], 1, 'Comanda enviada');
    r = meter(r.lista, 2, 'Comanda enviada');
    expect(r.lista).toHaveLength(1);
    expect(r.id).toBe(1); // el que ya estaba: a ése se le reinicia el tiempo
  });

  it('el mismo texto con otro tipo sí es otro aviso', () => {
    let r = meter([], 1, 'Mesa 11', 'success');
    r = meter(r.lista, 2, 'Mesa 11', 'error');
    expect(r.lista).toHaveLength(2);
  });

  it('quitarAviso saca sólo ése', () => {
    let r = meter([], 1, 'a');
    r = meter(r.lista, 2, 'b');
    expect(quitarAviso(r.lista, 1).map((a) => a.id)).toEqual([2]);
  });
});

describe('tiempos y tipos', () => {
  it('confirmación 3.5 s, advertencia 6 s, error hasta que lo toquen', () => {
    expect(tiempoDeAviso('success')).toBe(3500);
    expect(tiempoDeAviso('info')).toBe(3500);
    expect(tiempoDeAviso('warning')).toBe(6000);
    expect(tiempoDeAviso('error')).toBeNull();
  });

  it('un tipo desconocido se pinta como informativo', () => {
    expect(tipoDeAviso('raro')).toBe('info');
    expect(tipoDeAviso(undefined)).toBe('info');
  });
});

describe('el interruptor de confirmaciones', () => {
  it('apagado calla éxito e informativos, nunca advertencias ni errores', () => {
    expect(seMuestraAviso('success', false)).toBe(false);
    expect(seMuestraAviso('info', false)).toBe(false);
    expect(seMuestraAviso('warning', false)).toBe(true);
    expect(seMuestraAviso('error', false)).toBe(true);
  });

  it('encendido (o sin saber) enseña todo', () => {
    for (const t of ['success', 'info', 'warning', 'error']) {
      expect(seMuestraAviso(t, true)).toBe(true);
      expect(seMuestraAviso(t, undefined)).toBe(true);
    }
  });
});
