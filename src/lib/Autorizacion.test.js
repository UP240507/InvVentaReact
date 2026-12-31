// src/lib/Autorizacion.test.js
//
// La comprobación que hacían tres pantallas por su cuenta. Lo que se prueba
// aquí es sobre todo la parte que se olvida al copiarla: que un empleado dado
// de baja NO autoriza. Ese fallo no se nota probando —todo funciona— y sólo
// aparece cuando alguien usa el PIN que se sabe de memoria después de irse.
import { describe, it, expect } from 'vitest';
import {
  buscarAutorizador,
  buscarAutorizadorDePurga,
  sesionAutoriza,
  empleadoActivo,
} from './Autorizacion';

const roles = [
  { rol: 'Admin', capacidades: { autoriza_descuentos: true, gestion: true } },
  { rol: 'Mesero', capacidades: { autoriza_descuentos: false } },
];

// Desde la 0.3.9 aquí ya no llega un PIN sino la persona que la caja o la
// base dijeron que es su dueña (`api/verificarPin.js`). Lo que se prueba es
// lo que sigue siendo de este módulo: la capacidad, el alta y que sólo el PIN
// de acceso de un empleado firma.
const jefa = { id: 1, nombre: 'Sairi', rol: 'Admin' };
const mesero = { id: 2, nombre: 'Diego', rol: 'Mesero' };
const de = (id, tipo = 'acceso', tabla = 'staff') => ({ tabla, id, tipo });

const buscar = (persona, staff = [jefa, mesero]) =>
  buscarAutorizador({
    staff,
    roles_permisos: roles,
    persona,
    flag: 'autoriza_descuentos',
  });

describe('buscarAutorizador', () => {
  it('encuentra a quien tiene la capacidad', () => {
    expect(buscar(de(1))?.nombre).toBe('Sairi');
  });

  it('el PIN correcto de alguien SIN la capacidad no autoriza', () => {
    // Es lo que separa «sé un PIN» de «puedo autorizar».
    expect(buscar(de(2))).toBeNull();
  });

  it('UN EMPLEADO DADO DE BAJA NO AUTORIZA', () => {
    // La comprobación que más fácil se pierde, y la única cuyo olvido no se
    // nota probando: sigue funcionando todo, sólo que autoriza alguien que ya
    // no trabaja aquí. La caja tampoco debería mandarlo, pero no se confía.
    expect(buscar(de(1), [{ ...jefa, activo: false }])).toBeNull();
  });

  it('tolera los `false` que llegan como texto o como cero', () => {
    for (const falso of [false, 'false', 0]) {
      expect(buscar(de(1), [{ ...jefa, activo: falso }])).toBeNull();
    }
    expect(empleadoActivo({ activo: undefined })).toBe(true);
  });

  it('el PIN operativo entra a trabajar, pero no firma', () => {
    // Como hasta la 0.3.8: sólo `pin` y `pin_acceso` autorizaban.
    expect(buscar(de(1, 'operativo'))).toBeNull();
  });

  it('una cuenta de `usuarios` no es la ficha de staff con el mismo id', () => {
    // Los id de las dos tablas se pisan: el 1 de una no es el 1 de la otra.
    expect(buscar(de(1, 'operativo', 'usuarios'))?.nombre).not.toBe('Sairi');
    expect(buscar(de(2, 'operativo', 'usuarios'))?.nombre).not.toBe('Diego');
  });

  describe('el dueño (H93)', () => {
    const delDueno = de(9, 'operativo', 'usuarios');
    const conUsuarios = (usuarios, roles_permisos = roles) =>
      buscarAutorizador({
        staff: [],
        usuarios,
        roles_permisos,
        persona: delDueno,
        flag: 'autoriza_descuentos',
      });

    it('firma con el PIN de su Perfil, sin ser empleado', () => {
      const quien = conUsuarios([{ id: 9, nombre: 'Beto', rol: 'Admin' }]);
      expect(quien?.nombre).toBe('Beto');
    });

    it('donde su ficha no se ve, firma como «Dueño»', () => {
      // La caja de un cajero: la base no le enseña la fila de `usuarios`.
      expect(conUsuarios([])).toMatchObject({ id: 9, nombre: 'Dueño' });
    });

    it('sólo puede lo que puede el Admin', () => {
      const sinPermiso = [{ rol: 'Admin', capacidades: { gestion: true } }];
      expect(conUsuarios([], sinPermiso)).toBeNull();
    });

    it('purga las estaciones del Admin y no las demás', () => {
      const purgar = (destino) =>
        buscarAutorizadorDePurga({
          roles_permisos: [
            { rol: 'Admin', capacidades: { purga_estaciones: ['Barra'] } },
          ],
          persona: delDueno,
          rondas: [{ items: [{ nombre: 'x', destino }] }],
        });
      expect(purgar('Barra')?.nombre).toBe('Dueño');
      expect(purgar('Cocina')).toBeNull();
    });
  });

  it('sin persona o sin flag no autoriza a nadie', () => {
    expect(buscar(null)).toBeNull();
    expect(
      buscarAutorizador({
        staff: [jefa],
        roles_permisos: roles,
        persona: de(1),
      }),
    ).toBeNull();
  });

  it('sin staff no revienta', () => {
    expect(buscar(de(1), [])).toBeNull();
    expect(buscarAutorizador({})).toBeNull();
  });
});

describe('sesionAutoriza', () => {
  it('quien ya tiene el mando no teclea su propio PIN', () => {
    // Pedirle al dueño que se autorice a sí mismo es fricción sin ganancia.
    expect(
      sesionAutoriza({
        usuario: { rol: 'Admin' },
        roles_permisos: roles,
        flag: 'autoriza_descuentos',
      }),
    ).toBe(true);
  });

  it('quien no lo tiene, no', () => {
    expect(
      sesionAutoriza({
        usuario: { rol: 'Mesero' },
        roles_permisos: roles,
        flag: 'autoriza_descuentos',
      }),
    ).toBe(false);
  });

  it('lee también `puesto`, que es como lo guardan algunas filas', () => {
    expect(
      sesionAutoriza({
        usuario: { puesto: 'Admin' },
        roles_permisos: roles,
        flag: 'autoriza_descuentos',
      }),
    ).toBe(true);
  });
});
