// src/features/kds/KdsScreen.test.jsx
//
// ── LA PURGA (0.3.7) ────────────────────────────────────────────────────────
// Hasta la 0.3.6 «Purgar todo» cancelaba todas las rondas vivas con un clic y
// dejaba lo purgado en la cuenta: la mesa cobraba lo que la cocina tiró (H2).
// Chris, 30-nov: se elige qué se purga («no nos interesa purgar la mesa 12 por
// culpa de la 11»), todo lo que cancela algo de la cuenta lo saca con su
// motivo, y lo autoriza el PIN de un encargado de área (`purga_kds`).
//
// Desde la 0.3.8 se purga por estación (decisión A, 03-dic): la pestaña sólo
// ofrece sus rondas, y el PIN tiene que ser de quien purga esa estación. Las
// rondas de aquí son de café, así que autoriza la barra y el Chef no puede.
//
// Se prueba por la pantalla y no por una función suelta a propósito: lo que se
// rompe en silencio es que el manejador deje de llamar a la auditoría o de
// escribir la mesa, y eso sólo lo ve una prueba que pulse el botón. La
// aritmética de la cuenta está en `lib/Entregas.test.js`.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  app: {},
  encolado: [],
  auditado: [],
  toasts: [],
  bajas: [],
  empleadoActivo: null,
  faltaActivar: false,
}));

vi.mock('../../store/useAppStore', () => {
  const useAppStore = (sel) => (typeof sel === 'function' ? sel(h.app) : h.app);
  useAppStore.setState = (fn) => Object.assign(h.app, fn(h.app));
  useAppStore.getState = () => h.app;
  return { useAppStore, parseUTC: (s) => (s ? new Date(s) : null) };
});
vi.mock('../../store/useSyncStore', () => {
  const enqueueAction = (tabla, op, fila) =>
    h.encolado.push({ tabla, op, fila });
  const darDeBajaInsumo = (b) => h.bajas.push(b);
  const useSyncStore = () => ({ enqueueAction });
  useSyncStore.getState = () => ({ enqueueAction, darDeBajaInsumo });
  return { useSyncStore };
});
vi.mock('../../store/useSessionStore', () => {
  const estado = () => ({ empleadoActivo: h.empleadoActivo });
  const useSessionStore = (sel) =>
    typeof sel === 'function' ? sel(estado()) : estado();
  useSessionStore.getState = estado;
  return { useSessionStore };
});
vi.mock('../auth/useAuthStore', () => {
  const estado = () => ({ user: { nombre: 'Dueño Test' }, restauranteId: 'r' });
  const useAuthStore = () => estado();
  useAuthStore.getState = estado;
  return { useAuthStore };
});
vi.mock('../../hooks/useAvisoKds', () => ({
  useAvisoKds: () => ({
    pop: null,
    descartarPop: () => {},
    activarAvisos: () => {},
    faltaActivar: h.faltaActivar,
    permiso: 'granted',
  }),
}));

import KdsScreen from './KdsScreen';

const ronda = (id, mesa, folio, estado = 'pendiente') => ({
  id,
  mesa,
  mesa_id: mesa,
  folio,
  estado,
  fecha_hora: '2026-10-26T18:00:00.000Z',
  items: [
    {
      id: `${id}-1`,
      linea_id: 'latte',
      nombre: 'Latte',
      cantidad: 1,
      destino: 'Barra',
    },
  ],
});

const mesaCon = (id, extra = {}) => ({
  id,
  nombre: id,
  estado: 'ocupada',
  orden_actual: {
    items: [
      {
        id: 'latte',
        nombre: 'Latte',
        precio: 60,
        cantidad: 2,
        cantidad_enviada: 1,
      },
    ],
    subtotal: 103.45,
    total: 120,
  },
  ...extra,
});

beforeEach(() => {
  h.faltaActivar = false;
  h.encolado = [];
  h.auditado = [];
  h.toasts = [];
  h.bajas = [];
  h.empleadoActivo = { nombre: 'Barista Test', rol: 'Barista' };
  h.app = {
    comandas_activas: [
      ronda('c1', '11', 'A-101'),
      ronda('c2', '12', null),
      ronda('c3', '13', 'A-103', 'entregada'),
    ],
    mesas: [mesaCon('11'), mesaCon('12')],
    // La barra primero: es la pestaña que abre, y las rondas son de café.
    configuracion: { zonas_produccion: ['Barra', 'Cocina'] },
    roles_permisos: [],
    // Sin filas de permisos rige CAPACIDADES_BASE: el Barista purga la barra,
    // el Chef sólo la cocina y el Mesero nada.
    staff: [
      {
        id: 3,
        nombre: 'Barra Test',
        rol: 'Barista',
        pin: '4321',
        activo: true,
      },
      { id: 1, nombre: 'Chef Test', rol: 'Chef', pin: '5555', activo: true },
      {
        id: 2,
        nombre: 'Mesero Test',
        rol: 'Mesero',
        pin: '1111',
        activo: true,
      },
    ],
    temaGlobal: 'light',
    toggleTemaGlobal: () => {},
    showToast: (...a) => h.toasts.push(a),
    getIva: () => 0.16,
    registrarAuditoria: (fila) => h.auditado.push(fila),
  };
});

const abrirPurga = async () => {
  render(
    <MemoryRouter>
      <KdsScreen />
    </MemoryRouter>,
  );
  const usuario = userEvent.setup();
  await usuario.click(screen.getByRole('button', { name: /^Purgar$/ }));
  return usuario;
};
const fila = (texto) =>
  screen
    .getAllByTestId('ronda-purga')
    .find((f) => f.textContent.includes(texto));

const purgarLaOnce = async ({
  pin = '4321',
  motivo = 'La mesa se fue',
} = {}) => {
  const usuario = await abrirPurga();
  await usuario.click(within(fila('Mesa 11')).getByRole('checkbox'));
  await usuario.type(screen.getByPlaceholderText(/La mesa se fue/), motivo);
  await usuario.click(screen.getByRole('button', { name: 'Se tira' }));
  await usuario.type(screen.getByPlaceholderText('••••'), pin);
  await usuario.click(screen.getByRole('button', { name: /Purgar \(1\)/ }));
  return usuario;
};

describe('KdsScreen · la purga', () => {
  it('no dice «Mesa Mesa» cuando el nombre de la mesa ya la trae', async () => {
    h.app.comandas_activas = [ronda('c9', 'Mesa 4', null)];
    await abrirPurga();
    expect(screen.getByTestId('ronda-purga').textContent).toMatch(/^Mesa 4/);
  });

  it('ofrece sólo las rondas vivas, ninguna elegida de entrada', async () => {
    await abrirPurga();
    const filas = screen.getAllByTestId('ronda-purga');
    expect(filas.map((f) => f.textContent)).toEqual([
      expect.stringContaining('Mesa 11'),
      expect.stringContaining('Mesa 12'),
    ]);
    expect(screen.getByRole('button', { name: /Purgar \(0\)/ })).toBeDisabled();
  });

  it('LA AFIRMACIÓN: purgar la 11 no toca la 12, y la 11 deja de cobrarla', async () => {
    await purgarLaOnce();

    const comandas = h.encolado.filter((e) => e.tabla === 'comandas');
    expect(comandas.map((e) => e.fila.id)).toEqual(['c1']);
    expect(comandas[0].fila.estado).toBe('cancelada');
    expect(comandas[0].fila.motivo_cancelacion).toBe(
      'La mesa se fue (purgó Barra Test)',
    );

    // ── Y SU CONTROL NEGATIVO ─────────────────────────────────────────────
    // Con la 0.3.6 no se escribía ninguna mesa: el Latte purgado se cobraba.
    const mesas = h.encolado.filter((e) => e.tabla === 'mesas');
    expect(mesas.map((e) => e.fila.id)).toEqual(['11']);
    const latte = mesas[0].fila.orden_actual.items[0];
    expect(latte).toMatchObject({ cantidad: 1, cantidad_enviada: 0 });
    expect(mesas[0].fila.orden_actual.total).toBe(60);
  });

  it('el rastro dice quién autorizó, el motivo y qué salió de la cuenta', async () => {
    await purgarLaOnce();
    expect(h.auditado).toHaveLength(1);
    const [rastro] = h.auditado;
    expect(rastro.accion).toBe('KDS_PURGADO');
    expect(rastro.usuario).toBe('Barra Test');
    expect(rastro.detalles).toContain('1 ronda(s): 11 (A-101)');
    expect(rastro.detalles).toContain('Motivo: La mesa se fue');
    expect(rastro.detalles).toContain('Salió de la cuenta: 11: 1x Latte');
    expect(rastro.detalles).not.toContain('12');
  });

  it('el PIN de alguien sin `purga_kds` no purga nada', async () => {
    await purgarLaOnce({ pin: '1111' });
    expect(screen.getByRole('alert').textContent).toMatch(/sin permiso/);
    expect(h.encolado).toHaveLength(0);
    expect(h.auditado).toHaveLength(0);
  });

  it('el PIN del Chef no purga la barra (0.3.8)', async () => {
    await purgarLaOnce({ pin: '5555' });
    expect(screen.getByRole('alert').textContent).toMatch(
      /sin permiso para purgar Barra/,
    );
    expect(h.encolado).toHaveLength(0);
  });

  it('la pestaña de la cocina no ofrece las rondas de la barra (0.3.8)', async () => {
    h.app.comandas_activas = [
      ...h.app.comandas_activas,
      {
        ...ronda('c4', '14', 'A-104'),
        items: [
          {
            id: 'c4-1',
            linea_id: 'taco',
            nombre: 'Tacos',
            cantidad: 1,
            destino: 'Cocina',
          },
        ],
      },
    ];
    const usuario = await abrirPurga();
    expect(screen.getAllByTestId('ronda-purga')).toHaveLength(2);
    await usuario.keyboard('{Escape}');
    await usuario.click(screen.getByRole('tab', { name: /Cocina/ }));
    await usuario.click(screen.getByRole('button', { name: /^Purgar$/ }));
    const filas = screen.getAllByTestId('ronda-purga');
    expect(filas.map((f) => f.textContent)).toEqual([
      expect.stringContaining('Mesa 14'),
    ]);
  });

  it('sin motivo no se puede purgar', async () => {
    const usuario = await abrirPurga();
    await usuario.click(within(fila('Mesa 11')).getByRole('checkbox'));
    await usuario.type(screen.getByPlaceholderText('••••'), '4321');
    expect(screen.getByRole('button', { name: /Purgar \(1\)/ })).toBeDisabled();
  });

  it('si la mesa tenía la cuenta impresa, se resta igual y se avisa', async () => {
    h.app.mesas = [
      mesaCon('11', {
        estado: 'por_cobrar',
        orden_actual: { ...mesaCon('11').orden_actual, folio: 'A-9' },
      }),
      mesaCon('12'),
    ];
    await purgarLaOnce();
    expect(h.encolado.filter((e) => e.tabla === 'mesas')).toHaveLength(1);
    expect(
      h.toasts.find((t) => /cuenta impresa: reimprímela/.test(t[0])),
    ).toBeTruthy();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// La cabecera en el teléfono (0.3.7). Chris, 28-nov: «queda fea la
// distribución». Con la 0.3.6 las acciones se acomodaban como cupieran y «Mi
// perfil» quedaba solo en otro renglón. En el teléfono la fila es de íconos y
// «Activar avisos» baja a una franja propia. jsdom no hace layout: se prueba la
// estructura. Sin `matchMedia`, `useAcoplado` dice «acoplado»; aquí se simula.
// ─────────────────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────
// ESTACIONES, SEGURO, «LISTAS» Y CANCELADO (0.3.21). Contra la 0.3.20 fallan
// todas: el puesto no limitaba, «listo» no preguntaba y lo cancelado
// desaparecía.
// ─────────────────────────────────────────────────────────────────────────────
describe('KdsScreen · cada estación lo suyo', () => {
  const hace = (seg) => new Date(Date.now() - seg * 1000).toISOString();
  const deCocina = (extra = {}) => ({
    id: 'k1',
    mesa: '4',
    mesa_id: '4',
    folio: 'A-9',
    estado: 'preparando',
    fecha_hora: hace(30),
    recibido_en: hace(30),
    items: [
      { id: 'taco', nombre: 'Tacos', cantidad: 2, destino: 'Cocina' },
      { id: 'sopa', nombre: 'Sopa', cantidad: 1, destino: 'Cocina' },
    ],
    ...extra,
  });
  const montar = (rol, rondas) => {
    h.empleadoActivo = { nombre: 'Quien Cocina', rol };
    h.app.comandas_activas = rondas;
    h.app.configuracion = {
      zonas_produccion: ['Barra', 'Cocina'],
      confirmar_listo_min: { Cocina: 3 },
    };
    const vista = render(
      <MemoryRouter>
        <KdsScreen />
      </MemoryRouter>,
    );
    return {
      usuario: userEvent.setup(),
      repintar: () =>
        vista.rerender(
          <MemoryRouter>
            <KdsScreen />
          </MemoryRouter>,
        ),
    };
  };
  const guardada = () =>
    h.encolado.filter((e) => e.tabla === 'comandas').at(-1)?.fila;
  const activa = () => screen.getByRole('tab', { selected: true }).textContent;

  it('abre en la estación del puesto; la otra se ve y no se marca', async () => {
    const { usuario } = montar('Barista', [deCocina()]);
    expect(activa()).toContain('Barra');
    await usuario.click(screen.getByRole('tab', { name: /Cocina/ }));
    expect(screen.getByText('Es de Cocina: sólo mirar')).toBeTruthy();
    await usuario.click(screen.getByText('Tacos'));
    expect(h.encolado).toEqual([]);
    expect(screen.getByText('Habilitar el marcado')).toBeTruthy();
  });

  it('el Chef abre en Cocina, y quien no tiene estación sólo mira', () => {
    montar('Chef', [deCocina()]);
    expect(activa()).toContain('Cocina');
    cleanup();
    montar('Gerente', [deCocina()]);
    expect(screen.getByText('Estás mirando, no marcando')).toBeTruthy();
  });

  it('«listo» a los 30 s pregunta, con el foco en «Todavía no»', async () => {
    const { usuario } = montar('Chef', [deCocina()]);
    await usuario.click(
      screen.getByRole('button', { name: /Marcar Cocina lista/ }),
    );
    expect(h.encolado).toEqual([]);
    expect(screen.getByText(/llegó hace menos de 1 min/)).toBeTruthy();
    // Un Enter de más no confirma.
    await usuario.keyboard('{Enter}');
    expect(h.encolado).toEqual([]);
    expect(screen.queryByText('¿Ya está lista?')).toBeNull();
  });

  it('la tecla 1 y el dedo pasan por la misma pregunta, una vez por comanda', async () => {
    const { usuario, repintar } = montar('Chef', [deCocina()]);
    await usuario.keyboard('1');
    expect(h.encolado).toEqual([]);
    await usuario.click(screen.getByRole('button', { name: 'Todavía no' }));
    await usuario.click(screen.getByText('Tacos'));
    await usuario.click(screen.getByRole('button', { name: 'Sí, ya está' }));
    expect(guardada().items[0].estado).toBe('listo');
    repintar();
    await usuario.click(screen.getByText('Sopa'));
    expect(screen.queryByText('¿Ya está lista?')).toBeNull();
    expect(guardada().items[1].estado).toBe('listo');
  });

  it('pasados los minutos no pregunta', async () => {
    const { usuario } = montar('Chef', [
      deCocina({ fecha_hora: hace(200), recibido_en: hace(200) }),
    ]);
    await usuario.click(
      screen.getByRole('button', { name: /Marcar Cocina lista/ }),
    );
    expect(guardada().items.every((i) => i.estado === 'listo')).toBe(true);
  });

  const lista = (extra) => {
    const r = deCocina(extra);
    return { ...r, items: r.items.map((i) => ({ ...i, estado: 'listo' })) };
  };

  it('lo terminado se queda en «Listas» y se puede regresar', async () => {
    const { usuario } = montar('Chef', [lista()]);
    const franja = screen.getByRole('region', { name: 'Listas en Cocina' });
    expect(franja.textContent).toContain('La entrega el mesero');
    expect(
      within(franja).queryByRole('button', { name: 'Entregar' }),
    ).toBeNull();
    await usuario.click(
      within(franja).getByRole('button', { name: 'Regresar' }),
    );
    expect(guardada().items.map((i) => i.estado)).toEqual([
      'pendiente',
      'pendiente',
    ]);
  });

  it('la de Mostrador se entrega ahí, con hora y con quién', async () => {
    const { usuario } = montar('Chef', [
      lista({ mesa: 'Mostrador', mesa_id: null }),
    ]);
    await usuario.click(screen.getByRole('button', { name: 'Entregar' }));
    expect(guardada()).toMatchObject({
      estado: 'entregada',
      entregada_en: expect.any(String),
    });
    expect(h.auditado[0]).toMatchObject({
      accion: 'MOSTRADOR_ENTREGADO',
      usuario: 'Quien Cocina',
    });
  });

  it('lo cancelado se queda tachado hasta tocar «Visto»', async () => {
    const r = deCocina({ estado: 'cancelada', cancelacion_por_ver: true });
    r.items = [
      { ...r.items[0], cantidad: 0, canceladas: [{ unidades: 2, hora: 'x' }] },
    ];
    const { usuario, repintar } = montar('Chef', [r]);
    expect(screen.getByText('Cancelado: ya no lo prepares')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Marcar Cocina/ })).toBeNull();
    await usuario.click(
      screen.getByRole('button', { name: 'Visto, ya no se trabaja' }),
    );
    expect(guardada()).toMatchObject({
      estado: 'cancelada',
      cancelacion_por_ver: false,
    });
    repintar();
    expect(screen.queryByText('Tacos')).toBeNull();
  });
});

describe('KdsScreen · la cabecera en el teléfono', () => {
  const simularAncho = (esAncho) => {
    window.matchMedia = () => ({
      matches: esAncho,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
  };
  afterEach(() => {
    delete window.matchMedia;
  });
  // El gorro de la cabecera también se llama «Mi perfil», pero vive en el
  // bloque `hidden lg:flex`, que jsdom no esconde. El de la fila es el que
  // lleva la tecla Esc.
  const botonPerfil = () =>
    screen
      .getAllByRole('button', { name: /Mi perfil/ })
      .find((b) => b.querySelector('kbd'));
  const montar = () =>
    render(
      <MemoryRouter>
        <KdsScreen />
      </MemoryRouter>,
    );

  it('en el teléfono «Activar avisos» sale de la fila, a todo el ancho', () => {
    simularAncho(false);
    h.faltaActivar = true;
    montar();
    const boton = screen.getByRole('button', { name: /Activar avisos/i });
    expect(boton.closest('header')).toBeNull();
    expect(boton.className).toMatch(/\bw-full\b/);
  });

  it('en el teléfono «Mi perfil» es sólo el ícono, con su nombre accesible', () => {
    simularAncho(false);
    montar();
    const perfil = botonPerfil();
    expect(perfil.getAttribute('aria-label')).toBe('Mi perfil');
    expect(perfil.closest('header')).not.toBeNull();
    // Sólo queda la tecla (escondida con el dedo por `.solo-raton`).
    expect(perfil.textContent).toBe('Esc');
  });

  it('en la caja todo sigue en la fila de acciones, con texto', () => {
    simularAncho(true);
    h.faltaActivar = true;
    montar();
    const avisos = screen.getByRole('button', { name: /Activar avisos/i });
    expect(avisos.closest('header')).not.toBeNull();
    expect(botonPerfil().textContent).toContain('Mi perfil');
  });
});

// ── «SE TERMINÓ» (C8, 0.3.22) ───────────────────────────────────────────────
describe('KdsScreen · «Se terminó»', () => {
  const insumo = (id, nombre, baja_en, extra) => ({
    id,
    nombre,
    baja_en,
    unidad: 'pz',
    stock: 6,
    ...extra,
  });
  const abre = (productos) => {
    h.app.productos = productos;
    return render(
      <MemoryRouter>
        <KdsScreen />
      </MemoryRouter>,
    );
  };
  const boton = () => screen.queryByRole('button', { name: 'Se terminó' });
  afterEach(() => vi.useRealTimers());

  it('sale sólo en la estación que tenga alguno, y lista sólo los suyos', async () => {
    const user = userEvent.setup();
    abre([
      insumo(1, 'Salsa', 'Barra'),
      insumo(2, 'Agua mineral', 'Barra'),
      insumo(3, 'Vieja', 'Barra', { activo: false }),
      insumo(4, 'Jitomate', null),
    ]);
    await user.click(boton());
    expect(
      screen
        .getAllByText(/^Hay 6 pz$/)
        .map((e) => e.previousSibling.textContent),
    ).toEqual(['Agua mineral', 'Salsa']);
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    await user.click(screen.getByRole('tab', { name: /Cocina/ }));
    expect(boton()).toBeNull();
  });

  it('propone 1, no baja de 1, y se confirma a nombre de quien está ahí', async () => {
    const user = userEvent.setup();
    abre([insumo(2, 'Agua mineral', 'Barra')]);
    await user.click(boton());
    const dar = () => screen.getByRole('button', { name: 'Dar de baja' });
    expect(dar().disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: /Agua mineral/ }));
    expect(screen.getByRole('button', { name: 'Uno menos' }).disabled).toBe(
      true,
    );
    await user.click(screen.getByRole('button', { name: 'Uno más' }));
    await user.click(dar());
    expect(h.bajas).toMatchObject([
      {
        productoId: 2,
        cantidad: 2,
        estacion: 'Barra',
        usuario: 'Barista Test',
      },
    ]);
    // Deshacer es la misma baja, con el mismo origen.
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(h.bajas[1]).toEqual({ ...h.bajas[0], deshacer: true });
    expect(screen.queryByRole('button', { name: 'Deshacer' })).toBeNull();
  });

  it('«Deshacer» se quita solo a los segundos', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    abre([insumo(2, 'Agua mineral', 'Barra')]);
    await user.click(boton());
    await user.click(screen.getByRole('button', { name: /Agua mineral/ }));
    await user.click(screen.getByRole('button', { name: 'Dar de baja' }));
    expect(
      screen.getByText('Se dio de baja 1 pz de Agua mineral.'),
    ).toBeTruthy();
    act(() => vi.advanceTimersByTime(8100));
    expect(screen.queryByRole('button', { name: 'Deshacer' })).toBeNull();
  });

  it('quien sólo mira esa estación no da de baja: pide el PIN', async () => {
    h.empleadoActivo = { nombre: 'Chef Test', rol: 'Chef' };
    const user = userEvent.setup();
    abre([insumo(2, 'Agua mineral', 'Barra')]);
    await user.click(screen.getByRole('tab', { name: /Barra/ }));
    await user.click(boton());
    expect(screen.getByText('Habilitar el marcado')).toBeTruthy();
    expect(screen.queryByText('Se terminó en Barra')).toBeNull();
  });
});

describe('KdsScreen · lo que limpió la 0.3.22', () => {
  const abre = () =>
    render(
      <MemoryRouter>
        <KdsScreen />
      </MemoryRouter>,
    );

  it('una ronda «del futuro» dice 0 min, no -1', () => {
    h.app.comandas_activas = [
      {
        ...ronda('c1', '11', 'A-101'),
        fecha_hora: new Date(Date.now() + 40_000).toISOString(),
      },
    ];
    abre();
    expect(screen.getByText('0 min')).toBeTruthy();
  });

  it('si quitan en Ajustes la estación que se veía, pasa a la primera', () => {
    const vista = abre();
    expect(vista.container.textContent).toMatch(/pendientes en Barra/);
    h.app = { ...h.app, configuracion: { zonas_produccion: ['Cocina'] } };
    vista.rerender(
      <MemoryRouter>
        <KdsScreen />
      </MemoryRouter>,
    );
    expect(vista.container.textContent).toMatch(/pendientes? en Cocina/);
  });
});
