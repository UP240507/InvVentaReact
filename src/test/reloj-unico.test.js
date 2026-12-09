// H52 (08-dic): sólo `lib/Reloj.js` lee el reloj del aparato.
//
// Un `new Date()` suelto en una pantalla vuelve a fechar con el teléfono:
// el que adelantó la fecha checa mañana. Y un `getHours()` o un
// `toLocaleTimeString()` cuentan en la zona del teléfono, no en la del local.
// Esta prueba lee el código con el parser de vite (no con una expresión
// regular, para no tropezar con comentarios) y falla con cualquiera de esos
// fuera de `lib/Reloj.js`.
//
// Lo permitido: `new Date(algo)` (convertir un valor que ya existe) y los
// métodos UTC (`getUTCHours`, `toISOString`), que no dependen de la zona.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'vite';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const PERMITIDO = new Set(['lib/Reloj.js']);

const CALENDARIO_DEL_TELEFONO =
  /^(get|set)(FullYear|Month|Date|Day|Hours|Minutes|Seconds)$/;
const FORMATO_DE_FECHA = /^toLocale(Date|Time)String$/;
// `toLocaleString` también lo usan los números (dinero): sólo cuenta cuando
// lo que se formatea es claramente una fecha.
const PARECE_FECHA = /fecha|desde|hasta|^d$|_en$|_ms$/i;

function archivosDeLaApp(dir, lista = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'test') archivosDeLaApp(p, lista);
    } else if (/\.jsx?$/.test(e.name) && !/\.(test|spec)\./.test(e.name)) {
      lista.push(p);
    }
  }
  return lista;
}

function nombreDe(n) {
  if (!n) return '';
  if (n.type === 'Identifier') return n.name;
  if (n.type === 'MemberExpression' && !n.computed) return n.property.name;
  if (n.type === 'NewExpression' && n.callee?.name === 'Date') return 'fecha';
  if (n.type === 'CallExpression' && n.callee?.name === 'Number')
    return nombreDe(n.arguments[0]);
  return '';
}

function usosDelRelojDelAparato(nombre, codigo) {
  const { program, errors } = parseSync(nombre, codigo);
  if (errors.length) throw new Error(`${nombre}: ${errors[0].message}`);
  const linea = (pos) => codigo.slice(0, pos).split('\n').length;
  const hallados = [];
  const anota = (n, que) => hallados.push(`${nombre}:${linea(n.start)} ${que}`);
  const visitar = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(visitar);
    if (
      n.type === 'NewExpression' &&
      n.callee?.name === 'Date' &&
      n.arguments.length === 0
    ) {
      anota(n, 'new Date()');
    }
    if (
      n.type === 'CallExpression' &&
      n.callee?.type === 'MemberExpression' &&
      !n.callee.computed
    ) {
      const obj = n.callee.object;
      const metodo = n.callee.property?.name || '';
      if (obj?.name === 'Date' && metodo === 'now') anota(n, 'Date.now()');
      if (CALENDARIO_DEL_TELEFONO.test(metodo)) anota(n, `.${metodo}()`);
      if (FORMATO_DE_FECHA.test(metodo)) anota(n, `.${metodo}()`);
      if (metodo === 'toLocaleString' && PARECE_FECHA.test(nombreDe(obj))) {
        anota(n, '.toLocaleString() de una fecha');
      }
    }
    for (const k in n) if (k !== 'comments') visitar(n[k]);
  };
  visitar(program);
  return hallados;
}

describe('el reloj del aparato sólo se lee en lib/Reloj.js', () => {
  it('la prueba encuentra cada forma de leerlo', () => {
    const codigo = [
      '// new Date() en un comentario no cuenta',
      'const a = new Date();',
      'const b = Date.now();',
      'const c = new Date(x).getHours();',
      'const d = f.toLocaleTimeString("es-MX");',
      'const e = new Date(v.fecha).toLocaleString("es-MX");',
      'const g = total.toLocaleString("es-MX");',
      'const h = new Date(x).toISOString() + new Date(y).getUTCHours();',
    ].join('\n');
    expect(usosDelRelojDelAparato('x.js', codigo)).toEqual([
      'x.js:2 new Date()',
      'x.js:3 Date.now()',
      'x.js:4 .getHours()',
      'x.js:5 .toLocaleTimeString()',
      'x.js:6 .toLocaleString() de una fecha',
    ]);
  });

  it('ninguna pantalla ni store lee la hora o la zona del teléfono', () => {
    const hallados = archivosDeLaApp(raiz)
      .map((p) => path.relative(raiz, p).split(path.sep).join('/'))
      .filter((rel) => !PERMITIDO.has(rel))
      .flatMap((rel) =>
        usosDelRelojDelAparato(
          rel,
          fs.readFileSync(path.join(raiz, rel), 'utf8'),
        ),
      );
    expect(hallados).toEqual([]);
  });
});
