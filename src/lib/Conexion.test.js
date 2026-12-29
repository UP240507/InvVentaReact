// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  _reiniciarConexion,
  arrancarConexion,
  comprobar,
  cuantoEsperar,
  estadoDeConexion,
  hayInternet,
  siguiente,
  suscribirConexion,
} from './Conexion';

const NUEVA = { estado: 'en_linea', desde: null, fallos: 0, aciertos: 0 };

// Un reloj simulado: `red(t)` dice si contesta; una pregunta colgada tarda 4 s.
const correr = (red, hasta) => {
  let s = NUEVA;
  let t = 0;
  const cambios = [];
  while (t < hasta) {
    const ok = red(t);
    if (!ok) t += 4_000;
    const antes = s.estado;
    const { volvio, ...nuevo } = siguiente(s, ok, t);
    s = nuevo;
    if (s.estado !== antes) cambios.push({ estado: s.estado, t, volvio });
    t += cuantoEsperar(s, ok);
  }
  return cambios;
};

describe('cuándo se da por caído y por vuelto (D1)', () => {
  it('un parpadeo de 8 segundos no enciende nada, caiga cuando caiga', () => {
    for (let i = 0; i < 10_000; i += 100)
      expect(correr((t) => t < 60_000 + i || t >= 68_000 + i, 200_000)).toEqual(
        [],
      );
  });

  it('un corte de 2 minutos: avisa antes de 23 s y se quita antes de 16', () => {
    for (let i = 0; i < 10_000; i += 100) {
      const c = correr((t) => t < 60_000 + i || t >= 180_000 + i, 300_000);
      expect(c.map((x) => x.estado)).toEqual(['sin_internet', 'en_linea']);
      expect(c[0].t - 60_000 - i).toBeLessThan(23_000);
      expect(c[1].t - 180_000 - i).toBeLessThan(16_000);
      expect(c[1].volvio.desde).toBeLessThanOrEqual(c[0].t);
    }
  });

  it('un acierto suelto no lo da por vuelto', () => {
    let s = siguiente(siguiente(NUEVA, false, 1), false, 2);
    s = siguiente(s, true, 3);
    s = siguiente(s, false, 4);
    s = siguiente(s, true, 5);
    expect(s.estado).toBe('sin_internet');
    expect(siguiente(s, true, 6).volvio).toEqual({ desde: 1, hasta: 6 });
  });
});

describe('la vigilancia', () => {
  let ok, parar, avisos;
  const pregunta = vi.fn(async () => ok);
  const arrancar = (o = {}) => {
    parar = arrancarConexion({ pregunta, ...o });
  };
  const verPantalla = (v) => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => v,
    });
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    globalThis.__setOnline(true);
    _reiniciarConexion();
    pregunta.mockClear();
    ok = true;
    avisos = [];
    suscribirConexion((c, volvio) => avisos.push([c.estado, !!volvio]));
  });
  afterEach(() => {
    parar?.();
    delete document.visibilityState;
    globalThis.__setOnline(true);
    _reiniciarConexion();
    vi.useRealTimers();
  });

  it('con wifi y sin internet lo nota, y avisa una vez al volver', async () => {
    arrancar();
    await vi.advanceTimersByTimeAsync(0);
    ok = false;
    await vi.advanceTimersByTimeAsync(25_000);
    expect(navigator.onLine).toBe(true);
    expect(hayInternet()).toBe(false);
    ok = true;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(avisos).toEqual([
      ['sin_internet', false],
      ['en_linea', true],
    ]);
  });

  it('una pregunta que no contesta cuenta como fallo a los 4 segundos', async () => {
    pregunta.mockImplementation(() => new Promise(() => {}));
    arrancar();
    await vi.advanceTimersByTimeAsync(4_000 + 5_000 + 4_000);
    expect(estadoDeConexion().estado).toBe('sin_internet');
    pregunta.mockImplementation(async () => ok);
  });

  it('sin wifi no hay a quién preguntarle, aunque no salga la franja', async () => {
    arrancar();
    await vi.advanceTimersByTimeAsync(0);
    globalThis.__setOnline(false);
    window.dispatchEvent(new Event('offline'));
    expect(hayInternet()).toBe(false);
    expect(estadoDeConexion().estado).toBe('en_linea');
  });

  it('si el wifi no vuelve sale la franja, y al volver se quita', async () => {
    arrancar();
    await vi.advanceTimersByTimeAsync(0);
    globalThis.__setOnline(false);
    window.dispatchEvent(new Event('offline'));
    await vi.advanceTimersByTimeAsync(6_000);
    expect(estadoDeConexion().estado).toBe('sin_internet');
    globalThis.__setOnline(true);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(6_000);
    expect(estadoDeConexion().estado).toBe('en_linea');
  });

  it('un teléfono con la pantalla apagada no pregunta; la caja sí', async () => {
    arrancar();
    await vi.advanceTimersByTimeAsync(0);
    verPantalla('hidden');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(pregunta).toHaveBeenCalledTimes(1);
    verPantalla('visible');
    await vi.advanceTimersByTimeAsync(0);
    expect(pregunta).toHaveBeenCalledTimes(2);
    parar();

    pregunta.mockClear();
    arrancar({ siempre: () => true });
    verPantalla('hidden');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(pregunta.mock.calls.length).toBeGreaterThan(5);
  });

  it('quien pregunta mientras hay otra en curso comparte la respuesta', async () => {
    arrancar();
    const a = comprobar();
    expect(comprobar()).toBe(a);
    await vi.advanceTimersByTimeAsync(0);
    expect(pregunta).toHaveBeenCalledTimes(1);
  });

  it('reiniciar a medio corte no pierde la hora en que empezó', async () => {
    ok = false;
    arrancar();
    await vi.advanceTimersByTimeAsync(10_000);
    const { desde } = estadoDeConexion();
    parar();
    _reiniciarConexion();
    let vuelta;
    suscribirConexion((_, v) => {
      vuelta = v ?? vuelta;
    });
    ok = true;
    await vi.advanceTimersByTimeAsync(120_000);
    arrancar();
    await vi.advanceTimersByTimeAsync(0);
    expect(vuelta.desde).toBe(desde);
    expect(vuelta.hasta - vuelta.desde).toBeGreaterThan(120_000);
  });
});
