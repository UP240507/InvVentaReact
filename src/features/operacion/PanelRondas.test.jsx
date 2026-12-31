// src/features/operacion/PanelRondas.test.jsx
//
// Chris, 30-dic, en la barrida de la 0.3.21: canceló 1 de 3 capuchinos, entregó
// los otros 2 y la ronda se quedó en «Rondas en producción» como «Entregada».
// Seguía en memoria porque la barra no había visto lo cancelado.
import { describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { useAppStore } from '../../store/useAppStore';
import PanelRondas from './PanelRondas';

const ronda = (extra) => ({
  id: 'C-1',
  folio: 'AZULHH-C-000052',
  mesa: '11',
  mesa_id: 'm1',
  fecha_hora: new Date().toISOString(),
  estado: 'preparando',
  items: [
    {
      id: 'a',
      nombre: 'Capuchino Moka',
      cantidad: 2,
      destino: 'Barra',
      estado: 'listo',
      canceladas: [{ unidades: 1, motivo: 'prueba' }],
    },
  ],
  cancelacion_por_ver: true,
  cancelacion_por_confirmar: false,
  ...extra,
});
const pintar = (comanda) => {
  useAppStore.setState({ comandas_activas: [comanda], configuracion: {} });
  return render(<PanelRondas mesaId="m1" />);
};

describe('PanelRondas · lo entregado ya no está en producción', () => {
  beforeEach(() => useAppStore.setState({ comandas_activas: [] }));

  it('una ronda entregada se va aunque la barra no haya visto lo cancelado', () => {
    const v = pintar(ronda({ estado: 'entregada' }));
    expect(v.getByText('Sin rondas en producción')).toBeTruthy();
    expect(v.queryByText(/Capuchino Moka/)).toBeNull();
  });

  it('y si falta confirmar en la estación, queda sólo el recordatorio', () => {
    const v = pintar(
      ronda({ estado: 'entregada', cancelacion_por_confirmar: true }),
    );
    expect(v.getByText('Sin rondas en producción')).toBeTruthy();
    expect(v.getByRole('button', { name: /Ya confirmé/ })).toBeTruthy();
  });

  it('la que cancelaron en parte y falta entregar sigue ahí', () => {
    const v = pintar(ronda({}));
    expect(v.getByText('Lista para entregar')).toBeTruthy();
    expect(v.getByRole('button', { name: 'Entregar' })).toBeTruthy();
  });
});
