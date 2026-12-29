import { describe, it, expect } from 'vitest';
import {
  asignacionesVigentes,
  asignacionesParaTurnoNuevo,
  puedeTocarMesa,
  pasarZonas,
  regresarZonas,
  ordenarPorZonaPropia,
  alinearZonas,
  otrasEscrituras,
} from './Zonas';

const MESERO = { limita_a_su_zona: true };
const DIEGO = { id: 2, nombre: 'Diego' };
const hoy = new Date().toISOString();
const dentro = (id) => [{ empleado_id: id, tipo: 'entrada', fecha_hora: hoy }];

describe('asignacionesVigentes', () => {
  it('manda la del turno abierto; sin turno, la de arranque', () => {
    const configuracion = { asignaciones_zona: { Salón: 1 } };
    expect(
      asignacionesVigentes({
        turnoAbierto: { asignaciones_zona: { Salón: 2 } },
        configuracion,
      }),
    ).toEqual({ Salón: 2 });
    expect(asignacionesVigentes({ turnoAbierto: {}, configuracion })).toEqual({
      Salón: 1,
    });
    expect(asignacionesVigentes()).toEqual({});
  });
});

describe('asignacionesParaTurnoNuevo', () => {
  it('copia la del último turno, sin los préstamos de la comida', () => {
    const turnos = [
      { fecha_apertura: '2026-12-01', asignaciones_zona: { Salón: 1 } },
      {
        fecha_apertura: '2026-12-02',
        asignaciones_zona: { Salón: 7, Terraza: 7 },
        zonas_prestadas: { Salón: 2 },
      },
      { fecha_apertura: '2026-12-03' },
    ];
    expect(asignacionesParaTurnoNuevo({ turnos })).toEqual({
      Salón: 2,
      Terraza: 7,
    });
  });

  it('sin turnos con asignación, la de Configuración', () => {
    expect(
      asignacionesParaTurnoNuevo({
        turnos: [{}],
        configuracion: { asignaciones_zona: { Salón: 1 } },
      }),
    ).toEqual({ Salón: 1 });
  });
});

describe('puedeTocarMesa', () => {
  const asignaciones = { Salón: 2, Terraza: 7 };
  const terraza = { zona: 'Terraza' };

  it('pasada la medianoche la zona sigue siendo de su mesero; a las 19 h ya no (H55)', () => {
    const entrada = [
      { empleado_id: 7, tipo: 'entrada', fecha_hora: '2026-12-25T00:00:00Z' },
    ];
    const base = {
      mesa: terraza,
      persona: DIEGO,
      cap: MESERO,
      asignaciones,
      asistencias: entrada,
    };
    expect(
      puedeTocarMesa({ ...base, ahora: new Date('2026-12-25T06:30:00Z') }),
    ).toBe(false);
    expect(
      puedeTocarMesa({ ...base, ahora: new Date('2026-12-25T19:00:01Z') }),
    ).toBe(true);
  });

  it('LA QUE IMPORTA: el mesero no toca la zona de otro que está trabajando', () => {
    expect(
      puedeTocarMesa({
        mesa: terraza,
        persona: DIEGO,
        cap: MESERO,
        asignaciones,
        asistencias: dentro(7),
      }),
    ).toBe(false);
  });

  it('sí toca la suya', () => {
    expect(
      puedeTocarMesa({
        mesa: { zona: 'Salón' },
        persona: DIEGO,
        cap: MESERO,
        asignaciones,
      }),
    ).toBe(true);
  });

  it('la zona sin mesero, o con su mesero fuera, la toca cualquiera', () => {
    expect(
      puedeTocarMesa({
        mesa: { zona: 'Patio' },
        persona: DIEGO,
        cap: MESERO,
        asignaciones,
      }),
    ).toBe(true);
    expect(
      puedeTocarMesa({
        mesa: terraza,
        persona: DIEGO,
        cap: MESERO,
        asignaciones,
      }),
    ).toBe(true);
  });

  it('quien no se limita toca todo, y un rol sin el flag tampoco se limita', () => {
    const args = {
      mesa: terraza,
      persona: DIEGO,
      asignaciones,
      asistencias: dentro(7),
    };
    expect(puedeTocarMesa({ ...args, cap: { limita_a_su_zona: false } })).toBe(
      true,
    );
    expect(puedeTocarMesa({ ...args, cap: {} })).toBe(true);
  });
});

describe('pasar y regresar zonas', () => {
  it('Diego se va a comer: sus zonas a Juan, y al volver, de regreso', () => {
    const asignaciones = { Salón: 2, Patio: 2, Terraza: 7 };
    const p = pasarZonas({ asignaciones, deId: 2, aId: 7 });
    expect(p.asignaciones).toEqual({ Salón: 7, Patio: 7, Terraza: 7 });
    expect(p.prestadas).toEqual({ Salón: 2, Patio: 2 });
    expect(p.pasadas).toEqual(['Salón', 'Patio']);

    const r = regresarZonas({ ...p, duenoId: 2 });
    expect(r.asignaciones).toEqual(asignaciones);
    expect(r.prestadas).toEqual({});
  });

  it('si luego se va a comer Juan, las de Diego siguen siendo de Diego', () => {
    const p1 = pasarZonas({
      asignaciones: { Salón: 2, Terraza: 7 },
      deId: 2,
      aId: 7,
    });
    const p2 = pasarZonas({ ...p1, deId: 7, aId: 9 });
    expect(p2.asignaciones).toEqual({ Salón: 9, Terraza: 9 });
    expect(p2.prestadas).toEqual({ Salón: 2, Terraza: 7 });
  });

  it('pasarse a sí mismo no cambia nada', () => {
    expect(
      pasarZonas({ asignaciones: { Salón: 2 }, deId: 2, aId: 2 }).pasadas,
    ).toEqual([]);
  });
});

describe('ordenarPorZonaPropia', () => {
  it('lo suyo arriba, conservando el orden', () => {
    const mesas = [
      { n: 1, z: 'a' },
      { n: 2, z: 'b' },
      { n: 3, z: 'a' },
    ];
    expect(
      ordenarPorZonaPropia(mesas, (m) => m.z === 'b').map((m) => m.n),
    ).toEqual([2, 1, 3]);
  });
});

describe('la misma zona escrita distinto (H73)', () => {
  const mesas = [
    { id: 1, zona: 'Salon 1' },
    { id: 2, zona: 'Salon 1' },
    { id: 3, zona: ' SALÓN  1' },
    { id: 4, zona: 'Salón 2' },
  ];

  it('la encuentra sin mirar acentos, mayúsculas ni espacios; la más usada primero', () => {
    expect(otrasEscrituras('Salón 1', mesas)).toEqual([
      { zona: 'Salon 1', mesas: 2 },
      { zona: ' SALÓN  1', mesas: 1 },
    ]);
  });

  it('otra zona, o la misma escrita igual, no preguntan', () => {
    expect(otrasEscrituras('Terraza', mesas)).toEqual([]);
    expect(otrasEscrituras('Salón 2', mesas)).toEqual([]);
  });

  it('el mesero y su préstamo siguen a la zona que cambió de escritura', () => {
    expect(
      alinearZonas({
        asignaciones: { 'Salon 1': 3, Terraza: 5 },
        prestadas: { 'Salon 1': 2 },
        zonas: ['Salón 1', 'Terraza'],
      }),
    ).toEqual({
      asignaciones: { 'Salón 1': 3, Terraza: 5 },
      prestadas: { 'Salón 1': 2 },
      cambio: true,
    });
  });

  it('si la que queda ya tenía mesero, manda el suyo, sin el préstamo ajeno', () => {
    expect(
      alinearZonas({
        asignaciones: { 'Salon 1': 3, 'Salón 1': 7 },
        prestadas: { 'Salon 1': 2 },
        zonas: ['Salón 1'],
      }),
    ).toEqual({ asignaciones: { 'Salón 1': 7 }, prestadas: {}, cambio: true });
  });

  it('una zona sin mesas que no se parece a ninguna se queda como estaba', () => {
    expect(
      alinearZonas({ asignaciones: { Jardín: 3 }, zonas: ['Terraza'] }),
    ).toEqual({ asignaciones: { Jardín: 3 }, prestadas: {}, cambio: false });
  });

  it('renombrada con la caja cerrada, el turno nuevo la hereda ya con su nombre', () => {
    expect(
      asignacionesParaTurnoNuevo({
        turnos: [{ asignaciones_zona: { 'Salon 1': 3 } }],
        zonas: ['Salón 1'],
      }),
    ).toEqual({ 'Salón 1': 3 });
  });
});
