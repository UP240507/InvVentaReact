// Lo que se ve y se puede hacer con un turno que se cierra solo (0.3.19).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  app: {},
  tauri: true,
  persona: null,
  porPin: false,
  bloqueada: true,
  caps: [],
  pin: null,
  enBase: [],
}));

vi.mock('../../store/useAppStore', async () => {
  const { create } = await import('zustand');
  return {
    useAppStore: create(() => ({})),
    parseUTC: (d) => (d ? new Date(d) : null),
  };
});
vi.mock('../../store/useSessionStore', () => ({
  useSessionStore: (sel) => sel({ cajaBloqueada: h.bloqueada }),
}));
vi.mock('../../hooks/usePermisos', () => ({
  usePermisos: () => ({
    persona: h.persona,
    porPin: h.porPin,
    flag: (f) => h.caps.includes(f),
  }),
}));
vi.mock('../../lib/Hub', () => ({
  enTauri: () => h.tauri,
  abrirCajon: async () => ({ ok: true }),
}));
vi.mock('../../api/autorizar', () => ({
  autorizar: async ({ pin, flag }) =>
    h.pin?.pin === pin && h.pin.caps.includes(flag)
      ? { nombre: h.pin.nombre }
      : null,
}));
vi.mock('../../api/ventasDelTurno', () => ({
  ventasDelTurno: async () => ({ filas: h.enBase, alDia: true }),
}));
vi.mock('../../api/repartosDelTurno', () => ({
  repartosDelTurno: async () => [],
}));
vi.mock('../../api/cobroRepetido', () => ({ resolverCobroRepetido: vi.fn() }));
vi.mock('./CierreTurnoModal', () => ({ default: () => <p>el corte</p> }));

import FranjaCierre from './FranjaCierre';
import { useAppStore } from '../../store/useAppStore';
import { useCierreStore } from '../../store/useCierreStore';
import { horaBaseMs } from '../../lib/Reloj';

const hace = (horas) => new Date(horaBaseMs() - horas * 3600_000).toISOString();
const ABIERTO = { id: 'a', estado: 'abierto', fecha_apertura: hace(8) };
const SOLO = {
  id: 's',
  estado: 'cerrado',
  cierre_automatico: true,
  fondo_inicial: 500,
  fecha_apertura: hace(8),
  fecha_cierre: hace(1),
};
const venta = (id, turno_id, efectivo) => ({
  id,
  turno_id,
  efectivo,
  total: efectivo,
  fecha: hace(3),
});

const cambiar = (id, campos) =>
  useAppStore.setState((s) => ({
    turnos: s.turnos.map((t) => (t.id === id ? { ...t, ...campos } : t)),
  }));

const pintar = (turnos, ruta = '/mesas') => {
  useAppStore.setState({
    turnos,
    ventas: [],
    mesas: [],
    configuracion: {},
    showToast: vi.fn(),
    registrarAuditoria: vi.fn(),
    ponerVentas: (filas) => useAppStore.setState({ ventas: filas }),
    posponerCierre: vi.fn(async () => true),
    reabrirTurno: vi.fn(async () => true),
    cerrarTurnoSolo: vi.fn(async () => true),
    contarTurno: vi.fn(async ({ turno, usuario, desglose, contado }) =>
      cambiar(turno.id, {
        contado_en: 'x',
        contado_por: usuario,
        efectivo_desglose: desglose,
        efectivo_declarado: contado,
      }),
    ),
    firmarTurno: vi.fn(async ({ turno, usuario }) =>
      cambiar(turno.id, { arqueo_autorizado_por: usuario }),
    ),
  });
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <FranjaCierre />
    </MemoryRouter>,
  );
};
const app = () => useAppStore.getState();
const boton = (n) => screen.getByRole('button', { name: n });

beforeEach(() => {
  Object.assign(h, {
    tauri: true,
    persona: { nombre: 'Dueño' },
    porPin: false,
    bloqueada: true,
    caps: ['pospone_cierre', 'abre_caja', 'autoriza_arqueo'],
    pin: null,
    enBase: [],
  });
  useCierreStore.setState({ aviso: null });
});

describe('diez minutos antes', () => {
  const avisar = () =>
    useCierreStore.setState({
      aviso: { que: 'avisar', toca: horaBaseMs() + 582_000, mesas: [] },
    });

  it('dice cuánto falta y quien se identificó pospone de un toque', async () => {
    h.persona = { nombre: 'Carlos' };
    h.porPin = true;
    avisar();
    pintar([ABIERTO]);
    expect(screen.getByRole('alert').textContent).toMatch(
      /se cierra solo en 9:4\d/,
    );
    await userEvent.click(boton('Posponer 30 minutos'));
    expect(app().posponerCierre).toHaveBeenCalledWith(
      expect.objectContaining({ usuario: 'Carlos' }),
    );
  });

  it.each([
    ['en la pantalla del PIN', '/checador', false],
    ['con el candado de la caja', '/mesas', true],
  ])(
    '%s pide PIN aunque la cuenta sea la del dueño',
    async (_, ruta, bloqueada) => {
      h.bloqueada = bloqueada;
      h.pin = { pin: '1111', nombre: 'Carlos', caps: ['pospone_cierre'] };
      avisar();
      pintar([ABIERTO], ruta);
      await userEvent.click(boton('Posponer 30 minutos'));
      expect(app().posponerCierre).not.toHaveBeenCalled();

      await userEvent.type(
        screen.getByLabelText('PIN de quien autoriza'),
        '9999',
      );
      await userEvent.click(boton('Posponer'));
      expect(
        await screen.findByText('Ese PIN no puede hacerlo.'),
      ).toBeInTheDocument();
      expect(app().posponerCierre).not.toHaveBeenCalled();

      await userEvent.type(
        screen.getByLabelText('PIN de quien autoriza'),
        '1111',
      );
      await userEvent.click(boton('Posponer'));
      expect(app().posponerCierre).toHaveBeenCalledWith(
        expect.objectContaining({ usuario: 'Carlos' }),
      );
    },
  );

  // El domingo 27-dic la caja volvió a tener red con el turno del sábado
  // abierto: posponer se anotaba y el cierre no se movía (H71).
  it('pasada la apertura del día siguiente no ofrece posponer', () => {
    useCierreStore.setState({
      aviso: {
        que: 'avisar',
        toca: horaBaseMs() + 290_000,
        tope: horaBaseMs() - 3600_000,
        mesas: [],
      },
    });
    pintar([ABIERTO]);
    expect(screen.getByRole('alert').textContent).toMatch(
      /ya no se puede posponer. Se cierra solo en 4:/,
    );
    expect(screen.queryByRole('button', { name: /Posponer/ })).toBeNull();
    expect(boton('Hacer el corte')).toBeInTheDocument();
  });

  it('el corte desde la pantalla del PIN sigue después de identificarse', async () => {
    h.pin = { pin: '1111', nombre: 'Carlos', caps: ['abre_caja'] };
    avisar();
    pintar([ABIERTO], '/checador');
    await userEvent.click(boton('Hacer el corte'));
    expect(screen.queryByText('el corte')).toBeNull();
    await userEvent.type(
      screen.getByLabelText('PIN de quien autoriza'),
      '1111',
    );
    await userEvent.click(boton('Seguir'));
    expect(await screen.findByText('el corte')).toBeInTheDocument();
  });

  it('con mesas abiertas las nombra', () => {
    useCierreStore.setState({
      aviso: {
        que: 'avisar_mesas',
        toca: 0,
        mesas: [{ nombre: '11' }, { nombre: 'A' }],
      },
    });
    pintar([ABIERTO]);
    expect(screen.getByRole('alert').textContent).toContain(
      'siguen abiertas 11 y A',
    );
  });
});

describe('ya cerrado', () => {
  it('en la caja lo ve cualquiera; en un teléfono, sólo quien firma', () => {
    h.caps = [];
    pintar([SOLO]);
    expect(screen.getByRole('alert').textContent).toContain(
      'cerrado sin arqueo',
    );
  });

  it('el teléfono de un mesero no lo enseña', () => {
    h.caps = [];
    h.tauri = false;
    pintar([SOLO]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('LA QUE IMPORTA: quien cuenta no ve lo esperado; quien firma sí', async () => {
    h.persona = { nombre: 'Carlos' };
    h.porPin = true;
    h.pin = { pin: '1111', nombre: 'Beto', caps: ['autoriza_arqueo'] };
    // La de otro turno no entra, aunque sea de la misma hora.
    h.enBase = [venta(1, 's', 300), venta(2, 'otro', 999)];
    pintar([SOLO]);
    await userEvent.click(boton('Contar'));
    await userEvent.type(screen.getByLabelText('Piezas de $500'), '1');
    expect(screen.queryByText(/esperado|espera/i)).toBeNull();
    await userEvent.click(boton('Guardar conteo'));
    expect(app().contarTurno).toHaveBeenCalledWith(
      expect.objectContaining({ usuario: 'Carlos', contado: 500 }),
    );

    // Contado: todavía sin cifras hasta que firme alguien.
    expect(await screen.findByText(/Carlos contó/)).toBeInTheDocument();
    expect(screen.queryByText('Efectivo esperado')).toBeNull();
    await userEvent.type(screen.getByLabelText('PIN de quien firma'), '1111');
    await userEvent.click(boton('Ver el corte'));
    expect(await screen.findByText('Efectivo esperado')).toBeInTheDocument();
    expect(screen.getByText('$800.00')).toBeInTheDocument();
    expect(
      within(screen.getByText('Falta').parentElement).getByText('$300.00'),
    ).toBeInTheDocument();

    await userEvent.click(boton('Firmar corte'));
    expect(app().firmarTurno).toHaveBeenCalledWith(
      expect.objectContaining({
        usuario: 'Beto',
        corte: expect.objectContaining({
          efectivo_esperado: 800,
          diferencia: -300,
        }),
      }),
    );
  });

  it('si sube una venta mientras se ve el corte, no se firma lo viejo', async () => {
    h.pin = { pin: '1111', nombre: 'Beto', caps: ['autoriza_arqueo'] };
    h.enBase = [venta(1, 's', 300)];
    pintar([
      {
        ...SOLO,
        contado_en: 'x',
        contado_por: 'Carlos',
        efectivo_declarado: 800,
      },
    ]);
    await userEvent.click(boton('Firmar'));
    await userEvent.type(screen.getByLabelText('PIN de quien firma'), '1111');
    await userEvent.click(boton('Ver el corte'));
    await screen.findByText('Cuadra');
    h.enBase = [venta(1, 's', 300), venta(3, 's', 50)];
    await userEvent.click(boton('Firmar corte'));
    expect(await screen.findByText(/Las cifras cambiaron/)).toBeInTheDocument();
    expect(app().firmarTurno).not.toHaveBeenCalled();
  });

  it('con un cobro repetido sin resolver no se firma (D3)', async () => {
    h.pin = { pin: '1111', nombre: 'Beto', caps: ['autoriza_arqueo'] };
    h.enBase = [
      venta(1, 's', 300),
      { ...venta(2, 's', 300), repetida_de: 1, repetida_estado: 'pendiente' },
    ];
    pintar([
      {
        ...SOLO,
        contado_en: 'x',
        contado_por: 'Carlos',
        efectivo_declarado: 800,
      },
    ]);
    await userEvent.click(boton('Firmar'));
    await userEvent.type(screen.getByLabelText('PIN de quien firma'), '1111');
    await userEvent.click(boton('Ver el corte'));
    await screen.findByText('Efectivo esperado');
    expect(boton('Firmar corte')).toBeDisabled();
  });

  it('reabrir pide motivo; con otro turno después ya no se ofrece', async () => {
    h.persona = { nombre: 'Carlos' };
    h.porPin = true;
    pintar([SOLO]);
    await userEvent.click(boton('Reabrir'));
    const enviar = within(
      screen.getByRole('heading', { name: /Reabrir/ }).closest('form'),
    ).getByRole('button', { name: 'Reabrir' });
    expect(enviar).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Motivo'), 'Llegó más gente');
    await userEvent.click(enviar);
    expect(app().reabrirTurno).toHaveBeenCalledWith(
      expect.objectContaining({ usuario: 'Carlos', motivo: 'Llegó más gente' }),
    );
  });

  it('con otro turno abierto después sólo queda firmar, sin contar', () => {
    pintar([SOLO, { id: 'b', estado: 'abierto', fecha_apertura: hace(0.5) }]);
    expect(screen.queryByRole('button', { name: 'Reabrir' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Contar' })).toBeNull();
    expect(boton('Firmar')).toBeInTheDocument();
  });
});
