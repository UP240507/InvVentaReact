// Mantiene al hub con la plantilla de PIN al día (0.3.9). Sólo hace algo en
// la caja de escritorio con una sesión de `gestion`: ver
// `api/plantillaDePines.js`.
import { useEffect, useMemo } from 'react';
import { supabase } from '../api/supabase';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../features/auth/useAuthStore';
import { enviarPlantillaAlHub } from '../api/plantillaDePines';
import { enTauri } from '../lib/Hub';
import { getCapacidades, tieneFlag } from '../lib/Permisos';

export function usePlantillaDePines() {
  const staff = useAppStore((s) => s.staff);
  const staffCargado = useAppStore((s) => s.staffCargado);
  const roles_permisos = useAppStore((s) => s.roles_permisos);
  const rol = useAuthStore((s) => s.user?.rol);
  const gestion = tieneFlag(getCapacidades(rol, roles_permisos), 'gestion');

  // Se vuelve a mandar cuando cambia quién está de alta, no en cada render.
  const altas = useMemo(
    () =>
      (staff || [])
        .map((s) => `${s.id}:${s.activo !== false}`)
        .sort()
        .join(','),
    [staff],
  );

  useEffect(() => {
    if (!enTauri() || !gestion || (!altas && !staffCargado)) return undefined;
    const enviar = () => {
      const { staff: actual, staffCargado: cargado } = useAppStore.getState();
      enviarPlantillaAlHub({ staff: actual, staffCargado: cargado }).catch(
        () => {},
      );
    };
    enviar();
    // Un PIN que cambia en otro aparato (Empleados, Mi perfil) llega aquí.
    const canal = supabase
      .channel('pines-de-la-caja')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pines' },
        enviar,
      )
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, [gestion, altas, staffCargado]);
}
