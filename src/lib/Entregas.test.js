// src/lib/Entregas.test.js
// Lo enviado de cada línea, partido en entregado, listo y en cocina (0.3.7).
// Ver el encabezado de `Entregas.js`.
import { describe, it, expect } from 'vitest';
import {
  entregadas,
  rondasVivasDeMesa,
  unidadesDeRonda,
  familiaDeLinea,
  marcarEntregada,
  estadoDeLineas,
  repartirEntregadas,
  bloqueoDeTraspaso,
  quitarRondaDeCuenta,
  cancelarRondasEnMesas,
} from './Entregas';

const ronda = (items, extra = {}) => ({
  id: 'r1',
  mesa_id: 11,
  estado: 'preparando',
  items,
  ...extra,
});

describe('unidadesDeRonda', () => {
  it('cuenta por línea, con el linea_id del artículo', () => {
    const r = ronda([
      { id: '4', linea_id: '4', cantidad: 2 },
      { id: '9', linea_id: '9', cantidad: 1 },
    ]);
    expect(Object.fromEntries(unidadesDeRonda(r))).toEqual({ 4: 2, 9: 1 });
  });

  it('el paquete cuenta paquetes, no componentes', () => {
    // Dos desayunos: 2 cafés y 2 chilaquiles van a dos estaciones.
    const r = ronda([
      { id: 'p::1', linea_id: 'p', unidades_linea: 2, cantidad: 2 },
      { id: 'p::2', linea_id: 'p', unidades_linea: 2, cantidad: 2 },
    ]);
    expect(unidadesDeRonda(r).get('p')).toBe(2);
  });

  it('un paquete sólo está listo cuando lo están todos sus componentes', () => {
    const r = ronda([
      { linea_id: 'p', unidades_linea: 1, estado: 'listo' },
      { linea_id: 'p', unidades_linea: 1, estado: 'pendiente' },
    ]);
    expect(unidadesDeRonda(r, { listas: true }).has('p')).toBe(false);
  });

  it('una ronda de antes de la 0.3.7, sin linea_id, usa el id del artículo', () => {
    const r = ronda([{ id: '4', cantidad: 2 }]);
    expect(unidadesDeRonda(r).get('4')).toBe(2);
  });
});

describe('familiaDeLinea', () => {
  it('la exacta primero, luego la cortesía y la cuenta aparte', () => {
    const lineas = [
      { id: '4#A-1' },
      { id: '40' }, // otro producto: no es de la familia del 4
      { id: '4::desc-x' },
      { id: '4' },
    ];
    expect(familiaDeLinea(lineas, '4').map((l) => l.id)).toEqual([
      '4',
      '4#A-1',
      '4::desc-x',
    ]);
  });

  it('una firma con modificador no se confunde con la de otro', () => {
    const lineas = [{ id: '7::3=30' }, { id: '7::3=31' }];
    expect(familiaDeLinea(lineas, '7::3=30').map((l) => l.id)).toEqual([
      '7::3=30',
    ]);
  });
});

describe('marcarEntregada', () => {
  it('marca lo de la ronda en su línea', () => {
    const carrito = [{ id: '4', cantidad: 3, cantidad_enviada: 2 }];
    const r = ronda([{ linea_id: '4', cantidad: 2 }]);
    expect(marcarEntregada(carrito, r)[0].cantidad_entregada).toBe(2);
  });

  it('nunca rebasa lo enviado: el invariante', () => {
    const carrito = [
      { id: '4', cantidad: 3, cantidad_enviada: 1, cantidad_entregada: 1 },
    ];
    const r = ronda([{ linea_id: '4', cantidad: 2 }]);
    // Ya estaba todo entregado: nada cambia, ni el arreglo.
    expect(marcarEntregada(carrito, r)).toBe(carrito);
  });

  it('si la línea se partió, llena la exacta y luego la parte', () => {
    // Dos jugos mandados juntos; después cortesía a uno. La ronda dice «4 ×2».
    const carrito = [
      { id: '4', cantidad: 1, cantidad_enviada: 1 },
      { id: '4::desc-x', cantidad: 1, cantidad_enviada: 1 },
    ];
    const r = ronda([{ linea_id: '4', cantidad: 2 }]);
    const out = marcarEntregada(carrito, r);
    expect(out.map((l) => l.cantidad_entregada)).toEqual([1, 1]);
  });

  it('lo que no encuentra línea se pierde, sin tocar las demás', () => {
    const carrito = [{ id: '9', cantidad: 1, cantidad_enviada: 1 }];
    const r = ronda([{ linea_id: '4', cantidad: 2 }]);
    expect(marcarEntregada(carrito, r)).toBe(carrito);
  });

  it('dos rondas de la misma línea suman', () => {
    let carrito = [{ id: '4', cantidad: 3, cantidad_enviada: 3 }];
    carrito = marcarEntregada(carrito, ronda([{ linea_id: '4', cantidad: 2 }]));
    carrito = marcarEntregada(carrito, ronda([{ linea_id: '4', cantidad: 1 }]));
    expect(carrito[0].cantidad_entregada).toBe(3);
  });
});

describe('estadoDeLineas', () => {
  it('los tres suman lo enviado: «Entregado 2 · Listo 1 · En cocina 1»', () => {
    const carrito = [
      { id: '4', cantidad: 5, cantidad_enviada: 4, cantidad_entregada: 2 },
    ];
    const vivas = [
      ronda([{ linea_id: '4', cantidad: 1, estado: 'listo' }], { id: 'a' }),
      ronda([{ linea_id: '4', cantidad: 1, estado: 'pendiente' }], { id: 'b' }),
    ];
    expect(estadoDeLineas(carrito, vivas).get('4')).toEqual({
      entregado: 2,
      listo: 1,
      enCocina: 1,
    });
  });

  it('sin la ronda en memoria, lo enviado sin entregar cuenta como en cocina', () => {
    const carrito = [{ id: '4', cantidad: 2, cantidad_enviada: 2 }];
    expect(estadoDeLineas(carrito, []).get('4')).toEqual({
      entregado: 0,
      listo: 0,
      enCocina: 2,
    });
  });

  it('lo listo nunca pasa de lo que falta por entregar', () => {
    const carrito = [
      { id: '4', cantidad: 2, cantidad_enviada: 2, cantidad_entregada: 2 },
    ];
    const vivas = [ronda([{ linea_id: '4', cantidad: 2, estado: 'listo' }])];
    expect(estadoDeLineas(carrito, vivas).get('4').listo).toBe(0);
  });
});

describe('rondasVivasDeMesa', () => {
  it('sólo las de la mesa y sin terminar', () => {
    const c = [
      { id: 1, mesa_id: 11, estado: 'preparando' },
      { id: 2, mesa_id: 11, estado: 'entregada' },
      { id: 3, mesa_id: 11, estado: 'cancelada' },
      { id: 4, mesa_id: 12, estado: 'preparando' },
    ];
    expect(rondasVivasDeMesa(c, '11').map((r) => r.id)).toEqual([1]);
  });
});

describe('repartirEntregadas y entregadas', () => {
  it('la parte que se va se lleva primero lo entregado', () => {
    expect(repartirEntregadas(2, 3)).toEqual({ parte: 2, resto: 0 });
  });

  it('pero no más de lo que esa parte tiene enviado', () => {
    expect(repartirEntregadas(2, 1)).toEqual({ parte: 1, resto: 1 });
    expect(repartirEntregadas(2, 0)).toEqual({ parte: 0, resto: 2 });
  });

  it('lo entregado de una línea vieja, sin el campo, es cero', () => {
    expect(entregadas({ cantidad_enviada: 2 })).toBe(0);
  });

  it('un dato malo no rebasa lo enviado', () => {
    expect(entregadas({ cantidad_enviada: 1, cantidad_entregada: 5 })).toBe(1);
  });
});

describe('bloqueoDeTraspaso', () => {
  it('lo que sigue en cocina no se mueve', () => {
    expect(bloqueoDeTraspaso({ entregado: 1, listo: 0, enCocina: 1 })).toBe(
      'en_cocina',
    );
  });
  it('lo listo sin entregar tampoco: primero se entrega', () => {
    expect(bloqueoDeTraspaso({ entregado: 0, listo: 1, enCocina: 0 })).toBe(
      'listo',
    );
  });
  it('lo entregado y lo que no se mandó sí', () => {
    expect(bloqueoDeTraspaso({ entregado: 2, listo: 0, enCocina: 0 })).toBe(
      null,
    );
    expect(bloqueoDeTraspaso(undefined)).toBe(null);
  });
});

describe('quitarRondaDeCuenta', () => {
  it('lo cancelado sale de la cuenta: de la cantidad y de lo enviado', () => {
    const carrito = [
      { id: '4', nombre: 'Jugo', cantidad: 3, cantidad_enviada: 2 },
    ];
    const { lineas, quitadas } = quitarRondaDeCuenta(
      carrito,
      ronda([{ linea_id: '4', cantidad: 2 }]),
    );
    expect(lineas[0]).toMatchObject({ cantidad: 1, cantidad_enviada: 0 });
    expect(quitadas).toEqual([{ nombre: 'Jugo', unidades: 2 }]);
  });

  it('la línea que queda en cero sale entera', () => {
    const carrito = [
      { id: '4', nombre: 'Jugo', cantidad: 1, cantidad_enviada: 1 },
      { id: '9', nombre: 'Agua', cantidad: 1 },
    ];
    const { lineas } = quitarRondaDeCuenta(
      carrito,
      ronda([{ linea_id: '4', cantidad: 1 }]),
    );
    expect(lineas.map((l) => l.id)).toEqual(['9']);
  });

  it('lo ya entregado se queda: se comió y se cobra', () => {
    // 3 enviados, 2 entregados; la ronda dice 3: sólo sale el que falta.
    const carrito = [
      {
        id: '4',
        nombre: 'Jugo',
        cantidad: 3,
        cantidad_enviada: 3,
        cantidad_entregada: 2,
      },
    ];
    const { lineas } = quitarRondaDeCuenta(
      carrito,
      ronda([{ linea_id: '4', cantidad: 3 }]),
    );
    expect(lineas[0]).toMatchObject({
      cantidad: 2,
      cantidad_enviada: 2,
      cantidad_entregada: 2,
    });
  });

  it('un paquete sale por paquetes, no por componentes', () => {
    const carrito = [
      { id: 'p', nombre: 'Desayuno', cantidad: 2, cantidad_enviada: 2 },
    ];
    const r = ronda([
      { linea_id: 'p', unidades_linea: 1, cantidad: 1 },
      { linea_id: 'p', unidades_linea: 1, cantidad: 1 },
    ]);
    expect(quitarRondaDeCuenta(carrito, r).lineas[0].cantidad).toBe(1);
  });

  it('si la ronda no encuentra su línea, la cuenta no cambia', () => {
    const carrito = [{ id: '9', nombre: 'Agua', cantidad: 1 }];
    const r = quitarRondaDeCuenta(
      carrito,
      ronda([{ linea_id: '4', cantidad: 1 }]),
    );
    expect(r.lineas).toBe(carrito);
    expect(r.quitadas).toEqual([]);
  });
});

describe('cancelarRondasEnMesas', () => {
  const mesa = (id, items, extra = {}) => ({
    id,
    nombre: String(id),
    estado: 'ocupada',
    orden_actual: { items, subtotal: 0, total: 0 },
    ...extra,
  });

  it('sólo cambia la mesa de la ronda purgada, no la de al lado', () => {
    // Chris, 30-nov: no nos interesa purgar la 12 por culpa de la 11.
    const once = mesa(11, [
      { id: '4', nombre: 'Jugo', precio: 40, cantidad: 2, cantidad_enviada: 2 },
    ]);
    const doce = mesa(12, [
      { id: '4', nombre: 'Jugo', precio: 40, cantidad: 1, cantidad_enviada: 1 },
    ]);
    const r = ronda([{ linea_id: '4', cantidad: 1 }], { mesa_id: 11 });
    const out = cancelarRondasEnMesas([once, doce], [r], {
      ivaRate: 0.16,
      preciosIncluyenIva: true,
    });
    expect(out).toHaveLength(1);
    expect(out[0].mesa.id).toBe(11);
    expect(out[0].mesa.orden_actual.items[0].cantidad).toBe(1);
    // El total se recalcula: un jugo de $40 con IVA incluido.
    expect(out[0].mesa.orden_actual.total).toBe(40);
  });

  it('avisa si la mesa ya tenía la cuenta impresa', () => {
    const m = mesa(
      11,
      [
        {
          id: '4',
          nombre: 'Jugo',
          precio: 40,
          cantidad: 1,
          cantidad_enviada: 1,
        },
      ],
      { estado: 'por_cobrar' },
    );
    m.orden_actual.folio = 'A-1';
    const r = ronda([{ linea_id: '4', cantidad: 1 }], { mesa_id: 11 });
    expect(cancelarRondasEnMesas([m], [r])[0].cuentaImpresa).toBe(true);
  });

  it('una ronda de mostrador no toca ninguna mesa', () => {
    const m = mesa(11, [{ id: '4', cantidad: 1, cantidad_enviada: 1 }]);
    const r = ronda([{ linea_id: '4', cantidad: 1 }], { mesa_id: null });
    expect(cancelarRondasEnMesas([m], [r])).toEqual([]);
  });
});
