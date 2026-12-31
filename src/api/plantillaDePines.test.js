import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ rpc: null, cargar: null }));
vi.mock('./supabase', () => ({ supabase: { rpc: (...a) => h.rpc(...a) } }));
vi.mock('../lib/Hub', () => ({
  enTauri: () => true,
  cargarPinesEnHub: (...a) => h.cargar(...a),
}));

import {
  armarCarga,
  cargaDeLaBase,
  enviarPlantillaAlHub,
} from './plantillaDePines';

describe('armarCarga', () => {
  it('lleva a quien está de alta y al dueño; no al que se dio de baja', () => {
    const c = armarCarga({
      llave: '\\xabcd',
      staff: [
        { id: 1, activo: true },
        { id: 2, activo: false },
      ],
      pines: [
        { hash: 'a', staff_id: 1, usuario_id: null, tipo: 'acceso' },
        { hash: 'b', staff_id: 2, usuario_id: null, tipo: 'acceso' },
        { hash: 'c', staff_id: null, usuario_id: 9, tipo: 'operativo' },
      ],
    });
    expect(c.llave).toBe('\\xabcd');
    expect(c.pines).toEqual([
      { hash: 'a', tabla: 'staff', id: 1, tipo: 'acceso' },
      { hash: 'c', tabla: 'usuarios', id: 9, tipo: 'operativo' },
    ]);
  });
});

describe('cargaDeLaBase', () => {
  it('traduce la respuesta de la función de la caja y vuelve a quitar bajas', () => {
    const c = cargaDeLaBase(
      {
        llave: '\\xabcd',
        pines: [
          { hash: 'a', tabla: 'staff', id: 1, tipo: 'acceso' },
          { hash: 'b', tabla: 'staff', id: 2, tipo: 'acceso' },
          { hash: 'c', tabla: 'usuarios', id: 9, tipo: 'operativo' },
        ],
      },
      [
        { id: 1, activo: true },
        { id: 2, activo: false },
      ],
    );
    expect(c).toEqual({
      llave: '\\xabcd',
      pines: [
        { hash: 'a', tabla: 'staff', id: 1, tipo: 'acceso' },
        { hash: 'c', tabla: 'usuarios', id: 9, tipo: 'operativo' },
      ],
    });
  });
});

describe('enviarPlantillaAlHub · un local sin empleados (H93)', () => {
  beforeEach(() => {
    h.cargar = vi.fn(async () => ({ ok: true }));
    h.rpc = vi.fn(async () => ({
      data: {
        llave: '\\xabcd',
        pines: [{ hash: 'c', tabla: 'usuarios', id: 9, tipo: 'operativo' }],
      },
      error: null,
    }));
  });

  it('manda el PIN del dueño que trabaja solo', async () => {
    await enviarPlantillaAlHub({ staff: [], staffCargado: true });
    expect(h.cargar).toHaveBeenCalledWith({
      llave: '\\xabcd',
      pines: [{ hash: 'c', tabla: 'usuarios', id: 9, tipo: 'operativo' }],
    });
  });

  it('si la plantilla de staff no ha cargado, no pisa la copia del hub', async () => {
    const r = await enviarPlantillaAlHub({ staff: [], staffCargado: false });
    expect(r.ok).toBe(false);
    expect(h.cargar).not.toHaveBeenCalled();
  });
});
