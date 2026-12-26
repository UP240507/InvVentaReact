// La regla del cierre automático, con los horarios de AZUL.
//
// Las fechas son de una semana real: el domingo 20-dic-2026 es el día 0.
import { describe, it, expect } from 'vitest';
import {
  decidirCierre,
  salidaDelTurno,
  topeDelTurno,
  posponerHasta,
  turnoPorContar,
  sePuedeContar,
  sePuedeReabrir,
  corteFirmado,
  mesaDeAyer,
  inicioDeLaTarde,
  errorDelDia,
} from './CierreAutomatico';
import { instanteDelLocal } from './Reloj';

const manana = { abre: '08:30', sale: '14:00' };
const noche = { abre: '16:00', sale: '22:00' };
const finde = { abre: '16:00', sale: '00:00' };
const AZUL = {
  0: [manana, { abre: '14:00', sale: '18:00' }],
  1: [],
  2: [manana, noche],
  3: [manana, noche],
  4: [manana, noche],
  5: [manana, finde],
  6: [manana, finde],
};

const en = (dia, hora) =>
  instanteDelLocal(2026, 12, 20 + dia, ...hora.split(':').map(Number));

const decide = ({
  abre,
  mov = null,
  ahora,
  mesas = 0,
  volvioLaRed,
  ...turno
}) => {
  const r = decidirCierre({
    horario: AZUL,
    turno: { fecha_apertura: abre.toISOString(), ...turno },
    movimiento: mov,
    mesas,
    volvioLaRed,
    ahora,
  });
  return [r.que, r.hora ?? r.toca];
};
const cierra = (h) => ['cerrar', h.getTime()];

describe('cuándo se cierra', () => {
  it.each([
    [
      'la mañana, a las 3',
      { abre: en(2, '08:20'), mov: en(2, '13:50'), ahora: en(2, '15:00') },
      cierra(en(2, '15:00')),
    ],
    [
      'avisa a las 2:50',
      { abre: en(2, '08:20'), mov: en(2, '13:50'), ahora: en(2, '14:50') },
      ['avisar', en(2, '15:00').getTime()],
    ],
    [
      'martes, a las 11 de la noche',
      { abre: en(2, '15:50'), mov: en(2, '21:40'), ahora: en(2, '23:00') },
      cierra(en(2, '23:00')),
    ],
    [
      'viernes, a la 1 de la mañana',
      { abre: en(5, '15:50'), mov: en(5, '23:40'), ahora: en(6, '01:00') },
      cierra(en(6, '01:00')),
    ],
    [
      'domingo, a las 7 de la noche',
      { abre: en(7, '14:05'), mov: en(7, '17:40'), ahora: en(7, '19:00') },
      cierra(en(7, '19:00')),
    ],
    [
      'cobro a las 11:20: avisa 11:40',
      { abre: en(2, '15:50'), mov: en(2, '23:20'), ahora: en(2, '23:40') },
      ['avisar', en(2, '23:50').getTime()],
    ],
    [
      'y cierra 11:50',
      { abre: en(2, '15:50'), mov: en(2, '23:20'), ahora: en(2, '23:50') },
      cierra(en(2, '23:50')),
    ],
    [
      'con la caja apagada, la hora que tocaba',
      { abre: en(2, '15:50'), mov: en(2, '21:40'), ahora: en(3, '08:10') },
      cierra(en(2, '23:00')),
    ],
    [
      'el lunes, media hora sin movimiento',
      { abre: en(8, '11:00'), ahora: en(8, '11:30') },
      cierra(en(8, '11:30')),
    ],
    [
      'abierto cuando ya no queda salida',
      { abre: en(2, '23:15'), ahora: en(2, '23:45') },
      cierra(en(2, '23:45')),
    ],
  ])('%s', (_, datos, esperado) => {
    expect(decide(datos)).toEqual(esperado);
  });

  it('a las 2:49 todavía nada', () => {
    expect(
      decide({
        abre: en(2, '08:20'),
        mov: en(2, '13:50'),
        ahora: en(2, '14:49'),
      })[0],
    ).toBe('nada');
  });

  it('el lunes con gente, nada', () => {
    expect(
      decide({
        abre: en(8, '11:00'),
        mov: en(8, '13:10'),
        ahora: en(8, '13:20'),
      })[0],
    ).toBe('nada');
  });

  it('sin horario, o con todo en descanso, nunca', () => {
    const turno = { fecha_apertura: en(0, '08:00').toISOString() };
    for (const horario of [null, undefined, {}, { 1: [] }]) {
      expect(decidirCierre({ horario, turno, ahora: en(40, '08:00') })).toEqual(
        { que: 'nada' },
      );
    }
  });
});

describe('las mesas y el tope', () => {
  const noche11 = { abre: en(2, '15:50'), mov: en(2, '21:40') };

  it('con una mesa abierta avisa y no cierra', () => {
    expect(decide({ ...noche11, mesas: 1, ahora: en(2, '23:30') })[0]).toBe(
      'avisar_mesas',
    );
  });

  it('en el tope cierra aunque quede la mesa (D1)', () => {
    expect(decide({ ...noche11, mesas: 1, ahora: en(3, '08:30') })).toEqual(
      cierra(en(3, '08:30')),
    );
  });

  it('el tope del domingo es el martes: el lunes descansa', () => {
    expect(topeDelTurno(AZUL, en(0, '14:05'))).toBe(en(2, '08:30').getTime());
    expect(topeDelTurno(AZUL, en(6, '15:50'))).toBe(en(7, '08:30').getTime());
  });
});

describe('cuando vuelve el internet', () => {
  const t = { abre: en(2, '15:50'), mov: en(2, '21:40') };

  it('espera 5 minutos a los teléfonos y conserva la hora que tocaba', () => {
    const volvio = en(2, '23:20');
    expect(
      decide({ ...t, volvioLaRed: volvio, ahora: en(2, '23:24') }),
    ).toEqual(['avisar', en(2, '23:00').getTime()]);
    expect(
      decide({ ...t, volvioLaRed: volvio, ahora: en(2, '23:25') }),
    ).toEqual(cierra(en(2, '23:00')));
  });

  it('va dentro de la espera: si le falta más, no agrega nada', () => {
    expect(
      decide({ ...t, volvioLaRed: en(2, '22:51'), ahora: en(2, '23:00') }),
    ).toEqual(cierra(en(2, '23:00')));
  });

  it('también después de que abrió el día siguiente', () => {
    const volvio = en(3, '08:40');
    expect(
      decide({ ...t, volvioLaRed: volvio, ahora: en(3, '08:41') }),
    ).toEqual(['avisar', en(3, '08:30').getTime()]);
    expect(
      decide({ ...t, volvioLaRed: volvio, ahora: en(3, '08:45') }),
    ).toEqual(cierra(en(3, '08:30')));
  });
});

describe('posponer y reabrir', () => {
  const t = { abre: en(2, '15:50'), mov: en(2, '23:20') };

  it('espera hasta donde se pospuso', () => {
    expect(
      decide({
        ...t,
        pospuesto_hasta: en(3, '00:20').toISOString(),
        ahora: en(2, '23:55'),
      }),
    ).toEqual(['nada', en(3, '00:20').getTime()]);
  });

  it('pero nunca pasa del tope', () => {
    expect(
      decide({
        ...t,
        pospuesto_hasta: en(3, '09:00').toISOString(),
        ahora: en(3, '08:30'),
      }),
    ).toEqual(cierra(en(3, '08:30')));
  });

  it('suma media hora a la que tocaba, no al momento del toque', () => {
    expect(posponerHasta(en(2, '23:50'), en(2, '23:42'))).toEqual(
      en(3, '00:20'),
    );
    // Con mesas abiertas la hora ya pasó: cuenta desde ahora.
    expect(posponerHasta(en(2, '23:00'), en(2, '23:42'))).toEqual(
      en(3, '00:12'),
    );
  });

  it('reabierto, da media hora', () => {
    expect(
      decide({
        ...t,
        reabierto_en: en(2, '23:55').toISOString(),
        ahora: en(3, '00:10'),
      }),
    ).toEqual(['nada', en(3, '00:25').getTime()]);
  });
});

describe('qué salida le toca', () => {
  it('quien abre a la 1:45 abre para la tarde', () => {
    expect(salidaDelTurno(AZUL, en(0, '13:45'))).toBe(en(0, '18:00').getTime());
  });
  it('a las 00:20 del sábado, la del viernes ya pasó', () => {
    expect(salidaDelTurno(AZUL, en(6, '00:20'))).toBe(en(6, '14:00').getTime());
  });
});

describe('lo que queda por revisar', () => {
  const solo = {
    id: 'a',
    estado: 'cerrado',
    cierre_automatico: true,
    fecha_apertura: en(2, '15:50').toISOString(),
    fecha_cierre: en(2, '23:00').toISOString(),
  };
  const despues = {
    id: 'b',
    estado: 'abierto',
    fecha_apertura: en(3, '08:20').toISOString(),
  };

  it('se cuenta mientras no se abra otro turno', () => {
    expect(turnoPorContar([solo])).toBe(solo);
    expect(sePuedeContar(solo, [solo, despues])).toBe(false);
    expect(turnoPorContar([{ ...solo, contado_en: 'x' }])).toBeNull();
  });

  it('un corte normal no pide nada', () => {
    const normal = { ...solo, cierre_automatico: false };
    expect(turnoPorContar([normal])).toBeNull();
    expect(corteFirmado(normal)).toBe(true);
    expect(corteFirmado(solo)).toBe(false);
    expect(corteFirmado({ ...solo, arqueo_autorizado_por: 'Beto' })).toBe(true);
  });

  it('se reabre sólo sin contar, sin otro turno y antes del tope', () => {
    const a = (t, lista, cuando) => sePuedeReabrir(t, lista, AZUL, cuando);
    expect(a(solo, [solo], en(2, '23:05'))).toBe(true);
    expect(a(solo, [solo], en(3, '08:30'))).toBe(false);
    expect(a(solo, [solo, despues], en(2, '23:05'))).toBe(false);
    const contado = { ...solo, contado_en: 'x' };
    expect(a(contado, [contado], en(2, '23:05'))).toBe(false);
  });

  it('la mesa de ayer es la que se abrió antes que el turno', () => {
    const mesa = (h) => ({ orden_actual: { abierta_en: h.toISOString() } });
    expect(mesaDeAyer(mesa(en(2, '21:00')), despues)).toBe(true);
    expect(mesaDeAyer(mesa(en(3, '09:00')), despues)).toBe(false);
    expect(mesaDeAyer({ orden_actual: null }, despues)).toBe(false);
  });
});

describe('el horario', () => {
  it('la tarde empieza con el segundo turno del día', () => {
    expect(inicioDeLaTarde(AZUL, en(0, '10:00'))).toBe('14:00');
    expect(inicioDeLaTarde(AZUL, en(2, '10:00'))).toBe('16:00');
    expect(inicioDeLaTarde(AZUL, en(1, '10:00'))).toBeNull();
    expect(inicioDeLaTarde(null, en(2, '10:00'))).toBeNull();
  });

  it('dice qué le falta a un día', () => {
    expect(errorDelDia([])).toBeNull();
    expect(errorDelDia(AZUL[5])).toBeNull();
    expect(errorDelDia([{ abre: '08:30', sale: '' }])).toMatch(/Faltan/);
    expect(errorDelDia([finde, noche])).toMatch(/el primero/);
    expect(errorDelDia([manana, { abre: '13:00', sale: '18:00' }])).toMatch(
      /segundo/,
    );
  });
});
