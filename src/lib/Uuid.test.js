// H51 (07-dic): el teléfono por http no tiene crypto.randomUUID.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nuevoUuid } from './Uuid';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('nuevoUuid', () => {
  it('sin randomUUID (teléfono por http) sale un uuid v4 válido', () => {
    const sinHttps = {
      getRandomValues: (b) => globalThis.crypto.getRandomValues(b),
    };
    const ids = new Set();
    for (let i = 0; i < 500; i++) {
      const id = nuevoUuid(sinHttps);
      expect(id).toMatch(UUID);
      ids.add(id);
    }
    expect(ids.size).toBe(500);
  });

  it('sin crypto en absoluto también tiene forma de uuid', () => {
    expect(nuevoUuid(undefined)).toMatch(UUID);
  });

  it('con randomUUID usa el del navegador', () => {
    expect(nuevoUuid({ randomUUID: () => 'del-navegador' })).toBe(
      'del-navegador',
    );
  });
});

// El respaldo de antes vivía copiado en cada pantalla. Esta prueba falla si
// alguien vuelve a escribir un id «de respaldo» que no sea uuid.
describe('ningún id de cliente cae a Date.now()', () => {
  const raiz = fileURLToPath(new URL('..', import.meta.url));
  const archivos = [];
  const recorrer = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) recorrer(p);
      else if (/\.(js|jsx)$/.test(e.name) && !/\.test\./.test(e.name))
        archivos.push(p);
    }
  };
  recorrer(raiz);

  it('nadie usa crypto.randomUUID fuera de lib/Uuid.js', () => {
    const culpables = archivos.filter(
      (p) =>
        !p.endsWith(path.join('lib', 'Uuid.js')) &&
        /crypto\??\.randomUUID/.test(fs.readFileSync(p, 'utf8')),
    );
    expect(culpables.map((p) => path.relative(raiz, p))).toEqual([]);
  });
});
