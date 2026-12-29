// Lo que la pantalla enseña de la reconexión (0.3.20). Si hay internet o no lo
// dice `lib/Conexion.js`; esto es lo que la app está haciendo al respecto.
import { create } from 'zustand';

export const useConexionStore = create((set) => ({
  // null | 'corriendo' | 'fallo'
  puesta: null,
  ponerPuesta: (puesta) => set({ puesta }),

  panel: false,
  abrirPanel: () => set({ panel: true }),
  cerrarPanel: () => set({ panel: false }),
}));
