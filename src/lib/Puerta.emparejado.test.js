// H32, D5 (Chris, 06-dic): por PIN sólo se entra desde un teléfono emparejado.
import { describe, it, expect, vi } from 'vitest';

vi.mock('./Hub', () => ({ leerToken: () => '', enTauri: () => false }));

import { exigeEmparejado } from './Puerta';

describe('exigeEmparejado', () => {
  it('en la app compilada (teléfonos y E2E) se exige', () => {
    expect(exigeEmparejado({ modo: 'production', tauri: false })).toBe(true);
    expect(exigeEmparejado({ modo: 'e2e', tauri: false })).toBe(true);
  });

  it('en la caja no: la caja es el hub', () => {
    expect(exigeEmparejado({ modo: 'production', tauri: true })).toBe(false);
  });

  it('en desarrollo no: Vite sirve la app y no hay hub en el origen', () => {
    expect(exigeEmparejado({ modo: 'development', tauri: false })).toBe(false);
  });
});
