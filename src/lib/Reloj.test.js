// H52: el reloj de la base y la zona del local.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  __probarReloj,
  __relojReal,
  horaBaseMs,
  horaBaseISO,
  sincronizar,
  horaVerificada,
  estadoDeHora,
  estadoDelReloj,
  fijarZona,
  diaDelLocal,
  hoyDelLocal,
  partesDelLocal,
  instanteDelLocal,
  formatoLocal,
} from './Reloj';

const BASE = Date.UTC(2026, 11, 8, 18, 0, 0); // 12:00 en Ciudad de México
const UN_DIA = 24 * 3600 * 1000;

// Un aparato de juguete: su reloj de pared y su monotónico se mueven a mano.
function aparato({ pared = BASE, mono = 1000 } = {}) {
  const a = { pared, mono, guardado: {} };
  __probarReloj({
    aparato: () => a.pared,
    mono: () => a.mono,
    guardar: (k, v) => (a.guardado[k] = v),
    leer: (k) => a.guardado[k] ?? null,
  });
  a.pasa = (ms) => {
    a.pared += ms;
    a.mono += ms;
  };
  return a;
}

// La base contesta al instante con su hora: la del aparato menos `adelanto`.
const baseQueVa = (a, adelanto) => async () =>
  new Date(a.pared - adelanto).toISOString();

beforeEach(() => __relojReal());
afterEach(() => __relojReal());

describe('el reloj de la base', () => {
  it('sin ancla usa el aparato y marca sin verificar', () => {
    aparato();
    expect(horaBaseMs()).toBe(BASE);
    expect(horaVerificada()).toBe(false);
    expect(estadoDeHora()).toBe('sin_verificar');
  });

  it('un teléfono con un día de adelanto fecha con la hora de la base', async () => {
    const a = aparato({ pared: BASE + UN_DIA });
    expect(await sincronizar(baseQueVa(a, UN_DIA))).toBe(true);
    expect(horaBaseISO()).toBe(new Date(BASE).toISOString());
    expect(estadoDeHora()).toBe('ok');
    expect(estadoDelReloj().relojDistinto).toBe(true);
    a.pasa(90_000);
    expect(horaBaseMs()).toBe(BASE + 90_000);
  });

  it('mover la fecha después de anclar no cambia la hora, pero deja de estar verificada', async () => {
    const a = aparato();
    await sincronizar(baseQueVa(a, 0));
    a.pasa(60_000);
    a.pared += UN_DIA; // alguien adelanta la fecha
    expect(horaBaseMs()).toBe(BASE + 60_000);
    expect(estadoDeHora()).toBe('sin_verificar');
    // Al volver a sincronizar se vuelve a verificar.
    await sincronizar(baseQueVa(a, UN_DIA));
    expect(estadoDeHora()).toBe('ok');
    expect(horaBaseMs()).toBe(BASE + 60_000);
  });

  it('se queda con el viaje más corto de los tres', async () => {
    const a = aparato();
    const viajes = [800, 100, 500];
    let i = 0;
    await sincronizar(async () => {
      const v = viajes[i++];
      const hora = new Date(a.pared + v / 2).toISOString();
      a.mono += v;
      a.pared += v;
      return hora;
    });
    // El mejor viaje fue el segundo: salió en +800 y la base dijo +850.
    // Al llegar (+900) la hora es 850 + 50 = +900: el error es cero.
    expect(horaBaseMs()).toBe(BASE + 1400);
  });

  // La lap se duerme con la pregunta en el aire (H79, medido el 30-dic). El
  // monotónico puede seguir contando o pararse: ninguno de los dos sirve.
  it.each([
    ['sigue', 1],
    ['se para', 0],
  ])(
    'dormirse a media pregunta no mueve la hora (el monotónico %s)',
    async (_, corre) => {
      const a = aparato();
      await sincronizar(baseQueVa(a, 0));
      const OCHO_H = 8 * 3600_000;
      let n = 0;
      const listo = await sincronizar(async () => {
        if (n++ > 0) throw new Error('sin red');
        const contestada = new Date(a.pared).toISOString();
        a.pared += OCHO_H;
        a.mono += OCHO_H * corre;
        return corre ? new Date(a.pared).toISOString() : contestada;
      });
      expect(listo).toBe(false);
      expect(horaBaseMs()).toBe(BASE + OCHO_H * corre);
      expect(estadoDeHora()).toBe(corre ? 'ok' : 'sin_verificar');
    },
  );

  it('sin red no ancla y no lanza', async () => {
    aparato();
    expect(
      await sincronizar(async () => {
        throw new Error('sin red');
      }),
    ).toBe(false);
    expect(horaVerificada()).toBe(false);
  });

  it('al reabrir sin red usa el último desfase guardado, sin verificar', async () => {
    const a = aparato({ pared: BASE + UN_DIA });
    await sincronizar(baseQueVa(a, UN_DIA));
    const guardado = a.guardado;
    // Se cierra la app: el monotónico vuelve a empezar y el ancla se pierde.
    __probarReloj({
      aparato: () => a.pared,
      mono: () => 5,
      leer: (k) => guardado[k] ?? null,
      guardar: () => {},
    });
    expect(horaBaseMs()).toBe(BASE);
    expect(estadoDeHora()).toBe('sin_verificar');
  });
});

describe('la zona del local', () => {
  it('a las 22:00 en México ya es el día siguiente en UTC; cuenta el del local', () => {
    aparato({ pared: Date.UTC(2026, 11, 9, 4, 0, 0) });
    expect(hoyDelLocal()).toBe('2026-12-08');
    fijarZona('Europe/Madrid');
    expect(hoyDelLocal()).toBe('2026-12-09');
  });

  it('partes, instante y vuelta', () => {
    aparato();
    const p = partesDelLocal(BASE);
    expect(p).toMatchObject({
      anio: 2026,
      mes: 12,
      dia: 8,
      hora: 12,
      minuto: 0,
      diaSemana: 2,
    });
    expect(instanteDelLocal(2026, 12, 8, 12).getTime()).toBe(BASE);
    expect(instanteDelLocal(2026, 12, 8).toISOString()).toBe(
      '2026-12-08T06:00:00.000Z',
    );
    expect(diaDelLocal('2026-12-09T05:59:00Z')).toBe('2026-12-08');
  });

  it('una zona con cambio de horario cae bien', () => {
    aparato();
    fijarZona('America/New_York');
    // 8-mar-2026: a las 2:00 se brinca a las 3:00 (UTC-5 → UTC-4).
    expect(instanteDelLocal(2026, 3, 8, 1).toISOString()).toBe(
      '2026-03-08T06:00:00.000Z',
    );
    expect(instanteDelLocal(2026, 3, 8, 4).toISOString()).toBe(
      '2026-03-08T08:00:00.000Z',
    );
  });

  it('una zona inválida vuelve a Ciudad de México', () => {
    aparato();
    fijarZona('Marte/Olympus');
    expect(partesDelLocal(BASE).hora).toBe(12);
  });

  it('el formato sale en la zona del local aunque el teléfono esté en otra', () => {
    aparato();
    expect(
      formatoLocal(BASE, { hour: '2-digit', minute: '2-digit', hour12: false }),
    ).toBe('12:00');
    expect(formatoLocal(BASE, undefined, { tipo: 'fecha' })).toBe('8/12/2026');
  });
});
