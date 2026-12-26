// H42 (0.3.17): la identidad de la cuenta vive en `mesas.orden_actual`.
//
// La base sólo reconoce un cobro repetido o una ronda atrasada si cada aparato
// devuelve lo que leyó: `cuenta_id`, `cobros`, quién la abrió. Una pantalla que
// arme `orden_actual` desde cero la deja sin cuenta y nada da error: la mesa se
// ve bien y la protección desaparece. Y una que la ponga en null a mano no dice
// qué cuenta soltó, así que la base la ignora y la mesa no se libera.
//
// Por eso: todo literal `orden_actual: {…}` parte de lo que había, y soltar es
// sólo de `soltarCuenta`.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'vite';

const raiz = fileURLToPath(new URL('..', import.meta.url));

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

const PARTE_DE_LO_QUE_HABIA = /orden_actual|conCuenta\(|conCobro\(/;

function ordenesDesdeCero(nombre, codigo) {
  const { program, errors } = parseSync(nombre, codigo);
  if (errors.length) throw new Error(`${nombre}: ${errors[0].message}`);
  const halladas = [];
  const visitar = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(visitar);
    if (
      n.type === 'Property' &&
      (n.key?.name ?? n.key?.value) === 'orden_actual'
    ) {
      const v = n.value;
      const linea = codigo.slice(0, n.start).split('\n').length;
      if (v.type === 'Literal' && v.value === null)
        halladas.push(`${nombre}:${linea} la suelta a mano`);
      if (
        v.type === 'ObjectExpression' &&
        !v.properties.some(
          (p) =>
            p.type === 'SpreadElement' &&
            PARTE_DE_LO_QUE_HABIA.test(codigo.slice(p.start, p.end)),
        )
      )
        halladas.push(`${nombre}:${linea} la arma desde cero`);
    }
    for (const k in n) if (k !== 'parent') visitar(n[k]);
  };
  visitar(program);
  return halladas;
}

describe('Nadie arma la cuenta de una mesa desde cero', () => {
  it('la regla reconoce los dos errores y deja pasar lo correcto', () => {
    expect(
      ordenesDesdeCero(
        'x.jsx',
        `const a = { orden_actual: { items } };
         const b = { orden_actual: null };
         const c = { orden_actual: { ...conCuenta(m.orden_actual), items } };`,
      ),
    ).toEqual(['x.jsx:1 la arma desde cero', 'x.jsx:2 la suelta a mano']);
  });

  it('en toda la app', () => {
    const halladas = archivosDeLaApp(raiz)
      .map((p) => [path.relative(raiz, p).split(path.sep).join('/'), p])
      .filter(([n]) => n !== 'lib/Cuenta.js')
      .flatMap(([n, p]) => ordenesDesdeCero(n, fs.readFileSync(p, 'utf8')));
    expect(halladas).toEqual([]);
  });
});
