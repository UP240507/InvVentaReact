import { describe, expect, it } from 'vitest';
import { acomodarMenu, LO_MAS_VENDIDO, TODAS } from './OrdenDelPos';

const menu = [
  { id: 1, nombre: 'Agua', categoria: 'Bebidas' },
  { id: 2, nombre: 'Pozole', categoria: 'Platillos' },
  { id: 3, nombre: 'Enchiladas', categoria: 'Platillos' },
  { id: 4, nombre: 'Flan', categoria: 'Postres' },
  { id: 5, nombre: 'Suelto', categoria: null },
];
const fila = (mas = {}) => ({
  carta: 'todo',
  productos: ['3', '1', '2'],
  categorias: ['Platillos', 'Bebidas'],
  arranco: true,
  ...mas,
});
const ids = (l) => l.map((p) => p.id);

describe('acomodarMenu', () => {
  it('abre en lo más vendido, luego las categorías y al final Todas', () => {
    const r = acomodarMenu({ menu, filas: [fila()], orden: 'ventas' });
    expect(r.pestanas).toEqual([
      LO_MAS_VENDIDO,
      'Platillos',
      'Bebidas',
      'Postres',
      'Sin Categoría',
      TODAS,
    ]);
    expect(r.activa).toBe(LO_MAS_VENDIDO);
    expect(ids(r.enPantalla)).toEqual([3, 1, 2]);
  });

  it('el selector ordena lo de dentro, no lo más vendido', () => {
    const con = (orden, elegida) =>
      acomodarMenu({ menu, filas: [fila()], orden, elegida });
    expect(ids(con('alfabetico').enPantalla)).toEqual([3, 1, 2]);
    expect(ids(con('ventas', 'Platillos').enPantalla)).toEqual([3, 2]);
    expect(ids(con('ventas', TODAS).enPantalla)).toEqual([3, 1, 2, 4, 5]);
    expect(ids(con('alfabetico', TODAS).enPantalla)).toEqual([1, 3, 4, 2, 5]);
    expect(con('alfabetico').pestanas.slice(1, 4)).toEqual([
      'Bebidas',
      'Platillos',
      'Postres',
    ]);
  });

  it('sin arrancar abre en la que eligió el dueño, o en la primera', () => {
    const filas = [fila({ arranco: false })];
    const r = acomodarMenu({
      menu,
      filas,
      orden: 'ventas',
      inicial: 'Postres',
    });
    expect(r.pestanas).not.toContain(LO_MAS_VENDIDO);
    expect(r.activa).toBe('Postres');
    expect(
      acomodarMenu({ menu, filas, orden: 'ventas', inicial: 'Ya no existe' })
        .activa,
    ).toBe('Platillos');
    expect(acomodarMenu({ menu, filas: [], orden: 'ventas' }).activa).toBe(
      'Bebidas',
    );
    expect(acomodarMenu({ menu: [], filas: [], orden: 'ventas' }).activa).toBe(
      TODAS,
    );
  });

  it('cada carta lee la suya', () => {
    const filas = [
      fila(),
      fila({ carta: 'vespertino', productos: ['4'], categorias: [] }),
    ];
    const de = (franja) =>
      acomodarMenu({ menu, filas, franja, orden: 'ventas' });
    expect(ids(de('vespertino').enPantalla)).toEqual([4]);
    expect(de('matutino').pestanas).not.toContain(LO_MAS_VENDIDO);
  });

  it('la tocada que ya no está no deja la pantalla vacía', () => {
    const r = acomodarMenu({
      menu,
      filas: [fila()],
      orden: 'ventas',
      elegida: 'Desayunos',
    });
    expect(r.activa).toBe(LO_MAS_VENDIDO);
    expect(
      acomodarMenu({ menu, filas: [], elegida: 'Sin Categoría' }).enPantalla,
    ).toHaveLength(1);
  });

  it('un producto borrado no deja hueco', () => {
    const filas = [fila({ productos: ['99', '3'] })];
    expect(
      ids(acomodarMenu({ menu, filas, orden: 'ventas' }).enPantalla),
    ).toEqual([3]);
  });
});
