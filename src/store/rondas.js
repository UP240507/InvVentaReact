/**
 * rondas.js — lo que se le hace a una ronda ya mandada (0.3.21).
 *
 * Regresar, cancelar y purgar son la misma operación: sacar unidades de la
 * ronda, de la cuenta de su mesa y decir qué pasó con sus insumos. La cocina y
 * La Caja la llaman desde aquí para que no haya dos formas de tirar comida.
 *
 * Las cuentas viven en `lib/Rondas.js`; aquí sólo se guarda y se avisa.
 */
import { useAppStore } from './useAppStore';
import { useSyncStore } from './useSyncStore';
import { cancelarRondasEnMesas } from '../lib/Entregas';
import { horaBaseMs } from '../lib/Reloj';
import {
  llegoAEstacion,
  quitarDeRonda,
  rondaTerminada,
  salioEnPapel,
  sigueEnPantalla,
} from '../lib/Rondas';

const texto = (nombres) =>
  nombres.map((n) => `${n.unidades}x ${n.nombre}`).join(', ');

// Una ronda sin internet espera dos segundos antes de salir en papel. Si en ese
// rato se regresó, el papel ya no tiene que salir.
const regresadas = new Set();
export const seRegreso = (id) => regresadas.has(String(id));

/** Guarda las rondas en la base y en la pantalla. */
export function guardarRondas(rondas) {
  const nuevas = new Map(rondas.map((r) => [String(r.id), r]));
  const { enqueueAction } = useSyncStore.getState();
  rondas.forEach((r) => enqueueAction('comandas', 'upsert', r));
  useAppStore.setState((prev) => ({
    comandas_activas: (prev.comandas_activas || [])
      .map((c) => nuevas.get(String(c.id)) ?? c)
      .filter((c) => c.estado !== 'cancelada' || sigueEnPantalla(c)),
  }));
}

/**
 * Saca unidades de una o varias rondas.
 *
 * @param {object[]} elegidas
 * @param {object}   datos
 *   `pedido`   `{ [linea]: unidades }`; sin él, la ronda entera
 *   `motivo`, `quien` (nombre, para el rastro)
 *   `destino`  'Merma' | 'Consumo del personal'; sin él, el insumo regresa
 *   `enEstacion` lo hace la propia estación: a ella no hay que avisarle
 * @returns {{salio:Array<{mesa:string, texto:string}>, texto:string, sinInsumos:boolean, impresas:object[]}}
 *   `impresas`: mesas que ya tenían la cuenta en papel
 */
export function sacarDeRondas(elegidas, datos) {
  const { pedido = null, motivo, destino = null, quien } = datos;
  const estado = useAppStore.getState();
  const { configuracion } = estado;
  const modo = configuracion?.imprimir_comandas;
  const ahora = horaBaseMs();
  const suyas = new Set(elegidas.map((c) => String(c.id)));

  const vivas = new Map(
    (estado.comandas_activas || []).map((c) => [String(c.id), c]),
  );
  const cambiadas = new Map();
  const salidas = [];
  const nombres = [];
  let sinInsumos = false;

  for (const { id } of elegidas) {
    const comanda = vivas.get(String(id));
    // Otro aparato la terminó, o era la otra parte de un paquete que ya salió.
    if (!comanda || rondaTerminada(comanda)) continue;
    const r = quitarDeRonda(comanda, [...vivas.values()], pedido, {
      motivo,
      destino,
      quien,
    });
    if (r.rondas.length === 0) continue;
    for (const ronda of r.rondas) {
      const propia = datos.enEstacion && suyas.has(String(ronda.id));
      const enPapel = !propia && salioEnPapel(ronda, modo, ahora);
      const vista = !propia && llegoAEstacion(ronda, modo, ahora) !== null;
      const nueva = {
        ...ronda,
        // Lo que se regresa en el minuto desaparece de la pantalla sin más.
        cancelacion_por_ver:
          !!ronda.cancelacion_por_ver || (vista && !datos.regreso),
        cancelacion_por_confirmar: !!ronda.cancelacion_por_confirmar || enPapel,
      };
      vivas.set(String(nueva.id), nueva);
      cambiadas.set(String(nueva.id), nueva);
      if (datos.regreso) regresadas.add(String(nueva.id));
      if (enPapel) imprimirCancelacion(nueva, configuracion);
    }
    salidas.push({ ...r.salen, mesa_id: comanda.mesa_id });
    nombres.push(...r.nombres);
    // De aparatos anteriores a la 0.3.21 no se sabe qué consumió: no se
    // inventa, y queda dicho en Auditoría.
    sinInsumos ||= r.sinInsumos;
    void useSyncStore.getState().moverInsumos?.({
      insumos: r.insumos,
      origen: `${comanda.id}::${datos.regreso ? 'regresa' : 'cancela'}::${ahora}`,
      destino,
      referencia: `${datos.regreso ? 'Regresada' : 'Cancelada'}: ${comanda.folio || comanda.id}`,
      usuario: quien,
    });
  }

  // La cuenta: sale lo que no se entregó, y sólo de su mesa.
  const cambios = cancelarRondasEnMesas(estado.mesas || [], salidas, {
    ivaRate: Number(estado.getIva?.() ?? 0.16),
    preciosIncluyenIva: configuracion?.precios_incluyen_iva ?? true,
  });
  cambios.forEach(({ mesa }) =>
    useSyncStore.getState().enqueueAction('mesas', 'upsert', mesa),
  );
  if (cambios.length > 0)
    useAppStore.setState((prev) => ({
      mesas: (prev.mesas || []).map(
        (m) =>
          cambios.find((x) => String(x.mesa.id) === String(m.id))?.mesa ?? m,
      ),
    }));
  guardarRondas([...cambiadas.values()]);

  return {
    texto: texto(nombres),
    salio: cambios.map(({ mesa, quitadas }) => ({
      mesa: mesa.nombre,
      texto: texto(quitadas),
    })),
    sinInsumos,
    impresas: cambios.filter((x) => x.cuentaImpresa).map((x) => x.mesa),
  };
}

function imprimirCancelacion(ronda, configuracion) {
  const hora = (ronda.items || [])
    .flatMap((it) => (it.canceladas || []).map((c) => c.hora))
    .sort()
    .at(-1);
  // Se importa al usarse: el transporte de la caja no hace falta para nada más.
  void import('../lib/Hub')
    .then((hub) => hub.enviarCancelacion(ronda, hora, configuracion))
    .then((r) => {
      if (!r?.ok && r?.total > 0)
        useAppStore
          .getState()
          .showToast(
            'El papel de lo cancelado no salió: avísalo en la estación.',
            'warning',
          );
    })
    .catch(() => {});
}

/** La estación ya vio lo cancelado, o el mesero ya fue a confirmarlo. */
export function contestarCancelacion(comanda, campo) {
  guardarRondas([{ ...comanda, [campo]: false }]);
}
