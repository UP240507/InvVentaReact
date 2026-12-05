// @vitest-environment jsdom
// jsdom a propósito: el candado se persiste en localStorage.
//
// El candado de la caja (0.3.8, diseño 04-dic §3). En la caja la sesión del
// aparato es la del dueño; el PIN de un empleado manda mientras dura, y al
// acabar la caja no vuelve sola a la administración.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => ({ app: { turnos: [], roles_permisos: [] } }));

vi.mock('./useAppStore', () => ({
  useAppStore: { getState: () => h.app },
}));

import { useSessionStore } from './useSessionStore';
import { quienOpera } from '../lib/Permisos';

const CAJERO = { id: 5, nombre: 'Lalo', rol: 'Cajero' };
const DUENO = { id: 'u1', nombre: 'Chris', rol: 'Admin' };
const s = () => useSessionStore.getState();

beforeEach(() => {
  h.app.turnos = [{ id: 10, estado: 'abierto' }];
  s().cerrarSesionEmpleado();
  s().desbloquearCaja();
});

describe('el candado de la caja', () => {
  it('un PIN en un aparato ajeno lo deja puesto', () => {
    s().abrirSesionEmpleado(CAJERO, { aparatoAjeno: true });
    expect(s().cajaBloqueada).toBe(true);
  });

  it('en el teléfono de cada quien no se pone', () => {
    s().abrirSesionEmpleado(CAJERO);
    expect(s().cajaBloqueada).toBe(false);
  });

  it('LA QUE IMPORTA: sigue puesto cuando el PIN se va', () => {
    s().abrirSesionEmpleado(CAJERO, { aparatoAjeno: true });
    s().cerrarSesionEmpleado();
    expect(s().empleadoActivo).toBe(null);
    expect(s().cajaBloqueada).toBe(true);
  });

  it('y cuando el turno cierra, aunque el PIN siga guardado', () => {
    s().abrirSesionEmpleado(CAJERO, { aparatoAjeno: true });
    h.app.turnos = [{ id: 10, estado: 'cerrado' }];
    expect(s().sesionVigente()).toBe(false);
    expect(s().cajaBloqueada).toBe(true);
  });

  it('un PIN nuevo no lo quita; sólo desbloquearCaja', () => {
    s().abrirSesionEmpleado(CAJERO, { aparatoAjeno: true });
    s().cerrarSesionEmpleado();
    s().abrirSesionEmpleado(CAJERO);
    expect(s().cajaBloqueada).toBe(true);
    s().desbloquearCaja();
    expect(s().cajaBloqueada).toBe(false);
  });

  it('se persiste: recargar no lo quita', () => {
    s().abrirSesionEmpleado(CAJERO, { aparatoAjeno: true });
    const guardado = JSON.parse(localStorage.getItem('session-empleado'));
    expect(guardado.state.cajaBloqueada).toBe(true);
  });
});

describe('quienOpera', () => {
  it('con un PIN vigente opera quien lo puso, aunque el aparato sea del dueño', () => {
    expect(
      quienOpera({
        empleadoActivo: CAJERO,
        empleadoVigente: true,
        user: DUENO,
      }),
    ).toBe(CAJERO);
  });

  it('con el PIN caducado opera el aparato', () => {
    expect(
      quienOpera({
        empleadoActivo: CAJERO,
        empleadoVigente: false,
        user: DUENO,
      }),
    ).toBe(DUENO);
  });

  it('sin PIN opera el aparato, y sin nada, nadie', () => {
    expect(quienOpera({ empleadoActivo: null, user: DUENO })).toBe(DUENO);
    expect(quienOpera({})).toBe(null);
  });
});
