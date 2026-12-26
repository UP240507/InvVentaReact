// La cuenta de una mesa (H42, 0.3.17).
import { describe, it, expect } from 'vitest';
import {
  conCuenta,
  conCobro,
  cuentaDeVenta,
  soltarCuenta,
  porConfirmar,
  confirmarLinea,
  atrasoDeCuenta,
  textoDeAtraso,
  separarVentas,
  ponerVentas,
  repetidosPendientes,
} from './Cuenta';

const cafe = { id: 7, nombre: 'Café', cantidad: 1, precio: 47 };
const orden = (extra = {}) => ({
  cuenta_id: 'c1',
  abierta_en: '2026-12-25T18:00:00Z',
  abierta_por: 'Diego',
  cobros: [],
  items: [cafe],
  total: 47,
  ...extra,
});

describe('La cuenta nace una vez y viaja entera', () => {
  it('conCuenta no cambia la que ya existe', () => {
    const o = orden();
    expect(conCuenta(o, { usuario: 'Otro' })).toBe(o);
    const nueva = conCuenta({ items: [cafe] }, { usuario: 'Diego' });
    expect(nueva.cuenta_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(nueva).toMatchObject({ abierta_por: 'Diego', cobros: [] });
    expect(nueva.items).toEqual([cafe]);
  });

  it('la venta lleva los cobros que este aparato ya conocía', () => {
    const o = conCobro(conCobro(orden(), { id: 1 }), { id: 2 });
    const mesa = { id: 3, comensales_reales: 4, orden_actual: o };
    expect(cuentaDeVenta(mesa, { folioParcial: 'F9' })).toEqual({
      cuenta_id: 'c1',
      cobros_previos: [1, 2],
      cuenta_folio: 'F9',
      mesa_abierta_en: o.abierta_en,
      mesa_abierta_por: 'Diego',
      comensales: 4,
    });
  });

  it('la venta que se lleva el folio impreso no se lo deja al resto', () => {
    const impresa = orden({ folio: 'A-1', impresiones: 3 });
    const queda = conCobro(impresa, { id: 1, folio: 'A-1' });
    expect(queda).not.toHaveProperty('folio');
    expect(queda).not.toHaveProperty('impresiones');
    expect(queda).toMatchObject({ cuenta_id: 'c1', cobros: [1] });
    // El papel parcial tiene su propio número: el de la mesa se queda.
    expect(conCobro(impresa, { id: 1, folio: 'A-2' })).toMatchObject({
      folio: 'A-1',
      impresiones: 3,
    });
  });

  it('en mostrador cada venta es otra cuenta', () => {
    expect(cuentaDeVenta(null).cuenta_id).not.toBe(
      cuentaDeVenta(null).cuenta_id,
    );
  });

  it('al soltar dice cuál soltó, y soltar dos veces no lo olvida', () => {
    const libre = soltarCuenta({
      id: 3,
      estado: 'ocupada',
      orden_actual: orden(),
    });
    expect(libre).toMatchObject({
      estado: 'libre',
      orden_actual: null,
      cuenta_soltada: 'c1',
    });
    expect(soltarCuenta(libre).cuenta_soltada).toBe('c1');
  });
});

describe('¿Este aparato va atrasado?', () => {
  const mesa = { id: 3, nombre: 'Mesa 3', orden_actual: orden() };
  const venta = { id: 90, usuario: 'Sairi', total: 47, fecha: 'x' };

  it('sin respuesta de la base no se detiene a nadie', () => {
    expect(atrasoDeCuenta(mesa, null)).toBeNull();
  });
  it('al día es null, aunque la base devuelva las líneas en otro orden', () => {
    const jugo = { id: 9, cantidad: 2 };
    const aqui = { ...mesa, orden_actual: orden({ items: [cafe, jugo] }) };
    const alla = {
      mesa: { orden_actual: orden({ items: [jugo, cafe] }) },
      ventas: [],
    };
    expect(atrasoDeCuenta(aqui, alla, { alCobrar: true })).toBeNull();
  });
  it('un cobro que no conocía lo detiene, también con cola pendiente', () => {
    const r = atrasoDeCuenta(
      mesa,
      { mesa: { orden_actual: null }, ventas: [venta] },
      { haySinSubir: true },
    );
    expect(r.cobros).toEqual([venta]);
  });
  it('no lo detienen un cobro que ya conocía ni uno anulado', () => {
    const sabe = { ...mesa, orden_actual: orden({ cobros: [90] }) };
    expect(atrasoDeCuenta(sabe, { mesa: sabe, ventas: [venta] })).toBeNull();
    expect(
      atrasoDeCuenta(mesa, {
        mesa,
        ventas: [{ ...venta, repetida_estado: 'anulada' }],
      }),
    ).toBeNull();
  });
  it('otra cuenta en la mesa lo detiene, salvo que lo nuestro no haya subido', () => {
    const otra = {
      mesa: { orden_actual: orden({ cuenta_id: 'c2', total: 80 }) },
      ventas: [],
    };
    expect(atrasoDeCuenta(mesa, otra).otraCuenta).toBe(true);
    expect(atrasoDeCuenta(mesa, otra, { haySinSubir: true })).toBeNull();
  });
  it('una ronda ajena sólo detiene al cobrar', () => {
    const conRonda = {
      mesa: { orden_actual: orden({ items: [cafe, { id: 9, cantidad: 1 }] }) },
      ventas: [],
    };
    expect(atrasoDeCuenta(mesa, conRonda)).toBeNull();
    expect(atrasoDeCuenta(mesa, conRonda, { alCobrar: true })).toBeTruthy();
  });
  it('el aviso dice quién, a qué hora y cuánto', () => {
    const enBase = {
      mesa: { orden_actual: orden({ cuenta_id: 'c2', total: 80 }) },
      ventas: [venta],
    };
    expect(
      textoDeAtraso(atrasoDeCuenta(mesa, enBase), {
        mesa,
        enBase,
        hora: () => '6:10',
        dinero: (n) => `$${n}`,
      }),
    ).toBe(
      'Mesa 3 ya la cobró Sairi a las 6:10 ($47). Ahora tiene otra cuenta, de $80. Ya se actualizó en esta pantalla.',
    );
  });
});

describe('Lo que mandó un aparato atrasado', () => {
  it('se confirma línea por línea', () => {
    const items = [
      cafe,
      { ...cafe, id: '7@c1', por_confirmar: true },
      { ...cafe, id: '9@c1', por_confirmar: true },
    ];
    expect(porConfirmar(items)).toHaveLength(2);
    const uno = confirmarLinea(items, '7@c1');
    expect(porConfirmar(uno).map((i) => i.id)).toEqual(['9@c1']);
    expect(uno[1]).not.toHaveProperty('por_confirmar');
  });
});

describe('Ventas anuladas', () => {
  const buena = { id: 1, total: 47 };
  const mala = { id: 2, total: 47, repetida_de: 1, repetida_estado: 'anulada' };

  it('se separan, y una carga vacía no truena', () => {
    expect(separarVentas([buena, mala])).toEqual({
      ventas: [buena],
      ventas_anuladas: [mala],
    });
    expect(separarVentas(null)).toEqual({ ventas: [], ventas_anuladas: [] });
  });

  it('al cambiar la decisión la venta cambia de lado sin perder sus columnas', () => {
    const antes = {
      ventas: [buena],
      ventas_anuladas: [{ ...mala, items: [cafe] }],
    };
    // Realtime no manda las columnas largas que no cambiaron.
    const { ventas, ventas_anuladas } = ponerVentas(antes, [
      { ...mala, repetida_estado: 'cobrada' },
    ]);
    expect(ventas_anuladas).toEqual([]);
    expect(ventas.find((v) => v.id === 2).items).toEqual([cafe]);
    // Y la misma fila dos veces no se duplica.
    expect(ponerVentas({ ventas }, [buena, buena]).ventas).toHaveLength(2);
  });

  it('los pendientes traen el cobro que repiten', () => {
    const p = { ...mala, repetida_estado: 'pendiente' };
    expect(repetidosPendientes([buena, p])).toEqual([
      { venta: p, otra: buena },
    ]);
  });
});
