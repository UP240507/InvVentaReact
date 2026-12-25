import { describe, it, expect } from 'vitest';
import {
  paraQuien,
  estaEscalado,
  recadosParaMi,
  textoDeRecado,
  escalaSeg,
} from './Recados';

const hoy = new Date().toISOString();
const dentro = (id) => [{ empleado_id: id, tipo: 'entrada', fecha_hora: hoy }];
const PATIO = { id: 'm4', nombre: 'Mesa 4', zona: 'Patio' };
const DIEGO = { id: 2, nombre: 'Diego', esEmpleado: true };
const GERENTE = { id: 9, nombre: 'Sairi', esEmpleado: true };
const MESERO = { limita_a_su_zona: true };
const ESCALADOS = { recibe_recados_escalados: true };
const T0 = Date.parse('2026-12-05T20:00:00Z');
const recado = (extra = {}) => ({
  id: 'r1',
  tipo: 'ordenar',
  para_id: 2,
  created_at: new Date(T0).toISOString(),
  ...extra,
});

describe('paraQuien', () => {
  it('va al mesero de la zona si está trabajando', () => {
    expect(
      paraQuien({
        mesa: PATIO,
        asignaciones: { Patio: 2 },
        asistencias: dentro(2),
      }),
    ).toBe(2);
  });
  it('sin entrada abierta, directo a los escalados', () => {
    expect(paraQuien({ mesa: PATIO, asignaciones: { Patio: 2 } })).toBeNull();
  });
  it('zona sin mesero, directo a los escalados', () => {
    expect(paraQuien({ mesa: PATIO, asignaciones: {} })).toBeNull();
  });
  it('pasada la medianoche sigue siendo suyo; a las 19 h ya no (H55)', () => {
    // Entró a las 18:00 del 24-dic; son las 0:30 del 25.
    const entrada = [
      { empleado_id: 2, tipo: 'entrada', fecha_hora: '2026-12-25T00:00:00Z' },
    ];
    const base = {
      mesa: PATIO,
      asignaciones: { Patio: 2 },
      asistencias: entrada,
    };
    expect(
      paraQuien({ ...base, ahora: new Date('2026-12-25T06:30:00Z') }),
    ).toBe(2);
    expect(
      paraQuien({ ...base, ahora: new Date('2026-12-25T19:00:01Z') }),
    ).toBeNull();
  });
});

describe('estaEscalado', () => {
  it('a los 2 minutos sin atender, sí; antes, no', () => {
    expect(estaEscalado(recado(), T0 + 119_000, 120)).toBe(false);
    expect(estaEscalado(recado(), T0 + 120_000, 120)).toBe(true);
  });
  it('atendido nunca se escala', () => {
    expect(estaEscalado(recado({ atendido_en: hoy }), T0 + 999_000, 120)).toBe(
      false,
    );
  });
  it('sin destinatario está escalado desde el principio', () => {
    expect(estaEscalado(recado({ para_id: null }), T0, 120)).toBe(true);
  });
});

describe('recadosParaMi', () => {
  const base = { recados: [recado()], segundos: 120 };
  it('el mesero ve el suyo al momento', () => {
    expect(
      recadosParaMi({ ...base, persona: DIEGO, cap: MESERO, ahora: T0 }),
    ).toHaveLength(1);
  });
  it('el gerente no lo ve hasta que se escala', () => {
    const p = { ...base, persona: GERENTE, cap: ESCALADOS };
    expect(recadosParaMi({ ...p, ahora: T0 + 60_000 })).toHaveLength(0);
    expect(recadosParaMi({ ...p, ahora: T0 + 120_000 })).toHaveLength(1);
  });
  it('escalado, el mesero lo sigue viendo', () => {
    expect(
      recadosParaMi({
        ...base,
        persona: DIEGO,
        cap: MESERO,
        ahora: T0 + 999_000,
      }),
    ).toHaveLength(1);
  });
  it('quien no recibe escalados no ve el recado de otro', () => {
    const otro = { id: 7, esEmpleado: true };
    expect(
      recadosParaMi({
        ...base,
        persona: otro,
        cap: MESERO,
        ahora: T0 + 999_000,
      }),
    ).toHaveLength(0);
  });
  it('el dueño (usuarios) no recibe el recado del staff con su mismo id', () => {
    const dueno = { id: 2, nombre: 'Chris' };
    expect(
      recadosParaMi({ ...base, persona: dueno, cap: {}, ahora: T0 }),
    ).toHaveLength(0);
  });
  it('atendido desaparece; de otro turno no se ve', () => {
    expect(
      recadosParaMi({
        recados: [
          recado({ atendido_en: hoy }),
          recado({ id: 'r2', turno_id: 'viejo' }),
        ],
        segundos: 120,
        persona: DIEGO,
        cap: MESERO,
        ahora: T0,
        turnoId: 'hoy',
      }),
    ).toHaveLength(0);
  });
});

describe('textoDeRecado y escalaSeg', () => {
  it('fijo, fijo con nota, o libre', () => {
    expect(textoDeRecado({ tipo: 'cuenta' })).toBe('Pide la cuenta');
    expect(textoDeRecado({ tipo: 'falta', texto: 'salsa' })).toBe(
      'Le falta algo: salsa',
    );
    expect(textoDeRecado({ tipo: 'otro', texto: 'cumpleaños' })).toBe(
      'cumpleaños',
    );
  });
  it('sin dato o con basura, 120', () => {
    expect(escalaSeg({})).toBe(120);
    expect(escalaSeg({ recado_escala_seg: 5 })).toBe(120);
    expect(escalaSeg({ recado_escala_seg: 90 })).toBe(90);
  });
});
