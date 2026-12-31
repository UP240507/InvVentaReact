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
    const [tabla, op, registro] = h.enqueued.at(-1);
    expect([tabla, op]).toEqual(['productos', 'upsert']);
    expect(registro.unidad).toBe('pza');
    expect(registro.unidad).not.toBe('kg');
    expect(registro.categoria).toBe('Lácteos');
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
    expect(h.enqueued.at(-1)[2].baja_en).toBe('Barra fría');
  });

  it('una estación que ya no existe no se cambia sin avisar', async () => {
    const user = await abrir(
      { zonas_produccion: ['Cocina'] },
      { baja_en: 'Barra' },
    );
    await guardar(user);
    expect(h.enqueued.at(-1)[2].baja_en).toBe('Barra');
  });

  it('cambiar la existencia a mano deja quién y cuánto', async () => {
    const user = await abrir({});
    const campo = screen
      .getAllByRole('spinbutton')
      .find((c) => c.value === '5');
    await user.clear(campo);
    await user.type(campo, '8');
    await guardar(user);
    const mov = h.enqueued.find((e) => e[0] === 'movimientos')[2];
    expect(mov.usuario).toBe('Laura');
    expect(h.auditado.at(-1)).toMatchObject({
      usuario: 'Laura',
      accion: 'AJUSTE_INVENTARIO',
      detalles: 'Edición manual de Nopal. Había 5 pza, quedan 8 pza.',
    });
  });
});
