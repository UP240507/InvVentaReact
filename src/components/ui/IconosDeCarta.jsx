// Los iconos que lucide no trae y que la carta pide: una mesa de restaurante,
// una caja registradora, una salsa y un diablito. Dibujados con la
// misma regla que los demás (24 × 24, trazo de 2, puntas redondas) y pasados
// por `createLucideIcon`, para que se usen y se coloreen igual que el resto.
import { createLucideIcon } from 'lucide-react';

export const IconoMesa = createLucideIcon('mesa', [
  ['path', { d: 'M6 9h12', key: '1' }],
  ['path', { d: 'M12 9v10', key: '2' }],
  ['path', { d: 'M9 19h6', key: '3' }],
  ['path', { d: 'M2 6v7h4v6', key: '4' }],
  ['path', { d: 'M2 13v6', key: '5' }],
  ['path', { d: 'M22 6v7h-4v6', key: '6' }],
  ['path', { d: 'M22 13v6', key: '7' }],
]);

export const IconoCaja = createLucideIcon('caja', [
  ['rect', { x: '7', y: '2', width: '10', height: '5', rx: '1', key: '1' }],
  ['path', { d: 'M12 7v3', key: '2' }],
  ['path', { d: 'M5.5 10h13L21 16H3z', key: '3' }],
  ['rect', { x: '3', y: '16', width: '18', height: '6', rx: '1', key: '4' }],
  ['path', { d: 'M10 19h4', key: '5' }],
  ['path', { d: 'M9 13h.01M12 13h.01M15 13h.01', key: '6' }],
]);

export const IconoSalsa = createLucideIcon('salsa', [
  [
    'path',
    {
      d: 'M10 2h4v4l2.5 3.5V20a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2V9.5L10 6z',
      key: '1',
    },
  ],
  ['path', { d: 'M7.5 12h9', key: '2' }],
  ['path', { d: 'M7.5 18h9', key: '3' }],
]);

export const IconoDiablito = createLucideIcon('diablito', [
  ['path', { d: 'M3 2h2a2 2 0 0 1 2 2v13', key: '1' }],
  ['circle', { cx: '7', cy: '19.5', r: '2.5', key: '2' }],
  ['path', { d: 'M9.5 19H21', key: '3' }],
  ['rect', { x: '10.5', y: '6', width: '9', height: '9', rx: '1', key: '4' }],
  ['path', { d: 'M15 6v3', key: '5' }],
]);
