// La mesa abierta y la subida de precios (H57): lo ya pedido conserva su
// precio y lo que se pide después entra aparte, al nuevo.
import { describe, it, expect } from 'vitest';
import { sumarAlCarrito, lineaAlPrecioDeHoy } from './PrecioDeLinea';
import { claveDe, destinoDeLinea } from './IdDeLinea';
import { repartirPorNota } from './Modificadores';

const agua = (precio) => ({
  id: 7,
  nombre: 'Agua',
  precio,
  precio_venta: precio,
});

describe('sumarAlCarrito', () => {
  it('al mismo precio se junta, como siempre, y conserva el id', () => {
    const c = sumarAlCarrito(sumarAlCarrito([], agua(34)), agua(34));
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ id: 7, cantidad: 2 });
  });

  it('con otro precio abre su línea, que sabe de qué receta es', () => {
    let c = sumarAlCarrito([], agua(34));
    c = sumarAlCarrito(c, agua(38));
    c = sumarAlCarrito(c, agua(38));
    expect(c.map((l) => [l.precio, l.cantidad])).toEqual([
      [34, 1],
      [38, 2],
    ]);
    expect(c[1].receta_id).toBe(7);
    expect(claveDe(c[1].id)).toBe('7');
    expect(new Set(c.map((l) => l.id)).size).toBe(2);
  });

  it('tres precios en la misma mesa son tres líneas', () => {
    const c = [34, 38, 40.5].reduce((x, p) => sumarAlCarrito(x, agua(p)), []);
    expect(new Set(c.map((l) => l.id)).size).toBe(3);
    expect(sumarAlCarrito(c, agua(38))[1].cantidad).toBe(2);
  });

  it('si la línea vieja ya se fue, la nueva usa el id de siempre', () => {
    expect(destinoDeLinea([], agua(38))).toEqual({ id: 7, existe: false });
  });
});

describe('lineaAlPrecioDeHoy', () => {
  const recetas = [{ id: 7, nombre: 'Agua', precio_venta: 38 }];
  it('null si el precio no cambió o la receta ya no está', () => {
    expect(lineaAlPrecioDeHoy(agua(38), { recetas })).toBeNull();
    expect(lineaAlPrecioDeHoy(agua(34), { recetas: [] })).toBeNull();
  });

  it('al precio de hoy, sin heredar lo enviado ni el descuento', () => {
    const l = { ...agua(34), cantidad: 3, cantidad_enviada: 3, descuento: {} };
    expect(lineaAlPrecioDeHoy(l, { recetas })).toMatchObject({
      precio: 38,
      precio_venta: 38,
      receta_id: 7,
      cantidad_enviada: 0,
      descuento: null,
    });
  });

  it('también cuando lo que subió fue el extra', () => {
    const r = [{ ...recetas[0], grupos_modificadores: [70] }];
    const mods = (p) => [
      {
        id: 70,
        nombre: 'Café',
        tipo: 'multiple',
        opciones: [{ id_opcion: 1, nombre: 'Doble', precio_extra: p }],
      },
    ];
    const linea = {
      ...agua(50),
      id: '7::70:1',
      receta_id: 7,
      precio_base: 38,
      precio_extras: 12,
      seleccion_mods: { 70: ['1'] },
      modificadores: [{ nombre: 'Doble', precio_extra: 12 }],
    };
    expect(
      lineaAlPrecioDeHoy(linea, { recetas: r, modificadores: mods(12) }),
    ).toBeNull();
    expect(
      lineaAlPrecioDeHoy(linea, { recetas: r, modificadores: mods(14) }),
    ).toMatchObject({ precio: 52, precio_extras: 14, precio_base: 38 });
  });
});

it('partir por nota no junta unidades de precios distintos', () => {
  const carrito = [
    { ...agua(34), id: 'nota', cantidad: 1, cantidad_enviada: 0 },
    { ...agua(38), id: 'otra', cantidad: 1, cantidad_enviada: 0 },
  ];
  const r = repartirPorNota(carrito, {
    lineaId: 'otra',
    lineId: 'nota',
    base: agua(38),
  });
  expect(r.map((l) => [l.precio, l.cantidad])).toEqual([
    [34, 1],
    [38, 1],
  ]);
});
