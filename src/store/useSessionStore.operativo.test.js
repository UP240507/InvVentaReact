// @vitest-environment jsdom
// jsdom a propósito: las marcas se persisten en localStorage.
//
// El salvavidas (0.3.8): el dueño o el gerente entra con su PIN operativo a
// las pantallas de mesero, con las capacidades de su puesto (D11 y F, 03-dic).
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => ({
  app: {
    turnos: [{ id: 10, estado: 'abierto' }],
    roles_permisos: [
      {
        rol: 'Gerente',
        capacidades: {
          rutas: ['dashboard', 'mesas', 'pos', 'kds', 'empleados'],
          ruta_inicial: '/dashboard',
          gestion: true,
          elevado: true,
          exento_turno: true,
          cobra: true,
          autoriza_descuentos: true,
          purga_estaciones: ['Barra'],
        },
      },
      {
        rol: 'Admin',
        capacidades: {
          rutas: ['*'],
          gestion: true,
          elevado: true,
          cobra: true,
        },
      },
    ],
  },
}));

vi.mock('./useAppStore', () => ({
  useAppStore: { getState: () => h.app },
}));

import { useSessionStore } from './useSessionStore';
import { capacidadesOperativas, esMismaPersona } from '../lib/Permisos';

const SAIRI = { id: 7, nombre: 'Sairi', rol: 'Gerente' };
const s = () => useSessionStore.getState();

beforeEach(() => {
  s().cerrarSesionEmpleado();
  s().fijarCuentaOperativa(null);
});

describe('capacidadesOperativas', () => {
  const ger = h.app.roles_permisos[0].capacidades;

  it('pantallas de mesero, sin la administración', () => {
    const c = capacidadesOperativas(ger);
    expect(c.rutas).toEqual(['mesas', 'pos', 'perfil', 'kds']);
    expect(c.ruta_inicial).toBe('/mesas');
    expect(c.gestion).toBe(false);
    expect(c.elevado).toBe(false);
  });

  it('con las capacidades de su puesto: cobra y autoriza', () => {
    const c = capacidadesOperativas(ger);
    expect(c.cobra).toBe(true);
    expect(c.autoriza_descuentos).toBe(true);
  });

  it('espera la caja como un mesero', () => {
    expect(capacidadesOperativas(ger).exento_turno).toBe(false);
  });

  it('el KDS sólo si purga en alguna estación', () => {
    expect(capacidadesOperativas({ purga_estaciones: [] }).rutas).not.toContain(
      'kds',
    );
    expect(capacidadesOperativas({ purga_kds: true }).rutas).toContain('kds');
    expect(capacidadesOperativas(null).rutas).toEqual([
      'mesas',
      'pos',
      'perfil',
    ]);
  });
});

describe('esMismaPersona', () => {
  it('el 1 de staff no es el 1 de usuarios', () => {
    expect(
      esMismaPersona({ id: 1, esEmpleado: true }, { id: 1, esEmpleado: false }),
    ).toBe(false);
    expect(
      esMismaPersona(
        { id: 1, esEmpleado: true },
        { id: '1', esEmpleado: true },
      ),
    ).toBe(true);
    expect(esMismaPersona(null, { id: 1 })).toBe(false);
  });
});

describe('el modo operativo en la sesión', () => {
  it('en la caja, el PIN operativo pone a esa persona en modo operativo', () => {
    s().abrirSesionEmpleado(SAIRI, { aparatoAjeno: true, operativo: true });
    expect(s().enModoOperativo(s().empleadoActivo)).toBe(true);
    expect(s().getRutaInicial()).toBe('/mesas');
    expect(s().puedeAcceder('/empleados')).toBe(false);
    expect(s().puedeAcceder('/kds')).toBe(true);
  });

  it('con su PIN de siempre, la misma persona entra con su rol entero', () => {
    s().abrirSesionEmpleado(SAIRI, { aparatoAjeno: true });
    expect(s().enModoOperativo(s().empleadoActivo)).toBe(false);
    expect(s().getRutaInicial()).toBe('/dashboard');
  });

  it('LA QUE IMPORTA: el modo se va con la sesión del PIN', () => {
    s().abrirSesionEmpleado(SAIRI, { aparatoAjeno: true, operativo: true });
    s().cerrarSesionEmpleado();
    expect(s().modoOperativo).toBe(false);
    s().abrirSesionEmpleado(SAIRI, { aparatoAjeno: true });
    expect(s().getRutaInicial()).toBe('/dashboard');
  });

  it('en su teléfono, la cuenta operativa sigue aunque cheque con su PIN normal', () => {
    s().fijarCuentaOperativa({ ...SAIRI, esEmpleado: true });
    s().abrirSesionEmpleado(SAIRI);
    expect(s().enModoOperativo(s().empleadoActivo)).toBe(true);
    expect(s().getRutaInicial()).toBe('/mesas');
  });

  it('la cuenta operativa no alcanza a otra persona en ese teléfono', () => {
    s().fijarCuentaOperativa({ ...SAIRI, esEmpleado: true });
    s().abrirSesionEmpleado({ id: 8, nombre: 'Otro', rol: 'Gerente' });
    expect(s().enModoOperativo(s().empleadoActivo)).toBe(false);
  });

  it('las dos marcas se persisten', () => {
    s().fijarCuentaOperativa({ ...SAIRI, esEmpleado: true });
    s().abrirSesionEmpleado(SAIRI, { operativo: true });
    const g = JSON.parse(localStorage.getItem('session-empleado')).state;
    expect(g.modoOperativo).toBe(true);
    expect(g.cuentaOperativa).toEqual({ id: 7, esEmpleado: true });
  });
});
