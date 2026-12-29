// Sólo `lib/Conexion.js` mira si hay enlace (0.3.20). `navigator.onLine` dice
// que sí con el wifi arriba y sin internet: una pantalla que lo lea por su
// cuenta vuelve a esperar a una base que no va a contestar.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'vite';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const PERMITIDO = new Set(['lib/Conexion.js']);

function archivos(dir, lista = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'test') archivos(p, lista);
    } else if (/\.jsx?$/.test(e.name) && !/\.(test|spec)\./.test(e.name))
      lista.push(p);
  }
  return lista;
}

function lecturas(nombre, codigo) {
  const { program, errors } = parseSync(nombre, codigo);
  if (errors.length) throw new Error(`${nombre}: ${errors[0].message}`);
  const hallados = [];
  const visitar = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(visitar);
    if (n.type === 'MemberExpression' && n.property?.name === 'onLine')
      hallados.push(`${nombre}:${codigo.slice(0, n.start).split('\n').length}`);
    for (const k in n) if (k !== 'comments') visitar(n[k]);
  };
  visitar(program);
  return hallados;
}

describe('una sola señal de conexión', () => {
  it('la prueba encuentra las formas de leerlo, y no los comentarios', () => {
    const codigo = [
      '// navigator.onLine',
      'if (!navigator.onLine) a();',
      'const b = globalThis.navigator?.onLine;',
    ].join('\n');
    expect(lecturas('x.js', codigo)).toEqual(['x.js:2', 'x.js:3']);
  });

  it('nadie más lee navigator.onLine', () => {
    const hallados = archivos(raiz)
      .map((p) => path.relative(raiz, p).split(path.sep).join('/'))
      .filter((rel) => !PERMITIDO.has(rel))
      .flatMap((rel) =>
        lecturas(rel, fs.readFileSync(path.join(raiz, rel), 'utf8')),
      );
    expect(hallados).toEqual([]);
  });
});
