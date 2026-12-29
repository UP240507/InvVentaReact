// src/components/AvisoSincronizado.test.jsx
// La frase que reemplaza al toast de «cambio sincronizado» (0.3.4). Ver el
// encabezado del componente.
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import AvisoSincronizado from './AvisoSincronizado';
import { useSyncStore } from '../store/useSyncStore';
import { useConexionStore } from '../store/useConexionStore';

beforeEach(() => {
  useSyncStore.setState({ ultimaSubida: null, deadTasks: 0, esperandoRed: 0 });
});

describe('AvisoSincronizado', () => {
  it('sin nada subido dice «Sincronizado», apagado', () => {
    const { container } = render(<AvisoSincronizado />);
    expect(screen.getByText('Sincronizado')).toBeTruthy();
    expect(container.querySelector('.aviso-sync-brillo')).toBeNull();
  });

  it('al subir algo dice cuánto y se ilumina', () => {
    const { container } = render(<AvisoSincronizado />);
    act(() => useSyncStore.setState({ ultimaSubida: { cantidad: 3, en: 1 } }));
    expect(screen.getByText('3 cambios sincronizados')).toBeTruthy();
    expect(container.querySelector('.aviso-sync-brillo')).toBeTruthy();
  });

  it('cada subida nueva vuelve a montar la frase, para que la animación arranque otra vez', () => {
    const { container } = render(<AvisoSincronizado />);
    act(() => useSyncStore.setState({ ultimaSubida: { cantidad: 1, en: 1 } }));
    const primera = container.querySelector('[data-aviso-sync]');
    act(() => useSyncStore.setState({ ultimaSubida: { cantidad: 1, en: 2 } }));
    const segunda = container.querySelector('[data-aviso-sync]');
    expect(segunda).not.toBe(primera);
  });

  it('en el teléfono sólo enseña el icono; el texto queda para el lector', () => {
    act(() => useSyncStore.setState({ ultimaSubida: { cantidad: 1, en: 5 } }));
    render(<AvisoSincronizado compacto />);
    expect(screen.getByText('1 cambio sincronizado').className).toContain(
      'sr-only',
    );
  });

  it('una subida mal formada no pinta «undefined»', () => {
    act(() => useSyncStore.setState({ ultimaSubida: { cantidad: 2 } }));
    render(<AvisoSincronizado />);
    expect(screen.getByText('Sincronizado')).toBeTruthy();
  });

  // H37: en el teléfono no hay barra de estado. Antes la nube seguía verde con
  // ventas en la cola muerta, y el mesero no tenía cómo enterarse.
  it('con cambios en error se pone roja y enseña el número, también en el teléfono', () => {
    act(() =>
      useSyncStore.setState({
        deadTasks: 3,
        ultimaSubida: { cantidad: 1, en: 9 },
      }),
    );
    const { container } = render(<AvisoSincronizado compacto />);
    const aviso = container.querySelector('[data-aviso-sync]');
    expect(aviso.getAttribute('data-aviso-sync')).toBe('error');
    expect(aviso.className).toContain('text-adm-danger');
    expect(aviso.title).toBe('3 cambios con error');
    // El número se ve aunque el texto largo quede para el lector.
    expect(screen.getByText('3')).toBeTruthy();
  });

  it('sin red y con cambios esperando lo dice, en ámbar', () => {
    act(() => useSyncStore.setState({ esperandoRed: 2 }));
    const { container } = render(<AvisoSincronizado familia="ops" compacto />);
    const aviso = container.querySelector('[data-aviso-sync]');
    expect(aviso.getAttribute('data-aviso-sync')).toBe('esperando');
    expect(aviso.className).toContain('text-ops-warn');
    expect(aviso.title).toBe('2 cambios esperando red');
    expect(screen.getByText('2')).toBeTruthy();
  });

  it('el error manda sobre la espera', () => {
    act(() => useSyncStore.setState({ deadTasks: 1, esperandoRed: 4 }));
    render(<AvisoSincronizado />);
    expect(screen.getByText('1 cambio con error')).toBeTruthy();
  });

  it('al tocarla abre el panel de conexión', () => {
    render(<AvisoSincronizado compacto />);
    act(() => screen.getByRole('button', { name: 'Sincronizado' }).click());
    expect(useConexionStore.getState().panel).toBe(true);
    useConexionStore.setState({ panel: false });
  });
});
