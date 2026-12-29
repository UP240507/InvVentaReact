// Lo que el vigilante del cierre automático le dice a la pantalla (0.3.19).
// Vive en su propio almacén, y no en `useAppStore`, porque no es un dato del
// local: es lo que esta caja está viendo ahora, y se pierde al recargar.
import { create } from 'zustand';
import { horaBaseMs } from '../lib/Reloj';

export const useCierreStore = create((set) => ({
  // null | { que: 'avisar' | 'avisar_mesas' | 'sin_red', toca, tope, hora, mesas }
  aviso: null,
  ponerAviso: (aviso) => set({ aviso }),

  // El último toque dentro del cuadro del corte. Cuenta como movimiento: a
  // quien está contando no se le cierra el turno en la mano.
  toque: 0,
  tocarCorte: () => set({ toque: horaBaseMs() }),

  // Si la base contestó la última vez que el vigilante le preguntó, y cuándo
  // volvió a contestar después de fallar. También cuenta la vuelta que nota la
  // señal de la app (`lib/Conexion.js`).
  sinRespuesta: false,
  volvioLaRed: null,
  anotarVuelta: () => set({ volvioLaRed: horaBaseMs() }),
  anotarLectura: (contesto) =>
    set((s) => ({
      sinRespuesta: !contesto,
      volvioLaRed: contesto && s.sinRespuesta ? horaBaseMs() : s.volvioLaRed,
    })),
}));
