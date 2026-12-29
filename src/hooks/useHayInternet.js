import { useSyncExternalStore } from 'react';
import {
  estadoDeConexion,
  hayInternet,
  suscribirConexion,
} from '../lib/Conexion';

/** La señal de la app (`lib/Conexion.js`), para una pantalla. */
export const useHayInternet = () =>
  useSyncExternalStore(suscribirConexion, hayInternet);

/** `{ estado, desde }`: lo que se enseña, que no parpadea con el wifi (D1). */
export const useEstadoDeConexion = () =>
  useSyncExternalStore(suscribirConexion, estadoDeConexion);
