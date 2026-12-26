// src/features/dashboard/CierreTurnoModal.test.jsx
//
// Tres afirmaciones, y las tres son del diseño:
//
//   1. La diferencia sale del CONTEO, nunca de un número tecleado.
//   2. La firma va sobre la CIFRA YA CONTADA, y sólo la puede poner quien tiene
//      `autoriza_arqueo`.
//   3. **El cajón no puede bloquear el cierre.** Si lo bloqueara, un hub caído
//      dejaría al local sin poder cerrar la caja, y la solución de todos sería
//      volver a dejar la llave a mano.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({
  app: {},
  cierres: [],
  avisos: [],
  auditoria: [],
  abrio: { ok: true },
  repartos: [],
  enBase: [],
}));

vi.mock('../../store/useAppStore', () => ({
  useAppStore: Object.assign(() => h.app, {
    setState: () => {},
    getState: () => h.app,
  }),
  parseUTC: (d) => (d ? new Date(d) : null),
}));
vi.mock('../../store/useSessionStore', () => ({
  useSessionStore: () => ({ empleadoActivo: { nombre: 'Sairi' } }),
}));
vi.mock('../../features/auth/useAuthStore', () => ({
  useAuthStore: Object.assign(() => ({ user: { nombre: 'Chris' } }), {
    getState: () => ({ user: { nombre: 'Chris' } }),
  }),
}));
// El pulso del cajón se controla desde la prueba.
vi.mock('../../lib/Hub', () => ({
  abrirCajon: async () => h.abrio,
}));

// Los repartos del Propinero pagados de esta caja (D8). Sin red ni base.
vi.mock('../../api/repartosDelTurno', () => ({
  repartosDelTurno: async () => h.repartos,
}));

// Las ventas del turno en la base (H64). Vacía: lo que hay es lo local.
vi.mock('../../api/ventasDelTurno', () => ({
  ventasDelTurno: async () => h.enBase.shift() ?? { filas: [], alDia: true },
}));
vi.mock('../../api/cobroRepetido', () => ({ resolverCobroRepetido: vi.fn() }));

import CierreTurnoModal from './CierreTurnoModal';

const TURNO = {
  id: 'T1',
  estado: 'abierto',
  fondo_inicial: 1000,
  fecha_apertura: '2026-09-06T14:00:00.000Z',
};

const GERENTE = {
  id: 1,
  nombre: 'Diego',
  rol: 'Gerente',
  pin: '1111',
  activo: true,
};
const CAJERO = {
  id: 2,
  nombre: 'Sairi',
  rol: 'Cajero',
  pin: '2222',
  activo: true,
};
const ROLES = [
  { rol: 'Gerente', capacidades: { autoriza_arqueo: true } },
  { rol: 'Cajero', capacidades: { autoriza_arqueo: false, abre_cajon: true } },
];

const montar = (mesas = [], extra = {}) => {
  Object.assign(h.app, {
    mesas,
    ventas: [],
    turnos: [TURNO],
    configuracion: {},
    staff: [GERENTE, CAJERO],
    roles_permisos: ROLES,
    cerrarTurno: async (d) => h.cierres.push(d),
    showToast: (m) => h.avisos.push(m),
    registrarAuditoria: (f) => h.auditoria.push(f),
    ponerVentas: () => {},
    ...extra,
  });
  render(<CierreTurnoModal onClose={() => {}} />);
};

const contar = async (user, etiqueta, cuantas) => {
  const campo = screen.getByLabelText(`Piezas de ${etiqueta}`);
  await user.clear(campo);
  await user.type(campo, String(cuantas));
};

const firmar = async (user, pin) => {
  await user.type(
    screen.getByLabelText('PIN de quien autoriza el arqueo'),
    pin,
  );
  await user.click(screen.getByRole('button', { name: /Confirmar Cierre/ }));
};

beforeEach(() => {
  h.cierres.length = 0;
  h.avisos.length = 0;
  h.auditoria.length = 0;
  h.abrio = { ok: true };
  h.repartos = [];
  h.enBase = [];
  for (const k of Object.keys(h.app)) delete h.app[k];
});

describe('CierreTurnoModal', () => {
  it('YA NO HAY DONDE TECLEAR EL EFECTIVO', () => {
    montar();
    for (const t of screen.getAllByLabelText('Total contado'))
      expect(t.tagName).not.toBe('INPUT');
  });

  it('la firma NO se pide antes de contar', () => {
    // Firmar al empezar autorizaría una caja abierta, no una cantidad.
    montar();
    expect(
      screen.queryByLabelText('PIN de quien autoriza el arqueo'),
    ).toBeNull();
  });

  it('LA AFIRMACIÓN: guarda el conteo, el declarado derivado y quién firmó', async () => {
    const user = userEvent.setup();
    montar();

    await contar(user, '$500', 2); // 1000, y el fondo era 1000: cuadra
    await firmar(user, '1111');

    expect(h.cierres).toHaveLength(1);
    const c = h.cierres[0];
    expect(c.efectivo_desglose).toEqual({ 500: 2 });
    expect(c.efectivo_declarado).toBe(1000);
    expect(c.efectivo_esperado).toBe(1000);
    expect(c.diferencia).toBe(0);
    expect(c.arqueo_autorizado_por).toBe('Diego');
  });

  it('la diferencia sale del conteo', async () => {
    const user = userEvent.setup();
    montar();
    await contar(user, '$100', 4); // 400 contra 1000 esperados
    await firmar(user, '1111');
    expect(h.cierres[0].diferencia).toBe(-600);
  });

  it('un PIN sin `autoriza_arqueo` NO cierra el turno', async () => {
    // El cajero puede abrir el cajón para contar, pero no atestigua su propia
    // caja: es la separación entera de las dos capacidades.
    const user = userEvent.setup();
    montar();
    await contar(user, '$500', 2);
    await firmar(user, '2222');

    expect(h.cierres).toHaveLength(0);
    expect(h.avisos.join(' ')).toMatch(/no puede firmar/i);
  });

  it('LA QUE MÁS IMPORTA: si el cajón no abre, el turno SE CIERRA IGUAL', async () => {
    // Si el cierre dependiera del cajón, un hub caído dejaría al local sin
    // poder cerrar la caja — y la solución de todos sería volver a dejar la
    // llave a mano, deshaciendo el diseño entero.
    const user = userEvent.setup();
    h.abrio = { ok: false, error: 'hub apagado' };
    montar();

    await contar(user, '$500', 2);
    await firmar(user, '1111');

    expect(h.cierres).toHaveLength(1);
    // Y el fallo del cajón quedó escrito.
    const cajon = h.auditoria.find((a) => a.accion === 'CAJON_ABIERTO');
    expect(cajon.detalles).toMatch(/llave/);
  });

  it('el arqueo queda en Auditoría con esperado, contado y firma', async () => {
    const user = userEvent.setup();
    montar();
    await contar(user, '$100', 4);
    await firmar(user, '1111');

    const arq = h.auditoria.find((a) => a.accion === 'ARQUEO_DECLARADO');
    expect(arq.detalles).toMatch(/esperado \$1000\.00/);
    expect(arq.detalles).toMatch(/contado \$400\.00/);
    expect(arq.detalles).toMatch(/Firma: Diego/);
    expect(arq.nivel).toBe('warning');
  });
});

describe('CierreTurnoModal · con mesas abiertas no hay corte (10-oct)', () => {
  it('dice cuáles son y el botón no se activa aunque todo lo demás esté listo', async () => {
    const user = userEvent.setup();
    montar([
      { id: 3, nombre: 'Mesa 3', estado: 'ocupada' },
      { id: 5, nombre: 'Terraza 5', estado: 'por_cobrar' },
      { id: 7, nombre: 'Mesa 7', estado: 'libre' },
    ]);

    expect(
      screen.getByText(/No se puede hacer el corte: hay 2 mesas abiertas/),
    ).toBeTruthy();
    expect(screen.getByText(/Mesa 3, Terraza 5/)).toBeTruthy();

    const campo = screen.getByLabelText('Piezas de $500');
    await user.clear(campo);
    await user.type(campo, '2');
    await user.type(
      screen.getByLabelText('PIN de quien autoriza el arqueo'),
      '1111',
    );
    const boton = screen.getByRole('button', { name: /Confirmar Cierre/ });
    expect(boton.disabled).toBe(true);
    await user.click(boton);
    expect(h.cierres).toHaveLength(0);
  });
});

describe('CierreTurnoModal · las propinas pagadas salen del cajón (D8, 06-dic)', () => {
  it('el esperado baja en lo que la caja pagó, y el cierre lo guarda', async () => {
    // Todo lo repartido sale de la caja: las de tarjeta y transferencia las
    // adelanta en efectivo. Sin restarlo, cada reparto salía como faltante.
    const user = userEvent.setup();
    h.repartos = [
      { id: 'r1', turno_pago_id: 'T1', pagado_de_caja: 300 },
      // El mismo reparto, de la copia local y de la base: cuenta una vez.
      { id: 'r1', turno_pago_id: 'T1', pagado_de_caja: 300 },
      // Pagado de la caja de otro turno: no es de este corte.
      { id: 'r2', turno_pago_id: 'T0', pagado_de_caja: 999 },
    ];
    montar();

    expect(await screen.findByText('Propinas pagadas')).toBeTruthy();

    await contar(user, '$100', 7); // 700 = 1000 de fondo − 300 pagados
    await firmar(user, '1111');

    const c = h.cierres[0];
    expect(c.efectivo_esperado).toBe(700);
    expect(c.propinas_pagadas).toBe(300);
    expect(c.diferencia).toBe(0);
  });

  it('sin repartos pagados no aparece la línea', async () => {
    montar();
    await Promise.resolve();
    expect(screen.queryByText('Propinas pagadas')).toBeNull();
  });
});

// H64 (0.3.17): el corte sumaba sólo lo que la caja tenía en memoria.
describe('H64 · el corte suma las ventas de todos los aparatos', () => {
  const venta = (id, extra = {}) => ({
    id,
    turno_id: 'T1',
    folio: `V${id}`,
    total: 200,
    efectivo: 200,
    metodo_pago: 'efectivo',
    usuario: 'Diego',
    fecha: '2026-09-06T15:00:00.000Z',
    ...extra,
  });
  // Una caja de verdad: lo que llega de la base se ve en pantalla.
  const montarViva = () =>
    montar([], {
      ponerVentas: (filas) => {
        h.app.ventas = [
          ...h.app.ventas.filter((v) => !filas.some((f) => f.id === v.id)),
          ...filas,
        ];
      },
    });

  it('lo cobrado en un teléfono está en el esperado', async () => {
    h.enBase = [
      { filas: [venta(1)], alDia: true },
      { filas: [venta(1)], alDia: true },
    ];
    montarViva();
    const user = userEvent.setup();
    await contar(user, '$1,000', 1);
    await contar(user, '$200', 1);
    await firmar(user, '1111');
    // Con la 0.3.16 el esperado era 1000 y salían $200 "sobrantes".
    expect(h.cierres[0].efectivo_esperado).toBe(1200);
    expect(h.cierres[0].diferencia).toBe(0);
  });

  it('si entró una venta mientras contaban, no cierra: enseña y pide otra firma', async () => {
    h.enBase = [
      { filas: [], alDia: true },
      { filas: [venta(1)], alDia: true },
    ];
    montarViva();
    const user = userEvent.setup();
    await contar(user, '$1,000', 1);
    await firmar(user, '1111');
    expect(h.cierres).toEqual([]);
    expect(h.avisos.at(-1)).toMatch(/Ahora el sistema espera \$1,200\.00/);
  });

  it('sin conexión lo dice, y deja cerrar', async () => {
    h.enBase = [
      { filas: [], alDia: false },
      { filas: [], alDia: false },
    ];
    montarViva();
    const user = userEvent.setup();
    expect(
      await screen.findByText(/pueden faltar ventas de otros aparatos/),
    ).toBeTruthy();
    await contar(user, '$1,000', 1);
    await firmar(user, '1111');
    expect(h.cierres).toHaveLength(1);
  });

  it('con un cobro repetido sin revisar no hay corte', async () => {
    const repetida = venta(2, { repetida_de: 1, repetida_estado: 'pendiente' });
    montar([], { ventas: [venta(1), repetida] });
    const user = userEvent.setup();
    await contar(user, '$1,000', 1);
    expect(screen.getByText(/Cobro repetido de \$200\.00/)).toBeTruthy();
    await firmar(user, '1111');
    expect(h.cierres).toEqual([]);
  });
});
