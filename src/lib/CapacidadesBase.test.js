// La base respalda a la app con las mismas capacidades (0.3.9).
//
// La RLS por rol pregunta «¿tiene `gestion`?» en SQL (`tiene_capacidad`). Un
// rol sin fila en `roles_permisos` (un local recién nacido) cae en la app a
// `CAPACIDADES_BASE`, y en la base a `capacidades_base`, que es una copia
// escrita en la migración. Si las dos copias se separan, la pantalla deja
// guardar algo que la base rechaza, o al revés, sin que nada avise. Esta
// prueba las ata: lee la última migración (o borrador) que define la función
// y compara.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAPACIDADES_BASE } from './Permisos';

// `import.meta.url` y no `__dirname`: ver `src/test/dinero-con-dos-decimales`.
const SUPA = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../supabase',
);
const MARCA = 'create or replace function public.capacidades_base';

function ultimaDefinicion() {
  const archivos = ['migrations', 'borradores']
    .map((d) => path.join(SUPA, d))
    .filter((d) => fs.existsSync(d))
    .flatMap((d) => fs.readdirSync(d).map((f) => path.join(d, f)))
    .filter((f) => f.endsWith('.sql'))
    .map((f) => ({ f, texto: fs.readFileSync(f, 'utf8') }))
    .filter(({ texto }) => texto.includes(MARCA));
  // Los borradores van después de las migraciones: son lo más nuevo.
  return archivos.at(-1);
}

describe('capacidades_base en SQL', () => {
  it('es la misma que CAPACIDADES_BASE de la app', () => {
    const def = ultimaDefinicion();
    expect(def, 'ninguna migración define capacidades_base').toBeTruthy();
    const m = def.texto
      .slice(def.texto.indexOf(MARCA))
      .match(/select '(\{.*?\})'::jsonb as b/s);
    expect(m, `no encuentro el JSON en ${def.f}`).toBeTruthy();
    expect(JSON.parse(m[1])).toEqual(CAPACIDADES_BASE);
  });
});
