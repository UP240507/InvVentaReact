// El panel de ayuda: dónde se abre, qué recuerda y qué enseña a cada quien.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';

const { ctx } = vi.hoisted(() => ({
  ctx: { ancho: true, rutas: null, flags: null },
}));
vi.mock('../hooks/useAcoplado', () => ({ useAcoplado: () => ctx.ancho }));
vi.mock('../hooks/usePermisos', () => ({
  usePermisos: () => ({
    puedeVerRuta: (r) => !ctx.rutas || ctx.rutas.includes(r),
    flag: (f) => !ctx.flags || ctx.flags.includes(f),
  }),
}));

import PanelAyuda from './PanelAyuda';
import BotonAyuda from './BotonAyuda';
import { useShellStore } from '../store/useShellStore';

function Ir() {
  const ir = useNavigate();
  return <button onClick={() => ir('/pos')}>ir a la caja</button>;
}
const pintar = (ruta = '/mesas', onVerAtajos = () => {}) =>
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <BotonAyuda />
      <Ir />
      <PanelAyuda onVerAtajos={onVerAtajos} />
    </MemoryRouter>,
  );
const abrir = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Ayuda' }));
const tocar = (name) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  Object.assign(ctx, { ancho: true, rutas: null, flags: null });
  useShellStore.setState({ ayudaAbierta: false, ayudaTarea: null });
});
afterEach(cleanup);

describe('PanelAyuda', () => {
  it('cerrada no pinta nada; el botón la abre y Escape la cierra', () => {
    pintar();
    expect(screen.queryByRole('complementary')).toBeNull();
    abrir();
    expect(screen.getByText('Ayuda de La Mesa')).toBeInTheDocument();
    expect(document.documentElement.dataset.ayuda).toBe('abierta');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(document.documentElement.dataset.ayuda).toBeUndefined();
  });

  it('la tarea abierta sigue ahí al cambiar de pantalla', () => {
    pintar();
    abrir();
    tocar('Abrir una mesa y pedir');
    tocar('ir a la caja');
    expect(screen.getByText(/A Producción/)).toBeInTheDocument();
    // Y de regreso, la lista es la de la pantalla donde ya estás.
    tocar('Toda la ayuda');
    expect(screen.getByText('Ayuda de La Caja')).toBeInTheDocument();
    expect(screen.getByText('Cobrar una mesa')).toBeInTheDocument();
  });

  it('en el teléfono dice los pasos del teléfono', () => {
    ctx.ancho = false;
    pintar();
    abrir();
    expect(screen.queryByText('Atajos del teclado')).toBeNull();
    tocar('Cambiar a la gente de mesa');
    expect(screen.getByText(/"Traspasar cuenta"/)).toBeInTheDocument();
    expect(screen.queryByText(/cursor/)).toBeNull();
    // El velo de la computadora no aplica aquí.
    expect(document.documentElement.dataset.ayuda).toBeUndefined();
  });

  it('buscar halla lo de otras pantallas y dice de cuál es', () => {
    pintar();
    abrir();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'propinas' },
    });
    expect(
      screen.getByRole('button', { name: /Repartir las propinas.*Cochinito/ }),
    ).toBeInTheDocument();
  });

  it('quien no reparte zonas no ve cómo se hace', () => {
    ctx.flags = [];
    pintar();
    abrir();
    expect(screen.queryByText('Repartir las zonas entre meseros')).toBeNull();
    expect(screen.queryByText('Del encargado')).toBeNull();
  });

  it('una pantalla sin pasos lo dice y ofrece las demás', () => {
    pintar('/gastos');
    abrir();
    expect(screen.getByText(/todavía no tiene/)).toBeInTheDocument();
    expect(screen.getByText('Juntar dos mesas')).toBeInTheDocument();
  });

  it('los atajos del teclado quedan al final', () => {
    const ver = vi.fn();
    pintar('/mesas', ver);
    abrir();
    tocar('Atajos del teclado');
    expect(ver).toHaveBeenCalledOnce();
  });
});
