import { describe, it, expect } from 'vitest';
import {
  partirPorEstacion,
  estacionesDeRonda,
  estacionesQuePurga,
  puedePurgar,
} from './Estaciones';
import { unidadesDeRonda, quitarRondaDeCuenta } from './Entregas';

const ronda = (items) => ({ id: 'CMD-1', folio: 'F-1', mesa_id: 'm1', items });
const taco = {
  id: 't',
  linea_id: 't',
  nombre: 'Tacos',
  cantidad: 2,
  destino: 'Cocina',
};
const jugo = {
  id: 'j',
  linea_id: 'j',
  nombre: 'Jugo',
  cantidad: 1,
  destino: 'Barra',
};
// El Desayuno Mexicano de AZUL: jugo a barra, chilaquiles a cocina.
const desayuno = [
  {
    id: 'd::1',
    linea_id: 'd',
    unidades_linea: 1,
    nombre: 'Jugo',
    cantidad: 1,
    destino: 'Barra',
  },
  {
    id: 'd::2',
    linea_id: 'd',
    unidades_linea: 1,
    nombre: 'Chilaquiles',
    cantidad: 1,
    destino: 'Cocina',
  },
];
let n = 0;
const nuevoId = () => `CMD-N${++n}`;

describe('partirPorEstacion', () => {
  it('una sola estación: la misma ronda, sin tocar', () => {
    const r = ronda([taco]);
    expect(partirPorEstacion(r, nuevoId)).toEqual([r]);
  });

  it('cocina y barra: dos rondas con el mismo folio, ids distintos', () => {
    const partes = partirPorEstacion(ronda([taco, jugo]), nuevoId);
    expect(partes).toHaveLength(2);
    expect(partes.map(estacionesDeRonda)).toEqual([['Cocina'], ['Barra']]);
    expect(partes[0].id).toBe('CMD-1');
    expect(partes[1].id).not.toBe('CMD-1');
    expect(partes.every((p) => p.folio === 'F-1')).toBe(true);
  });

  it('el paquete partido: lo cuenta sólo la parte de la cocina', () => {
    const partes = partirPorEstacion(ronda(desayuno), nuevoId);
    const barra = partes.find((p) => estacionesDeRonda(p)[0] === 'Barra');
    const cocina = partes.find((p) => estacionesDeRonda(p)[0] === 'Cocina');
    expect([...unidadesDeRonda(barra)]).toEqual([]);
    expect([...unidadesDeRonda(cocina)]).toEqual([['d', 1]]);
  });

  it('purgar el jugo no toca la cuenta; purgar los chilaquiles saca el paquete', () => {
    const cuenta = [
      { id: 'd', nombre: 'Desayuno', cantidad: 1, cantidad_enviada: 1 },
    ];
    const partes = partirPorEstacion(ronda(desayuno), nuevoId);
    const barra = partes.find((p) => estacionesDeRonda(p)[0] === 'Barra');
    const cocina = partes.find((p) => estacionesDeRonda(p)[0] === 'Cocina');
    expect(quitarRondaDeCuenta(cuenta, barra).lineas).toBe(cuenta);
    expect(quitarRondaDeCuenta(cuenta, cocina).lineas).toEqual([]);
  });

  it('sin estación es cocina', () => {
    const sinDestino = { ...taco, destino: undefined };
    expect(partirPorEstacion(ronda([sinDestino, jugo]), nuevoId)).toHaveLength(
      2,
    );
  });
});

describe('quién purga qué', () => {
  const chef = { purga_kds: true, purga_estaciones: ['Cocina'] };
  const gerente = { purga_estaciones: ['Barra'] };
  const viejo = { purga_kds: true }; // rol de la 0.3.7, sin la migración
  const deCocina = ronda([taco]);
  const deBarra = ronda([jugo]);
  const mezclada = ronda([taco, jugo]); // de antes de partir

  it('cada quien su estación', () => {
    expect(puedePurgar(chef, [deCocina])).toBe(true);
    expect(puedePurgar(chef, [deBarra])).toBe(false);
    expect(puedePurgar(gerente, [deBarra])).toBe(true);
    expect(puedePurgar(gerente, [deCocina])).toBe(false);
  });
  it('una ronda mezclada pide las dos estaciones', () => {
    expect(puedePurgar(chef, [mezclada])).toBe(false);
    expect(puedePurgar(gerente, [mezclada])).toBe(false);
  });
  it('sin la migración, purga_kds purga todo como en la 0.3.7', () => {
    expect(estacionesQuePurga(viejo)).toBe('todas');
    expect(puedePurgar(viejo, [mezclada])).toBe(true);
  });
  it('lista vacía no purga nada', () => {
    expect(
      puedePurgar({ purga_kds: true, purga_estaciones: [] }, [deCocina]),
    ).toBe(false);
    expect(puedePurgar({}, [deCocina])).toBe(false);
  });
});
