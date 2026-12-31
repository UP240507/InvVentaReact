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

import { cierreConHorario, revisarCierre } from './useCierreAutomatico';
import { useCierreStore } from '../store/useCierreStore';
import { decidirCierre, textoDelCierre } from '../lib/CierreAutomatico';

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

// H70 (0.3.22): guardar un horario podía cerrar el turno en ese momento, y
// nadie lo decía. En la 0.3.21 `cierreConHorario` no existe.
describe('lo que haría un horario antes de guardarlo', () => {
  const con = (abre, sale) =>
    Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [{ abre, sale }]]));

  it('la salida ya pasó: se cierra al guardar, y dice qué turno', async () => {
    h.lectura.movimiento = iso(en(2, 20, 0));
    const r = await cierreConHorario(con('16:00', '20:00'));
    expect(r.que).toBe('cerrar');
    expect(textoDelCierre(r)).toMatch(
      /ya pasó la salida: se cierra el turno que se abrió el martes 22/,
    );
    // Es la misma decisión que tomaría la caja al guardarlo.
    h.app.configuracion = { horario: con('16:00', '20:00') };
    expect((await revisarCierre()).que).toBe('cerrar');
  });

  it('faltan minutos: dice la hora', async () => {
    h.ahora = en(2, 22, 55);
    h.lectura.movimiento = iso(en(2, 20, 0));
    const r = await cierreConHorario(con('16:00', '22:00'));
    expect(r.que).toBe('avisar');
    expect(textoDelCierre(r)).toMatch(/se cierra a las 11:00/);
  });

  it('con una mesa abierta lo dice', async () => {
    h.lectura.movimiento = iso(en(2, 20, 0));
    h.lectura.mesas = [{ id: 'm', nombre: '11' }];
    const r = await cierreConHorario(con('16:00', '20:00'));
    expect(textoDelCierre(r)).toMatch(/en cuanto se cobren las mesas/);
  });

  it('si no lo cierra pronto, ni pregunta a la base', async () => {
    h.ahora = en(2, 18, 0);
    expect(await cierreConHorario(con('16:00', '22:00'))).toBeNull();
    expect(h.preguntas).toBe(0);
  });

  it('con movimiento reciente en otro aparato, no lo cierra', async () => {
    h.lectura.movimiento = iso(en(2, 22, 58));
    expect(await cierreConHorario(con('16:00', '20:00'))).toBeNull();
  });
});
