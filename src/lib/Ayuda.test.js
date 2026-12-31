// @vitest-environment node
//
// La ayuda nombra botones. Si uno cambia de nombre y la ayuda no, manda a la
// persona a buscar algo que ya no existe: peor que no tener ayuda. Por eso lo
// primero que se prueba es que cada «texto» siga escrito en su pantalla.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AYUDA,
  ayudaDe,
  ayudaVisible,
  buscarAyuda,
  porGrupo,
  textoDePaso,
} from './Ayuda';
import { getCapacidades, puedeVerRuta, tieneFlag } from './Permisos';
import { cartaDeRuta } from './Navegacion';

const SRC = fileURLToPath(new URL('..', import.meta.url));

// Dónde puede estar escrito lo que nombra cada pantalla. La Mesa abre La Caja,
// y por eso sus pasos nombran botones de las dos.
const DONDE = {
  '/mesas': ['features/operacion', 'features/pos', 'lib/Recados.js'],
  '/pos': ['features/pos', 'features/operacion', 'lib/Rondas.js'],
  '/kds': ['features/kds'],
  '/propinas': ['features/operacion'],
  '/asistencias': ['features/rh'],
  '/dashboard': ['features/dashboard', 'components/SidebarLayout.jsx'],
};

function leer(rel) {
  const p = path.join(SRC, rel);
  if (!fs.statSync(p).isDirectory()) return fs.readFileSync(p, 'utf8');
  return fs
    .readdirSync(p)
    .filter((f) => !f.includes('.test.'))
    .map((f) => leer(path.join(rel, f)))
    .join('\n');
}

/** Sin comentarios: un botón mencionado en un comentario no es un botón. */
const codigo = (ruta) =>
  DONDE[ruta]
    .map(leer)
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s+/g, ' ');

/** El texto tal cual, empezando y terminando donde empieza y termina. */
const estaEscrito = (fuente, texto) => {
  const t = texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[>'"\`}¿¡ ])${t}(?=[<'"\`{ ]|$)`).test(fuente);
};

const textosDe = (t) => [
  ...t.pasos.flatMap((p) => (typeof p === 'string' ? [p] : [p.pc, p.tel])),
  t.nota || '',
];
const nombrados = (t) =>
  textosDe(t).flatMap((x) => [...x.matchAll(/"([^"]+)"/g)].map((m) => m[1]));

describe('Lo que nombra la ayuda existe', () => {
  for (const p of AYUDA) {
    it(`en ${cartaDeRuta(p.ruta)?.nombre || p.ruta}`, () => {
      const fuente = codigo(p.ruta);
      const faltan = p.tareas.flatMap((t) =>
        nombrados(t)
          .filter((n) => !estaEscrito(fuente, n))
          .map((n) => `${t.id}: "${n}"`),
      );
      expect(faltan).toEqual([]);
    });
  }

  it('y un botón que nadie escribió se detecta', () => {
    const fuente = codigo('/mesas');
    expect(estaEscrito(fuente, 'Traspasar cuenta')).toBe(true);
    expect(estaEscrito(fuente, 'Mudar la mesa')).toBe(false);
  });

  it('los colores de La Mesa se llaman como en la leyenda', () => {
    const { colores } = AYUDA.find((p) => p.ruta === '/mesas');
    const fuente = codigo('/mesas');
    for (const c of colores) expect(estaEscrito(fuente, c.texto)).toBe(true);
  });
});

describe('Cómo está escrita', () => {
  const tareas = AYUDA.flatMap((p) => p.tareas);

  it('cada tarea tiene su propio id y pasos para los dos aparatos', () => {
    expect(new Set(tareas.map((t) => t.id)).size).toBe(tareas.length);
    for (const t of tareas)
      for (const paso of t.pasos) {
        expect(textoDePaso(paso, true)).toBeTruthy();
        expect(textoDePaso(paso, false)).toBeTruthy();
      }
  });

  it('cinco pasos a lo más: con más, son dos tareas', () => {
    for (const t of tareas) expect(t.pasos.length).toBeLessThanOrEqual(5);
  });
});

const visiblesDe = (rol) => {
  const cap = getCapacidades(rol, []);
  return ayudaVisible(
    (r) => puedeVerRuta(cap, r),
    (f) => tieneFlag(cap, f),
  );
};
const ids = (visibles) => visibles.flatMap((p) => p.tareas.map((t) => t.id));

describe('Cada quien ve la suya', () => {
  it('al mesero no se le explica cobrar, ni repartir zonas, ni el corte', () => {
    const v = ids(visiblesDe('Mesero'));
    expect(v).toContain('mesa-abrir');
    expect(v).toContain('caja-mandar-a-caja');
    for (const no of [
      'caja-cobrar',
      'mesa-zonas',
      'turno-corte',
      'comal-listo',
    ])
      expect(v).not.toContain(no);
  });

  it('al cajero sí el corte, aunque La Tabla no sea suya', () => {
    const visibles = visiblesDe('Cajero');
    expect(ids(visibles)).toContain('turno-corte');
    expect(ids(visibles)).toContain('caja-cobrar');
    expect(ids(visibles)).not.toContain('caja-mandar-a-caja');
    expect(ayudaDe(visibles, '/dashboard')).toBeNull();
  });

  it('la cocina ve El Comal y cómo marcar su salida', () => {
    const visibles = visiblesDe('Chef');
    expect(visibles.map((p) => p.ruta)).toEqual(['/kds', '/asistencias']);
    expect(ids(visibles)).not.toContain('reloj-quien');
  });

  it('el dueño ve todas menos la que es de quien no cobra', () => {
    const total = AYUDA.flatMap((p) => p.tareas).length;
    expect(ids(visiblesDe('Admin'))).toHaveLength(total - 1);
  });

  it('una pantalla sin pasos escritos no inventa', () => {
    expect(ayudaDe(visiblesDe('Admin'), '/gastos')).toBeNull();
    expect(ayudaDe(visiblesDe('Admin'), '/mesas/')?.ruta).toBe('/mesas');
  });
});

describe('Buscar', () => {
  const todo = visiblesDe('Admin');
  const halla = (q, ruta) => buscarAyuda(todo, q, ruta).map((r) => r.tarea.id);

  it('no le importan los acentos ni el orden de las palabras', () => {
    expect(halla('TRANSFERENCIA', '/pos')).toContain('caja-cobrar');
    expect(halla('mesas juntar', '/mesas')[0]).toBe('mesa-juntar');
    expect(halla('cajon', '/pos')[0]).toBe('turno-cajon');
  });

  it('primero lo de la pantalla donde estás', () => {
    const [primero] = halla('mesa', '/mesas');
    expect(primero.startsWith('mesa-')).toBe(true);
  });

  it('sin texto, o sin nada parecido, no devuelve nada', () => {
    expect(halla('   ', '/mesas')).toEqual([]);
    expect(halla('helicoptero', '/mesas')).toEqual([]);
  });
});

it('los grupos salen en el orden en que están escritos', () => {
  const mesas = AYUDA.find((p) => p.ruta === '/mesas');
  expect(porGrupo(mesas.tareas).map((g) => g.titulo)).toEqual([
    '',
    'Del encargado',
  ]);
});
