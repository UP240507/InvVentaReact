import { describe, it, expect } from 'vitest';
import {
  permisoDeMarcadoKds,
  claveDePersona,
  getCapacidades,
  tieneFlag,
  CAPACIDADES_BASE,
} from './Permisos';

describe('permisoDeMarcadoKds — la estación es del puesto (0.3.21)', () => {
  // Si esto falla, la cocina de todos los locales se queda mirando una pantalla
  // que no responde. `getCapacidades` no mezcla con la base, así que a un local
  // sin migrar la capacidad le llega vacía.
  it('sin el dato, se marca todo como antes', () => {
    for (const cap of [{}, null, undefined, { estaciones: 'Cocina' }])
      expect(permisoDeMarcadoKds(cap, 'Cocina').puede).toBe(true);
  });

  it('marca lo suyo y no lo de otra estación', () => {
    expect(permisoDeMarcadoKds(CAPACIDADES_BASE.Barista, 'Barra')).toEqual({
      puede: true,
      motivo: 'ok',
    });
    expect(permisoDeMarcadoKds(CAPACIDADES_BASE.Barista, 'Cocina')).toEqual({
      puede: false,
      motivo: 'otra_estacion',
    });
  });

  it('quien no trabaja en ninguna sólo mira, aunque purgue una', () => {
    expect(CAPACIDADES_BASE.Gerente.purga_estaciones).toEqual(['Barra']);
    expect(permisoDeMarcadoKds(CAPACIDADES_BASE.Gerente, 'Barra')).toEqual({
      puede: false,
      motivo: 'solo_mirar',
    });
  });
});

describe('claveDePersona', () => {
  it('no confunde al empleado 1 con el dueño 1', () => {
    expect(claveDePersona({ id: 1, esEmpleado: true })).toBe('e:1');
    expect(claveDePersona({ id: 1 })).toBe('u:1');
    expect(claveDePersona(null)).toBeNull();
  });
});

describe('getCapacidades — la trampa que obliga a lo de arriba', () => {
  it('una fila propia REEMPLAZA la base: no hereda nada', () => {
    // Se fija aquí porque es lo que hace peligroso añadir capacidades nuevas, y
    // no está escrito en ningún otro sitio ejecutable. Si algún día alguien
    // cambia esto por una mezcla, esta prueba falla y le obliga a pensar en los
    // permisos que una fila incompleta acabaría heredando de vuelta.
    const filas = [{ rol: 'Chef', capacidades: { rutas: ['kds'] } }];
    const cap = getCapacidades('Chef', filas);

    expect(cap.rutas).toEqual(['kds']);
    // La base de Chef tiene más cosas; ninguna sobrevive.
    expect(cap.ruta_inicial).toBeUndefined();
    expect(tieneFlag(cap, 'purga_kds')).toBe(false);
  });

  it('sin fila, cae a la base del rol', () => {
    expect(getCapacidades('Chef', []).ruta_inicial).toBe('/kds');
  });

  it('un rol desconocido cae a Mesero, no a Admin', () => {
    expect(getCapacidades('Inventado', [])).toEqual(CAPACIDADES_BASE.Mesero);
  });
});

describe('una ruta que guarda algo exige su capacidad (0.3.9, S5)', () => {
  it('Permisos sin admin_config no se ve, aunque esté en la lista', async () => {
    const { puedeVerRuta } = await import('./Permisos');
    const gerente = {
      rutas: ['permisos', 'empleados'],
      gestion: true,
      admin_config: false,
    };
    expect(puedeVerRuta(gerente, '/permisos')).toBe(false);
    expect(puedeVerRuta(gerente, '/empleados')).toBe(true);
  });

  it('el comodín no se salta la regla', async () => {
    const { puedeVerRuta } = await import('./Permisos');
    expect(puedeVerRuta({ rutas: ['*'] }, '/nominas')).toBe(false);
    expect(puedeVerRuta({ rutas: ['*'], gestion: true }, '/nominas')).toBe(
      true,
    );
    expect(puedeVerRuta({ rutas: ['*'] }, '/mesas')).toBe(true);
  });

  it('ningún rol base trae una pantalla que no puede guardar', async () => {
    const { CAPACIDADES_BASE: base, cumpleLaRuta } = await import('./Permisos');
    for (const [rol, cap] of Object.entries(base)) {
      for (const r of cap.rutas.filter((x) => x !== '*')) {
        expect(cumpleLaRuta(cap, r), `${rol} → ${r}`).toBe(true);
      }
    }
  });

  it('la plantilla de local nuevo trae todas las capacidades (H43)', async () => {
    // `getCapacidades` reemplaza: la que falte en la fila llega `undefined` y
    // el local nace sin ella. Así nadie podía firmar el primer corte.
    const { readFileSync } = await import('node:fs');
    const { CAPACIDADES_BASE } = await import('./Permisos');
    const sql = readFileSync('supabase/seed/plantilla_local.sql', 'utf8');
    const roles = [
      ...sql.matchAll(/\(:rid, '([^']+)', '(\{[\s\S]*?\})'::jsonb\)/g),
    ].map(([, rol, json]) => [rol, JSON.parse(json)]);
    // `purga_kds` es de antes de `purga_estaciones`, que es la que manda.
    const claves = Object.keys(CAPACIDADES_BASE.Admin).filter(
      (k) => k !== 'purga_kds',
    );
    expect(roles.length).toBe(7);
    for (const [rol, cap] of roles) {
      for (const k of claves) {
        expect(cap, `${rol} sin ${k}`).toHaveProperty(k);
        if (CAPACIDADES_BASE[rol] && typeof cap[k] === 'boolean')
          expect(cap[k], `${rol} · ${k}`).toBe(CAPACIDADES_BASE[rol][k]);
      }
    }
    const con = (k) => roles.filter(([, c]) => c[k]).map(([r]) => r);
    expect(con('autoriza_arqueo')).toEqual(['Admin', 'Gerente']);
    expect(con('abre_cajon')).toEqual([
      'Admin',
      'Gerente',
      'Capitán de Meseros',
      'Cajero',
    ]);
  });

  it('ni la plantilla de local nuevo', async () => {
    const { readFileSync } = await import('node:fs');
    const { cumpleLaRuta } = await import('./Permisos');
    const sql = readFileSync('supabase/seed/plantilla_local.sql', 'utf8');
    const roles = [
      ...sql.matchAll(/\(:rid, '([^']+)', '(\{[\s\S]*?\})'::jsonb\)/g),
    ];
    expect(roles.length).toBeGreaterThan(5);
    for (const [, rol, json] of roles) {
      const cap = JSON.parse(json);
      for (const r of (cap.rutas || []).filter((x) => x !== '*')) {
        expect(cumpleLaRuta(cap, r), `${rol} → ${r}`).toBe(true);
      }
    }
  });
});
