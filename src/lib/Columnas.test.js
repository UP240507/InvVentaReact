import { describe, it, expect } from 'vitest';
import {
  COLUMNAS_STAFF,
  COLUMNAS_USUARIOS,
  CAMPOS_DE_PIN,
  sinPin,
} from './Columnas';

describe('lo que la app pide de staff y usuarios', () => {
  it('nunca pide un PIN', () => {
    for (const lista of [COLUMNAS_STAFF, COLUMNAS_USUARIOS]) {
      const cols = lista.split(',');
      expect(cols).not.toContain('*');
      for (const c of CAMPOS_DE_PIN) expect(cols).not.toContain(c);
    }
  });

  it('sinPin quita los tres y deja lo demás', () => {
    expect(
      sinPin({ id: 1, nombre: 'Ana', pin: '1', pin_acceso: '1', pin_operativo: '2' }),
    ).toEqual({ id: 1, nombre: 'Ana' });
    expect(sinPin(null)).toBeNull();
  });
});
