// src/components/ui/OpsButton.test.jsx
// La tecla impresa en el botón (0.3.7). En el teléfono no hay teclado, y el
// chip «F2» partía «A Producción» en dos renglones. jsdom no evalúa media
// queries, así que la cadena se comprueba en sus dos eslabones: el chip lleva
// `.solo-raton`, y `.solo-raton` se esconde en puntero grueso en index.css.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, screen } from '@testing-library/react';
import { OpsButton } from './Ops';

describe('OpsButton y su tecla', () => {
  it('la tecla sólo se pinta donde hay ratón', () => {
    render(<OpsButton tecla="F2">A Producción</OpsButton>);
    const kbd = screen.getByText('F2');
    expect(kbd.tagName).toBe('KBD');
    expect(kbd.classList.contains('solo-raton')).toBe(true);
  });

  it('sin tecla no hay chip', () => {
    const { container } = render(<OpsButton>Pedir Cuenta</OpsButton>);
    expect(container.querySelector('kbd')).toBeNull();
  });

  it('.solo-raton se esconde en puntero grueso', () => {
    const css = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../../index.css'),
      'utf-8',
    );
    // El bloque entero: la media query, la clase y el display:none, juntos.
    expect(css).toMatch(
      /@media \(pointer: coarse\)\s*\{\s*\.solo-raton\s*\{\s*display:\s*none;/,
    );
  });
});
