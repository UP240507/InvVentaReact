// src/features/ajustes/ZonasImpresionScreen.test.jsx
//
// ── LA AFIRMACIÓN ───────────────────────────────────────────────────────────
// **Las zonas que se editan son las del restaurante, no la lista de ejemplo.**
//
// La pantalla arranca con `useState(['Cocina', 'Barra'])` y sólo las sustituye
// si `configuracion.zonas_produccion` trae algo. Ese nombre de clave es el
// único hilo: si se renombrara —o si alguien guardara en `zonas_impresion`,
// que es como se llama la pantalla—, aquí seguirían saliendo «Cocina» y
// «Barra» tan tranquilas, el dueño creería estar viendo sus zonas, y al
// guardar se llevaría por delante las de verdad.
//
// Es el patrón de la casa: código correcto de los dos lados y un nombre de
// campo en medio que nadie comprueba. Ya pasó con `proveedor_nombre`, que se
// leía en tres sitios sin haber existido nunca.
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const app = {
  configuracion: {
    nombre_empresa: 'AZUL',
    zonas_produccion: ['Plancha', 'Postres', 'Bar'],
  },
  recetas: [
    { id: 1, nombre: 'Taco', categoria: 'Platos fuertes', activo: true },
  ],
  updateConfiguracion: () => {},
  showToast: () => {},
};

vi.mock('../../store/useAppStore', () => ({
  useAppStore: Object.assign(() => app, {
    setState: () => {},
    getState: () => app,
  }),
}));

import ZonasImpresionScreen from './ZonasImpresionScreen';

describe('ZonasImpresionScreen', () => {
  it('LA AFIRMACIÓN: enseña las zonas de la configuración, no las de ejemplo', () => {
    const { container } = render(<ZonasImpresionScreen />);
    const texto = container.textContent;

    expect(texto).toContain('Plancha');
    expect(texto).toContain('Postres');
    // «Cocina» y «Barra» son el valor inicial del componente. Si aparecen
    // teniendo el restaurante sus propias zonas, la configuración no se leyó.
    expect(texto).not.toContain('Cocina');
  });

  it('sin zonas guardadas cae a la lista de ejemplo, que es mejor que nada', () => {
    const previa = app.configuracion;
    app.configuracion = { nombre_empresa: 'AZUL' };

    const { container } = render(<ZonasImpresionScreen />);
    expect(container.textContent).toContain('Cocina');

    app.configuracion = previa;
  });
});

describe('minutos y categorías sin repartir (0.3.21)', () => {
  it('avisa de lo que nadie repartió en vez de enseñarlo como repartido', async () => {
    const guardado = [];
    const antes = { ...app };
    Object.assign(app, {
      configuracion: {
        zonas_produccion: ['Barra', 'Cocina'],
        enrutamiento: { Vinos: 'Barra' },
        confirmar_listo_min: { Cocina: 3 },
      },
      recetas: [
        { id: 1, categoria: 'Vinos' },
        { id: 2, categoria: 'Cerveza' },
      ],
      roles_permisos: [
        { rol: 'Chef', capacidades: { estaciones: ['Cocina'] } },
      ],
      updateConfiguracion: (c) => guardado.push(c),
    });
    const usuario = userEvent.setup();
    const v = render(<ZonasImpresionScreen />);
    // Con la 0.3.20 «Cerveza» decía «Enviar a Barra» y caía en Cocina.
    expect(v.getByLabelText('Cerveza a Barra').checked).toBe(false);
    expect(v.getByLabelText('Cerveza a Cocina').checked).toBe(false);
    expect(v.getByLabelText('Vinos a Barra').checked).toBe(true);
    expect(v.queryByText(/falta guardar/)).toBeNull();
    expect(v.getByRole('status').textContent).toMatch(/Falta 1 categoría/);
    expect(v.getAllByText(/Ningún puesto trabaja aquí/)).toHaveLength(1);

    const min = v.getByLabelText('Minutos para confirmar listo en Cocina');
    expect(min.value).toBe('3');
    await usuario.clear(min);
    await usuario.type(min, '45');
    await usuario.click(v.getByLabelText('Cerveza a Barra'));
    expect(v.getByText(/falta guardar/)).toBeTruthy();
    await usuario.click(v.getByRole('button', { name: /Guardar reglas/ }));
    expect(guardado[0]).toMatchObject({
      confirmar_listo_min: { Cocina: 30 },
      enrutamiento: { Vinos: 'Barra', Cerveza: 'Barra' },
    });
    Object.assign(app, antes);
  });

  it('«Las que faltan» reparte sólo lo que nadie había repartido', async () => {
    const guardado = [];
    const antes = { ...app };
    Object.assign(app, {
      configuracion: {
        zonas_produccion: ['Cocina', 'Barra'],
        // «Horno» ya no existe: también cuenta como sin repartir.
        enrutamiento: { Vinos: 'Barra', Pan: 'Horno' },
      },
      recetas: [
        { id: 1, categoria: 'Vinos' },
        { id: 2, categoria: 'Tacos' },
        { id: 3, categoria: 'Tacos' },
        { id: 4, categoria: 'Tacos', activo: false },
        { id: 5, categoria: 'Pan' },
      ],
      updateConfiguracion: (c) => guardado.push(c),
    });
    const usuario = userEvent.setup();
    const v = render(<ZonasImpresionScreen />);
    expect(v.getByText(/2 platillos, sin repartir/)).toBeTruthy();
    await usuario.click(
      v.getByRole('button', { name: 'Las que faltan, a Cocina' }),
    );
    // Ya no falta ninguna: se van el aviso y los botones.
    expect(v.queryByRole('status')).toBeNull();
    expect(v.queryByRole('button', { name: /Las que faltan/ })).toBeNull();
    await usuario.click(v.getByRole('button', { name: /Guardar reglas/ }));
    expect(guardado[0].enrutamiento).toEqual({
      Vinos: 'Barra',
      Tacos: 'Cocina',
      Pan: 'Cocina',
    });
    Object.assign(app, antes);
  });

  it('una categoría de puros paquetes no pide estación ni cuenta como falta', () => {
    const antes = { ...app };
    Object.assign(app, {
      configuracion: {
        zonas_produccion: ['Cocina', 'Barra'],
        enrutamiento: { Jugos: 'Barra', Fuertes: 'Cocina' },
      },
      recetas: [
        { id: 1, categoria: 'Jugos' },
        { id: 2, categoria: 'Fuertes' },
        {
          id: 3,
          categoria: 'Paquetes',
          componentes: [{ recetaId: 1 }, { recetaId: 2 }],
        },
      ],
    });
    const v = render(<ZonasImpresionScreen />);
    expect(v.queryByRole('status')).toBeNull();
    expect(v.queryByLabelText('Paquetes a Cocina')).toBeNull();
    expect(v.getByText(/Cada platillo del paquete/)).toBeTruthy();
    expect(v.getByLabelText('Jugos a Barra').checked).toBe(true);
    Object.assign(app, antes);
  });

  it('un postre puede salir en otra estación que su categoría, y volver', async () => {
    const guardado = [];
    const antes = { ...app };
    Object.assign(app, {
      configuracion: {
        zonas_produccion: ['Cocina', 'Barra'],
        enrutamiento: { Postres: 'Cocina' },
        enrutamiento_platillos: { 2: 'Barra' },
      },
      recetas: [
        { id: 1, nombre: 'Flan', categoria: 'Postres' },
        { id: 2, nombre: 'Affogato', categoria: 'Postres' },
      ],
      updateConfiguracion: (c) => guardado.push(c),
    });
    const usuario = userEvent.setup();
    const v = render(<ZonasImpresionScreen />);
    expect(v.getByText(/2 platillos, 1 en otra estación/)).toBeTruthy();
    expect(v.queryByLabelText('Flan a Barra')).toBeNull();
    await usuario.click(
      v.getByRole('button', { name: 'Platillos de Postres' }),
    );
    expect(v.getByLabelText('Affogato a Barra').checked).toBe(true);
    expect(v.getByLabelText('Flan a Cocina').checked).toBe(true);
    expect(v.queryByText(/falta guardar/)).toBeNull();

    await usuario.click(v.getByLabelText('Flan a Barra'));
    await usuario.click(v.getByLabelText('Affogato a Cocina'));
    expect(v.getByText(/falta guardar/)).toBeTruthy();
    await usuario.click(v.getByRole('button', { name: /Guardar reglas/ }));
    // Affogato volvió a su categoría: no se guarda como excepción.
    expect(guardado[0].enrutamiento_platillos).toEqual({ 1: 'Barra' });
    expect(guardado[0].enrutamiento).toEqual({ Postres: 'Cocina' });

    // Si la categoría se muda a donde ya salía el platillo, tampoco.
    await usuario.click(v.getByLabelText('Postres a Barra'));
    await usuario.click(v.getByRole('button', { name: /Guardar reglas/ }));
    expect(guardado[1].enrutamiento_platillos).toEqual({});
    await usuario.click(v.getByLabelText('Postres a Cocina'));

    // Quitar la barra regresa el platillo a la estación de su categoría.
    await usuario.click(v.getByRole('button', { name: 'Quitar Barra' }));
    await usuario.click(v.getByRole('button', { name: /Guardar reglas/ }));
    expect(guardado[2].enrutamiento_platillos).toEqual({});
    Object.assign(app, antes);
  });
});
