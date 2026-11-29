// @vitest-environment jsdom
// jsdom a propósito: el store persiste en localStorage al crearse.
//
// ── H30: LOS AVISOS SE PISABAN (0.3.5) ──────────────────────────────────────
// Hasta la 0.3.4 `showToast` guardaba un solo aviso con un reloj de 3.5 s: el
// nuevo reemplazaba al anterior y el reloj del viejo borraba al nuevo antes
// de tiempo. Estas pruebas recorren el almacén con relojes falsos, que es
// donde vivía el fallo; la regla de la pila está en lib/Avisos.test.js.
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../api/supabase', () => ({
  supabase: { from: () => ({}), channel: () => ({}) },
}));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ restauranteId: 'rest-1' }) },
}));
vi.mock('./useSyncStore', () => ({
  useSyncStore: { getState: () => ({ enqueueAction: async () => {} }) },
}));

import { useAppStore } from './useAppStore';
import { LLAVE_CONFIRMACIONES } from '../lib/Avisos';

// Lee también el `toast` de antes de la 0.3.5, para que el control negativo
// falle por lo que hace el código viejo y no por cómo se llamaba el campo.
const visibles = () => {
  const { avisos, toast } = useAppStore.getState();
  if (Array.isArray(avisos)) return avisos.map((a) => a.msg);
  return toast ? [toast.msg] : [];
};
const avisa = (...a) => useAppStore.getState().showToast(...a);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.removeItem(LLAVE_CONFIRMACIONES);
  useAppStore.setState({
    avisos: useAppStore.getInitialState().avisos,
    toast: null,
  });
});
afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

describe('showToast: la pila', () => {
  it('dos avisos seguidos se ven los dos', () => {
    avisa('Traspaso completado', 'success');
    avisa('Comanda enviada', 'success');
    expect(visibles()).toEqual(['Traspaso completado', 'Comanda enviada']);
  });

  it('el reloj del aviso viejo ya no borra al nuevo antes de tiempo', () => {
    // ── LA AFIRMACIÓN, Y SU CONTROL NEGATIVO ─────────────────────────────
    // Con `faab8b1` el segundo se iba a los 3.5 s, medio segundo después de
    // salir, por el reloj que dejó el primero.
    avisa('primero', 'success');
    vi.advanceTimersByTime(3000);
    avisa('segundo', 'success');
    vi.advanceTimersByTime(600); // 3.6 s: el primero ya se fue
    expect(visibles()).toEqual(['segundo']);
    vi.advanceTimersByTime(3000); // 6.6 s: el segundo cumplió sus 3.5 s
    expect(visibles()).toEqual([]);
  });

  it('un error se queda hasta que lo cierren', () => {
    avisa('No se pudo abrir el turno. Intenta de nuevo.', 'error');
    vi.advanceTimersByTime(60_000);
    expect(visibles()).toEqual([
      'No se pudo abrir el turno. Intenta de nuevo.',
    ]);
    const [aviso] = useAppStore.getState().avisos;
    useAppStore.getState().cerrarAviso(aviso.id);
    expect(visibles()).toEqual([]);
  });

  it('una advertencia dura 6 s', () => {
    avisa('Stock insuficiente', 'warning');
    vi.advanceTimersByTime(5900);
    expect(visibles()).toEqual(['Stock insuficiente']);
    vi.advanceTimersByTime(200);
    expect(visibles()).toEqual([]);
  });

  it('repetir el mismo aviso le reinicia el tiempo, sin duplicarlo', () => {
    avisa('Comanda enviada', 'success');
    vi.advanceTimersByTime(3000);
    avisa('Comanda enviada', 'success');
    vi.advanceTimersByTime(3000); // 6 s desde el primero, 3 s desde el segundo
    expect(visibles()).toEqual(['Comanda enviada']);
    vi.advanceTimersByTime(600);
    expect(visibles()).toEqual([]);
  });

  it('con las confirmaciones apagadas en este aparato, sólo salen advertencias y errores', () => {
    localStorage.setItem(LLAVE_CONFIRMACIONES, '0');
    avisa('Traspaso completado', 'success');
    avisa('Sin conexión', 'info');
    avisa('Stock insuficiente', 'warning');
    avisa('No se pudo guardar', 'error');
    expect(visibles()).toEqual(['Stock insuficiente', 'No se pudo guardar']);
  });
});
