// src/features/pos/PosScreen.cobro.test.jsx
// ─────────────────────────────────────────────────────────────────────────────
// LO QUE ENCONTRÓ LA BARRIDA DE LA 0.3.2 EN EL COBRO (17 y 19-nov)
//
// Cada `describe` es un fallo medido en campo en AZUL, y cada prueba se corrió
// primero contra `71f8522` para ver que fallaba. Ver `ALCANCE_0.3.3.md` y
// `DISENO_0.3.3.md` en el proyecto.
//
// A diferencia de `PosScreen.integration.test.jsx`, el almacén de aquí SÍ
// guarda: `setState` cambia el estado y vuelve a pintar a quien lo lee. Sin eso
// no se puede ver el fallo de H3, que vive justo en lo que pasa cuando la mesa
// cambia en el almacén y la pantalla se rehace desde ella.
// ─────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construirTicket } from '../../lib/Comanda';
import { sinCamposDerivados } from '../../lib/Payload';

const h = vi.hoisted(() => ({
  enqueued: [],
  estado: { s: {} },
  oyentes: new Set(),
  tickets: [],
  auditoria: [],
  insumos: [],
  user: null,
}));

vi.mock('../../store/useAppStore', async () => {
  const { useSyncExternalStore } = await import('react');
  const suscribir = (fn) => {
    h.oyentes.add(fn);
    return () => h.oyentes.delete(fn);
  };
  const leer = () => h.estado.s;
  const useAppStore = (sel) => {
    const s = useSyncExternalStore(suscribir, leer);
    return sel ? sel(s) : s;
  };
  useAppStore.setState = (p) => {
    const parche = typeof p === 'function' ? p(h.estado.s) : p;
    h.estado.s = { ...h.estado.s, ...parche };
    h.oyentes.forEach((fn) => fn());
  };
  useAppStore.getState = leer;
  return { useAppStore, parseUTC: (s) => (s ? new Date(s) : null) };
});
vi.mock('../../store/useSyncStore', () => ({
  useSyncStore: Object.assign(
    () => ({
      enqueueAction: (...a) => h.enqueued.push(a),
      descontarStockVenta: () => {},
    }),
    {
      getState: () => ({
        pendingTasks: 0,
        enqueueAction: (...a) => h.enqueued.push(a),
        moverInsumos: (m) => h.insumos.push(m),
      }),
    },
  ),
}));
// Lo que la base sabe de la mesa (0.3.17). `null`: sin respuesta, se sigue.
vi.mock('../../api/cuentaDeMesa', () => ({
  leerCuenta: async () => h.enBase ?? null,
}));
vi.mock('../auth/useAuthStore', () => ({
  useAuthStore: Object.assign(
    (sel) => (sel ? sel({ user: h.user }) : { user: h.user }),
    { getState: () => ({ restauranteId: 'rid-test-123', user: h.user }) },
  ),
}));
vi.mock('../../lib/Hub', async (original) => ({
  ...(await original()),
  // El ticket se captura tal como sale hacia la impresora: es lo que se
  // imprime, no lo que se guarda.
  enviarTicket: async (venta) => {
    h.tickets.push(venta);
    // Como contesta el hub cuando el papel sale de verdad: `salioPapel` pide
    // `estado: 'encolado'`, y sin él la reimpresión se detiene antes de subir.
    return { ok: true, estado: 'encolado' };
  },
  enviarComanda: async () => ({ ok: true }),
  enviarPreCuenta: async () => ({ ok: true }),
  abrirCajon: async () => ({ ok: true }),
}));
// El ticket en pantalla se reduce a su botón de reimprimir: es lo único de él
// que mueve datos (H29). Lo demás es papel.
vi.mock('./components/TicketImpresion', () => ({
  default: ({ onImprimir }) => (
    <button type="button" onClick={onImprimir}>
      Reimprimir ticket
    </button>
  ),
}));

import PosScreen from './PosScreen';
import { useAppStore } from '../../store/useAppStore';

const GERENTE = { id: 50, nombre: 'Sairi', rol: 'Gerente', pin: '9876' };

beforeEach(() => {
  h.user = { nombre: 'Cajero Test', rol: 'Cajero' };
  h.enqueued.length = 0;
  h.insumos.length = 0;
  h.enBase = null;
  h.tickets.length = 0;
  h.auditoria.length = 0;
  h.estado.s = {
    recetas: [
      { id: 1, nombre: 'Capuchino', precio_venta: 75, categoria: 'Café' },
      { id: 2, nombre: 'Agua cortesía', precio_venta: 0, categoria: 'Café' },
      { id: 3, nombre: 'Galleta', precio_venta: 20, categoria: 'Café' },
    ],
    productos: [],
    mesas: [],
    staff: [GERENTE],
    roles_permisos: [
      { rol: 'Gerente', capacidades: { autoriza_descuentos: true } },
    ],
    // Sin caja abierta no se cobra (H38).
    turnos: [{ id: 'T-abierto', estado: 'abierto' }],
    ventas: [],
    // El almacén de verdad lo trae siempre; al cobrar una mesa se filtra.
    comandas_activas: [],
    getIva: () => 0.16,
    descontarStock: vi.fn(),
    showToast: vi.fn(),
    configuracion: { precios_incluyen_iva: true },
    registrarComandaKDS: vi.fn(),
    registrarAuditoria: (a) => h.auditoria.push(a),
  };
});

const ventaEncolada = () =>
  h.enqueued.find((a) => a[0] === 'ventas' && a[1] === 'insert')?.[2];
const mesaGuardada = () =>
  h.enqueued.filter((a) => a[0] === 'mesas').at(-1)?.[2];

const montarDirecta = () =>
  render(
    <MemoryRouter>
      <PosScreen />
    </MemoryRouter>,
  );

/** Teclea un monto en el cobro y lo registra como pago. */
const pagar = async (user, monto) => {
  const campo = document.querySelector('input[type="number"]');
  await user.clear(campo);
  await user.type(campo, String(monto));
  await user.click(screen.getByRole('button', { name: /Añadir Pago/ }));
};

// ─────────────────────────────────────────────────────────────────────────────
// H15 · La venta guarda lo que se queda en la caja, no lo que se entregó.
// ─────────────────────────────────────────────────────────────────────────────
describe('H15 · el efectivo de la venta es el que se queda', () => {
  it('$75 pagados con $100: la venta guarda 75 y el ticket dice Recibido 100, Cambio 25', async () => {
    const user = userEvent.setup();
    montarDirecta();
    await user.click(screen.getByRole('button', { name: /Capuchino/ }));
    await user.click(screen.getByRole('button', { name: /Cobrar Ticket/ }));
    await pagar(user, 100);
    await user.click(
      screen.getByRole('button', { name: /Confirmar y Cerrar Cuenta/ }),
    );

    const venta = ventaEncolada();
    expect(venta.total).toBe(75);
    // ── LA AFIRMACIÓN, Y SU CONTROL NEGATIVO ─────────────────────────────
    // Con `71f8522` esto era 100: el corte esperaba en el cajón los $25 que
    // se le devolvieron al cliente.
    expect(venta.efectivo).toBe(75);
    expect(venta.efectivo).not.toBe(100);
    // Lo recibido NO se guarda (decidido el 17-nov).
    expect(venta).not.toHaveProperty('efectivo_recibido');

    // El papel sigue diciendo con cuánto pagó y cuánto se le dio.
    const ticket = h.tickets.at(-1);
    const doc = construirTicket(ticket, { configuracion: {} });
    const fila = (e) => doc.totales.find((t) => t.etiqueta === e)?.valor;
    expect(fila('Recibido')).toBe('$100.00');
    expect(fila('Cambio')).toBe('$25.00');
  });
});

describe('El método de pago lo deciden los métodos, no los pagos', () => {
  it('dos pagos en efectivo dejan la venta en efectivo, no en mixto', async () => {
    const user = userEvent.setup();
    montarDirecta();
    await user.click(screen.getByRole('button', { name: /Capuchino/ }));
    await user.click(screen.getByRole('button', { name: /Cobrar Ticket/ }));
    await pagar(user, 50);
    await pagar(user, 25);
    await user.click(
      screen.getByRole('button', { name: /Confirmar y Cerrar Cuenta/ }),
    );

    const venta = ventaEncolada();
    expect(venta.metodo_pago).toBe('efectivo'); // con 71f8522: 'mixto'
    expect(venta.efectivo).toBe(75);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// H14 · Una cuenta de $0 se cierra con el mismo botón, sin capturar pago.
// ─────────────────────────────────────────────────────────────────────────────
describe('H14 · la cuenta de $0', () => {
  it('se cierra sin capturar pago, queda como cortesía y no abre el cajón', async () => {
    const user = userEvent.setup();
    montarDirecta();
    await user.click(screen.getByRole('button', { name: /Agua cortesía/ }));
    await user.click(screen.getByRole('button', { name: /Cobrar Ticket/ }));

    // Con 71f8522 este botón estaba apagado: pedía un pago mayor que cero.
    const cerrar = screen.getByRole('button', {
      name: /Confirmar y Cerrar Cuenta/,
    });
    expect(cerrar).toBeEnabled();
    await user.click(cerrar);

    const venta = ventaEncolada();
    expect(venta.total).toBe(0);
    expect(venta.efectivo).toBe(0);
    expect(venta.metodo_pago).toBe('cortesia'); // con 71f8522: 'efectivo'

    // Sin dinero no hay por qué abrir el cajón.
    const doc = construirTicket(h.tickets.at(-1), { configuracion: {} });
    expect(doc.abrirCajon).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// MESAS: comensales y cortesía (H3).
// ─────────────────────────────────────────────────────────────────────────────

/** Una mesa con dos jugos ya enviados a cocina. */
const mesaConJugos = (extra = {}) => ({
  id: 11,
  nombre: '11',
  estado: 'ocupada',
  comensales_reales: 0,
  orden_actual: {
    items: [
      {
        id: 4,
        nombre: 'Jugo',
        precio: 40,
        cantidad: 2,
        cantidad_enviada: 2,
      },
    ],
    total: 80,
  },
  ...extra,
});

const montarMesa = (mesa = mesaConJugos()) => {
  h.estado.s = {
    ...h.estado.s,
    recetas: [
      ...h.estado.s.recetas,
      { id: 4, nombre: 'Jugo', precio_venta: 40, categoria: 'Bebidas' },
    ],
    mesas: [mesa],
  };
  return render(
    <MemoryRouter initialEntries={[`/pos?mesa=${mesa.id}`]}>
      <Routes>
        <Route path="/pos" element={<PosScreen />} />
        <Route path="*" element={<p>El mapa de mesas</p>} />
      </Routes>
    </MemoryRouter>,
  );
};

/** Abre el cuadro de descuento de la línea de Jugo. */
const abrirDescuentoDeJugo = async (user, indice = 0) => {
  const botones = screen.getAllByTitle('Descuento a este producto');
  await user.click(botones[indice]);
};

/** Cortesía con el PIN del gerente, a `unidades` unidades si se pregunta. */
const darCortesia = async (user, unidades = null) => {
  await user.click(screen.getByRole('button', { name: /Cortesía/ }));
  if (unidades != null) {
    const campo = screen.getByLabelText(/¿A cuántas/);
    await user.clear(campo);
    await user.type(campo, String(unidades));
  }
  await user.click(screen.getByRole('button', { name: /Aplicar descuento/ }));
  await user.type(screen.getByPlaceholderText('PIN'), GERENTE.pin);
  await user.click(screen.getByRole('button', { name: /^Autorizar$/ }));
};

describe('Comensales · se preguntan al pedir la cuenta, no con un contador', () => {
  it('el POS de una mesa ya no tiene el contador +/−', () => {
    montarMesa();
    // Era el único botón del POS con un «+» de texto: los de cantidad de cada
    // línea son iconos.
    expect(screen.queryByRole('button', { name: '+' })).toBeNull();
    expect(screen.queryByRole('button', { name: '-' })).toBeNull();
  });

  it('el cuadro sale aunque la mesa ya tenga número, con ese número puesto', async () => {
    const user = userEvent.setup();
    montarMesa(mesaConJugos({ comensales_reales: 4 }));
    await user.click(screen.getByRole('button', { name: /Pedir Cuenta/ }));

    // Con 71f8522, con 4 ya puestos, el cuadro no salía y se imprimía directo.
    expect(await screen.findByText('¿Cuántas personas?')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('0')).toHaveValue(4);
  });
});

describe('H3 · la cortesía se guarda en la mesa al aplicarla', () => {
  it('cortesía a una línea enviada, salir y volver: sigue en cortesía', async () => {
    const user = userEvent.setup();
    const { unmount } = montarMesa(
      mesaConJugos({
        orden_actual: {
          items: [
            {
              id: 4,
              nombre: 'Jugo',
              precio: 40,
              cantidad: 1,
              cantidad_enviada: 1,
            },
          ],
          total: 40,
        },
      }),
    );
    await abrirDescuentoDeJugo(user);
    await darCortesia(user);

    // Se guardó en la mesa, sin mandar nada a producción.
    const guardada = mesaGuardada();
    expect(guardada, 'la cortesía escribe la mesa').toBeTruthy();
    expect(guardada.orden_actual.items[0].descuento?.tipo).toBe('cortesia');

    // Se sale de la pantalla y se vuelve.
    unmount();
    render(
      <MemoryRouter initialEntries={['/pos?mesa=11']}>
        <PosScreen />
      </MemoryRouter>,
    );
    const mesa = useAppStore
      .getState()
      .mesas.find((m) => String(m.id) === '11');
    expect(mesa.orden_actual.items[0].descuento?.tipo).toBe('cortesia');
    // Y en pantalla la línea dice que es cortesía.
    expect(screen.getAllByText(/Cortesía/).length).toBeGreaterThan(0);
  });

  it('quitar la cortesía también se guarda y deja rastro en Auditoría', async () => {
    const user = userEvent.setup();
    montarMesa(
      mesaConJugos({
        orden_actual: {
          items: [
            {
              id: 4,
              nombre: 'Jugo',
              precio: 40,
              cantidad: 1,
              cantidad_enviada: 1,
              descuento: { tipo: 'cortesia', valor: 100, autorizadoPor: 'X' },
            },
          ],
          total: 0,
        },
      }),
    );
    await abrirDescuentoDeJugo(user);
    await user.click(screen.getByRole('button', { name: /^Quitar$/ }));

    expect(mesaGuardada()?.orden_actual.items[0].descuento ?? null).toBeNull();
    expect(h.auditoria.map((a) => a.accion)).toContain(
      'DESCUENTO_PRODUCTO_QUITADO',
    );
  });

  it('una línea sin mandar sobrevive a que la mesa cambie en el almacén', async () => {
    const user = userEvent.setup();
    montarMesa();
    // «Galleta» sale en el menú y, cuando se agrega, también en el carrito: se
    // cuenta cuántas veces aparece para saber si la línea sigue ahí.
    const enElMenu = screen.getAllByText('Galleta').length;
    // El mesero agrega una galleta y todavía no la manda.
    await user.click(screen.getByRole('button', { name: /Galleta/ }));
    const conLaLinea = screen.getAllByText('Galleta').length;
    expect(conLaLinea).toBeGreaterThan(enElMenu);

    // Otro aparato toca la mesa (aquí: una cortesía al jugo).
    act(() => {
      useAppStore.setState((prev) => ({
        mesas: prev.mesas.map((m) => ({
          ...m,
          orden_actual: {
            ...m.orden_actual,
            items: m.orden_actual.items.map((i) => ({
              ...i,
              descuento: { tipo: 'cortesia', valor: 100 },
            })),
          },
        })),
      }));
    });

    // Con 71f8522 el carrito se rehacía desde la mesa y la galleta desaparecía.
    expect(screen.getAllByText('Galleta')).toHaveLength(conLaLinea);
  });

  it('cortesía a 1 de 2 jugos: la línea se parte y la mesa cobra 40', async () => {
    const user = userEvent.setup();
    montarMesa();
    await abrirDescuentoDeJugo(user);
    await darCortesia(user, 1);

    const items = mesaGuardada().orden_actual.items;
    expect(items).toHaveLength(2);
    const conCortesia = items.filter((i) => i.descuento?.tipo === 'cortesia');
    const sinCortesia = items.filter((i) => !i.descuento);
    expect(conCortesia).toHaveLength(1);
    expect(conCortesia[0].cantidad).toBe(1);
    expect(sinCortesia[0].cantidad).toBe(1);
    // Lo enviado se reparte: no se vuelve a mandar nada a cocina.
    expect(items.reduce((n, i) => n + i.cantidad_enviada, 0)).toBe(2);

    // Y al cobrar, la venta es de un jugo, no de cero ni de dos.
    await user.click(
      screen.getByRole('button', { name: /Cerrar Mesa y Cobrar/ }),
    );
    const restante = await screen.findByRole('button', {
      name: /Pagar Restante/,
    });
    await user.click(restante);
    await user.click(
      screen.getByRole('button', { name: /Confirmar y Cerrar Cuenta/ }),
    );
    await waitFor(() => expect(ventaEncolada()).toBeTruthy());
    const venta = ventaEncolada();
    expect(venta.total).toBe(40); // con 71f8522: 0 (los dos en cortesía)
    expect(venta.items).toHaveLength(2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// EL BUSCADOR DEL POS (Chris, 19-nov). Se activa tocándolo, filtra mientras se
// escribe y Enter no hace nada: ninguna tecla agrega un producto sin mirar.
// ─────────────────────────────────────────────────────────────────────────────
describe('Buscador del POS', () => {
  const montarConMenu = () => {
    h.estado.s = {
      ...h.estado.s,
      recetas: [
        { id: 1, nombre: 'Capuchino', precio_venta: 75, categoria: 'Café' },
        { id: 5, nombre: 'Latte', precio_venta: 70, categoria: 'Café' },
        {
          id: 6,
          nombre: 'Latte frío',
          precio_venta: 80,
          categoria: 'Fríos',
          codigo_pos: 'LT FRIO',
        },
      ],
    };
    return montarDirecta();
  };

  it('filtra en todas las categorías mientras se escribe, sin acentos', async () => {
    const user = userEvent.setup();
    montarConMenu();
    // Parado en «Café», el latte frío no se ve…
    await user.click(screen.getByRole('button', { name: 'Café' }));
    expect(screen.queryByRole('button', { name: /Latte frío/ })).toBeNull();

    // …pero buscando sí: la búsqueda no mira la categoría.
    await user.click(screen.getByRole('searchbox', { name: /Buscar/ }));
    await user.keyboard('FRIO');
    expect(screen.getByRole('button', { name: /Latte frío/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Capuchino/ })).toBeNull();
  });

  it('busca también por el código del POS', async () => {
    const user = userEvent.setup();
    montarConMenu();
    await user.type(screen.getByRole('searchbox', { name: /Buscar/ }), 'lt');
    expect(screen.getByRole('button', { name: /Latte frío/ })).toBeTruthy();
  });

  it('Enter no agrega nada al carrito', async () => {
    const user = userEvent.setup();
    montarConMenu();
    await user.type(
      screen.getByRole('searchbox', { name: /Buscar/ }),
      'capuchino{Enter}',
    );
    expect(
      screen.queryByRole('button', { name: /Cobrar Ticket/ }),
    ).toBeDisabled();
  });

  it('borrar la búsqueda devuelve la categoría que había', async () => {
    const user = userEvent.setup();
    montarConMenu();
    await user.click(screen.getByRole('button', { name: 'Fríos' }));
    await user.type(screen.getByRole('searchbox', { name: /Buscar/ }), 'capu');
    expect(screen.getByRole('button', { name: /Capuchino/ })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Borrar búsqueda/ }));
    expect(screen.queryByRole('button', { name: /Capuchino/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Latte frío/ })).toBeTruthy();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// H29 · Reimprimir desde el ticket de cobro no puede subir campos del papel.
//
// En la barrida de la 0.3.3 (25-nov) reimprimir dejó «1 cambio sin
// sincronizar» permanente: `Could not find the 'cambio_entregado' column of
// 'ventas'`. El ticket de pantalla lleva campos que sólo existen para el papel
// y la reimpresión los mandaba a la cola. La prueba no lista esos tres: compara
// lo que sube contra las columnas reales de `ventas` en el esquema base, así
// que también atrapa el siguiente campo de pantalla que se cuele.
// ─────────────────────────────────────────────────────────────────────────────
const COLUMNAS_DE_VENTAS = (() => {
  const sql = readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../supabase/local/esquema_base.sql',
    ),
    'utf8',
  );
  const inicio = sql.indexOf('CREATE TABLE IF NOT EXISTS "public"."ventas" (');
  const cuerpo = sql.slice(inicio, sql.indexOf('\n);', inicio));
  // Y las que llegaron después del volcado, estén ya en AZUL o en borrador.
  const nuevas = ['migrations', 'borradores']
    .map((d) =>
      resolve(dirname(fileURLToPath(import.meta.url)), '../../../supabase', d),
    )
    .filter((d) => existsSync(d))
    .flatMap((d) =>
      readdirSync(d)
        .filter((f) => f.endsWith('.sql'))
        .map((f) => readFileSync(resolve(d, f), 'utf8')),
    )
    .flatMap((s) => [...s.matchAll(/alter table public\.ventas\b[^;]*;/g)])
    .flatMap(([s]) => [...s.matchAll(/add column if not exists (\w+)/g)]);
  return new Set(
    [...cuerpo.matchAll(/^\s+"([a-z_]+)" /gm), ...nuevas].map((m) => m[1]),
  );
})();

describe('H29 · reimprimir el ticket de cobro sube sólo columnas de la base', () => {
  it('el esquema base trae las columnas de ventas (la prueba no compara contra nada)', () => {
    expect(COLUMNAS_DE_VENTAS.has('copias_impresas')).toBe(true);
    expect(COLUMNAS_DE_VENTAS.has('folio')).toBe(true);
    expect(COLUMNAS_DE_VENTAS.has('cambio_entregado')).toBe(false);
  });

  it('cobro con cambio y reimpresión: el update lleva la fila completa, sin campos del papel', async () => {
    const user = userEvent.setup();
    montarDirecta();
    await user.click(screen.getByRole('button', { name: /Capuchino/ }));
    await user.click(screen.getByRole('button', { name: /Cobrar Ticket/ }));
    await pagar(user, 100);
    await user.click(
      screen.getByRole('button', { name: /Confirmar y Cerrar Cuenta/ }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Reimprimir ticket' }),
    );

    const update = h.enqueued.find(
      (a) => a[0] === 'ventas' && a[1] === 'update',
    )?.[2];
    expect(update).toBeTruthy();

    // ── LA AFIRMACIÓN, Y SU CONTROL NEGATIVO ─────────────────────────────
    // Con `fb6edca` sobraban `cambio_entregado`, `efectivo_recibido` y
    // `mesa_nombre`, y PostgREST rechazaba la fila entera (PGRST204).
    // Lo que de verdad sube: la cola quita sola los `_derivados`
    // (`sinCamposDerivados`), así que se compara después de esa misma puerta.
    const ajenas = Object.keys(sinCamposDerivados(update)).filter(
      (k) => !COLUMNAS_DE_VENTAS.has(k),
    );
    expect(ajenas).toEqual([]);

    // La cola sube un update como upsert y reemplaza la copia local: tiene
    // que ir la fila entera, no sólo el contador.
    const venta = ventaEncolada();
    expect(update.folio).toBe(venta.folio);
    expect(update.items).toEqual(venta.items);
    expect(update.efectivo).toBe(75);
    expect(update.copias_impresas).toBe(venta.copias_impresas + 1);

    // Y la copia sí lleva el cambio en el papel.
    const doc = construirTicket(h.tickets.at(-1), { configuracion: {} });
    expect(doc.totales.find((t) => t.etiqueta === 'Cambio')?.valor).toBe(
      '$25.00',
    );
  });

  it('el insert del cobro tampoco lleva columnas que la base no tiene', async () => {
    const user = userEvent.setup();
    montarDirecta();
    await user.click(screen.getByRole('button', { name: /Capuchino/ }));
    await user.click(screen.getByRole('button', { name: /Cobrar Ticket/ }));
    await pagar(user, 100);
    await user.click(
      screen.getByRole('button', { name: /Confirmar y Cerrar Cuenta/ }),
    );
    const ajenas = Object.keys(sinCamposDerivados(ventaEncolada())).filter(
      (k) => !COLUMNAS_DE_VENTAS.has(k),
    );
    expect(ajenas).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// La cabecera del carrito en el teléfono (Chris, 25-nov): «COMANDA PARA» / «11»
// gastaba dos renglones debajo de una fila que sólo tenía la ✕. En el teléfono
// el nombre sube a esa fila y el bloque se esconde; en caja y tablet, igual.
// jsdom no trae `matchMedia`, y sin él `useAcoplado` dice «acoplado»: aquí se
// simula un teléfono para ver la hoja.
// ─────────────────────────────────────────────────────────────────────────────
describe('El carrito en el teléfono: el nombre en la fila de la ✕', () => {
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

  it('en el teléfono la hoja se llama «Mesa 11» y no repite «Comanda para»', async () => {
    simularAncho(false);
    const user = userEvent.setup();
    montarMesa();
    await user.click(screen.getByRole('button', { name: /Ver comanda/ }));

    const hoja = screen.getByRole('dialog', { name: 'Mesa 11' });
    expect(hoja).toBeTruthy();
    // ── LA AFIRMACIÓN, Y SU CONTROL NEGATIVO ─────────────────────────────
    // Con `7bf7133` la hoja no tenía nombre y debajo salía el bloque.
    expect(within(hoja).getByRole('heading', { name: 'Mesa 11' })).toBeTruthy();
    expect(within(hoja).queryByText(/Comanda para/i)).toBeNull();
  });

  // 0.3.7 (Chris, 28-nov): en la caja la cabecera también pasa a un renglón
  // y dice lo mismo que la hoja del teléfono. Con la 0.3.6 decía «COMANDA
  // PARA» encima de «11», y esta prueba falla.
  it('en caja y tablet la cabecera es un renglón: «Mesa 11», sin «Comanda para»', () => {
    simularAncho(true);
    montarMesa();
    const titulo = screen.getByRole('heading', { name: 'Mesa 11' });
    expect(titulo.tagName).toBe('H2');
    expect(screen.queryByText(/Comanda para/i)).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// H31 (barrida de la 0.3.4, 28-nov): en el teléfono el nombre del producto se
// cortaba («America / Espress»). Nombre, +/− y tres botones iban en un solo
// renglón y al nombre le quedaban unos 100 px. Decidido con Chris: en el
// teléfono los botones bajan a un segundo renglón y crecen a 44 px (H5); en
// caja y tablet, igual. jsdom no hace layout: se prueba la estructura.
// ─────────────────────────────────────────────────────────────────────────────
describe('La línea del carrito en el teléfono: dos renglones', () => {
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

  it('en el teléfono los botones van en su propio renglón, de 44 px', async () => {
    simularAncho(false);
    const user = userEvent.setup();
    montarMesa();
    await user.click(screen.getByRole('button', { name: /Ver comanda/ }));

    // ── LA AFIRMACIÓN, Y SU CONTROL NEGATIVO ─────────────────────────────
    // Con `d64d795` no existía ese renglón: todo iba junto al nombre.
    const renglones = screen.getAllByTestId('acciones-de-linea');
    const renglon = renglones[0];
    expect(
      within(renglon).getByRole('button', { name: 'Quitar uno' }),
    ).toBeTruthy();
    expect(
      within(renglon).getByRole('button', { name: 'Agregar uno' }),
    ).toBeTruthy();
    expect(
      within(renglon).getByTitle('Descuento a este producto'),
    ).toBeTruthy();
    expect(
      within(renglon).getByRole('button', { name: 'Quitar de la comanda' }),
    ).toBeTruthy();
    // El nombre no está en ese renglón: arriba tiene el ancho entero.
    expect(within(renglon).queryByText('Jugo')).toBeNull();
    for (const b of within(renglon).getAllByRole('button')) {
      expect(b.className).toMatch(/\bw-11\b/);
      expect(b.className).toMatch(/\bh-11\b/);
    }
  });

  // 0.3.7: la caja hace lo mismo que el teléfono. Con los botones junto al
  // nombre, «Botellín de agua» se partía en dos renglones en la columna de la
  // laptop. Los botones conservan su tamaño de ratón.
  it('en caja y tablet los botones también van en su propio renglón', () => {
    simularAncho(true);
    montarMesa();
    const renglon = screen.getAllByTestId('acciones-de-linea')[0];
    expect(
      within(renglon).getByRole('button', { name: 'Quitar uno' }),
    ).toBeTruthy();
    expect(within(renglon).queryByText('Jugo')).toBeNull();
    expect(
      within(renglon).getByRole('button', { name: 'Quitar uno' }).className,
    ).toMatch(/\bw-8\b/);
  });

  // Chris, 28-nov: «Botellín de agua $21.00» en un renglón. Nombre e importe
  // son hermanos de la misma fila; con la 0.3.6 el importe iba en otra.
  it.each([
    ['teléfono', false],
    ['caja', true],
  ])('en %s el importe va en el renglón del nombre', async (_, ancho) => {
    simularAncho(ancho);
    const user = userEvent.setup();
    montarMesa();
    if (!ancho)
      await user.click(screen.getByRole('button', { name: /Ver comanda/ }));
    const importe = screen.getAllByTestId('importe-de-linea')[0];
    const fila = importe.parentElement;
    expect(within(fila).getByRole('heading', { name: 'Jugo' })).toBeTruthy();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// El aviso de inventario sabe de dónde se abre (0.3.7). La prueba del cuadro
// cubre sus textos; ésta cubre el eslabón de en medio: que el POS le diga
// «produccion» al mandar una mesa. Sin el prop, el cuadro cae en «cobro» y al
// mandar a cocina diría «Cobrar de todas formas», sin error.
// ─────────────────────────────────────────────────────────────────────────────
describe('El aviso de inventario al mandar a producción', () => {
  it('dice «Mandar de todas formas», no «Vender» ni «Cobrar»', async () => {
    const user = userEvent.setup();
    h.estado.s = {
      ...h.estado.s,
      productos: [
        { id: 7, nombre: 'Botellín de agua', stock: -8, min: 0, unidad: 'pz' },
      ],
    };
    montarMesa(
      mesaConJugos({
        orden_actual: {
          items: [
            {
              id: 9,
              nombre: 'Botellín de agua',
              precio: 21,
              cantidad: 1,
              cantidad_enviada: 0,
              insumos: [{ productoId: 7, cantidad: 1 }],
            },
          ],
          total: 21,
        },
      }),
    );
    await user.click(screen.getByRole('button', { name: /A Producción/ }));

    expect(await screen.findByText('Revisión de inventario')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Mandar de todas formas' }),
    ).toBeTruthy();
    expect(screen.queryByText(/Cobrar de todas formas/)).toBeNull();
    expect(screen.queryByText(/Vender de todas formas/)).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// «Enviado: 1» pasa a «Entregado: 1» (Chris, 28-nov; 0.3.7). La cadena entera:
// la ronda lista sale en el chip como «Listo»; al pulsar «Entregar» en el
// panel de rondas, la línea de la MESA GUARDADA lleva `cantidad_entregada`, que
// es lo que sobrevive a un F5 y llega a los otros teléfonos. Ver
// `lib/Entregas.js`.
// ─────────────────────────────────────────────────────────────────────────────
describe('Lo enviado de la línea: entregado, listo y en cocina', () => {
  const rondaLista = {
    id: 'CMD-1',
    mesa_id: 11,
    mesa: '11',
    estado: 'preparando',
    fecha_hora: '2026-11-29T18:00:00.000Z',
    items: [
      {
        id: '4',
        linea_id: '4',
        nombre: 'Jugo',
        cantidad: 2,
        destino: 'Barra',
        estado: 'listo',
      },
    ],
  };

  it('sin rondas en memoria, lo enviado se lee «En cocina», no «Enviado»', () => {
    montarMesa();
    expect(screen.getByText('En cocina: 2')).toBeTruthy();
    expect(screen.queryByText(/Enviado:/)).toBeNull();
  });

  it('la ronda lista se lee «Listo», y al entregarla la mesa guarda lo entregado', async () => {
    const user = userEvent.setup();
    h.estado.s = { ...h.estado.s, comandas_activas: [rondaLista] };
    montarMesa();
    expect(screen.getByText('Listo: 2')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Entregar/ }));

    // ── LA AFIRMACIÓN, Y SU CONTROL NEGATIVO ─────────────────────────────
    // Con la 0.3.6 entregar sólo cambiaba la ronda: la mesa no se escribía.
    const linea = mesaGuardada()?.orden_actual?.items?.find(
      (i) => String(i.id) === '4',
    );
    expect(linea?.cantidad_entregada).toBe(2);
    expect(linea?.cantidad_enviada).toBe(2);
    // Y la pantalla lo lee de vuelta, de la mesa guardada.
    expect(await screen.findByText('Entregado: 2')).toBeTruthy();
    expect(screen.queryByText('Listo: 2')).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Cancelar una ronda la saca de la cuenta (H2; Chris, 30-nov; 0.3.7). Con la
// 0.3.6 sólo cambiaba la ronda y la mesa cobraba lo cancelado. Ahora pide
// motivo y el PIN de `autoriza_descuentos`, y lo que la ronda no entregó sale.
// ─────────────────────────────────────────────────────────────────────────────
describe('Cancelar una ronda desde el POS', () => {
  const rondaEnCocina = {
    id: 'CMD-2',
    mesa_id: 11,
    mesa: '11',
    folio: 'R-2',
    estado: 'preparando',
    fecha_hora: '2026-11-30T18:00:00.000Z',
    items: [
      {
        id: '4',
        linea_id: '4',
        nombre: 'Jugo',
        cantidad: 2,
        destino: 'Barra',
        estado: 'pendiente',
        insumos: [{ productoId: 9, cantidad: 3 }],
      },
    ],
  };

  const cancelar = async (pin, elegir = 'Toda la ronda') => {
    const user = userEvent.setup();
    const ronda = {
      ...rondaEnCocina,
      fecha_hora: new Date(Date.now() - 5 * 60_000).toISOString(),
    };
    h.estado.s = { ...h.estado.s, comandas_activas: [ronda] };
    montarMesa();
    await user.click(screen.getByRole('button', { name: 'Cancelar ronda' }));
    await user.click(screen.getByRole('button', { name: elegir }));
    await user.click(screen.getByRole('button', { name: 'Se tira' }));
    await user.type(
      screen.getByPlaceholderText(/Cliente se retiró/),
      'Se fueron sin esperar',
    );
    await user.type(screen.getByPlaceholderText('••••'), pin);
    await user.click(
      screen.getByRole('button', { name: /Confirmar cancelación/ }),
    );
  };

  it('con el PIN de quien autoriza, lo cancelado sale de la cuenta', async () => {
    await cancelar(GERENTE.pin);
    // ── LA AFIRMACIÓN, Y SU CONTROL NEGATIVO ─────────────────────────────
    // Con la 0.3.6 la mesa no se escribía: los dos jugos se cobraban.
    const items = mesaGuardada()?.orden_actual?.items;
    expect(items).toEqual([]);
    const rastro = h.auditoria.find((a) => a.accion === 'CANCELACION_COMANDA');
    expect(rastro.detalles).toContain('autorizó Sairi');
    expect(rastro.detalles).toContain('Motivo: Se fueron sin esperar');
    expect(rastro.detalles).toContain('Salió de la cuenta: 2x Jugo');
  });

  it('uno de dos: sale uno de la cuenta y su insumo va a Merma (0.3.21)', async () => {
    await cancelar(GERENTE.pin, 'Uno más de Jugo');
    const [jugo] = mesaGuardada().orden_actual.items;
    expect(jugo).toMatchObject({ cantidad: 1, cantidad_enviada: 1 });
    const ronda = h.enqueued.find((e) => e[0] === 'comandas')[2];
    expect(ronda).toMatchObject({
      estado: 'preparando',
      cancelacion_por_ver: true,
      // Sin ajuste, la comanda sale siempre en papel.
      cancelacion_por_confirmar: true,
    });
    expect(ronda.items[0]).toMatchObject({ cantidad: 1 });
    expect(h.insumos).toEqual([
      expect.objectContaining({
        insumos: [{ productoId: 9, cantidad: 3 }],
        destino: 'Merma',
      }),
    ]);
    expect(
      screen.getByText(/Ve a confirmar a Barra que sí se canceló/),
    ).toBeTruthy();
  });

  // El minuto (G1): sin PIN, y lo regresado queda en pantalla sin mandar.
  const regresar = async (cambios = {}) => {
    const user = userEvent.setup();
    const ronda = {
      ...rondaEnCocina,
      fecha_hora: new Date(Date.now() - 20_000).toISOString(),
      ...cambios,
    };
    h.estado.s = { ...h.estado.s, comandas_activas: [ronda] };
    montarMesa();
    const boton = screen.queryByRole('button', { name: /Regresar a la com/ });
    if (boton) await user.click(boton);
    return boton;
  };

  it('dentro del minuto regresa sin PIN, y vuelve sin mandar', async () => {
    const boton = await regresar();
    expect(boton.textContent).toMatch(/0:(3\d|40)/);
    expect(mesaGuardada().orden_actual.items).toEqual([]);
    expect(h.estado.s.comandas_activas[0]).toMatchObject({
      estado: 'cancelada',
      cancelacion_por_ver: false,
    });
    expect(h.insumos[0]).toMatchObject({
      insumos: [{ productoId: 9, cantidad: 6 }],
      destino: null,
    });
    // En pantalla sigue el jugo, listo para mandarse otra vez.
    expect(screen.getAllByText('Jugo').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Producción/ }).disabled).toBe(
      false,
    );
    expect(h.auditoria.at(-1)).toMatchObject({ accion: 'RONDA_REGRESADA' });
  });

  it('el aviso atrasado de cuando se mandó no se lleva lo regresado', async () => {
    await regresar();
    const { useAppStore } = await import('../../store/useAppStore');
    const eco = (mesa) => act(() => useAppStore.setState({ mesas: [mesa] }));
    const sinRonda = mesaGuardada();
    // La base repite primero la copia de antes, y luego la buena.
    eco(structuredClone(mesaConJugos()));
    eco(structuredClone(sinRonda));
    expect(screen.queryByText('Comanda Vacía')).toBeNull();
    expect(screen.getByRole('button', { name: /Producción/ }).disabled).toBe(
      false,
    );
  });

  it.each([
    ['pasó el minuto', { fecha_hora: new Date(0).toISOString() }],
    [
      'la estación ya marcó algo',
      { items: [{ ...rondaEnCocina.items[0], estado: 'listo' }] },
    ],
  ])('si %s, no se regresa: se cancela con PIN', async (_, cambios) => {
    expect(await regresar(cambios)).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancelar ronda' })).toBeTruthy();
  });

  it('sin un PIN que autorice, no se cancela nada', async () => {
    await cancelar('0000');
    expect(screen.getByRole('alert').textContent).toMatch(/sin permiso/);
    expect(mesaGuardada()).toBeFalsy();
    expect(
      h.enqueued.filter((e) => (e.tabla ?? e[0]) === 'comandas'),
    ).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// H38 · Nadie cobra sin caja abierta (barrida del 01-dic).
// `AZULHH-V-000029` se cobró en la caja con `turno_id` vacío, entre un cierre y
// la siguiente apertura: una venta que ningún corte espera. Chris: «nadie debe
// de cobrar sin turno abierto». El usuario de estas pruebas no pasa por la
// guarda de ruta, igual que un rol con `exento_turno`: la regla es del cobro.
// ─────────────────────────────────────────────────────────────────────────────
describe('H38 · sin caja abierta no se cobra', () => {
  it('con la caja cerrada, «Cobrar» avisa y no abre el cobro', async () => {
    const user = userEvent.setup();
    h.estado.s.turnos = [
      { id: 'T-1', estado: 'cerrado', fecha_cierre: '2026-12-01T19:52:00Z' },
    ];
    montarDirecta();
    await user.click(screen.getByRole('button', { name: /Capuchino/ }));
    await user.click(screen.getByRole('button', { name: /Cobrar Ticket/ }));

    expect(
      screen.queryByRole('button', { name: /Confirmar y Cerrar Cuenta/ }),
    ).toBeNull();
    expect(ventaEncolada()).toBeUndefined();
    expect(h.estado.s.showToast).toHaveBeenCalledWith(
      'No hay caja abierta. Abre la caja para poder cobrar.',
      'warning',
    );
  });

  it('si la caja se cierra con el cobro abierto, no se registra la venta', async () => {
    const user = userEvent.setup();
    montarDirecta();
    await user.click(screen.getByRole('button', { name: /Capuchino/ }));
    await user.click(screen.getByRole('button', { name: /Cobrar Ticket/ }));
    await pagar(user, 75);

    // Otro aparato hace el corte mientras éste tiene el cobro en pantalla.
    act(() =>
      useAppStore.setState({
        turnos: [{ id: 'T-abierto', estado: 'cerrado' }],
      }),
    );
    await user.click(
      screen.getByRole('button', { name: /Confirmar y Cerrar Cuenta/ }),
    );

    expect(ventaEncolada()).toBeUndefined();
    expect(h.tickets).toHaveLength(0);
    expect(h.estado.s.showToast).toHaveBeenCalledWith(
      'No hay caja abierta. Abre la caja para poder cobrar.',
      'warning',
    );
  });

  it('con la caja abierta, la venta lleva su turno', async () => {
    const user = userEvent.setup();
    montarDirecta();
    await user.click(screen.getByRole('button', { name: /Capuchino/ }));
    await user.click(screen.getByRole('button', { name: /Cobrar Ticket/ }));
    await pagar(user, 75);
    await user.click(
      screen.getByRole('button', { name: /Confirmar y Cerrar Cuenta/ }),
    );

    expect(ventaEncolada().turno_id).toBe('T-abierto');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// H42 (0.3.17): el aparato que se quedó con la mesa de hace un rato.
// ─────────────────────────────────────────────────────────────────────────────
describe('H42 · la cuenta que otro aparato ya cobró', () => {
  const conCuentaViva = (items) =>
    mesaConJugos({
      orden_actual: {
        cuenta_id: 'c1',
        cobros: [],
        items: items ?? mesaConJugos().orden_actual.items,
        total: 80,
      },
    });
  const cobrada = {
    mesa: { ...mesaConJugos(), estado: 'libre', orden_actual: null },
    ventas: [
      { id: 90, usuario: 'Diego', total: 80, fecha: '2026-12-25T18:10:00Z' },
    ],
  };
  const cobrar = async (user) => {
    await user.click(
      screen.getByRole('button', { name: /Cerrar Mesa y Cobrar/ }),
    );
    await user.click(
      await screen.findByRole('button', { name: /Pagar Restante/ }),
    );
    await user.click(
      screen.getByRole('button', { name: /Confirmar y Cerrar Cuenta/ }),
    );
  };

  it('no se cobra otra vez, y dice quién la cobró', async () => {
    const user = userEvent.setup();
    montarMesa(conCuentaViva());
    h.enBase = cobrada;
    await cobrar(user);
    expect(
      await screen.findByText(/ya la cobró Diego a las .*\$80\.00/),
    ).toBeTruthy();
    // Con la 0.3.16 aquí ya había una segunda venta de $80.
    expect(ventaEncolada()).toBeUndefined();
    expect(useAppStore.getState().mesas[0].orden_actual).toBeNull();
  });

  it('sin respuesta de la base se cobra, y la venta lleva su cuenta', async () => {
    const user = userEvent.setup();
    montarMesa(conCuentaViva());
    await cobrar(user);
    await waitFor(() => expect(ventaEncolada()).toBeTruthy());
    expect(ventaEncolada()).toMatchObject({
      cuenta_id: 'c1',
      cobros_previos: [],
    });
    expect(mesaGuardada()).toMatchObject({
      orden_actual: null,
      cuenta_soltada: 'c1',
    });
  });

  it('cobrada una parte de una cuenta impresa, el resto no repite su folio', async () => {
    const user = userEvent.setup();
    const mesa = conCuentaViva();
    mesa.orden_actual = {
      ...mesa.orden_actual,
      folio: 'A-V-1',
      impresiones: 1,
    };
    montarMesa(mesa);
    await user.click(
      screen.getByRole('button', { name: /Cerrar Mesa y Cobrar/ }),
    );
    await user.click(await screen.findByRole('button', { name: 'Platillos' }));
    await user.click(screen.getByRole('button', { name: '+' }));
    await user.click(screen.getByRole('button', { name: /Pagar Restante/ }));
    await user.click(screen.getByRole('button', { name: /Cobrar Selección/ }));
    await waitFor(() => expect(ventaEncolada()).toBeTruthy());
    expect(ventaEncolada().folio).toBe('A-V-1');
    const queda = mesaGuardada().orden_actual;
    expect(queda).toMatchObject({ cuenta_id: 'c1', total: 40 });
    expect(queda.folio).toBeUndefined();
  });

  it('si la cobran con el cuadro abierto, no se confirma un cobro de $0', async () => {
    const user = userEvent.setup();
    montarMesa(conCuentaViva());
    await user.click(
      screen.getByRole('button', { name: /Cerrar Mesa y Cobrar/ }),
    );
    await user.click(
      await screen.findByRole('button', { name: /Pagar Restante/ }),
    );
    // Llega por realtime, y la base no contesta a tiempo.
    act(() => useAppStore.setState(() => ({ mesas: [cobrada.mesa] })));
    await user.click(
      screen.getByRole('button', { name: /Confirmar y Cerrar Cuenta/ }),
    );
    expect(await screen.findByText(/cambió en otro aparato/)).toBeTruthy();
    expect(ventaEncolada()).toBeUndefined();
  });

  it('una ronda no se manda a la cuenta cobrada: se queda en pantalla', async () => {
    const user = userEvent.setup();
    montarMesa(conCuentaViva());
    h.enBase = cobrada;
    await user.click(screen.getByRole('button', { name: /^Galleta/ }));
    await user.click(screen.getByRole('button', { name: /A Producción/ }));
    expect(
      await screen.findByText(/Lo que no has mandado sigue aquí/),
    ).toBeTruthy();
    expect(mesaGuardada()).toBeUndefined();
    expect(screen.getAllByText('Galleta').length).toBeGreaterThan(1);
  });

  it('lo que está por confirmar no se cobra hasta decir si es de esta mesa', async () => {
    const user = userEvent.setup();
    const jugo = mesaConJugos().orden_actual.items[0];
    montarMesa(
      conCuentaViva([
        jugo,
        { ...jugo, id: '4@c0', cantidad: 1, por_confirmar: true },
      ]),
    );
    await user.click(
      screen.getByRole('button', { name: /Cerrar Mesa y Cobrar/ }),
    );
    expect(screen.queryByRole('button', { name: /Pagar Restante/ })).toBeNull();

    // "No es" lleva motivo y PIN.
    await user.click(screen.getByRole('button', { name: 'No es' }));
    await user.type(screen.getByLabelText('Motivo'), 'Era de la mesa 4');
    await user.type(
      screen.getByLabelText('PIN de quien autoriza'),
      GERENTE.pin,
    );
    await user.click(screen.getByRole('button', { name: 'Quitar' }));
    await waitFor(() =>
      expect(h.auditoria.at(-1)?.accion).toBe('RONDA_ATRASADA_QUITADA'),
    );
    expect(mesaGuardada().orden_actual.items.map((i) => i.id)).toEqual([4]);
    expect(mesaGuardada().orden_actual.cuenta_id).toBe('c1');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// C1 (0.3.22): cobra quien tiene la capacidad, en mesa y en Mostrador. En la
// 0.3.21 decidía si el puesto decía "mesero", y sólo en mesa.
// ─────────────────────────────────────────────────────────────────────────────
describe('Quién cobra', () => {
  const PUESTOS = [
    ['Admin', true],
    ['Gerente', true],
    ['Cajero', true],
    ['Capitán de Meseros', true],
    ['Mesero', false],
    ['Chef', false],
    ['Barista', false],
  ];
  const como = (rol) => {
    h.user = { nombre: 'Diego Ruiz', rol };
    h.estado.s.roles_permisos = PUESTOS.map(([r, cobra]) => ({
      rol: r,
      capacidades: { rutas: ['pos', 'mesas'], cobra },
    }));
  };
  const f9 = () => userEvent.keyboard('{F9}');

  it.each(PUESTOS)('%s en una mesa: %s', async (rol, cobra) => {
    como(rol);
    montarMesa(mesaConJugos());
    expect(!!screen.queryByRole('button', { name: /Cerrar Mesa y/ })).toBe(
      cobra,
    );
    await f9();
    expect(!!screen.queryByRole('button', { name: /Pagar Restante/ })).toBe(
      cobra,
    );
  });

  it.each(PUESTOS)('%s en Mostrador: %s', async (rol, cobra) => {
    como(rol);
    const user = userEvent.setup();
    montarDirecta();
    await user.click(screen.getByRole('button', { name: /Capuchino/ }));
    expect(!!screen.queryByRole('button', { name: /Cobrar Ticket/ })).toBe(
      cobra,
    );
    expect(!!screen.queryByRole('button', { name: /Mandar a la caja/ })).toBe(
      !cobra,
    );
    await f9();
    expect(!!screen.queryByRole('button', { name: /Pagar Restante/ })).toBe(
      cobra,
    );
  });

  it('un papel parcial lo imprime el mesero, pero no lo cobra', () => {
    como('Mesero');
    const mesa = mesaConJugos();
    mesa.orden_actual.items[0].cuenta = 'A-V-9';
    montarMesa(mesa);
    expect(screen.queryByRole('button', { name: 'Cobrar esta' })).toBeNull();
  });
});

describe('El pedido de Mostrador que el mesero manda a la caja', () => {
  const pedido = (extra = {}) => ({
    id: 'p1',
    nombre: 'Mostrador · Diego',
    zona: null,
    capacidad: 0,
    comensales_reales: 0,
    estado: 'por_cobrar',
    orden_actual: {
      cuenta_id: 'c9',
      cobros: [],
      abierta_en: '2026-12-30T20:00:00Z',
      abierta_por: 'Diego Ruiz',
      mostrador: true,
      items: [
        {
          id: '1',
          receta_id: 1,
          nombre: 'Capuchino',
          precio: 75,
          cantidad: 1,
          categoria: 'Café',
        },
      ],
      total: 75,
      ...extra,
    },
  });

  it('se va por cobrar, sin lugares y sin mandar nada a cocina', async () => {
    h.user = { nombre: 'Diego Ruiz', rol: 'Mesero' };
    const user = userEvent.setup();
    montarDirecta();
    await user.click(screen.getByRole('button', { name: /Capuchino/ }));
    await user.click(screen.getByRole('button', { name: /Mandar a la caja/ }));
    expect(mesaGuardada()).toMatchObject({
      nombre: 'Mostrador · Diego',
      capacidad: 0,
      estado: 'por_cobrar',
      orden_actual: { mostrador: true, total: 75, abierta_por: 'Diego Ruiz' },
    });
    expect(mesaGuardada().orden_actual.cuenta_id).toBeTruthy();
    expect(h.enqueued.some((a) => a[0] === 'comandas')).toBe(false);
    // Queda listo para el siguiente, y el siguiente es otra cuenta.
    expect(screen.queryByRole('button', { name: /Quitar de la/ })).toBeNull();
    const primera = mesaGuardada();
    await user.click(screen.getByRole('button', { name: /Galleta/ }));
    await user.click(screen.getByRole('button', { name: /Mandar a la caja/ }));
    expect(mesaGuardada().id).not.toBe(primera.id);
    expect(mesaGuardada().orden_actual.cuenta_id).not.toBe(
      primera.orden_actual.cuenta_id,
    );
  });

  it('al cobrarlo es una venta de Mostrador, nace la comanda y se borra', async () => {
    const user = userEvent.setup();
    // Con un solo papel, `por_cobrar` cerraría la cuenta de una mesa.
    h.estado.s.configuracion.flujo_cuenta = 'ticket_final';
    montarMesa(pedido());
    expect(screen.queryByRole('button', { name: /A Producción/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Cobrar Ticket/ }));
    expect(screen.queryByRole('button', { name: 'Platillos' })).toBeNull();
    await user.click(
      await screen.findByRole('button', { name: /Pagar Restante/ }),
    );
    await user.click(
      screen.getByRole('button', { name: /Confirmar y Cerrar Cuenta/ }),
    );
    await waitFor(() => expect(ventaEncolada()).toBeTruthy());
    expect(ventaEncolada()).toMatchObject({
      mesa: null,
      cuenta_id: 'c9',
      total: 75,
    });
    const comandas = h.enqueued.filter((a) => a[0] === 'comandas');
    expect(comandas).toHaveLength(1);
    expect(comandas[0][2]).toMatchObject({
      mesa: 'Mostrador',
      mesa_id: null,
      mesero: 'Diego Ruiz',
    });
    expect(h.enqueued.filter((a) => a[0] === 'mesas')).toEqual([
      ['mesas', 'delete', { id: 'p1' }],
    ]);
    expect(h.tickets).toHaveLength(1);
    expect(useAppStore.getState().mesas).toEqual([]);
  });

  it('si otra caja lo cobró primero, no se cobra otra vez', async () => {
    const user = userEvent.setup();
    montarMesa(pedido());
    h.enBase = { mesa: {}, ventas: [{ id: 90, total: 75 }] };
    await user.click(screen.getByRole('button', { name: /Cobrar Ticket/ }));
    await user.click(
      await screen.findByRole('button', { name: /Pagar Restante/ }),
    );
    await user.click(
      screen.getByRole('button', { name: /Confirmar y Cerrar Cuenta/ }),
    );
    await waitFor(() =>
      expect(h.estado.s.showToast).toHaveBeenCalledWith(
        expect.stringMatching(/ya se cobró o se quitó en otro aparato/),
        'warning',
      ),
    );
    expect(ventaEncolada()).toBeUndefined();
  });

  it('si desaparece con el cuadro abierto, no queda un cobro de $0', async () => {
    const user = userEvent.setup();
    montarMesa(pedido());
    await user.click(screen.getByRole('button', { name: /Cobrar Ticket/ }));
    expect(screen.getByRole('button', { name: /Confirmar y/ })).toBeTruthy();
    act(() => useAppStore.setState(() => ({ mesas: [] })));
    expect(await screen.findByText('El mapa de mesas')).toBeTruthy();
    expect(h.estado.s.showToast).toHaveBeenCalledWith(
      'Mostrador · Diego: ya se cobró o se quitó en otro aparato.',
      'warning',
    );
    expect(ventaEncolada()).toBeUndefined();
  });

  it('la caja lo puede quitar, y queda en Auditoría', async () => {
    const user = userEvent.setup();
    montarMesa(pedido());
    await user.click(screen.getByRole('button', { name: 'Quitar pedido' }));
    expect(h.enqueued).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Quitar' }));
    expect(h.enqueued).toEqual([['mesas', 'delete', { id: 'p1' }]]);
    expect(h.auditoria.at(-1)).toMatchObject({
      accion: 'MOSTRADOR_QUITADO',
      detalles: 'Mostrador · Diego se quitó sin cobrar: $75.00.',
    });
  });
});
