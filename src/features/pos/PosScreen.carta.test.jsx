// src/features/pos/PosScreen.carta.test.jsx
// ─────────────────────────────────────────────────────────────────────────────
// EL TAMAÑO DE LA TARJETA DE LA CARTA (31-dic)
//
// La 0.3.21 encogió la tarjeta para que en el teléfono cupieran más productos,
// y de paso la encogió en la computadora, donde no hacía falta. Chris: en el
// teléfono quedó perfecta, en computadora regresa a su tamaño. Son dos figuras,
// y esta prueba cuida que tocar una no se lleve a la otra.
// ─────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ANCHO_ACOPLADO } from '../../hooks/useAcoplado';

const h = vi.hoisted(() => ({
  s: {
    recetas: [
      { id: 1, nombre: 'Capuchino', precio_venta: 75, categoria: 'Café' },
    ],
    productos: [],
    mesas: [],
    staff: [],
    roles_permisos: [],
    turnos: [{ id: 'T-abierto', estado: 'abierto' }],
    ventas: [],
    comandas_activas: [],
    configuracion: { precios_incluyen_iva: true },
    getIva: () => 0.16,
    showToast: () => {},
  },
}));

vi.mock('../../store/useAppStore', () => ({
  useAppStore: Object.assign((sel) => (sel ? sel(h.s) : h.s), {
    getState: () => h.s,
    setState: () => {},
  }),
  parseUTC: (s) => (s ? new Date(s) : null),
}));
vi.mock('../../store/useSyncStore', () => ({
  useSyncStore: Object.assign(() => ({ enqueueAction: () => {} }), {
    getState: () => ({ pendingTasks: 0, enqueueAction: () => {} }),
  }),
}));
vi.mock('../auth/useAuthStore', () => {
  const s = {
    user: { nombre: 'Cajero Test', rol: 'Cajero' },
    restauranteId: 'rid-test-123',
  };
  return {
    useAuthStore: Object.assign((sel) => (sel ? sel(s) : s), {
      getState: () => s,
    }),
  };
});

import PosScreen from './PosScreen';

const original = window.matchMedia;
afterEach(() => {
  window.matchMedia = original;
});

/** Monta la carta en una ventana de `px` y devuelve la tarjeta del producto. */
function tarjetaA(px) {
  window.matchMedia = (consulta) => ({
    matches: px >= Number(/min-width:\s*(\d+)px/.exec(consulta)?.[1] ?? 0),
    media: consulta,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  render(
    <MemoryRouter>
      <PosScreen />
    </MemoryRouter>,
  );
  return screen.getByRole('button', { name: /Capuchino/ });
}

describe('la tarjeta de la carta', () => {
  it('en computadora lleva su icono, en el círculo de 64 px', () => {
    const icono = tarjetaA(ANCHO_ACOPLADO).querySelector('svg');
    expect(icono).toBeTruthy();
    expect(icono.parentElement.className).toMatch(/\bw-16 h-16\b/);
  });

  it('en el teléfono se queda sin icono, como en la 0.3.21', () => {
    const tarjeta = tarjetaA(390);
    expect(tarjeta.querySelector('svg')).toBeNull();
    expect(tarjeta.className).toContain('min-h-[72px]');
  });
});
