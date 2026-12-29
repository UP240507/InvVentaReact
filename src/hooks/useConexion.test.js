// Lo que se hace al volver, y cuándo se deja escrito (0.3.20, D6).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  caja: true,
  cola: [],
  alDia: 0,
  auditoria: [],
  rid: 'r1',
}));
vi.mock('../lib/Hub', () => ({ enTauri: () => h.caja }));
vi.mock('../api/preguntarPorInternet', () => ({
  preguntarPorInternet: async () => true,
}));
vi.mock('../store/useAppStore', () => ({
  useAppStore: {
    getState: () => ({ registrarAuditoria: async (f) => h.auditoria.push(f) }),
  },
}));
vi.mock('../features/auth/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ restauranteId: h.rid }) },
}));
vi.mock('../store/useSyncStore', () => ({
  tareasPorSubir: async () => h.cola.shift(),
  useSyncStore: { getState: () => ({}) },
}));
vi.mock('../store/ponerseAlDia', () => ({
  ponerseAlDia: async () => {
    h.alDia += 1;
    return true;
  },
}));

import { alVolver } from './useConexion';

const desde = Date.parse('2026-12-28T14:42:00Z');
const corte = (seg) => ({ desde, hasta: desde + seg * 1000 });

beforeEach(() =>
  Object.assign(h, {
    caja: true,
    cola: [5, 2],
    alDia: 0,
    auditoria: [],
    rid: 'r1',
  }),
);

describe('al volver el internet', () => {
  it('la caja anota un corte de más de un minuto, y cuánto subió', async () => {
    await alVolver(corte(180));
    expect(h.alDia).toBe(1);
    expect(h.auditoria).toHaveLength(1);
    expect(h.auditoria[0].accion).toBe('CORTE_DE_INTERNET');
    expect(h.auditoria[0].detalles).toMatch(/8:42.*8:45.*\(3 min\)/);
    expect(h.auditoria[0].detalles).toContain('subieron 3 de 5');
  });

  it('uno más corto se pone al día sin anotarlo', async () => {
    await alVolver(corte(60));
    expect(h.alDia).toBe(1);
    expect(h.auditoria).toEqual([]);
  });

  it('un teléfono se pone al día, pero no lo anota', async () => {
    h.caja = false;
    await alVolver(corte(180));
    expect(h.alDia).toBe(1);
    expect(h.auditoria).toEqual([]);
  });

  it('sin nadie dentro no hay nada que poner al día', async () => {
    h.rid = null;
    await alVolver(corte(180));
    expect(h.alDia).toBe(0);
  });
});
