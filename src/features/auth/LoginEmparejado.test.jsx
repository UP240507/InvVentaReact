// H32, D5 (Chris, 06-dic): por PIN sólo se entra desde un teléfono emparejado.
// Un teléfono revocado conserva su token, pero el hub ya no lo reconoce: la
// pantalla le pregunta antes de llamar a `login-pin`, y sin «sí» no entra.
//
// No se simula `lib/Hub` (ver LoginPuerta.test.jsx): se guarda el token de
// verdad y se finge el `fetch` del hub.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ invocaciones: [] }));

vi.mock('./useAuthStore', () => ({
  useAuthStore: Object.assign(() => ({}), {
    getState: () => ({ error: null }),
  }),
}));
vi.mock('../../api/supabase', () => ({
  supabase: {
    functions: {
      invoke: async (...a) => {
        h.invocaciones.push(a);
        return {
          data: null,
          error: {
            context: {
              json: async () => ({ error: 'PIN o código incorrecto.' }),
            },
          },
        };
      },
    },
    auth: { setSession: async () => ({ error: null }) },
  },
}));

import LoginEmpleadosScreen from './LoginEmpleadosScreen';
import { guardarToken } from '../../lib/Hub';

const hub = (status) =>
  vi.fn(() =>
    Promise.resolve({
      ok: status === 200,
      status,
      json: () =>
        Promise.resolve(
          status === 200 ? { ok: true, id: 'd', nombre: 'Tel' } : { ok: false },
        ),
    }),
  );

const entrar = async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <LoginEmpleadosScreen onSuccess={() => {}} />
    </MemoryRouter>,
  );
  for (const d of '222222') await user.keyboard(d);
  await user.click(screen.getByRole('button', { name: /Entrar/ }));
};

beforeEach(() => {
  h.invocaciones.length = 0;
  window.localStorage.clear();
  window.localStorage.setItem('invventa.codigoRestaurante', 'AZUL-C172');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('la pantalla del PIN pregunta al hub', () => {
  it('un teléfono revocado no llega a login-pin', async () => {
    guardarToken('t-revocado');
    vi.stubGlobal('fetch', hub(401));
    await entrar();
    expect(
      await screen.findByText(/no está emparejado con la caja/),
    ).toBeTruthy();
    expect(h.invocaciones).toEqual([]);
  });

  it('uno que nunca escaneó el QR, tampoco', async () => {
    vi.stubGlobal('fetch', hub(200));
    await entrar();
    expect(
      await screen.findByText(/no está emparejado con la caja/),
    ).toBeTruthy();
    expect(h.invocaciones).toEqual([]);
  });

  it('con la caja apagada dice que no la encuentra, no que está revocado', async () => {
    guardarToken('t-propio');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('ECONNREFUSED'))),
    );
    await entrar();
    expect(
      await screen.findByText(/No se pudo hablar con la caja/),
    ).toBeTruthy();
    expect(h.invocaciones).toEqual([]);
  });

  it('emparejado, sigue a login-pin como siempre', async () => {
    guardarToken('t-propio');
    vi.stubGlobal('fetch', hub(200));
    await entrar();
    await screen.findByText(/PIN o código incorrecto/);
    expect(h.invocaciones[0][0]).toBe('login-pin');
  });
});
