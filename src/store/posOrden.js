// El orden de La Caja, tal como lo dejó la base al abrir turno (0.3.21).
//
// Aparte de `useAppStore` porque no es del servicio: nadie lo escribe desde un
// aparato y no pasa por la cola. La copia de Dexie es para abrir sin internet.
import { useEffect } from 'react';
import { create } from 'zustand';
import { supabase } from '../api/supabase';
import { localDB } from './localDB';
import { useAppStore } from './useAppStore';
import { useAuthStore } from '../features/auth/useAuthStore';

export const usePosOrdenStore = create(() => ({ filas: [] }));

export async function traerPosOrden(restauranteId) {
  const aqui = () => useAuthStore.getState().restauranteId === restauranteId;
  const poner = (filas) => aqui() && usePosOrdenStore.setState({ filas });
  try {
    const copia = await localDB.pos_orden
      .where('restaurante_id')
      .equals(restauranteId)
      .toArray();
    poner(copia);
  } catch {
    // Sin copia, La Caja sale en el orden de siempre.
  }
  try {
    const { data, error } = await supabase
      .from('pos_orden')
      .select('restaurante_id, carta, productos, categorias, arranco')
      .eq('restaurante_id', restauranteId);
    if (error || !Array.isArray(data)) return;
    poner(data);
    await localDB.pos_orden.bulkPut(data);
  } catch {
    // Sin internet se queda la copia.
  }
}

/**
 * Al arrancar y al cambiar de turno. `recibido_en` va en la clave porque la
 * caja ve su turno antes de que suba, y el orden nuevo nace cuando sube.
 */
export function useTraerPosOrden() {
  const restauranteId = useAuthStore((s) => s.restauranteId);
  const turno = useAppStore((s) => {
    const t = (s.turnos || []).find((x) => x.estado === 'abierto');
    return t ? `${t.id}|${t.recibido_en || ''}` : '';
  });
  const leidoEn = useAppStore((s) => s._ultimoFetchOk);
  useEffect(() => {
    if (restauranteId) void traerPosOrden(restauranteId);
  }, [restauranteId, turno, leidoEn]);
}
