import { describe, it, expect, vi } from 'vitest';
import {
  combinar,
  cuantasDistintas,
  idsEnCola,
  idsQueCambiaron,
  unoALaVez,
} from './Relectura';

const f = (id, v) => ({ id, v });

describe('combinar: manda la base, menos en lo de este aparato', () => {
  it.each([
    ['lo de la base pisa lo viejo', [f(1, 'a')], [f(1, 'b')], [], [f(1, 'b')]],
    ['lo que ya no está en la base se va', [f(1, 'a')], [], [], []],
    [
      'lo que no ha subido se queda como está aquí',
      [f(1, 'mio')],
      [f(1, 'b')],
      [1],
      [f(1, 'mio')],
    ],
    [
      'lo nuevo de aquí que no ha subido se queda',
      [f(9, 'mio')],
      [f(1, 'b')],
      ['9'],
      [f(9, 'mio'), f(1, 'b')],
    ],
    [
      'lo que se quitó aquí y no ha subido no reaparece',
      [],
      [f(1, 'b')],
      [1],
      [],
    ],
  ])('%s', (_, aqui, leidas, protegidas, queda) => {
    expect(combinar(aqui, leidas, protegidas)).toEqual(queda);
  });

  it('si nada cambió devuelve la misma lista, para no repintar', () => {
    const aqui = [{ id: 1, items: [{ a: 1, b: 2 }] }];
    expect(combinar(aqui, [{ items: [{ b: 2, a: 1 }], id: 1 }], [])).toBe(aqui);
  });

  it('una lectura parcial no borra lo que no trae', () => {
    expect(
      combinar([f(2, 'x'), f(1, 'a')], [f(3, 'n'), f(2, 'y')], [], {
        parcial: true,
        alFrente: true,
      }),
    ).toEqual([f(3, 'n'), f(2, 'y'), f(1, 'a')]);
  });

  it('en la carga inicial manda el orden de la base', () => {
    expect(
      combinar([f(1, 'a'), f(2, 'a')], [f(2, 'a'), f(1, 'a')], [], {
        ordenDeLaBase: true,
      }).map((x) => x.id),
    ).toEqual([2, 1]);
  });
});

describe('qué se protege', () => {
  it('los ids de la cola, también los de un cambio con filtro', () => {
    const r = idsEnCola(
      [
        { tabla: 'mesas', data: { id: 'M1' } },
        { tabla: 'mesas', data: { filtro: { id: 'M2' }, cambios: {} } },
        { tabla: 'mesas', data: { filtro: { ids: ['M3', 'M4'] } } },
        { tabla: 'comandas', data: [{ id: 7 }] },
        { tabla: 'mesas', data: { id: 'X', restaurante_id: 'otro' } },
      ],
      'r1',
    );
    expect([...r.mesas]).toEqual(['M1', 'M2', 'M3', 'M4']);
    expect([...r.comandas]).toEqual(['7']);
  });

  it('lo que cambió, entró o salió mientras se leía', () => {
    const a = f(1, 'a');
    const b = f(2, 'b');
    expect(idsQueCambiaron([a, b], [a, f(3, 'c')])).toEqual(['3', '2']);
    expect(idsQueCambiaron([a], [{ ...a }])).toEqual(['1']);
  });
});

it('cuantasDistintas sólo mira lo que importa', () => {
  const e = (x) => x.estado;
  const a = [{ id: 1, estado: 'x', t: 1 }];
  expect(cuantasDistintas(a, [{ id: 1, estado: 'x', t: 2 }], e)).toBe(0);
  expect(cuantasDistintas(a, [{ id: 1, estado: 'y' }], e)).toBe(1);
  expect(cuantasDistintas(a, [], e)).toBe(1);
  expect(cuantasDistintas([], a, e)).toBe(1);
});

describe('unoALaVez', () => {
  it('lo pedido mientras corre se junta en una sola repetición', async () => {
    const sueltas = [];
    const hacer = vi.fn((o) => new Promise((r) => sueltas.push(() => r(o))));
    const pedir = unoALaVez(hacer);
    const uno = pedir({});
    const dos = pedir({ completo: true });
    const tres = pedir({});
    await Promise.resolve();
    expect(hacer).toHaveBeenCalledTimes(1);
    sueltas[0]();
    await uno;
    await vi.waitFor(() => expect(sueltas).toHaveLength(2));
    sueltas[1]();
    expect(await dos).toEqual({ completo: true });
    expect(await tres).toEqual({ completo: true });
    expect(hacer).toHaveBeenCalledTimes(2);
  });

  it('un fallo no deja trabada la siguiente', async () => {
    const pedir = unoALaVez(
      vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(1),
    );
    const uno = pedir();
    const dos = pedir();
    await expect(uno).rejects.toThrow('x');
    expect(await dos).toBe(1);
  });
});
