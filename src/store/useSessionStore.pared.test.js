// @vitest-environment jsdom
// jsdom a propósito: la sesión persiste en localStorage; en node no se escribe.
// src/store/useSessionStore.pared.test.js
//
// La pared (H54): quien checa no opera sin una entrada vigente. El 12-dic el
// cajero cerró el turno, conservó su sesión (H32) y abrió el siguiente sin
// pasar por el reloj.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { horaBase } from '../lib/Reloj';

const h = vi.hoisted(() => ({
  app: { turnos: [], roles_permisos: [], asistencias: [] },
}));

vi.mock('./useAppStore', () => ({
  useAppStore: { getState: () => h.app },
}));

import { useSessionStore } from './useSessionStore';

const CAJERO = { id: 5, nombre: 'Carlos', rol: 'Cajero' };
const GERENTE = { id: 6, nombre: 'Sairi', rol: 'Gerente' };
const ADMIN = { id: 9, nombre: 'Dueño', rol: 'Admin' };
const haceHoras = (h) =>
  new Date(horaBase().getTime() - h * 3600000).toISOString();
const marca = (empleado_id, tipo, horas) => ({
  empleado_id: String(empleado_id),
  tipo,
  fecha_hora: haceHoras(horas),
});

const s = () => useSessionStore.getState();

beforeEach(() => {
  h.app.asistencias = [];
  h.app.turnos = [];
  s().cerrarSesionEmpleado();
});

describe('faltaMarca', () => {
  it('sin persona por PIN no hay a quién pedirle la marca', () => {
    expect(s().faltaMarca()).toBe(false);
  });

  it('LA QUE IMPORTA: el cajero cuya última marca es una salida no pasa', () => {
    h.app.asistencias = [marca(5, 'entrada', 30), marca(5, 'salida', 20)];
    s().abrirSesionEmpleado(CAJERO);
    expect(s().faltaMarca()).toBe(true);
  });

  it('con su entrada de hace dos horas pasa', () => {
    h.app.asistencias = [marca(5, 'entrada', 2)];
    s().abrirSesionEmpleado(CAJERO);
    expect(s().faltaMarca()).toBe(false);
  });

  it('una entrada de hace más de 18 h ya no vale: se vuelve a marcar', () => {
    h.app.asistencias = [marca(5, 'entrada', 19)];
    s().abrirSesionEmpleado(CAJERO);
    expect(s().faltaMarca()).toBe(true);
  });

  it('el gerente también checa, aunque sea exento de turno y entre operativo', () => {
    s().abrirSesionEmpleado(GERENTE, { operativo: true });
    expect(s().faltaMarca()).toBe(true);
  });

  it('quien no checa (el Admin) nunca queda fuera', () => {
    s().abrirSesionEmpleado(ADMIN);
    expect(s().faltaMarca()).toBe(false);
  });
});
