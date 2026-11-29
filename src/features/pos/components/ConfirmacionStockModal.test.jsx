// src/features/pos/components/ConfirmacionStockModal.test.jsx
// El aviso de inventario (0.3.7). Chris lo vio en el teléfono el 28-nov: mal
// distribuido, y de paso salió que sus botones mentían. «Cancelar venta» no
// cancela nada (cierra el aviso; el carrito sigue), y al mandar a producción
// el botón decía «Vender de todas formas». jsdom no hace layout: el acomodo se
// prueba por estructura.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ConfirmacionStockModal from './ConfirmacionStockModal';

// El caso de la captura: un botellín que pide 1 pz con el stock en −8.
const productos = [
  { id: 7, nombre: 'Botellín de agua', stock: -8, min: 0, unidad: 'pz' },
  { id: 8, nombre: 'Agua mineral', stock: 20, min: 0, unidad: 'pz' },
];
const carrito = [
  {
    id: 'l1',
    nombre: 'Botellín de agua',
    cantidad: 1,
    insumos: [{ productoId: 7, cantidad: 1 }],
  },
];

const montar = (props = {}) => {
  const onCancel = vi.fn();
  const onConfirmar = vi.fn();
  render(
    <ConfirmacionStockModal
      carrito={carrito}
      productos={productos}
      onCancel={onCancel}
      onConfirmar={onConfirmar}
      {...props}
    />,
  );
  return { onCancel, onConfirmar };
};

describe('ConfirmacionStockModal · los textos según de dónde se abre', () => {
  it('al mandar a producción: volver a la comanda o mandar de todas formas', async () => {
    const { onCancel, onConfirmar } = montar({ contexto: 'produccion' });
    expect(screen.queryByText(/Cancelar venta/)).toBeNull();
    expect(screen.queryByText(/Vender de todas formas/)).toBeNull();

    const usuario = userEvent.setup();
    await usuario.click(
      screen.getByRole('button', { name: 'Mandar de todas formas' }),
    );
    expect(onConfirmar).toHaveBeenCalledTimes(1);
    // Dos salidas con el mismo nombre: la ✕ y el botón de abajo.
    const volver = screen.getAllByRole('button', {
      name: 'Volver a la comanda',
    });
    expect(volver).toHaveLength(2);
    await usuario.click(volver[1]);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('al cobrar en mostrador: volver al carrito o cobrar de todas formas', () => {
    montar({ contexto: 'cobro' });
    expect(
      screen.getByRole('button', { name: 'Cobrar de todas formas' }),
    ).toBeTruthy();
    expect(
      screen.getAllByRole('button', { name: 'Volver al carrito' }),
    ).toHaveLength(2);
  });
});

describe('ConfirmacionStockModal · el acomodo', () => {
  it('el desplegable va a todo el ancho, debajo de su etiqueta', () => {
    montar({ contexto: 'produccion' });
    const select = screen.getByRole('combobox', { name: /Sustituir por/ });
    expect(select.className).toMatch(/\bw-full\b/);
    expect(select.className).toMatch(/\bmin-w-0\b/);
    // La etiqueta es un bloque, no una fila flexible que comparta con él.
    expect(select.closest('label').className).toMatch(/\bblock\b/);
  });

  it('la tarjeta del faltante lleva fondo tenue, no al 50 %', () => {
    montar({ contexto: 'produccion' });
    const tarjeta = screen.getByText('Botellín de agua').closest('.rounded-ui');
    expect(tarjeta.className).toMatch(/bg-ops-danger\/10/);
    expect(tarjeta.className).not.toMatch(/\/50\b/);
  });
});
