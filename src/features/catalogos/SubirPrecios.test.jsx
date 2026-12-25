// La pantalla de subir precios: qué se manda y qué pasa cuando no sale.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({
  app: {},
  avisos: [],
  subir: null,
  deshacer: null,
  ultima: null,
}));

vi.mock('../../store/useAppStore', () => ({
  useAppStore: Object.assign(() => h.app, { getState: () => h.app }),
}));
vi.mock('../../api/subirPrecios', () => ({
  subirPrecios: (...a) => h.subir(...a),
  deshacerSubida: (...a) => h.deshacer(...a),
  ultimaSubida: async () => h.ultima,
}));

import SubirPrecios from './SubirPrecios';

beforeEach(() => {
  h.avisos = [];
  h.ultima = null;
  h.subir = vi.fn(async ({ cambios }) => ({
    ok: true,
    productos: cambios.length,
  }));
  h.deshacer = vi.fn(async () => ({ ok: true, sin_regresar: [] }));
  h.app = {
    recetas: [
      { id: 1, nombre: 'Agua', categoria: 'Bebidas', precio_venta: 34 },
      { id: 2, nombre: 'Tacos', categoria: 'Platillos', precio_venta: 95 },
    ],
    modificadores: [],
    configuracion: { categorias: ['Bebidas', 'Platillos'] },
    showToast: (m) => h.avisos.push(m),
    refrescarCatalogo: vi.fn(async () => true),
  };
});

const cuanto = () => screen.getByLabelText('¿Cuánto suben?');
const boton = (n) =>
  screen.getByRole('button', { name: new RegExp(`^Subir ${n} precios?$`) });

async function confirmar(user, clave = 'secreta') {
  await user.click(
    screen.getByRole('button', { name: 'Subieron los insumos' }),
  );
  await user.type(screen.getByLabelText('Tu contraseña'), clave);
  await user.click(screen.getByRole('button', { name: 'Subir precios' }));
}

describe('Subir precios', () => {
  it('manda lo que se revisó: regla, correcciones y exclusiones', async () => {
    const user = userEvent.setup();
    render(<SubirPrecios onVolver={() => {}} />);
    expect(boton(0)).toBeDisabled();
    await user.type(cuanto(), '10');
    expect(screen.getByLabelText('Precio nuevo de Agua')).toHaveValue(37);
    expect(boton(2)).toBeEnabled();
    await user.click(screen.getByLabelText('Incluir Platillos'));
    const agua = screen.getByLabelText('Precio nuevo de Agua');
    await user.clear(agua);
    expect(boton(0)).toBeDisabled();
    await user.type(agua, '38.5');
    await user.click(boton(1));
    await confirmar(user);

    expect(h.subir).toHaveBeenCalledTimes(1);
    const env = h.subir.mock.calls[0][0];
    expect(env).toMatchObject({
      motivo: 'Subieron los insumos',
      regla: '10%',
      contrasena: 'secreta',
    });
    expect(env.cambios).toEqual([
      expect.objectContaining({ id: 1, antes: 34, despues: 38.5 }),
    ]);
    await waitFor(() => expect(h.app.refrescarCatalogo).toHaveBeenCalled());
    expect(cuanto()).toHaveValue(null);
  });

  it('"a mano" se quita y vuelve el calculado', async () => {
    const user = userEvent.setup();
    render(<SubirPrecios onVolver={() => {}} />);
    await user.type(cuanto(), '10');
    const agua = screen.getByLabelText('Precio nuevo de Agua');
    await user.clear(agua);
    await user.type(agua, '50');
    await user.click(screen.getByTitle('Volver al precio calculado'));
    expect(agua).toHaveValue(37);
  });

  it('sin motivo o sin contraseña no se aplica', async () => {
    const user = userEvent.setup();
    render(<SubirPrecios onVolver={() => {}} />);
    await user.type(cuanto(), '10');
    await user.click(boton(2));
    const aplicar = screen.getByRole('button', { name: 'Subir precios' });
    expect(aplicar).toBeDisabled();
    await user.type(screen.getByLabelText('Tu contraseña'), 'x');
    expect(aplicar).toBeDisabled();
    await user.type(screen.getByLabelText('Motivo'), 'renta');
    expect(aplicar).toBeEnabled();
  });

  it('al reintentar tras un corte va la misma lista con el mismo id', async () => {
    const user = userEvent.setup();
    h.subir = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: 'No hubo respuesta.' })
      .mockResolvedValueOnce({ ok: true, repetida: true, productos: 2 });
    const { rerender } = render(<SubirPrecios onVolver={() => {}} />);
    await user.type(cuanto(), '10');
    await user.click(boton(2));
    await confirmar(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hubo respuesta',
    );
    // La subida sí había entrado: los precios nuevos llegan por su cuenta.
    h.app = {
      ...h.app,
      recetas: h.app.recetas.map((r) => ({
        ...r,
        precio_venta: r.precio_venta * 2,
      })),
    };
    rerender(<SubirPrecios onVolver={() => {}} />);
    await user.type(screen.getByLabelText('Tu contraseña'), 'secreta');
    await user.click(screen.getByRole('button', { name: 'Subir precios' }));
    const [a, b] = h.subir.mock.calls.map((c) => c[0]);
    expect(b.id).toBe(a.id);
    expect(b.cambios).toEqual(a.cambios);
  });

  it('si la que se creyó perdida sí entró, se limpia sola', async () => {
    const user = userEvent.setup();
    h.subir = vi.fn(async ({ id }) => {
      h.ultima = {
        id,
        creada_en: '2026-12-25T20:00:00Z',
        hecha_por: 'Beto',
        motivo: 'x',
        regla: '10%',
        productos: 2,
        precios: 2,
      };
      return { ok: false, error: 'No hubo respuesta.' };
    });
    render(<SubirPrecios onVolver={() => {}} />);
    await user.type(cuanto(), '10');
    await user.click(boton(2));
    await confirmar(user);
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    // Sin esto el "10%" seguiría escrito sobre los precios ya subidos.
    await waitFor(() => expect(cuanto()).toHaveValue(null));
  });

  it('si algo cambió mientras se revisaba, dice cuáles y no sube', async () => {
    const user = userEvent.setup();
    h.subir = vi.fn(async () => ({
      ok: false,
      cambiaron: [{ nombre: 'Agua', campo: 'precio_vespertino' }],
    }));
    render(<SubirPrecios onVolver={() => {}} />);
    await user.type(cuanto(), '10');
    await user.click(boton(2));
    await confirmar(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Agua (tarde)');
    expect(h.app.refrescarCatalogo).toHaveBeenCalled();
    // La regla se queda: sólo hay que revisar y volver a aplicar.
    expect(cuanto()).toHaveValue(10);
  });

  it('deshacer la última y decir cuáles no regresaron', async () => {
    const user = userEvent.setup();
    h.ultima = {
      id: 'u1',
      creada_en: '2026-12-25T20:00:00Z',
      hecha_por: 'Beto',
      motivo: 'Subieron los insumos',
      regla: '8%',
      productos: 90,
      precios: 93,
    };
    h.deshacer = vi.fn(async () => ({
      ok: true,
      sin_regresar: [{ nombre: 'Tacos', campo: 'precio_venta' }],
    }));
    render(<SubirPrecios onVolver={() => {}} />);
    expect(await screen.findByText(/90 productos/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    await user.type(screen.getByLabelText('Motivo'), 'error');
    await user.type(screen.getByLabelText('Tu contraseña'), 'secreta');
    await user.click(
      screen.getAllByRole('button', { name: 'Deshacer' }).at(-1),
    );
    expect(h.deshacer).toHaveBeenCalledWith({
      id: 'u1',
      motivo: 'error',
      contrasena: 'secreta',
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Tacos');
  });
});
