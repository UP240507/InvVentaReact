// src/features/catalogos/IngredientesScreen.test.jsx
//
// Dos afirmaciones, y las dos salieron de mirar la base de AZUL el 01-sep:
//
//   1. Con `configuracion.unidades` en `[]` —que es como está AZUL hoy y como
//      nacen los locales— el desplegable de unidad NO se queda vacío.
//   2. Un insumo cuya unidad no está en la lista buena se puede abrir y guardar
//      sin que le cambie la unidad. Éste es el importante: es un cambio de dato
//      en silencio, del tipo que no da error y sólo se ve contando insumos.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  enqueued: [],
  app: {},
  avisos: [],
  auditado: [],
  contado: [],
  respuesta: null,
}));

vi.mock('../../store/useAppStore', () => ({
  useAppStore: Object.assign(() => h.app, {
    setState: () => {},
    getState: () => h.app,
  }),
}));
vi.mock('../../store/useSyncStore', () => ({
  useSyncStore: () => ({ enqueueAction: (...a) => h.enqueued.push(a) }),
}));
vi.mock('../auth/useAuthStore', () => ({
  useAuthStore: Object.assign(() => ({ user: { nombre: 'Admin Test' } }), {
    getState: () => ({ restauranteId: 'rid-test-123' }),
  }),
}));

// Quien puso su PIN, que no es la cuenta del aparato (0.3.22).
vi.mock('../../hooks/usePermisos', () => ({
  usePermisos: () => ({ persona: { nombre: 'Laura', rol: 'Gerente' } }),
}));

vi.mock('../../api/contarInsumo', () => ({
  contarInsumo: async (d) => (h.contado.push(d), h.respuesta),
}));

import IngredientesScreen from './IngredientesScreen';

/** Los insumos tal como están en AZUL: con `pza` y `lt`, fuera de la lista. */
const INSUMOS = [
  {
    id: 1,
    codigo: 'NOP',
    nombre: 'Nopal',
    categoria: 'Lácteos', // sí, así está en la base
    unidad: 'pza',
    precio: 10,
    stock: 5,
    min: 1,
    activo: true,
  },
];

const montar = (configuracion, productos = INSUMOS) => {
  Object.assign(h.app, {
    productos,
    configuracion,
    showToast: (m) => h.avisos.push(m),
    registrarAuditoria: (f) => h.auditado.push(f),
    refrescarAlmacen: async () => true,
    programarAlmacen: () => {},
  });
  return render(
    <MemoryRouter>
      <IngredientesScreen />
    </MemoryRouter>,
  );
};

const opcionesDe = (select) =>
  within(select)
    .getAllByRole('option')
    .map((o) => o.value)
    .filter(Boolean);

beforeEach(() => {
  h.enqueued.length = 0;
  h.contado.length = 0;
  h.respuesta = null;
  h.avisos.length = 0;
  for (const k of Object.keys(h.app)) delete h.app[k];
});

describe('IngredientesScreen · de dónde salen unidades y categorías', () => {
  it('EL CASO DE AZUL: con la configuración en [] el desplegable no se queda vacío', async () => {
    const user = userEvent.setup();
    montar({ unidades: [], categorias_insumo: [] }, []);

    await user.click(screen.getByRole('button', { name: /Nuevo insumo/i }));

    const unidad = await screen.findByLabelText('Unidad de medida');
    // Las tres de fábrica (06-oct: la unidad más pequeña de cada cosa), que
    // son las mismas que siembra la plantilla.
    expect(opcionesDe(unidad)).toEqual(['g', 'ml', 'pz']);

    const categoria = screen.getByLabelText('Categoría del insumo');
    expect(opcionesDe(categoria)).toContain('Abarrotes');
    expect(opcionesDe(categoria)).toContain('Limpieza');
  });

  it('la lista del local manda sobre la de fábrica', async () => {
    const user = userEvent.setup();
    montar({ unidades: ['kilo', 'litro'], categorias_insumo: ['Cava'] }, []);
    await user.click(screen.getByRole('button', { name: /Nuevo insumo/i }));

    expect(
      opcionesDe(await screen.findByLabelText('Unidad de medida')),
    ).toEqual(['kilo', 'litro']);
    expect(opcionesDe(screen.getByLabelText('Categoría del insumo'))).toContain(
      'Cava',
    );
  });

  it('LA QUE IMPORTA: editar un insumo con unidad fuera de lista no le cambia la unidad', async () => {
    const user = userEvent.setup();
    montar({ unidades: [], categorias_insumo: [] });

    await user.click(screen.getAllByRole('button', { name: 'Editar' })[0]);

    // La unidad guardada sigue seleccionada aunque no esté en la lista buena.
    const unidad = await screen.findByLabelText('Unidad de medida');
    expect(unidad.value).toBe('pza');
    expect(opcionesDe(unidad)).toContain('pza');

    await user.click(screen.getByRole('button', { name: /Guardar Cambios/i }));

    // ── LA AFIRMACIÓN Y SU CONTROL NEGATIVO ─────────────────────────────
    // Control negativo comprobado: quitando las «sueltas» de `lib/Catalogo`,
    // el `select` se queda sin la opción `pza` y esta prueba falla con
    // «expected '' to be 'pza'». Antes del 01-sep, sin la opción vacía que
    // ahora obliga a elegir, ese mismo hueco enseñaba `kg` y lo guardaba: la
    // unidad del insumo cambiada sin que nadie lo pidiera.
    // Desde el 02-ene sólo viaja lo que se cambió: abrir y guardar sin tocar
    // nada no escribe nada.
    expect(h.enqueued).toEqual([]);
  });

  it('un insumo nuevo NO llega con la categoría ya elegida', async () => {
    const user = userEvent.setup();
    // Con un insumo en «Lácteos», el código viejo ponía «Lácteos» de salida:
    // así acabaron de lácteos la Arrachera, la cebolla y el nopal.
    montar({ unidades: [], categorias_insumo: [] });

    await user.click(screen.getByRole('button', { name: /Nuevo insumo/i }));

    expect(
      (await screen.findByLabelText('Categoría del insumo')).value,
      'la elige quien captura, no el programa',
    ).toBe('');
    expect(screen.getByLabelText('Unidad de medida').value).toBe('');
  });
});

describe('IngredientesScreen · lo de la 0.3.22', () => {
  const abrir = async (conf, insumo = {}) => {
    const user = userEvent.setup();
    montar(conf, [{ ...INSUMOS[0], ...insumo }]);
    await user.click(screen.getAllByRole('button', { name: 'Editar' })[0]);
    return user;
  };
  const guardar = (user) =>
    user.click(screen.getByRole('button', { name: /Guardar Cambios/i }));

  it('se da de baja por pieza en una estación del local, o en ninguna', async () => {
    const user = await abrir({ zonas_produccion: ['Cocina', 'Barra fría'] });
    const campo = screen.getByLabelText('Se da de baja por pieza en');
    expect(opcionesDe(campo)).toEqual(['Cocina', 'Barra fría']);
    await user.selectOptions(campo, 'Barra fría');
    await guardar(user);
    expect(h.enqueued).toEqual([
      [
        'productos',
        'patch',
        { filtro: { id: 1 }, campos: { baja_en: 'Barra fría' } },
      ],
    ]);
  });

  it('una estación que ya no existe no se cambia sin avisar', async () => {
    const user = await abrir(
      { zonas_produccion: ['Cocina'] },
      { baja_en: 'Barra' },
    );
    await guardar(user);
    expect(h.enqueued).toEqual([]);
  });
});

describe('el almacén no se pisa (H85)', () => {
  const abrir = async () => {
    const user = userEvent.setup();
    montar({});
    await user.click(screen.getAllByRole('button', { name: 'Editar' })[0]);
    const campo = (valor) =>
      screen.getAllByRole('spinbutton').find((c) => c.value === valor);
    const escribir = async (antes, nuevo) => {
      const c = campo(antes);
      await user.clear(c);
      await user.type(c, nuevo);
    };
    const guardar = () =>
      user.click(screen.getByRole('button', { name: /Guardar Cambios/i }));
    return { user, escribir, guardar };
  };

  it('cambiar el mínimo manda sólo el mínimo', async () => {
    const { escribir, guardar } = await abrir();
    await escribir('1', '3');
    await guardar();
    expect(h.enqueued).toEqual([
      ['productos', 'patch', { filtro: { id: 1 }, campos: { min: 3 } }],
    ]);
    expect(h.contado).toEqual([]);
  });

  it('corregir la existencia la fija en la base, con quien puso su PIN', async () => {
    const { escribir, guardar } = await abrir();
    h.respuesta = { ok: true, producto: { stock: 8 } };
    await escribir('5', '8');
    await guardar();
    expect(h.contado).toMatchObject([
      { producto: 1, contado: 8, usuario: 'Laura' },
    ]);
    // La existencia nunca va por la cola.
    expect(h.enqueued).toEqual([]);
    expect(screen.queryByText('Editar Insumo')).toBeNull();
  });

  it('si el conteo falla no se guarda nada, y reintentar lleva el mismo id', async () => {
    const { escribir, guardar } = await abrir();
    h.respuesta = { ok: false, error: 'No hubo respuesta.' };
    await escribir('1', '3');
    await escribir('5', '8');
    await guardar();
    await guardar();
    await escribir('8', '9');
    await guardar();
    expect(h.avisos).toContain('No hubo respuesta.');
    expect(h.enqueued).toEqual([]);
    expect(screen.getByText('Editar Insumo')).toBeTruthy();
    const ids = h.contado.map((c) => c.id);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('ocultar manda sólo que ya no está activo', async () => {
    const user = userEvent.setup();
    montar({});
    await user.click(screen.getAllByRole('button', { name: 'Eliminar' })[0]);
    await user.click(screen.getByRole('button', { name: 'Sí, Ocultar' }));
    expect(h.enqueued).toEqual([
      ['productos', 'patch', { filtro: { id: 1 }, campos: { activo: false } }],
    ]);
  });
});
