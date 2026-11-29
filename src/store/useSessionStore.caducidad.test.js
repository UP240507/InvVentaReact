// @vitest-environment jsdom
// jsdom a propósito: la sesión persiste en localStorage; en node no se escribe.
// Ver vitest.config.js.
// src/store/useSessionStore.caducidad.test.js
//
// La sesión de un aparato caduca al cerrarse el turno en el que se abrió.
//
// Hasta el 01-sep no caducaba NUNCA: `horaEntrada` se guardaba, se persistía, y
// no lo leía nadie. Un teléfono que entró una vez seguía dentro semanas
// después, con el nombre de quien lo abrió.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => ({ app: { turnos: [], roles_permisos: [] } }));

vi.mock('./useAppStore', () => ({
  useAppStore: { getState: () => h.app },
}));

import { useSessionStore } from './useSessionStore';

const MESERO = { id: 3, nombre: 'Sairi', rol: 'Mesero' };
const abierto = (id) => ({ id, estado: 'abierto' });
const cerrado = (id) => ({ id, estado: 'cerrado' });
const cerradoEn = (id, fecha_cierre) => ({
  id,
  estado: 'cerrado',
  fecha_cierre,
});

const s = () => useSessionStore.getState();

beforeEach(() => {
  h.app.turnos = [];
  s().cerrarSesionEmpleado();
});

describe('sesionVigente', () => {
  it('al entrar se guarda el turno al que pertenece la sesión', () => {
    h.app.turnos = [abierto(10)];
    s().abrirSesionEmpleado(MESERO);
    expect(s().turnoId).toBe(10);
    expect(s().sesionVigente()).toBe(true);
  });

  it('LA QUE IMPORTA: al cerrarse ese turno, la sesión deja de valer', () => {
    h.app.turnos = [abierto(10)];
    s().abrirSesionEmpleado(MESERO);

    h.app.turnos = [cerrado(10)];
    expect(s().sesionVigente()).toBe(false);
  });

  it('un turno NUEVO no revive la sesión vieja', () => {
    // El caso de mañana por la mañana: se abre la caja otra vez y el teléfono
    // que quedó encendido desde ayer NO tiene que volver a entrar solo.
    h.app.turnos = [abierto(10)];
    s().abrirSesionEmpleado(MESERO);

    h.app.turnos = [cerrado(10), abierto(11)];
    expect(s().sesionVigente()).toBe(false);
  });

  it('sin turno abierto al entrar, no hay a qué colgar la caducidad', () => {
    // Quien entra antes de que se abra la caja no puede quedar a merced de que
    // otro cierre un turno cualquiera.
    h.app.turnos = [];
    s().abrirSesionEmpleado(MESERO);
    expect(s().turnoId).toBeNull();

    h.app.turnos = [cerrado(99)];
    expect(s().sesionVigente()).toBe(true);
  });

  // ── LA SESIÓN QUE NACE SIN TURNO (0.3.6, H32, Chris 28-nov) ──────────────
  // La excepción de arriba era más ancha de lo necesario: una sesión abierta
  // sin turno no caducaba NUNCA. El 27-nov un teléfono siguió dentro con la
  // sesión de una Chef que había entrado sin turno. Ahora se cuelga del primer
  // turno que se cierra DESPUÉS de su entrada: quien entró antes de abrir la
  // caja sigue dentro todo el turno, y sale cuando ese turno cierra.
  it('sin turno al entrar: caduca cuando cierra el turno que se abrió después', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-27T14:00:00Z'));
    h.app.turnos = [];
    s().abrirSesionEmpleado(MESERO);

    // Se abre la caja: sigue dentro.
    h.app.turnos = [abierto(11)];
    expect(s().sesionVigente()).toBe(true);

    // ── LA AFIRMACIÓN, Y SU CONTROL NEGATIVO ─────────────────────────────
    // Con `1682346` seguía dentro para siempre.
    h.app.turnos = [cerradoEn(11, '2026-11-27T22:00:00Z')];
    expect(s().sesionVigente()).toBe(false);
    vi.useRealTimers();
  });

  it('sin turno al entrar: un turno que cerró ANTES de su entrada no la toca', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-27T14:00:00Z'));
    h.app.turnos = [cerradoEn(10, '2026-11-26T22:00:00Z')];
    s().abrirSesionEmpleado(MESERO);
    expect(s().turnoId).toBeNull();
    expect(s().sesionVigente()).toBe(true);
    vi.useRealTimers();
  });

  it('sin turno al entrar: la fecha de cierre sin zona se lee en UTC, como la manda Supabase', () => {
    // En la zona de México, «10:00» sin zona leído como hora local serían las
    // 16:00 UTC, DESPUÉS de la entrada (14:00 UTC), y la sesión caducaría por
    // un turno que en realidad cerró antes de que entrara. Leído en UTC es
    // anterior: no la toca. En una máquina en UTC las dos lecturas coinciden,
    // por eso la prueba fija la zona.
    const env = globalThis.process.env;
    const zona = env.TZ;
    env.TZ = 'America/Mexico_City';
    try {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-27T14:00:00Z'));
      h.app.turnos = [];
      s().abrirSesionEmpleado(MESERO);
      h.app.turnos = [cerradoEn(10, '2026-11-27T10:00:00')];
      expect(s().sesionVigente()).toBe(true);
    } finally {
      vi.useRealTimers();
      env.TZ = zona;
    }
  });

  it('EL FALLO PEOR: no se decide por AUSENCIA del turno', () => {
    // Al arrancar, la caja hidrata desde Dexie y luego desde Supabase. Si esto
    // devolviera `false` con la lista todavía vacía, cada arranque echaría a
    // todo el mundo a la pantalla del PIN — y sólo se vería en el local, con la
    // red lenta.
    h.app.turnos = [abierto(10)];
    s().abrirSesionEmpleado(MESERO);

    h.app.turnos = []; // aún no cargan
    expect(s().sesionVigente()).toBe(true);
  });

  it('sin empleado no hay sesión que valga', () => {
    expect(s().sesionVigente()).toBe(false);
  });

  it('salir limpia también el turno, no sólo el nombre', () => {
    h.app.turnos = [abierto(10)];
    s().abrirSesionEmpleado(MESERO);
    s().cerrarSesionEmpleado();
    expect(s().turnoId).toBeNull();
    expect(s().empleadoActivo).toBeNull();
  });

  it('los ids se comparan en texto: 10 y "10" son el mismo turno', () => {
    h.app.turnos = [{ id: '10', estado: 'abierto' }];
    s().abrirSesionEmpleado(MESERO);
    h.app.turnos = [{ id: 10, estado: 'cerrado' }];
    expect(s().sesionVigente()).toBe(false);
  });
});
