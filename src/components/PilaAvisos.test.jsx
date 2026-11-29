// src/components/PilaAvisos.test.jsx
//
// ── H30 EN PANTALLA (0.3.5) ─────────────────────────────────────────────────
// La regla está probada en lib/Avisos.test.js y los relojes en
// useAppStore.avisos.test.js. Aquí, lo que ve quien usa la app: los avisos
// apilados con el más nuevo arriba, el error con su ✕ y su título de «Error»
// (antes, «Acción no permitida» para todo), y en el teléfono la pila arriba y
// a todo lo ancho. Y el interruptor de Mi perfil, que es por aparato.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ avisos: [], cerrados: [] }));

vi.mock('../store/useAppStore', () => {
  const estado = () => ({
    avisos: h.avisos,
    cerrarAviso: (id) => h.cerrados.push(id),
    showToast: () => {},
    temaGlobal: 'light',
    toggleTemaGlobal: () => {},
    ventas: [],
    asistencias: [],
    staff: [],
    roles_permisos: [],
  });
  const useAppStore = (sel) => (sel ? sel(estado()) : estado());
  useAppStore.getState = estado;
  return { useAppStore };
});
vi.mock('../features/auth/useAuthStore', () => {
  const estado = () => ({
    user: { nombre: 'Chris', rol: 'Mesero' },
    logout: () => {},
    restauranteId: 'r',
  });
  const useAuthStore = () => estado();
  useAuthStore.getState = estado;
  return { useAuthStore };
});
vi.mock('../store/useSessionStore', () => ({
  useSessionStore: () => ({ empleadoActivo: null }),
}));
vi.mock('../store/useSyncStore', () => ({
  useSyncStore: () => ({ enqueueAction: () => {} }),
}));
vi.mock('../api/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: null }) }),
      }),
    }),
  },
}));

import PilaAvisos from './PilaAvisos';
import PerfilScreen from '../features/auth/PerfilScreen';
import { LLAVE_CONFIRMACIONES } from '../lib/Avisos';

const telefono = () => {
  window.matchMedia = (q) => ({
    matches: false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
};

beforeEach(() => {
  h.avisos = [];
  h.cerrados = [];
  localStorage.removeItem(LLAVE_CONFIRMACIONES);
});
afterEach(() => {
  delete window.matchMedia;
});

describe('PilaAvisos', () => {
  it('pinta todos, el más nuevo arriba', () => {
    h.avisos = [
      { id: 'a', msg: 'Traspaso completado', type: 'success' },
      { id: 'b', msg: 'Stock insuficiente', type: 'warning' },
    ];
    render(<PilaAvisos />);
    const pila = screen.getByTestId('pila-avisos');
    const textos = within(pila)
      .getAllByText(/Traspaso completado|Stock insuficiente/)
      .map((n) => n.textContent);
    expect(textos).toEqual(['Stock insuficiente', 'Traspaso completado']);
  });

  it('el error se titula «Error», trae su ✕ y la ✕ lo cierra', () => {
    h.avisos = [
      { id: 'e', msg: 'No se pudo abrir el turno', type: 'error' },
      { id: 's', msg: 'Comanda enviada', type: 'success' },
    ];
    render(<PilaAvisos />);
    expect(screen.getByText('Error')).toBeInTheDocument();
    expect(screen.queryByText('Acción no permitida')).toBeNull();
    // Sólo el error espera a que lo cierren: la confirmación se va sola.
    const cruces = screen.getAllByRole('button', { name: /Cerrar el aviso/ });
    expect(cruces).toHaveLength(1);
    fireEvent.click(cruces[0]);
    expect(h.cerrados).toEqual(['e']);
  });

  it('en el teléfono va arriba, bajo la barra, a todo lo ancho', () => {
    telefono();
    h.avisos = [{ id: 'a', msg: 'Comanda enviada', type: 'success' }];
    render(<PilaAvisos />);
    const pila = screen.getByTestId('pila-avisos');
    expect(pila.className).toMatch(/\btop-16\b/);
    expect(pila.className).toMatch(/\binset-x-3\b/);
  });

  it('sin avisos no pinta nada', () => {
    render(<PilaAvisos />);
    expect(screen.queryByTestId('pila-avisos')).toBeNull();
  });
});

describe('Mi perfil: las confirmaciones, por aparato', () => {
  it('el interruptor avisa lo que se deja de ver y se guarda en el aparato', () => {
    render(
      <MemoryRouter>
        <PerfilScreen />
      </MemoryRouter>,
    );
    expect(
      screen.getByText(/las advertencias y los errores salen siempre/i),
    ).toBeInTheDocument();
    const interruptor = screen.getByRole('switch', {
      name: /Avisos de confirmación/,
    });
    expect(interruptor).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(interruptor);
    expect(interruptor).toHaveAttribute('aria-checked', 'false');
    expect(localStorage.getItem(LLAVE_CONFIRMACIONES)).toBe('0');
  });
});
