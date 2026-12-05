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
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  app: {},
  encolado: [],
  auditado: [],
  toasts: [],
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
  const useSyncStore = () => ({ enqueueAction });
  useSyncStore.getState = () => ({ enqueueAction });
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
