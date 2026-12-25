// La cuenta de la subida de precios (25-dic). Lo que se defiende: ningún precio
// baja, medio peso sube, y lo que se manda a la base es lo que se ve.
import { describe, it, expect } from 'vitest';
import {
  PORCENTAJE,
  PESOS,
  aCentavos,
  precioNuevo,
  textoDeRegla,
  gruposDeSubida,
  calcularSubida,
  nombreDeCambio,
} from './SubidaPrecios';

const pct = (valor) => ({ modo: PORCENTAJE, valor });
const pesos = (valor) => ({ modo: PESOS, valor });

describe('precioNuevo', () => {
  it('el porcentaje queda al peso, y medio peso sube', () => {
    expect(precioNuevo(3400, pct('8'))).toBe(3700); // 36.72
    expect(precioNuevo(5000, pct('5'))).toBe(5300); // 52.50
    expect(precioNuevo(3000, pct('8'))).toBe(3200); // 32.40
    expect(precioNuevo(10000, pct('7.25'))).toBe(10700);
  });

  it('en pesos se suma tal cual, sin redondear', () => {
    expect(precioNuevo(3450, pesos('2.50'))).toBe(3700);
    expect(precioNuevo(3425, pesos('3'))).toBe(3725);
  });

  it('nunca baja: ni por redondeo ni con una regla vacía o negativa', () => {
    // $34.40 más 0.1% da 34.43, que al peso sería $34.
    expect(precioNuevo(3440, pct('0.1'))).toBe(3440);
    for (const v of ['', '0', '-5', 'x', null]) {
      expect(precioNuevo(3440, pct(v))).toBe(3440);
      expect(precioNuevo(3440, pesos(v))).toBe(3440);
    }
    for (let c = 100; c <= 30000; c += 37) {
      for (const p of [0.5, 1, 3, 8, 12.5]) {
        expect(precioNuevo(c, pct(p))).toBeGreaterThanOrEqual(c);
      }
    }
  });
});

it('la regla se escribe como la diría el dueño', () => {
  expect(textoDeRegla(pct('8'))).toBe('8%');
  expect(textoDeRegla(pct('7,5'))).toBe('7.5%');
  expect(textoDeRegla(pesos('3'))).toBe('$3');
  expect(textoDeRegla(pct(''))).toBe('');
});

it('aCentavos: vacío o texto no es cero', () => {
  expect(aCentavos('')).toBeNull();
  expect(aCentavos('abc')).toBeNull();
  expect(aCentavos('34,5')).toBe(3450);
});

const RECETAS = [
  { id: 1, nombre: 'Tacos', categoria: 'Platillos', precio_venta: 95 },
  {
    id: 2,
    nombre: 'Agua',
    categoria: 'Bebidas',
    precio_venta: 34,
    precio_vespertino: 40,
  },
  { id: 3, nombre: 'Café', categoria: 'Bebidas', precio_venta: '30.00' },
  {
    id: 4,
    nombre: 'Viejo',
    categoria: 'Bebidas',
    precio_venta: 9,
    activo: false,
  },
  { id: 5, nombre: 'Cortesía', categoria: 'Bebidas', precio_venta: 0 },
  { id: 6, nombre: 'Suelto', categoria: '', precio_venta: 10 },
];
const MODS = [
  {
    id: 70,
    nombre: 'Café',
    opciones: [
      { id_opcion: 1, nombre: 'Carga doble', precio_extra: 14 },
      { id_opcion: 2, nombre: 'Sin azúcar', precio_extra: '' },
    ],
  },
  {
    id: 71,
    nombre: 'Apagado',
    activo: false,
    opciones: [{ id_opcion: 1, nombre: 'X', precio_extra: 5 }],
  },
];
const CONF = { categorias: ['Bebidas', 'Platillos'] };
const armar = (extra = {}) =>
  gruposDeSubida({
    recetas: RECETAS,
    modificadores: MODS,
    configuracion: CONF,
    ...extra,
  });
const nombres = (gs) =>
  gs.map((g) => [g.titulo, g.productos.map((p) => p.nombre)]);

describe('gruposDeSubida', () => {
  it('por categoría, en el orden del menú, sin archivados ni gratis', () => {
    const gs = nombres(armar());
    expect(gs.slice(0, 2)).toEqual([
      ['Bebidas', ['Agua', 'Café']],
      ['Platillos', ['Tacos']],
    ]);
    expect(gs.at(-1)[1]).toEqual(['Suelto']);
  });

  it('los extras sólo con el interruptor, al final y con precio', () => {
    expect(JSON.stringify(armar())).not.toContain('Carga doble');
    expect(nombres(armar({ conExtras: true })).at(-1)).toEqual([
      'Extras: Café',
      ['Carga doble'],
    ]);
  });
});

describe('calcularSubida', () => {
  it('mañana y tarde suben cada una sobre su precio', () => {
    const r = calcularSubida(armar(), pct('10'));
    expect(r.cambios.filter((c) => c.id === 2)).toEqual([
      {
        tipo: 'receta',
        id: 2,
        opcion: null,
        nombre: 'Agua',
        campo: 'precio_venta',
        antes: 34,
        despues: 37,
      },
      {
        tipo: 'receta',
        id: 2,
        opcion: null,
        nombre: 'Agua',
        campo: 'precio_vespertino',
        antes: 40,
        despues: 44,
      },
    ]);
    expect(r.productos).toBe(4);
    expect(r.cambios).toHaveLength(5);
  });

  it('lo corregido a mano manda aunque cambie la regla', () => {
    const mano = { 'receta/1/precio_venta': '99.5' };
    for (const v of ['3', '20', '']) {
      const t = calcularSubida(armar(), pct(v), mano).cambios.find(
        (c) => c.id === 1,
      );
      expect(t.despues).toBe(99.5);
    }
  });

  it('a mano más bajo que hoy, o vacío, no se puede aplicar', () => {
    for (const v of ['94.99', '', '-1']) {
      const mano = { 'receta/1/precio_venta': v };
      const r = calcularSubida(armar(), pct('8'), mano);
      expect(r.conError).toBe(1);
      expect(r.cambios.some((c) => c.id === 1)).toBe(false);
      // Fuera de la subida ya no estorba.
      const sin = calcularSubida(
        armar(),
        pct('8'),
        mano,
        new Set(['receta/1']),
      );
      expect(sin.conError).toBe(0);
    }
  });

  it('lo que no se palomea no va, y el resumen lo cuenta', () => {
    const r = calcularSubida(armar(), pct('10'), {}, new Set(['receta/2']));
    expect(r.cambios.some((c) => c.id === 2)).toBe(false);
    expect(r.grupos[0].entran).toBe(1);
    expect(r.grupos[0].promedio).toBeCloseTo(10);
  });

  it('manda el precio como está en la base, aunque traiga más decimales', () => {
    const gs = gruposDeSubida({
      recetas: [{ id: 9, nombre: 'Raro', precio_venta: 34.567 }],
    });
    expect(calcularSubida(gs, pct('10')).cambios[0]).toMatchObject({
      antes: 34.567,
      despues: 38,
    });
  });

  it('un extra viaja con su grupo y su opción', () => {
    const r = calcularSubida(armar({ conExtras: true }), pesos('1'));
    expect(r.cambios.at(-1)).toEqual({
      tipo: 'extra',
      id: 70,
      opcion: '1',
      nombre: 'Carga doble',
      campo: 'precio_extra',
      antes: 14,
      despues: 15,
    });
  });
});

it('nombreDeCambio distingue la tarde', () => {
  expect(nombreDeCambio({ nombre: 'Agua', campo: 'precio_vespertino' })).toBe(
    'Agua (tarde)',
  );
  expect(nombreDeCambio({ nombre: 'Agua', campo: 'precio_venta' })).toBe(
    'Agua',
  );
});
