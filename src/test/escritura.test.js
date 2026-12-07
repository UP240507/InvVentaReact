// Escritura de la 0.3.11 (07-dic): en lo que lee el usuario van comillas
// rectas "" y paréntesis, no comillas angulares ni rayas. Se decidió así
// porque es lo que escribe la gente del local y lo que sale igual en el
// teléfono, en la caja y en el papel.
//
// La prueba lee los textos con el parser de vite y no con una expresión
// regular: los comentarios del repo están llenos de «» y —, y esos se quedan
// (son para quien programa). Sólo cuentan las cadenas, las plantillas y el
// texto de JSX.
//
// El "—" suelto sí se queda: es la marca de "sin dato" en tablas, tickets y
// cortes, no una raya dentro de una frase.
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

function textosConEscrituraVieja(nombre, codigo) {
  const { program, errors } = parseSync(nombre, codigo);
  if (errors.length) throw new Error(`${nombre}: ${errors[0].message}`);
  const linea = (pos) => codigo.slice(0, pos).split('\n').length;
  const hallados = [];
  const visitar = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(visitar);
    let texto = null;
    if (n.type === 'Literal' && typeof n.value === 'string') texto = n.value;
    else if (n.type === 'JSXText') texto = n.value;
    else if (n.type === 'TemplateElement') texto = n.value.raw;
    if (texto !== null) {
      const angulares = /[«»]/.test(texto);
      const raya = texto.includes('—') && texto.trim() !== '—';
      if (angulares || raya) {
        hallados.push(
          `${nombre}:${linea(n.start)} ${JSON.stringify(texto.trim())}`,
        );
      }
    }
    for (const k in n) if (k !== 'comments') visitar(n[k]);
  };
  visitar(program);
  return hallados;
}

describe('escritura de los textos que ve el usuario', () => {
  it('la prueba distingue un texto de un comentario', () => {
    const codigo = [
      '// «esto» — es comentario',
      "const a = 'Sin internet — trabajando local';",
      "const b = '—';",
      'const c = <p>Necesita «{x}»</p>;',
    ].join('\n');
    expect(textosConEscrituraVieja('x.jsx', codigo)).toEqual([
      'x.jsx:2 "Sin internet — trabajando local"',
      'x.jsx:4 "Necesita «"',
      'x.jsx:4 "»"',
    ]);
  });

  it('ningún texto de la app lleva «» ni raya dentro de una frase', () => {
    const hallados = archivosDeLaApp(raiz).flatMap((p) =>
      textosConEscrituraVieja(
        path.relative(raiz, p).split(path.sep).join('/'),
        fs.readFileSync(p, 'utf8'),
      ),
    );
    expect(hallados).toEqual([]);
  });
});
