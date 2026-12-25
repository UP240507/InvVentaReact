import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useAppStore } from './useAppStore';
import {
  getRolEfectivo,
  getCapacidades,
  capacidadesOperativas,
  esMismaPersona,
  puedeVerRuta,
  tieneFlag,
} from '../lib/Permisos';
import { horaBase } from '../lib/Reloj';
import { estaDentro } from '../lib/Asistencias';

// ─── GUARDS POR CAPACIDADES (Proyecto L, tanda 2) ─────────────────────────────
// Ya no hay mapas de rutas por NOMBRE de rol aquí: las capacidades viven en
// roles_permisos.capacidades (editable por tenant, hidratada a Dexie) con
// fallback a CAPACIDADES_BASE en lib/Permisos.js para la primera sesión.
//
// Con el modo operativo (0.3.8) las capacidades de esa persona pasan por
// `capacidadesOperativas`: ver `enModoOperativo`.
const capDe = (empleado) => {
  const cap = getCapacidades(
    getRolEfectivo(empleado),
    useAppStore.getState().roles_permisos,
  );
  return useSessionStore.getState().enModoOperativo(empleado)
    ? capacidadesOperativas(cap)
    : cap;
};

// Supabase manda a veces la hora sin zona; es UTC. Es la regla de `parseUTC`
// (useAppStore), repetida aquí porque este almacén no debe depender de las
// funciones de aquél, sólo de su estado.
function instanteUTC(valor) {
  if (!valor) return null;
  const texto = String(valor);
  const conZona = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(texto) ? texto : `${texto}Z`;
  const ms = Date.parse(conZona);
  return Number.isFinite(ms) ? ms : null;
}

export const useSessionStore = create(
  persist(
    (set, get) => ({
      // ── SESIÓN DE EMPLEADO OPERATIVO (por PIN) ───────────────────────────
      empleadoActivo: null,
      horaEntrada: null,
      // El turno en el que se abrió esta sesión. Es lo que le pone fecha de
      // caducidad: ver `sesionVigente`.
      turnoId: null,

      // ── EL CANDADO DE LA CAJA (0.3.8, diseño 04-dic §3) ──────────────────
      // En la caja la sesión del aparato es la del dueño. Con las guardas por
      // quien opera, el cajero que pone su PIN ve lo suyo; pero en cuanto su
      // sesión termina —«Cambiar de persona», su salida en el checador o el
      // cierre del turno— operaría otra vez el dueño, con toda la
      // administración y sin que nadie la pidiera.
      //
      // Por eso el primer PIN que se pone en un aparato ajeno lo deja con
      // candado: al acabar esa sesión la caja se queda en la pantalla del PIN,
      // y «Administración» pide el PIN o la contraseña de alguien con
      // `gestion` (Chris, 04-dic). En el teléfono de cada quien no aplica: la
      // cuenta del aparato es la de la misma persona.
      //
      // Se persiste: recargar la caja no puede ser la forma de quitarlo.
      cajaBloqueada: false,

      // ── EL MODO OPERATIVO (0.3.8, el salvavidas) ─────────────────────────
      // Quien entra con su PIN operativo trabaja con las pantallas de mesero
      // y las capacidades de su puesto (`capacidadesOperativas`). Se entra de
      // dos maneras, y cada una tiene su marca:
      //
      //  · `modoOperativo`: la sesión del PIN de ESTE momento entró con el PIN
      //    operativo, en el checador de un aparato (la caja). Se va con ella.
      //  · `cuentaOperativa`: el aparato entero entró con el PIN operativo de
      //    su dueño, en la pantalla de acceso (su teléfono). Es la cuenta del
      //    aparato, así que dura hasta cerrar sesión: aunque en su teléfono
      //    cheque con su PIN de siempre, sigue en modo operativo.
      modoOperativo: false,
      cuentaOperativa: null,

      enModoOperativo: (persona) => {
        if (!persona) return false;
        const { modoOperativo, empleadoActivo, cuentaOperativa } = get();
        return (
          (modoOperativo && esMismaPersona(persona, empleadoActivo)) ||
          esMismaPersona(persona, cuentaOperativa)
        );
      },

      fijarCuentaOperativa: (cuenta) =>
        set({
          cuentaOperativa: cuenta
            ? { id: cuenta.id, esEmpleado: !!cuenta.esEmpleado }
            : null,
        }),

      abrirSesionEmpleado: (
        empleado,
        { aparatoAjeno = false, operativo = false } = {},
      ) => {
        const turnos = useAppStore.getState().turnos || [];
        const abierto = turnos.find((t) => t.estado === 'abierto');
        set({
          // El checador sólo encuentra gente de `staff`: se marca, para que
          // `esMismaPersona` no la confunda con la fila de `usuarios` del
          // mismo número.
          empleadoActivo: empleado ? { ...empleado, esEmpleado: true } : null,
          horaEntrada: horaBase().toISOString(),
          turnoId: abierto?.id ?? null,
          modoOperativo: !!operativo,
          ...(aparatoAjeno ? { cajaBloqueada: true } : {}),
        });
      },

      desbloquearCaja: () => set({ cajaBloqueada: false }),

      cerrarSesionEmpleado: () => {
        set({
          empleadoActivo: null,
          horaEntrada: null,
          turnoId: null,
          modoOperativo: false,
        });
      },

      // ── LA SESIÓN CADUCA AL CERRAR EL TURNO ─────────────────────────────
      //
      // Decisión de Chris, 01-sep. Hasta ahora la sesión de un aparato no
      // caducaba NUNCA: `horaEntrada` se guardaba y se persistía, y no la leía
      // nadie. Un teléfono que entró una vez seguía dentro semanas después,
      // con el nombre de quien lo abrió, aunque esa persona ya no trabajara
      // ese día.
      //
      // Se cuelga del turno y no de un reloj propio: los turnos ya existen, ya
      // se cierran a mano, y "hasta que cierre la caja" es lo que la gente del
      // local entiende sin que nadie se lo explique.
      //
      // ── LOS DOS CASOS EN QUE NO CADUCA, Y POR QUÉ ───────────────────────
      //
      // 1. Sesión abierta SIN turno abierto (`turnoId` en null): no hay a qué
      //    colgarla al entrar. Caducarla en cuanto alguien cierre un turno
      //    cualquiera echaría a quien entró antes de abrir la caja.
      //
      //    Pero hasta la 0.3.5 eso la dejaba vigente PARA SIEMPRE: el 27-nov
      //    un teléfono seguía dentro con la sesión de una Chef que entró sin
      //    turno (H32). Desde la 0.3.6 se cuelga del primer turno que se
      //    CIERRA DESPUÉS de su entrada, que es el que se abrió con ella
      //    dentro: sigue todo ese turno y sale cuando cierra. Un turno que
      //    cerró antes de que entrara no la toca, y uno sin fecha de cierre
      //    tampoco: no se decide por ausencia (caso 2).
      //
      // 2. El turno no está en la lista cargada. **No se decide por ausencia.**
      //    Al arrancar, la caja hidrata desde Dexie y luego desde Supabase: si
      //    esto devolviera `false` mientras la lista está vacía, cada arranque
      //    echaría a todo el mundo a la pantalla del PIN. Un fallo que además
      //    sólo se vería en el local, con la red lenta.
      sesionVigente: () => {
        const { empleadoActivo, turnoId, horaEntrada } = get();
        if (!empleadoActivo) return false;
        const turnos = useAppStore.getState().turnos || [];

        if (turnoId === null || turnoId === undefined) {
          const desde = instanteUTC(horaEntrada);
          if (desde == null) return true;
          return !turnos.some((t) => {
            const cierre = instanteUTC(t?.fecha_cierre);
            return t?.estado === 'cerrado' && cierre != null && cierre > desde;
          });
        }

        const suyo = turnos.find((t) => String(t.id) === String(turnoId));
        if (!suyo) return true;

        return suyo.estado === 'abierto';
      },

      // ── GUARDIA: ¿puede el empleado acceder a esta ruta? ────────────────
      puedeAcceder: (ruta) => {
        const { empleadoActivo } = get();
        if (!empleadoActivo) return false;
        return puedeVerRuta(capDe(empleadoActivo), ruta);
      },

      // ── GUARDIA: turno activo ────────────────────────────────────────────
      // Lee de useAppStore como fuente única de verdad.
      // turnoActivo ya no se persiste aquí — evita sistema paralelo.
      hayTurnoActivo: () => {
        const { empleadoActivo } = get();
        if (!empleadoActivo) return false;

        if (tieneFlag(capDe(empleadoActivo), 'exento_turno')) return true;

        const turnos = useAppStore.getState().turnos || [];
        return turnos.some((t) => t.estado === 'abierto');
      },

      // ── LA PARED: SIN ENTRADA NO SE OPERA (H54, D2) ──────────────────────
      // Hasta la 0.3.12 la espera y las pantallas de operación sólo miraban si
      // había turno. Quien cierra la caja conserva su sesión (H32), así que el
      // 12-dic el cajero cerró y abrió el turno siguiente sin pasar por el
      // reloj: días operando sin marca de entrada.
      //
      // Se mira con las capacidades del ROL y no con las operativas: el
      // gerente que mesera con su PIN operativo también checa, como en el
      // reloj. Quien no checa (el Admin y el dueño, `checa` en false) nunca
      // queda fuera. Sin persona por PIN no hay a quién pedirle la marca.
      faltaMarca: () => {
        const { empleadoActivo } = get();
        if (!empleadoActivo) return false;
        const cap = getCapacidades(
          getRolEfectivo(empleadoActivo),
          useAppStore.getState().roles_permisos,
        );
        if (cap?.checa === false) return false;
        const asistencias = useAppStore.getState().asistencias || [];
        return !estaDentro(asistencias, empleadoActivo.id);
      },

      // ── HELPER: ruta inicial según capacidades del rol ──────────────────
      getRutaInicial: () => {
        const { empleadoActivo } = get();
        if (!empleadoActivo) return '/checador';
        return capDe(empleadoActivo).ruta_inicial || '/mesas';
      },
    }),
    {
      name: 'session-empleado',
      // Solo persistir sesión del empleado — turno viene de useAppStore
      partialize: (state) => ({
        empleadoActivo: state.empleadoActivo,
        horaEntrada: state.horaEntrada,
        // Sin persistirlo, recargar la pestaña olvidaría a qué turno pertenece
        // la sesión y volvería a durar para siempre.
        turnoId: state.turnoId,
        cajaBloqueada: state.cajaBloqueada,
        modoOperativo: state.modoOperativo,
        cuentaOperativa: state.cuentaOperativa,
      }),
    },
  ),
);
