// H42 (0.3.17): decidir un cobro repetido.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({ app: {}, pedidos: [], respuestas: [] }));
vi.mock('../../store/useAppStore', () => ({ useAppStore: () => h.app }));
vi.mock('../../api/cobroRepetido', () => ({
  resolverCobroRepetido: async (d) => {
    h.pedidos.push(d);
    return h.respuestas.shift() ?? { ok: true, ventas: [] };
  },
}));

import RevisarRepetido from './RevisarRepetido';

const venta = (id, extra) => ({
  id,
  folio: `V${id}`,
  turno_id: 'T1',
  mesa: 3,
  total: 80,
  usuario: 'Diego',
  fecha: '2026-12-25T18:00:00Z',
  metodo_pago: 'efectivo',
  ...extra,
});
const repetido = {
  otra: venta(1, { usuario: 'Carlos' }),
  venta: venta(2, { repetida_de: 1, repetida_estado: 'pendiente' }),
};

const montar = (turno = 'abierto') => {
  h.pedidos.length = 0;
  h.cerrado = vi.fn();
  h.app = {
    mesas: [{ id: 3, nombre: 'Mesa 3' }],
    turnos: [{ id: 'T1', estado: turno }],
    showToast: vi.fn(),
    ponerVentas: vi.fn(),
  };
  render(<RevisarRepetido repetido={repetido} onCerrar={h.cerrado} />);
  return userEvent.setup();
};
const llenar = async (user, opcion, etiqueta, clave) => {
  await user.click(screen.getByRole('radio', { name: opcion }));
  await user.type(screen.getByLabelText('Motivo'), 'Un solo billete');
  await user.type(screen.getByLabelText(etiqueta), clave);
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
};

beforeEach(() => {
  h.respuestas = [];
});

describe('Revisar un cobro repetido', () => {
  it('"Sólo entró el primero" anula el segundo, con PIN', async () => {
    const user = montar();
    await llenar(user, /Sólo entró el primero/, 'PIN de un gerente', '1111');
    expect(h.pedidos).toEqual([
      { venta: 2, anula: 2, motivo: 'Un solo billete', pin: '1111' },
    ]);
    expect(h.cerrado).toHaveBeenCalled();
  });

  it('"Sólo entró el segundo" anula el primero', async () => {
    const user = montar();
    await llenar(user, /Sólo entró el segundo/, 'PIN de un gerente', '1111');
    expect(h.pedidos[0]).toMatchObject({ venta: 2, anula: 1 });
  });

  it('cada opción dice cuál se queda y cuál se anula', () => {
    montar();
    expect(
      screen.getByRole('radio', {
        name: /el primero Se queda V1 \(Carlos\)\. Se anula V2 \(Diego\)\./,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('radio', {
        name: /el segundo Se queda V2 \(Diego\)\. Se anula V1 \(Carlos\)\./,
      }),
    ).toBeInTheDocument();
  });

  it('con el corte ya firmado pide la contraseña del dueño', async () => {
    const user = montar('cerrado');
    await llenar(user, /en los dos/, 'Contraseña del dueño', 'secreta');
    expect(h.pedidos[0]).toEqual({
      venta: 2,
      anula: null,
      motivo: 'Un solo billete',
      contrasena: 'secreta',
    });
  });

  it('un PIN equivocado se dice ahí mismo y no cierra el cuadro', async () => {
    h.respuestas = [{ ok: false, causa: 'pin', error: 'Ese PIN no puede.' }];
    const user = montar();
    await llenar(user, /en los dos/, 'PIN de un gerente', '9999');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ese PIN no puede.',
    );
    expect(screen.getByLabelText('PIN de un gerente')).toHaveValue('');
    expect(h.cerrado).not.toHaveBeenCalled();
  });
});
