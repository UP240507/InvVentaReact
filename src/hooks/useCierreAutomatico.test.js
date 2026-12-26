// El vigilante: cuándo pregunta, qué hace con la respuesta y qué hace cuando no
// hay. La regla de las horas se prueba en `lib/CierreAutomatico.test.js`.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  app: {},
  ahora: 0,
  verificada: true,
  lectura: null,
  preguntas: 0,
  fila: null,
  sinSubir: 0,
  cierres: [],
}));

vi.mock('../store/useAppStore', () => ({
  useAppStore: {
    getState: () => h.app,
    setState: (f) => Object.assign(h.app, f(h.app)),
  },
}));
vi.mock('../features/auth/useAuthStore', () => ({ useAuthStore: {} }));
vi.mock('../store/useSyncStore', () => ({
  tareasPorSubir: async () => h.sinSubir,
}));
vi.mock('../lib/Hub', () => ({ enTauri: () => true }));
vi.mock('../api/lecturaParaCierre', () => ({
  lecturaParaCierre: async () => {
    h.preguntas += 1;
    return h.lectura;
  },
  leerTurno: async () => h.fila,
}));
vi.mock('../lib/Reloj', async (real) => ({
  ...(await real()),
  horaBase: () => new Date(h.ahora),
  horaBaseMs: () => h.ahora,
  horaVerificada: () => h.verificada,
}));

import { revisarCierre } from './useCierreAutomatico';
import { useCierreStore } from '../store/useCierreStore';
import { decidirCierre } from '../lib/CierreAutomatico';

// `horaBase` se toma aquí: dentro del módulo real la usa como valor por
// omisión, así que la regla y el vigilante miran el mismo reloj.
const en = (dia, hora, min = 0) =>
  new Date(2026, 11, 20 + dia, hora, min).getTime();
const iso = (t) => new Date(t).toISOString();
const TARDE = { abre: '16:00', sale: '22:00' };

beforeEach(() => {
  Object.assign(h, {
    ahora: en(2, 23, 0),
    verificada: true,
    preguntas: 0,
    fila: null,
    sinSubir: 0,
    cierres: [],
    lectura: {
      estado: 'abierto',
      pospuesto_hasta: null,
      movimiento: iso(en(2, 21, 40)),
      mesas: [],
    },
    app: {
      turnos: [
        { id: 't1', estado: 'abierto', fecha_apertura: iso(en(2, 15, 50)) },
      ],
      configuracion: { horario: { 2: [TARDE], 3: [TARDE] } },
      ventas: [],
      comandas_activas: [],
      mesas: [],
      cerrarTurnoSolo: async (d) => h.cierres.push(d),
    },
  });
  useCierreStore.setState({
    aviso: null,
    toque: 0,
    sinRespuesta: false,
    volvioLaRed: null,
  });
});

describe('el vigilante', () => {
  it('el reloj de prueba llega a la regla', () => {
    expect(
      decidirCierre({
        horario: h.app.configuracion.horario,
        turno: h.app.turnos[0],
      }).que,
    ).toBe('cerrar');
  });

  it('a su hora cierra, con la hora que tocaba', async () => {
    h.ahora = en(2, 23, 7);
    await revisarCierre();
    expect(h.cierres).toHaveLength(1);
    expect(h.cierres[0].hora).toBe(en(2, 23, 0));
  });

  it('lejos de la hora ni pregunta', async () => {
    h.ahora = en(2, 20, 0);
    await revisarCierre();
    expect(h.preguntas).toBe(0);
    expect(h.cierres).toHaveLength(0);
  });

  it('un cobro de un teléfono, que sólo sabe la base, lo detiene', async () => {
    h.lectura.movimiento = iso(en(2, 22, 55));
    await revisarCierre();
    expect(h.cierres).toHaveLength(0);
  });

  it('una mesa abierta también, y dice cuál', async () => {
    h.lectura.mesas = [{ id: 11, nombre: 'Mesa 11' }];
    await revisarCierre();
    expect(h.cierres).toHaveLength(0);
    expect(useCierreStore.getState().aviso).toMatchObject({
      que: 'avisar_mesas',
      mesas: [{ nombre: 'Mesa 11' }],
    });
  });

  it('la mesa que esta caja no ha subido cuenta igual', async () => {
    h.sinSubir = 1;
    h.app.mesas = [{ id: 4, nombre: 'Mesa 4', estado: 'ocupada' }];
    await revisarCierre();
    expect(h.cierres).toHaveLength(0);
  });

  it('mientras alguien hace el corte no se cierra', async () => {
    useCierreStore.setState({ toque: en(2, 22, 58) });
    await revisarCierre();
    expect(h.cierres).toHaveLength(0);
  });

  it('sin respuesta espera, y al volver da 5 minutos', async () => {
    const buena = h.lectura;
    h.lectura = null;
    await revisarCierre();
    expect(h.cierres).toHaveLength(0);
    expect(useCierreStore.getState().aviso).toBeNull();

    h.lectura = buena;
    h.ahora = en(2, 23, 20);
    await revisarCierre();
    expect(h.cierres).toHaveLength(0);
    expect(useCierreStore.getState().aviso.toca).toBe(en(2, 23, 25));

    h.ahora = en(2, 23, 25);
    await revisarCierre();
    expect(h.cierres[0].hora).toBe(en(2, 23, 0));
  });

  it('sin respuesta y ya abierto el día siguiente, lo ofrece', async () => {
    h.lectura = null;
    h.ahora = en(3, 16, 5);
    await revisarCierre();
    expect(h.cierres).toHaveLength(0);
    expect(useCierreStore.getState().aviso).toMatchObject({
      que: 'sin_red',
      hora: en(3, 16, 0),
    });
  });

  it('sin la hora de la base no decide', async () => {
    h.verificada = false;
    await revisarCierre();
    expect(h.cierres).toHaveLength(0);
  });

  it('si otro ya lo cerró, trae la fila en vez de cerrarlo', async () => {
    h.lectura.estado = 'cerrado';
    h.fila = { id: 't1', estado: 'cerrado' };
    await revisarCierre();
    expect(h.cierres).toHaveLength(0);
    expect(h.app.turnos[0].estado).toBe('cerrado');
  });
});
