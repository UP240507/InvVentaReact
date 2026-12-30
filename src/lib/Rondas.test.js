import { describe, it, expect } from 'vitest';
import {
  segundosDeGracia,
  llegoAEstacion,
  salioEnPapel,
  preguntarSiEstaLista,
  quitarDeRonda,
  renglonesDeRonda,
  sePuedeRegresar,
  rondaLista,
} from './Rondas';
import { construirItemsComanda, construirDeltasStock } from './Inventario';
import { partirPorEstacion } from './Estaciones';
import { quitarRondaDeCuenta } from './Entregas';

const T0 = Date.parse('2026-12-29T18:00:00Z');
const iso = (ms) => new Date(T0 + ms).toISOString();
const ronda = (extra = {}) => ({
  id: 'C1',
  folio: 'F1',
  mesa_id: 'm4',
  mesa: '4',
  estado: 'preparando',
  fecha_hora: iso(0),
  recibido_en: iso(400),
  items: [
    {
      id: 'a',
      linea_id: 'a',
      nombre: 'Chilaquiles',
      cantidad: 3,
      estado: 'pendiente',
      insumos: [{ productoId: 1, cantidad: 100 }],
    },
  ],
  ...extra,
});

describe('desde cuándo corre el tiempo', () => {
  it('con pantalla, desde que la base la recibió', () => {
    expect(llegoAEstacion(ronda(), 'sin_nube', T0 + 5000)).toBe(T0 + 400);
    expect(segundosDeGracia(ronda(), 'sin_nube', T0 + 400)).toBe(60);
    expect(segundosDeGracia(ronda(), 'sin_nube', T0 + 60_399)).toBe(1);
    expect(segundosDeGracia(ronda(), 'sin_nube', T0 + 60_400)).toBe(0);
  });

  it('si subió diez minutos tarde, cuenta el papel y no la subida', () => {
    const tarde = ronda({ recibido_en: iso(600_000) });
    expect(salioEnPapel(tarde, 'sin_nube')).toBe(true);
    expect(segundosDeGracia(tarde, 'sin_nube', T0 + 600_000)).toBe(0);
  });

  it('sin subir y sin papel nadie la tiene: se puede regresar', () => {
    const fuera = ronda({ recibido_en: null });
    expect(llegoAEstacion(fuera, 'nunca', T0 + 600_000)).toBe(null);
    expect(segundosDeGracia(fuera, 'nunca', T0 + 600_000)).toBe(60);
    expect(segundosDeGracia(fuera, 'sin_nube', T0 + 600_000)).toBe(0);
  });

  it('con «siempre» el papel sale al mandar', () => {
    expect(llegoAEstacion(ronda(), 'siempre')).toBe(T0);
    expect(salioEnPapel(ronda(), 'siempre')).toBe(true);
    expect(salioEnPapel(ronda(), 'sin_nube')).toBe(false);
  });

  it('se acaba si la estación marcó algo, y Mostrador no tiene', () => {
    const marcada = ronda();
    marcada.items[0].estado = 'listo';
    expect(segundosDeGracia(marcada, 'sin_nube', T0 + 1000)).toBe(0);
    expect(
      segundosDeGracia(ronda({ mesa_id: null }), 'sin_nube', T0 + 1000),
    ).toBe(0);
  });
});

describe('el seguro de los minutos', () => {
  const conf = {
    imprimir_comandas: 'sin_nube',
    confirmar_listo_min: { Cocina: 3 },
  };
  it('pregunta antes de los 3 minutos y después no', () => {
    expect(preguntarSiEstaLista(ronda(), conf, 'Cocina', T0 + 61_000)).toBe(1);
    expect(preguntarSiEstaLista(ronda(), conf, 'Cocina', T0 + 180_399)).toBe(2);
    expect(preguntarSiEstaLista(ronda(), conf, 'Cocina', T0 + 180_400)).toBe(
      null,
    );
  });
  it('la Barra no pregunta nunca', () => {
    expect(preguntarSiEstaLista(ronda(), conf, 'Barra', T0 + 1000)).toBe(null);
  });
});

describe('quitar de una ronda', () => {
  it('cancelar 1 de 3 deja 2, y dice qué salió y qué se había gastado', () => {
    const r = quitarDeRonda(
      ronda(),
      [],
      { a: 1 },
      { motivo: 'x', destino: 'Merma' },
    );
    expect(r.rondas).toHaveLength(1);
    expect(r.rondas[0].estado).toBe('preparando');
    expect(r.rondas[0].items[0].cantidad).toBe(2);
    expect(r.rondas[0].items[0].canceladas[0]).toMatchObject({
      unidades: 1,
      destino: 'Merma',
    });
    expect(r.insumos).toEqual([{ productoId: 1, cantidad: 100 }]);
    const cuenta = [
      { id: 'a', nombre: 'Chilaquiles', cantidad: 3, cantidad_enviada: 3 },
    ];
    expect(quitarRondaDeCuenta(cuenta, r.salen).lineas[0].cantidad).toBe(2);
  });

  it('quitar todo cancela la ronda', () => {
    const r = quitarDeRonda(ronda(), [], null, { motivo: 'se fueron' });
    expect(r.rondas[0]).toMatchObject({
      estado: 'cancelada',
      motivo_cancelacion: 'se fueron',
    });
  });

  it('nunca quita más de lo que hay', () => {
    expect(quitarDeRonda(ronda(), [], { a: 9 }).nombres[0].unidades).toBe(3);
  });

  it('cancelar lo único pendiente deja lista la ronda', () => {
    const c = ronda();
    c.items.push({
      id: 'b',
      linea_id: 'b',
      nombre: 'Sopes',
      cantidad: 1,
      estado: 'listo',
    });
    const r = quitarDeRonda(c, [], { a: 3 });
    expect(rondaLista(r.rondas[0])).toBe(true);
  });

  it('una ronda de antes de la 0.3.21 no trae insumos, y lo dice', () => {
    const c = ronda();
    delete c.items[0].insumos;
    const r = quitarDeRonda(c, [], null);
    expect(r).toMatchObject({ insumos: [], sinInsumos: true });
  });
});

describe('el paquete partido entre cocina y barra', () => {
  const recetas = [
    {
      id: 10,
      nombre: 'Jugo',
      categoria: 'Bebidas',
      insumos: [{ productoId: 1, cantidad: 200 }],
    },
    {
      id: 11,
      nombre: 'Chilaquiles',
      categoria: 'Platos',
      insumos: [
        { productoId: 2, cantidad: 0.333 },
        { productoId: 1, cantidad: 5 },
      ],
    },
  ];
  const linea = {
    id: 'p',
    nombre: 'Desayuno',
    cantidad: 2,
    tipo: 'paquete',
    componentes: [
      { recetaId: 10, cantidad: 1 },
      { recetaId: 11, cantidad: 2 },
    ],
    insumos: [
      { productoId: 1, cantidad: 210 },
      { productoId: 2, cantidad: 0.666 },
    ],
  };
  const suelta = {
    id: 's',
    nombre: 'Jugo',
    cantidad: 1,
    categoria: 'Bebidas',
    insumos: recetas[0].insumos,
  };
  const partes = (sus = {}) => {
    let n = 1;
    return partirPorEstacion(
      {
        ...ronda(),
        items: construirItemsComanda(
          [linea, suelta],
          recetas,
          { Bebidas: 'Barra' },
          sus,
        ),
      },
      () => `C${++n}`,
    );
  };

  it('lo que guardan las partes suma lo mismo que hoy se descuenta', () => {
    const sus = { 2: 99 };
    const total = new Map();
    for (const p of partes(sus)) {
      for (const it of p.items)
        for (const ins of it.insumos)
          total.set(
            ins.productoId,
            (total.get(ins.productoId) || 0) + ins.cantidad * it.cantidad,
          );
    }
    const hoy = construirDeltasStock([linea, suelta], sus);
    expect(hoy.length).toBe(2);
    for (const d of hoy)
      expect(total.get(d.productoId)).toBeCloseTo(d.cantidad, 3);
  });

  it('cancelar un paquete desde cualquiera de las dos lo quita de ambas', () => {
    const [a, b] = partes();
    for (const [desde, otra] of [
      [a, b],
      [b, a],
    ]) {
      const r = quitarDeRonda(desde, [a, b], { p: 1 });
      expect(r.rondas).toHaveLength(2);
      expect(r.salen.items).toEqual([{ linea_id: 'p', cantidad: 1 }]);
      const de = (id) =>
        r.rondas.flatMap((x) => x.items).find((i) => i.id === id);
      expect(de('p::10').cantidad).toBe(1);
      expect(de('p::11').cantidad).toBe(2);
      expect(de('s').cantidad).toBe(1);
      expect(otra.items[0].canceladas).toBeUndefined();
      expect(
        renglonesDeRonda(desde, [a, b]).find((x) => x.linea === 'p'),
      ).toMatchObject({ unidades: 2, nombre: 'Desayuno' });
    }
  });

  it('no se regresa medio: si la otra parte ya se marcó, ninguna', () => {
    const [a, b] = partes();
    expect(sePuedeRegresar(a, [a, b], 'sin_nube', T0 + 1000)).toBe(true);
    b.items[0] = { ...b.items[0], estado: 'listo' };
    expect(sePuedeRegresar(a, [a, b], 'sin_nube', T0 + 1000)).toBe(false);
  });
});
