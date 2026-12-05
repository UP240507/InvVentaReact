// La campana del KDS dura más desde la 0.3.8 (encargo de Chris, §11.5 del
// diseño 04-dic), y el recado conserva su sonido. Se mide con un AudioContext
// de mentira: cuánto tarda en apagarse el último oscilador.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  _reiniciar,
  desbloquear,
  sonar,
  sonarRecado,
} from './Campana';

let osciladores;

class ContextoFalso {
  constructor() {
    this.state = 'suspended';
    this.currentTime = 0;
    this.destination = {};
  }
  async resume() {
    this.state = 'running';
  }
  close() {}
  createOscillator() {
    const o = {
      type: null,
      frequency: { setValueAtTime() {} },
      connect: (g) => g,
      start(t) {
        o.inicio = t;
      },
      stop(t) {
        o.fin = t;
      },
    };
    osciladores.push(o);
    return o;
  }
  createGain() {
    const g = {
      gain: {
        setValueAtTime() {},
        linearRampToValueAtTime() {},
        exponentialRampToValueAtTime() {},
      },
      connect: () => g,
    };
    return g;
  }
}

const cuantoDura = () => Math.max(...osciladores.map((o) => o.fin));

describe('Campana', () => {
  let original;
  beforeEach(async () => {
    osciladores = [];
    original = globalThis.AudioContext;
    globalThis.AudioContext = ContextoFalso;
    _reiniciar();
    await desbloquear();
  });
  afterEach(() => {
    globalThis.AudioContext = original;
    _reiniciar();
  });

  it('no suena sin desbloquear', () => {
    _reiniciar();
    expect(sonar(1)).toBe(false);
    expect(osciladores).toHaveLength(0);
  });

  it('una ronda suena unos dos segundos, no medio', () => {
    expect(sonar(1)).toBe(true);
    expect(cuantoDura()).toBeGreaterThanOrEqual(1.8);
    expect(cuantoDura()).toBeLessThanOrEqual(2.5);
  });

  it('varias rondas suenan más que una, y no sin fin', () => {
    sonar(1);
    const una = cuantoDura();
    osciladores = [];
    sonar(4);
    const varias = cuantoDura();
    expect(varias).toBeGreaterThan(una + 1);
    expect(varias).toBeLessThanOrEqual(4);
  });

  it('el recado conserva su ding-dong: dos tandas de dos notas', () => {
    expect(sonarRecado()).toBe(true);
    expect(osciladores).toHaveLength(4);
    expect(osciladores.every((o) => o.type === 'sine')).toBe(true);
    expect(cuantoDura()).toBeCloseTo(1.42, 2);
  });
});
