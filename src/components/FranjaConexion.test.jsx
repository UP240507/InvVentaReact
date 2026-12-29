import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({
  conexion: { estado: 'en_linea', desde: null },
  contesta: true,
  alDia: true,
  caja: true,
  auditoria: [],
  recargar: null,
}));
vi.mock('../hooks/useHayInternet', () => ({
  useEstadoDeConexion: () => h.conexion,
}));
vi.mock('../hooks/usePermisos', () => ({
  usePermisos: () => ({ persona: { nombre: 'Ana' } }),
}));
vi.mock('../store/useAppStore', () => ({
  useAppStore: {
    getState: () => ({ registrarAuditoria: async (f) => h.auditoria.push(f) }),
  },
}));
vi.mock('../store/useSyncStore', async () => {
  const { create } = await import('zustand');
  return { useSyncStore: create(() => ({ pendingTasks: 0 })) };
});
vi.mock('../store/ponerseAlDia', () => ({ ponerseAlDia: async () => h.alDia }));
vi.mock('../lib/Conexion', () => ({
  comprobar: async () => h.contesta,
  estadoDeConexion: () => h.conexion,
}));
vi.mock('../lib/Recargar', () => ({
  contestaLaCaja: async () => h.caja,
  recargar: () => h.recargar(),
}));

import FranjaConexion from './FranjaConexion';
import { useConexionStore } from '../store/useConexionStore';
import { useSyncStore } from '../store/useSyncStore';

const boton = (name) => screen.queryByRole('button', { name });

beforeEach(() => {
  Object.assign(h, {
    conexion: { estado: 'en_linea', desde: null },
    contesta: true,
    alDia: true,
    caja: true,
    auditoria: [],
    recargar: vi.fn(),
  });
  useConexionStore.setState({ puesta: null, panel: false });
  useSyncStore.setState({ pendingTasks: 0 });
});
afterEach(cleanup);

describe('la franja', () => {
  it('con internet no se ve', () => {
    const { container } = render(<FranjaConexion />);
    expect(container).toBeEmptyDOMElement();
  });

  it('sin internet dice desde cuándo y cuánto falta por subir', () => {
    h.conexion = {
      estado: 'sin_internet',
      desde: Date.parse('2026-12-28T14:42:00Z'),
    };
    useSyncStore.setState({ pendingTasks: 3 });
    render(<FranjaConexion />);
    expect(screen.getByRole('status')).toHaveTextContent(
      /Sin internet desde las 8:42.*puedes seguir trabajando · 3 por subir/,
    );
  });

  it('dice que se está poniendo al día, y si no se pudo', () => {
    useConexionStore.setState({ puesta: 'corriendo' });
    const { rerender } = render(<FranjaConexion />);
    expect(screen.getByRole('status')).toHaveTextContent('Poniéndose al día');
    useConexionStore.setState({ puesta: 'fallo' });
    rerender(<FranjaConexion />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Toca para reconectar',
    );
  });
});

describe('el panel', () => {
  const abrir = () => {
    useConexionStore.setState({ panel: true });
    render(<FranjaConexion />);
    return userEvent.setup();
  };

  it('reconectar que sale bien lo cierra y queda en Auditoría', async () => {
    const user = abrir();
    expect(boton('Recargar sistema')).toBeNull();
    await user.click(boton('Reconectar'));
    expect(useConexionStore.getState().panel).toBe(false);
    expect(h.auditoria).toMatchObject([
      { accion: 'RECONEXION_MANUAL', usuario: 'Ana' },
    ]);
  });

  it('sin internet no ofrece recargar, ni después de intentarlo', async () => {
    h.conexion = { estado: 'sin_internet', desde: 1 };
    h.contesta = false;
    const user = abrir();
    await user.click(boton('Reconectar'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Todavía no hay internet',
    );
    expect(boton('Recargar sistema')).toBeNull();
  });

  it('recargar sale sólo si reconectar falló, y dice lo que no ha subido', async () => {
    h.alDia = false;
    useSyncStore.setState({ pendingTasks: 2 });
    const user = abrir();
    await user.click(boton('Reconectar'));
    expect(screen.getByText(/Falta subir 2 cambios/)).toBeVisible();
    await user.click(boton('Recargar sistema'));
    expect(h.recargar).toHaveBeenCalledOnce();
    expect(h.auditoria.map((f) => f.accion)).toEqual([
      'RECONEXION_MANUAL',
      'RECARGA_MANUAL',
    ]);
  });

  it('si la caja no contesta, el teléfono no recarga', async () => {
    h.alDia = false;
    h.caja = false;
    const user = abrir();
    await user.click(boton('Reconectar'));
    await user.click(boton('Recargar sistema'));
    expect(h.recargar).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('La caja no contesta');
  });

  it('Escape lo cierra', async () => {
    const user = abrir();
    await user.keyboard('{Escape}');
    expect(useConexionStore.getState().panel).toBe(false);
  });
});
