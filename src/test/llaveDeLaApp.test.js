import { describe, it, expect } from 'vitest';
import {
  motivoContraLaLlave,
  llaveDeLaApp,
} from '../../scripts/llave-de-la-app.mjs';

describe('la llave que va dentro del compilado (0.3.15)', () => {
  it('se niega a compilar con la llave vieja (un JWT)', () => {
    expect(motivoContraLaLlave('eyJhbGciOiJIUzI1NiJ9.e30.x')).toMatch(/vieja/);
    expect(motivoContraLaLlave('"eyJhbGciOiJIUzI1NiJ9.e30.x"')).toMatch(
      /vieja/,
    );
  });
  it('acepta la publicable', () => {
    expect(motivoContraLaLlave('sb_publishable_abc123')).toBeNull();
  });
  it('sin llave tampoco compila', () => {
    expect(motivoContraLaLlave('')).toMatch(/Falta/);
  });
  it('el plugin truena al compilar con la vieja y sólo aplica a build', () => {
    const p = llaveDeLaApp();
    expect(p.apply).toBe('build');
    expect(() =>
      p.configResolved({ env: { VITE_SUPABASE_KEY: 'eyJx.y.z' } }),
    ).toThrow(/No se compila/);
    expect(() =>
      p.configResolved({ env: { VITE_SUPABASE_KEY: 'sb_publishable_x' } }),
    ).not.toThrow();
  });
});
