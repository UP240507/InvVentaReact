// src/features/operacion/MesasScreen.zonas.test.jsx
//
// ── LA AFIRMACIÓN ───────────────────────────────────────────────────────────
// **Guardar una mesa no crea una zona repetida por un acento** (H73).
//
// En AZUL "Salon 1" tenía tres mesas y "Salón 1" una. La pantalla pregunta cómo
// se queda y la deja igual en todas, sin tocar las cuentas abiertas y sin
// quitarle la zona a su mesero.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ app: {}, encolado: [], zonas: [] }));

vi.mock('../../store/useAppStore', () => {
  const useAppStore = (sel) => (typeof sel === 'function' ? sel(h.app) : h.app);
  useAppStore.setState = (fn) => Object.assign(h.app, fn(h.app));
  useAppStore.getState = () => h.app;
  return { useAppStore, parseUTC: (s) => (s ? new Date(s) : null) };
});
vi.mock('../../store/useSyncStore', () => {
  const estado = () => ({
    enqueueAction: (...a) => {
      h.encolado.push(a);
    },
  });
  const useSyncStore = () => estado();
  useSyncStore.getState = estado;
  return { useSyncStore };
});
vi.mock('../auth/useAuthStore', () => {
  const estado = () => ({ user: { nombre: 'Dueño Test' }, restauranteId: 'r' });
  const useAuthStore = () => estado();
  useAuthStore.getState = estado;
  return { useAuthStore };
});

import MesasScreen from './MesasScreen';

const mesa = (id, nombre, zona, extra = {}) => ({
  id,
  nombre,
  zona,
  capacidad: 4,
  estado: 'libre',
  mesa_principal_id: null,
  ...extra,
});

beforeEach(() => {
  h.encolado = [];
  h.zonas = [];
  h.app = {
    mesas: [
      mesa('m1', 'Mesa 1', 'Salon 1', {
        estado: 'ocupada',
        orden_actual: { total: 100, items: [] },
      }),
      mesa('m2', 'Mesa 2', 'Salon 1'),
      mesa('m3', 'Mesa 3', 'Terraza'),
    ],
    turnos: [
      { id: 'T1', estado: 'abierto', asignaciones_zona: { 'Salon 1': 3 } },
    ],
    staff: [{ id: 3, nombre: 'Juan', rol: 'Mesero' }],
    configuracion: {},
    showToast: () => {},
    guardarZonasDelTurno: (z) => h.zonas.push(z),
  };
});

const guardarNuevaEn = async (zona) => {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <MesasScreen />
    </MemoryRouter>,
  );
  await user.click(screen.getByRole('button', { name: 'Mesa' }));
  const campo = screen.getByPlaceholderText('Ej: Terraza');
  await user.clear(campo);
  await user.type(campo, zona);
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
  return user;
};
const zonas = () => h.app.mesas.map((m) => m.zona);

describe('una zona parecida a otra', () => {
  it('LA AFIRMACIÓN: pregunta antes de guardar nada', async () => {
    await guardarNuevaEn('Salón 1');

    expect(screen.getByRole('alert').textContent).toContain(
      'Ya existe "Salon 1" (2 mesas)',
    );
    expect(h.encolado).toEqual([]);
  });

  it('con la que ya existía, la mesa entra ahí y nadie más cambia', async () => {
    const user = await guardarNuevaEn('Salón 1');
    await user.click(
      within(screen.getByRole('alert')).getByRole('button', {
        name: 'Salon 1',
      }),
    );

    expect(zonas()).toEqual(['Salon 1', 'Salon 1', 'Terraza', 'Salon 1']);
    expect(h.encolado.map((e) => e[1])).toEqual(['upsert']);
    expect(h.zonas).toEqual([]);
  });

  it('con la nueva, cambian todas, su mesero la conserva y la cuenta no viaja', async () => {
    const user = await guardarNuevaEn('Salón 1');
    await user.click(
      within(screen.getByRole('alert')).getByRole('button', {
        name: 'Salón 1',
      }),
    );

    expect(zonas()).toEqual(['Salón 1', 'Salón 1', 'Terraza', 'Salón 1']);
    expect(h.app.mesas[0].orden_actual.total).toBe(100);
    expect(h.encolado[1]).toEqual([
      'mesas',
      'patch',
      { filtro: { ids: ['m1', 'm2'] }, campos: { zona: 'Salón 1' } },
    ]);
    expect(h.zonas[0].asignaciones).toEqual({ 'Salón 1': 3 });
  });

  it('una zona distinta se guarda de una vez', async () => {
    await guardarNuevaEn('Jardín');

    expect(screen.queryByRole('alert')).toBeNull();
    expect(zonas()).toContain('Jardín');
  });
});

// Lo que cambió en la mesa con el cuadro abierto no se pierde (H74).
describe('editar una mesa', () => {
  it('LA AFIRMACIÓN: manda sólo nombre, capacidad y zona, y respeta la cuenta de ahora', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MesasScreen />
      </MemoryRouter>,
    );
    await user.click(screen.getAllByTitle('Editar Mesa')[0]);
    // Otro aparato manda una ronda mientras el cuadro está abierto.
    h.app.mesas = h.app.mesas.map((m) =>
      m.id === 'm1'
        ? { ...m, mesa_principal_id: 'm2', orden_actual: { total: 140 } }
        : m,
    );
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(h.encolado).toEqual([
      [
        'mesas',
        'patch',
        {
          filtro: { id: 'm1' },
          campos: { nombre: 'Mesa 1', capacidad: 4, zona: 'Salon 1' },
        },
      ],
    ]);
    expect(h.app.mesas[0].orden_actual.total).toBe(140);
    expect(h.app.mesas[0].mesa_principal_id).toBe('m2');
  });
});
