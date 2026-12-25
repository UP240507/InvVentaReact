// @vitest-environment jsdom
/**
 * H34 (barrida del 01-dic): «Recuperar ahora» contestó «No se pudo recuperar
 * ninguna de las 1 (permission denied for table folios_reservados)».
 *
 * `drenarRespaldo` subía todo con `upsert`, que en Postgres es
 * `ON CONFLICT DO UPDATE` y pide permiso de UPDATE aunque la fila no exista.
 * `folios_reservados` sólo da INSERT y SELECT, a propósito: una reserva es un
 * hecho que sólo se añade. Medido en AZUL el 01-dic, como `authenticated` y
 * dentro de una transacción deshecha:
 *   - DO UPDATE            → 42501 permission denied (lo de la barrida);
 *   - DO NOTHING, existe   → entra sin error;
 *   - DO NOTHING, nueva    → entra la fila;
 *   - DO NOTHING, otro restaurante → 42501 del RLS (sigue mandando).
 *
 * El simulacro de Supabase de abajo reproduce esas reglas, así que la prueba
 * falla con el código de antes por la misma razón que falló en la caja.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const upsert = vi.fn();
const rpc = vi.fn();
const respaldoPendiente = vi.fn();
const confirmarRespaldo = vi.fn();

vi.mock('../api/supabase', () => ({
  supabase: {
    rpc: (...a) => rpc(...a),
    from: (tabla) => ({
      upsert: (data, opciones) => upsert(tabla, data, opciones),
      insert: vi.fn(),
      delete: () => ({ eq: vi.fn() }),
    }),
  },
}));

vi.mock('../lib/Hub', () => ({
  respaldar: vi.fn(),
  respaldoPendiente: (...a) => respaldoPendiente(...a),
  confirmarRespaldo: (...a) => confirmarRespaldo(...a),
}));

vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ restauranteId: 'rest-1' }) },
}));

vi.mock('./useAppStore', () => ({
  useAppStore: {
    getState: () => ({ productos: [], showToast: vi.fn() }),
    setState: vi.fn(),
  },
}));

vi.mock('../lib/Inventario', () => ({ construirDeltasStock: () => [] }));

import { useSyncStore } from './useSyncStore';

// Los permisos de `authenticated` medidos en la base. `auditoria` sólo tiene
// INSERT y SELECT desde la 0.3.9 (medido en AZUL el 25-dic, H61).
const SIN_UPDATE = new Set(['folios_reservados', 'auditoria']);

const venta = { id: 'AZUL3N-V-000009', total: 120, restaurante_id: 'rest-1' };
const reserva = {
  id: 'AZUL3N-V-000009',
  serie: 'V',
  total_impreso: 120,
  restaurante_id: 'rest-1',
};

beforeEach(() => {
  vi.clearAllMocks();
  confirmarRespaldo.mockResolvedValue({ ok: true });
  upsert.mockImplementation(async (tabla, _data, opciones) => {
    const doUpdate = !opciones?.ignoreDuplicates;
    if (doUpdate && SIN_UPDATE.has(tabla)) {
      return {
        data: null,
        error: {
          code: '42501',
          message: `permission denied for table ${tabla}`,
        },
      };
    }
    return { data: null, error: null };
  });
  respaldoPendiente.mockResolvedValue({
    ok: true,
    anotaciones: [
      {
        clave: 'ventas::AZUL3N-V-000009',
        tarea: { tabla: 'ventas', metodo: 'insert', data: venta },
      },
      {
        clave: 'folios_reservados::AZUL3N-V-000009',
        tarea: { tabla: 'folios_reservados', metodo: 'insert', data: reserva },
      },
    ],
  });
});

describe('drenarRespaldo — H34', () => {
  it('adopta la reserva del folio sin pedir permiso de UPDATE', async () => {
    const r = await useSyncStore.getState().drenarRespaldo();

    expect(r).toEqual({ subidas: 2, fallidas: 0, total: 2, errores: [] });
    expect(upsert).toHaveBeenCalledWith('folios_reservados', reserva, {
      onConflict: 'id',
      ignoreDuplicates: true,
    });
    expect(confirmarRespaldo).toHaveBeenCalledWith([
      'ventas::AZUL3N-V-000009',
      'folios_reservados::AZUL3N-V-000009',
    ]);
  });

  // Lo que no cambia: la venta se sigue subiendo como antes. Cambiar cómo se
  // adoptan las ventas es otra decisión, y no la pide este hallazgo.
  it('la venta se sigue adoptando con upsert normal', async () => {
    await useSyncStore.getState().drenarRespaldo();

    const llamadaVenta = upsert.mock.calls.find(([t]) => t === 'ventas');
    expect(llamadaVenta[1]).toEqual(venta);
    expect(llamadaVenta[2]?.ignoreDuplicates).toBeFalsy();
  });
});

// H61 (25-dic): en la caja, «No se pudo recuperar ninguna de las 2 (new row
// violates row-level security policy (USING expression) for table
// "auditoria")». Mismo caso que H34: la auditoría sólo se añade.
describe('drenarRespaldo — H61', () => {
  it('adopta las líneas de auditoría sin pedir permiso de UPDATE', async () => {
    const linea = {
      id: 'aud-1',
      accion: 'COBRO_TICKET',
      restaurante_id: 'rest-1',
    };
    respaldoPendiente.mockResolvedValue({
      ok: true,
      anotaciones: [
        {
          clave: 'auditoria::aud-1',
          tarea: { tabla: 'auditoria', metodo: 'insert', data: linea },
        },
      ],
    });

    const r = await useSyncStore.getState().drenarRespaldo();

    expect(r).toEqual({ subidas: 1, fallidas: 0, total: 1, errores: [] });
    expect(upsert).toHaveBeenCalledWith('auditoria', linea, {
      onConflict: 'id',
      ignoreDuplicates: true,
    });
    expect(confirmarRespaldo).toHaveBeenCalledWith(['auditoria::aud-1']);
  });
});
