// @vitest-environment jsdom
// D7 (06-dic): la configuración sube por la cola y sólo con lo que cambió.
// Antes escribía directo y sólo con red: sin red el cambio se quedaba en el
// aparato y nunca subía, y con red mandaba la fila entera.
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ encolado: [], directo: [] }));

vi.mock('../api/supabase', () => ({
  supabase: {
    from: () => ({
      upsert: (...a) => {
        h.directo.push(a);
        return Promise.resolve({ error: null });
      },
    }),
    channel: () => ({}),
  },
}));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ restauranteId: 'rest-1' }) },
}));
vi.mock('./useSyncStore', () => ({
  useSyncStore: {
    getState: () => ({
      enqueueAction: async (...a) => h.encolado.push(a),
    }),
  },
}));

import { useAppStore } from './useAppStore';

const CONFIG = {
  id: 7,
  restaurante_id: 'rest-1',
  nombre: 'AZUL',
  recado_escala_seg: 60,
  zonas: { Barra: 'Barra' },
};

beforeEach(() => {
  h.encolado.length = 0;
  h.directo.length = 0;
  useAppStore.setState({ configuracion: CONFIG });
});

describe('updateConfiguracion', () => {
  it('encola un patch sólo con lo que cambió, y no escribe directo', async () => {
    await useAppStore
      .getState()
      .updateConfiguracion({ ...CONFIG, recado_escala_seg: 90 });

    expect(h.directo).toEqual([]);
    expect(h.encolado).toEqual([
      [
        'configuracion',
        'patch',
        { filtro: { id: 7 }, campos: { recado_escala_seg: 90 } },
      ],
    ]);
    expect(useAppStore.getState().configuracion.recado_escala_seg).toBe(90);
  });

  it('sin cambios no encola nada', async () => {
    await useAppStore.getState().updateConfiguracion({ ...CONFIG });
    expect(h.encolado).toEqual([]);
  });

  it('sin fila en la base todavía, la crea entera', async () => {
    useAppStore.setState({ configuracion: null });
    await useAppStore
      .getState()
      .updateConfiguracion({ nombre: 'Nuevo', recado_escala_seg: 60 });
    expect(h.encolado[0][0]).toBe('configuracion');
    expect(h.encolado[0][1]).toBe('upsert');
    expect(h.encolado[0][2]).toMatchObject({
      nombre: 'Nuevo',
      restaurante_id: 'rest-1',
    });
  });
});
