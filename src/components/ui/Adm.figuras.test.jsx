// src/components/ui/Adm.figuras.test.jsx
// ─────────────────────────────────────────────────────────────────────────────
// LO QUE SE ROMPÍA EN EL TELÉFONO Y EN LAPTOP (revisión visual, 31-dic)
//
// jsdom no acomoda nada, así que aquí no se mide: se cuida que no se vuelvan a
// quitar las tres clases que lo arreglaron. La medida se hizo con capturas a
// 390, 820, 1366 y 1920 px.
// ─────────────────────────────────────────────────────────────────────────────
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PageHeader, SearchField } from './Adm';

describe('los primitivos de administración no se aplastan', () => {
  it('el buscador conserva su altura dentro de una columna', () => {
    // En una columna `flex-1` manda sobre `h-10`: medía 20 px en el teléfono.
    render(<SearchField value="" onChange={() => {}} placeholder="Buscar" />);
    const caja = screen.getByPlaceholderText('Buscar').closest('.h-10');
    expect(caja.className).toContain('min-h-10');
  });

  it('el título de la página se lee entero', () => {
    render(<PageHeader title="Recepción de mercancía" />);
    expect(screen.getByRole('heading').className).not.toMatch(/\btruncate\b/);
  });
});

describe('las barras de desplazamiento (D4)', () => {
  it('scrollbar-color no apaga las ::-webkit-scrollbar en Chromium', () => {
    // Desde Chromium 121, declarar cualquiera de las dos propiedades estándar
    // hace que se ignoren las `::-webkit-`: salía la barra de Windows.
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const i = css.indexOf('scrollbar-width: thin');
    expect(i).toBeGreaterThan(-1);
    expect(css.slice(Math.max(0, i - 90), i)).toContain(
      '@supports not selector(::-webkit-scrollbar)',
    );
  });
});
