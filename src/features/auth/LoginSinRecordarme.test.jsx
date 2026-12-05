// src/features/auth/LoginSinRecordarme.test.jsx
//
// H16 (0.3.8): «Recordarme» no hacía nada. La sesión se queda siempre en el
// aparato, marcada o no, y quien no la marcaba creía que se cerraba. Se quitó;
// esta prueba cuida que no vuelva a ofrecer algo que no cumple.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

vi.mock('./useAuthStore', () => ({
  useAuthStore: Object.assign(
    () => ({ login: async () => false, error: null, isLoading: false }),
    { getState: () => ({}) },
  ),
}));
vi.mock('../../api/supabase', () => ({ supabase: {} }));

import LoginScreen from './LoginScreen';

afterEach(cleanup);

describe('Login sin «Recordarme»', () => {
  it('no promete cerrar la sesión', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginScreen />} />
        </Routes>
      </MemoryRouter>,
    );
    // Ancla: si el login no se pintara, la ausencia no probaría nada.
    expect(
      screen.getByRole('button', { name: /olvidaste tu contraseña/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/recordarme/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
