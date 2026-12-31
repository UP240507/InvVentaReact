// src/features/catalogos/RecetasScreen.test.jsx
//
// Recetas plantilla (06-oct). AZUL carga las recetas con sus ingredientes en 0
// y el dueño pone las porciones desde esta pantalla. Lo que se fija aquí es el
// cableado, porque la lógica ya tiene sus pruebas en lib/Recetas.test.js:
//
//   1. Una receta a medias SE NOTA en la lista y no enseña un margen inventado.
//   2. La cantidad se edita en su lugar, y Enter no guarda a media captura.
//   3. Volver a agregar un ingrediente reemplaza su cantidad: no suma.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const h = vi.hoisted(() => ({
  enqueued: [],
  app: {},
  avisos: [],
  persona: { persona: null },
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

vi.mock('../../hooks/usePermisos', () => ({ usePermisos: () => h.persona }));
vi.mock('../../api/subirPrecios', () => ({
  subirPrecios: vi.fn(),
  deshacerSubida: vi.fn(),
  ultimaSubida: async () => null,
}));

import RecetasScreen from './RecetasScreen';

const PRODUCTOS = [
  { id: 11, nombre: 'Leche Entera', unidad: 'ml', precio: 0.025, activo: true },
  { id: 12, nombre: 'Café en grano', unidad: 'g', precio: 0.4, activo: true },
];

// Una plantilla tal como se va a cargar: ingredientes puestos, cantidades en 0.
const PLANTILLA = {
  id: 501,
  nombre: 'Frappuchino Natural',
  categoria: 'Café frío',
  precio_venta: 75,
  insumos: [
    { productoId: 11, cantidad: 0, merma: 0 },
    { productoId: 12, cantidad: 0, merma: 0 },
  ],
  grupos_modificadores: [],
  activo: true,
};
const COMPLETA = {
  id: 502,
  nombre: 'Americano',
  categoria: 'Café caliente',
  precio_venta: 41,
  insumos: [{ productoId: 12, cantidad: 18, merma: 0 }],
  grupos_modificadores: [],
  activo: true,
};

/**
 * La receta como queda en la base tras lo encolado. Al editar sólo viajan los
 * campos que cambiaron (0.3.14); al crear, la fila entera.
 */
const comoQueda = () => {
  const [, metodo, data] = h.enqueued.find((a) => a[0] === 'recetas') || [];
  if (metodo !== 'patch') return data;
  const antes = h.app.recetas.find((r) => r.id === data.filtro.id);
  return { ...antes, ...data.campos };
};

const montar = (
  recetas = [PLANTILLA, COMPLETA],
  configuracion = { categorias: [] },
) => {
  Object.assign(h.app, {
    recetas,
    productos: PRODUCTOS,
    modificadores: [],
    configuracion,
    showToast: (m) => h.avisos.push(m),
    upsertReceta: vi.fn(),
  });
  return render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<RecetasScreen />} />
        <Route path="/modificadores" element={<p>Pantalla de extras</p>} />
      </Routes>
    </MemoryRouter>,
  );
};

const abrirPlantilla = async (user) => {
  fireEvent.doubleClick(screen.getByText('Frappuchino Natural'));
  await user.click(
    await screen.findByRole('button', { name: /Explosión de Insumos/i }),
  );
};

beforeEach(() => {
  h.enqueued.length = 0;
  h.avisos.length = 0;
  for (const k of Object.keys(h.app)) delete h.app[k];
});

describe('RecetasScreen · recetas plantilla', () => {
  it('la lista marca la plantilla como pendiente y no enseña su margen', () => {
    montar();
    expect(screen.getByText(/2 cantidades pendientes/i)).toBeTruthy();
    // El margen de una receta con costo 0 saldría 100 % en verde.
    expect(screen.getByText('Incompleta')).toBeTruthy();
    expect(screen.queryByText('100.0%')).toBeNull();
  });

  it('el filtro Pendientes deja sólo lo que falta por capturar', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByRole('tab', { name: 'Pendientes' }));
    expect(screen.getByText('Frappuchino Natural')).toBeTruthy();
    expect(screen.queryByText('Americano')).toBeNull();
  });

  it('la cantidad se escribe en su lugar y Enter salta a la siguiente sin guardar', async () => {
    const user = userEvent.setup();
    montar();
    await abrirPlantilla(user);

    const leche = screen.getByLabelText(/Cantidad de Leche Entera en ml/);
    const cafe = screen.getByLabelText(/Cantidad de Café en grano en g/);
    await user.type(leche, '100{Enter}');

    expect(document.activeElement).toBe(cafe);
    expect(h.enqueued).toHaveLength(0); // Enter NO guardó la receta
    // user-event no simula el envío implícito cuando el botón de guardar vive
    // fuera del <form> (`form="formReceta"`), así que lo de arriba solo no
    // prueba nada. Lo que de verdad impide guardar es cancelar el Enter:
    // `fireEvent` devuelve false cuando el evento quedó cancelado.
    expect(fireEvent.keyDown(leche, { key: 'Enter' })).toBe(false);
    await user.type(cafe, '18');

    await user.click(
      screen.getByRole('button', { name: /Guardar|Actualizar/i }),
    );
    const guardada = comoQueda();
    expect(guardada.insumos).toEqual([
      { productoId: 11, cantidad: 100, merma: 0 },
      { productoId: 12, cantidad: 18, merma: 0 },
    ]);
  });

  it('una porción en la unidad equivocada avisa al lado del campo', async () => {
    const user = userEvent.setup();
    montar();
    await abrirPlantilla(user);
    // 0.1 en un insumo en ml: se pensaba en litros.
    await user.type(screen.getByLabelText(/Cantidad de Leche Entera/), '0.1');
    expect(screen.getByRole('alert').textContent).toMatch(/litros/);
  });

  it('volver a agregar un ingrediente le pone la cantidad nueva: no suma', async () => {
    // El fallo de antes: el Americano llevaba 18 g, se tecleaba 20 para
    // corregir y quedaba en 38.
    const user = userEvent.setup();
    montar();
    fireEvent.doubleClick(screen.getByText('Americano'));
    await user.click(
      await screen.findByRole('button', { name: /Explosión de Insumos/i }),
    );
    await user.type(
      screen.getByPlaceholderText(/buscar en el almacén/i),
      'Café{Enter}',
    );
    await user.type(screen.getByPlaceholderText('Cant.'), '20{Enter}');

    expect(screen.getByLabelText(/Cantidad de Café en grano/).value).toBe('20');
    expect(h.avisos.some((m) => /ya estaba con 18/.test(m))).toBe(true);
  });
});

describe('RecetasScreen · un platillo con sólo nombre y precio (H94)', () => {
  const nuevo = async (user) => {
    montar([COMPLETA], { categorias: ['Bebidas'] });
    await user.click(screen.getByRole('button', { name: /Nuevo platillo/i }));
    await user.type(
      screen.getByPlaceholderText(/^Ej: Hamburguesa/),
      'Agua fresca',
    );
    // La categoría se pide siempre: dice a qué estación sale la comanda.
    await user.selectOptions(
      screen.getByLabelText('Categoría del menú'),
      'Bebidas',
    );
    await user.type(screen.getByLabelText('Precio público'), '35');
  };

  it('se guarda, y no dice que deja 100 %', async () => {
    const user = userEvent.setup();
    await nuevo(user);
    expect(screen.queryByText('100.0%')).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Guardar/i }));
    expect(comoQueda()).toMatchObject({
      nombre: 'Agua fresca',
      precio_venta: 35,
      insumos: [],
    });
  });

  it('sin categoría no se guarda, aunque se guarde desde otra pestaña', async () => {
    const user = userEvent.setup();
    await nuevo(user);
    await user.selectOptions(screen.getByLabelText('Categoría del menú'), '');
    await user.click(screen.getByRole('button', { name: /Modificadores/ }));
    await user.click(screen.getByRole('button', { name: /^Guardar Platillo/ }));
    expect(h.enqueued).toEqual([]);
  });

  it('sin grupos de extras lo explica, y guarda antes de ir a crearlos', async () => {
    const user = userEvent.setup();
    await nuevo(user);
    await user.click(screen.getByRole('button', { name: /Modificadores/ }));
    expect(screen.getByText('Todavía no hay grupos de extras')).toBeTruthy();
    await user.click(
      screen.getByRole('button', { name: 'Guardar y crear el primero' }),
    );
    expect(comoQueda().nombre).toBe('Agua fresca');
    expect(screen.getByText('Pantalla de extras')).toBeTruthy();
  });

  it('en la lista sale pendiente y sin costo', () => {
    montar([{ ...COMPLETA, insumos: [] }]);
    expect(screen.getByText('sin receta')).toBeTruthy();
    expect(screen.getByText('Sin costo')).toBeTruthy();
    expect(screen.queryByText('$0.00')).toBeNull();
  });
});

describe('RecetasScreen · carta de la mañana y de la tarde', () => {
  const AGUA = {
    ...COMPLETA,
    id: 503,
    nombre: 'Agua de fruta',
    categoria: 'Bebidas',
    precio_venta: 34,
    franja_carta: null,
  };
  const montarCon = (configuracion, recetas = [AGUA]) =>
    montar(recetas, { categorias: [], ...configuracion });
  const abrir = (nombre) => fireEvent.doubleClick(screen.getByText(nombre));
  const guardar = async (user) => {
    await user.click(
      screen.getByRole('button', { name: /Guardar|Actualizar/i }),
    );
    return comoQueda();
  };

  it('con franjas: se captura el precio de la tarde y se guarda', async () => {
    const user = userEvent.setup();
    montarCon({ franjas_activas: true, franja_corte: '14:00:00' });
    abrir('Agua de fruta');
    expect(
      await screen.findByText(/La tarde empieza a las 14:00/),
    ).toBeTruthy();
    await user.type(screen.getByLabelText('Precio en la tarde'), '38');
    const r = await guardar(user);
    expect(r).toMatchObject({
      precio_venta: 34,
      precio_vespertino: 38,
      franja_carta: null,
    });
  });

  it('«Sólo en la mañana» esconde el precio de tarde y no lo guarda', async () => {
    const user = userEvent.setup();
    montarCon({ franjas_activas: true }, [{ ...AGUA, precio_vespertino: 38 }]);
    abrir('Agua de fruta');
    await user.selectOptions(
      await screen.findByLabelText('Se vende en'),
      'matutino',
    );
    expect(screen.queryByLabelText('Precio en la tarde')).toBeNull();
    const r = await guardar(user);
    expect(r).toMatchObject({
      franja_carta: 'matutino',
      precio_vespertino: null,
    });
  });

  it('sin franjas no se enseña, y lo que ya tenía la receta se conserva', async () => {
    const user = userEvent.setup();
    montarCon({ franjas_activas: false }, [
      { ...AGUA, precio_vespertino: 38, franja_carta: 'vespertino' },
    ]);
    abrir('Agua de fruta');
    await screen.findByLabelText(/Categoría del menú/);
    expect(screen.queryByLabelText('Se vende en')).toBeNull();
    const r = await guardar(user);
    expect(r).toMatchObject({
      precio_vespertino: 38,
      franja_carta: 'vespertino',
    });
  });

  it('dejar vacío el precio de tarde guarda null: cobra lo mismo todo el día', async () => {
    const user = userEvent.setup();
    montarCon({ franjas_activas: true }, [{ ...AGUA, precio_vespertino: 38 }]);
    abrir('Agua de fruta');
    await user.clear(await screen.findByLabelText('Precio en la tarde'));
    const r = await guardar(user);
    expect(r.precio_vespertino).toBeNull();
  });
});

// ── EDITAR NO PISA EL PRECIO (0.3.14, H56) ──────────────────────────────────
// Guardar subía la fila entera: corregir un insumo en un aparato atrasado
// regresaba el precio anterior sin que nadie lo tocara.
describe('RecetasScreen · al editar sólo sube lo que cambió', () => {
  const guardar = (user) =>
    user.click(screen.getByRole('button', { name: /Guardar|Actualizar/i }));
  // Como llega de la base: las llaves del insumo en otro orden, el costo ya
  // calculado y columnas que el formulario no enseña.
  const DE_LA_BASE = {
    ...COMPLETA,
    codigo_pos: 'B-01',
    costo: 7.2,
    insumos: [{ merma: 0, cantidad: 18, productoId: 12 }],
    componentes: null,
    franja_carta: null,
    precio_vespertino: 45,
    restaurante_id: 'rid-test-123',
  };

  it('cambiar la cantidad de un insumo no manda el precio', async () => {
    const user = userEvent.setup();
    montar([DE_LA_BASE]);
    fireEvent.doubleClick(screen.getByText('Americano'));
    await user.click(
      await screen.findByRole('button', { name: /Explosión de Insumos/i }),
    );
    const cafe = screen.getByLabelText(/Cantidad de Café en grano en g/);
    await user.clear(cafe);
    await user.type(cafe, '20');
    await guardar(user);

    expect(h.enqueued).toEqual([
      [
        'recetas',
        'patch',
        {
          filtro: { id: 502 },
          campos: {
            costo: 8,
            insumos: [{ productoId: 12, cantidad: 20, merma: 0 }],
          },
        },
      ],
    ]);
  });

  it('si el precio cambió con el formulario abierto, se respeta el nuevo', async () => {
    const user = userEvent.setup();
    montar([DE_LA_BASE]);
    fireEvent.doubleClick(screen.getByText('Americano'));
    const nombre = await screen.findByDisplayValue('Americano');
    h.app.recetas = [{ ...DE_LA_BASE, precio_venta: 48 }];
    await user.type(nombre, ' doble');
    await guardar(user);

    expect(h.enqueued[0][2].campos).toEqual({ nombre: 'Americano doble' });
    expect(h.app.upsertReceta).toHaveBeenCalledWith(
      expect.objectContaining({ nombre: 'Americano doble', precio_venta: 48 }),
    );
  });

  it('abrir y guardar sin tocar nada no escribe nada', async () => {
    const user = userEvent.setup();
    montar([DE_LA_BASE]);
    fireEvent.doubleClick(screen.getByText('Americano'));
    await screen.findByDisplayValue('Americano');
    await guardar(user);
    // El aviso prueba que el formulario sí se envió.
    expect(h.avisos).toEqual(['Receta actualizada']);
    expect(h.enqueued).toEqual([]);
  });

  it('editar una archivada la devuelve al menú, como antes', async () => {
    const user = userEvent.setup();
    montar([{ ...DE_LA_BASE, activo: false }], {
      categorias: ['Café caliente'],
    });
    await user.click(screen.getByRole('tab', { name: 'Inactivos' }));
    fireEvent.doubleClick(screen.getByText('Americano'));
    await screen.findByDisplayValue('Americano');
    await guardar(user);
    expect(h.enqueued[0][2].campos).toEqual({ activo: true });
  });
});

describe('El botón de subir precios es sólo del dueño', () => {
  const boton = () => screen.queryByRole('button', { name: 'Subir precios' });

  it('sale con la cuenta del dueño y abre la pantalla', async () => {
    h.persona = { persona: { nombre: 'Beto', rol: 'Admin' } };
    montar();
    await userEvent.setup().click(boton());
    expect(screen.getByText('¿Cuánto suben?')).toBeVisible();
  });

  it.each([
    [
      'un empleado con rol Admin',
      { persona: { rol: 'Admin', esEmpleado: true } },
    ],
    ['quien entró por PIN', { persona: { rol: 'Admin' }, porPin: true }],
    [
      'la caja en modo operativo',
      { persona: { rol: 'Admin' }, operativo: true },
    ],
    ['nadie', { persona: null }],
  ])('no sale con %s', (_quien, permisos) => {
    h.persona = permisos;
    montar();
    expect(boton()).toBeNull();
  });
});
