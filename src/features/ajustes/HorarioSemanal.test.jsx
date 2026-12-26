import { describe, it, expect } from 'vitest';
import { useEffect, useState } from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import HorarioSemanal from './HorarioSemanal';
import { problemaDelHorario } from '../../lib/CierreAutomatico';

let actual;
function Prueba({ inicial = null, editable = true }) {
  const [horario, setHorario] = useState(inicial);
  useEffect(() => {
    actual = horario;
  }, [horario]);
  return (
    <HorarioSemanal
      horario={horario}
      onCambiar={setHorario}
      editable={editable}
    />
  );
}
const dia = (n) => within(screen.getByRole('group', { name: n }));
const poner = (etiqueta, v) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: v } });

describe('el horario por día', () => {
  it('se captura un día y se copia al siguiente', async () => {
    render(<Prueba />);
    await userEvent.click(screen.getByRole('switch'));
    expect(dia('Lunes').getByText('Descanso')).toBeInTheDocument();
    await userEvent.click(dia('Martes').getByText('Agregar turno'));
    poner('Martes, turno 1, abre', '16:00');
    expect(problemaDelHorario(actual)).toBe('Martes: Faltan horas.');
    poner('Martes, turno 1, sale', '00:00');
    expect(problemaDelHorario(actual)).toBeNull();
    expect(dia('Martes').getByText('del día siguiente')).toBeInTheDocument();
    await userEvent.click(dia('Miércoles').getByText('Igual que el martes'));
    // Con la clave de la base: 2 es martes y 3 es miércoles.
    expect(actual).toEqual({
      2: [{ abre: '16:00', sale: '00:00' }],
      3: [{ abre: '16:00', sale: '00:00' }],
    });
  });

  it('no deja más de dos turnos por día', () => {
    const dos = [
      { abre: '08:30', sale: '14:00' },
      { abre: '16:00', sale: '22:00' },
    ];
    render(<Prueba inicial={{ 2: dos }} />);
    expect(dia('Martes').queryByText('Agregar turno')).toBeNull();
  });

  it('quien no tiene gestión lo ve y no lo cambia (D12)', async () => {
    const h = { 2: [{ abre: '08:30', sale: '14:00' }] };
    render(<Prueba inicial={h} editable={false} />);
    expect(screen.getByLabelText('Martes, turno 1, abre')).toBeDisabled();
    await userEvent.click(screen.getByRole('switch'));
    expect(actual).toEqual(h);
  });
});
