/**
 * Ayuda.js — cómo se hace cada cosa, dicho en pasos cortos.
 *
 * Chris, 31-dic: «son muchas funciones que a lo mejor en una capacitación se
 * pueden olvidar». Va escrita dentro de la app y no en una página aparte: así
 * abre sin internet y se actualiza con la misma versión que explica.
 *
 * ── LO QUE VA ENTRE COMILLAS ES UN BOTÓN DE VERDAD ────────────────────────
 * `Ayuda.test.js` busca cada texto entre comillas en las pantallas que la
 * tarea recorre. Si alguien renombra un botón y no cambia la ayuda, la prueba
 * falla. Por eso las comillas se usan SÓLO para nombrar lo que se lee en la
 * pantalla. Lo que no detecta es un paso que cambió de orden.
 *
 * ── POR QUÉ UN PASO PUEDE TRAER DOS TEXTOS ──────────────────────────────────
 * `{ pc, tel }`: hay cosas que no se alcanzan igual con ratón que con el dedo.
 * En La Mesa, traspasar es pasar el cursor por la tarjeta; en el teléfono es
 * tocarla y elegir en la hoja.
 *
 * Contrato de una tarea:
 *   id       fijo; es con el que se recuerda la tarea abierta
 *   titulo   lo que quiere hacer la persona, en sus palabras
 *   pasos    string | { pc, tel }
 *   nota     (opcional) lo que sorprende si nadie te lo dice
 *   si       (opcional) capacidad que hace falta para verla
 *   siNo     (opcional) capacidad que la esconde: hay otra tarea para ese rol
 *   deTodos  (opcional) se ve aunque no se tenga permiso de esa pantalla
 *
 * Puro: sin React, sin stores, sin red.
 */
import { cartaDeRuta } from './Navegacion';
import { normalizar } from './BuscadorGlobal';

export const AYUDA = [
  {
    ruta: '/mesas',
    para: 'Aquí ves qué mesas están libres y cuáles ocupadas, y entras a la cuenta de cada una.',
    colores: [
      { tono: 'ok', texto: 'Libre' },
      { tono: 'danger', texto: 'Ocupada' },
      { tono: 'warn', texto: 'Pidió la cuenta' },
      { tono: 'accent', texto: 'Reservada' },
    ],
    tareas: [
      {
        id: 'mesa-abrir',
        titulo: 'Abrir una mesa y pedir',
        pasos: [
          {
            pc: 'Toca una mesa libre.',
            tel: 'Toca una mesa libre y luego "Abrir en el POS".',
          },
          'Toca los platillos que piden.',
          {
            pc: 'Toca "A Producción". Cada platillo sale en su estación.',
            tel: 'Toca la barra de abajo y luego "A Producción".',
          },
        ],
        nota: 'Si está reservada, primero te pregunta si ya llegó el cliente.',
      },
      {
        id: 'mesa-juntar',
        titulo: 'Juntar dos mesas',
        pasos: [
          {
            pc: 'Toca el botón de la cadena, junto a "Mesa".',
            tel: 'Toca "Juntar", arriba.',
          },
          'Elige las mesas libres. Si una es de otra área, pregunta antes de juntarlas.',
          'Toca "Juntar". Quedan con una sola cuenta.',
        ],
        nota: 'Para deshacerlo, usa "Separar mesas" en la mesa principal. La cuenta se queda en ella.',
      },
      {
        id: 'mesa-cambiar',
        titulo: 'Cambiar a la gente de mesa',
        pasos: [
          {
            pc: 'Pasa el cursor sobre la mesa y toca las dos flechas.',
            tel: 'Toca la mesa y luego "Traspasar cuenta".',
          },
          'Elige a qué mesa se van.',
          'Toca "Seleccionar Todo", o sólo lo que se mueve.',
          'Toca "Ejecutar Traspaso".',
        ],
        nota: 'Lo que sigue en cocina no se puede mover: entrégalo primero. Si la cuenta ya se imprimió, reábrela con PIN en La Caja.',
      },
      {
        id: 'mesa-reservar',
        titulo: 'Reservar una mesa',
        pasos: [
          {
            pc: 'Pasa el cursor sobre una mesa libre y toca el librito.',
            tel: 'Toca una mesa libre y luego "Reservar".',
          },
          'Escribe el nombre y la hora. Los dos son opcionales.',
          'Toca "Reservar".',
        ],
        nota: 'Cuando lleguen, abre la mesa y toca "Sí, ocupar y comandar".',
      },
      {
        id: 'mesa-liberar',
        titulo: 'Liberar una mesa que no pidió nada',
        pasos: [
          {
            pc: 'Llega a la mesa con las flechas del teclado.',
            tel: 'Toca la mesa.',
          },
          'Toca "Liberar mesa".',
        ],
        nota: 'Sólo sale si la mesa está ocupada y no tiene nada en la cuenta ni en cocina.',
      },
      {
        id: 'mesa-recado',
        titulo: 'Avisarle algo al mesero de otra mesa',
        pasos: [
          {
            pc: 'Llega a la mesa con las flechas del teclado y toca "Pasar recado".',
            tel: 'Toca la mesa y luego "Pasar recado".',
          },
          'Elige qué necesita, como "Pide la cuenta" o "Quiere ordenar".',
        ],
        nota: 'Si tu puesto sólo atiende su zona, al tocar la mesa de otro sale directo el recado.',
      },
      {
        id: 'mesa-zonas',
        grupo: 'Del encargado',
        si: 'asigna_zonas',
        titulo: 'Repartir las zonas entre meseros',
        pasos: [
          {
            pc: 'Toca el botón de la persona, junto a "Mesa".',
            tel: 'Toca "Meseros", arriba.',
          },
          'En cada zona, elige quién la atiende.',
          'Toca "Listo".',
        ],
      },
      {
        id: 'mesa-comer',
        grupo: 'Del encargado',
        si: 'asigna_zonas',
        titulo: 'Un mesero se va a comer',
        pasos: [
          {
            pc: 'Toca el botón de la persona, junto a "Mesa".',
            tel: 'Toca "Meseros", arriba.',
          },
          'Abajo, en "Se va a comer", toca su nombre.',
          'Elige quién se queda con sus zonas.',
        ],
        nota: 'Al volver, en el mismo lugar le regresas sus zonas con un toque. Necesita la caja abierta.',
      },
      {
        id: 'mesa-nueva',
        grupo: 'Del encargado',
        si: 'gestion',
        titulo: 'Agregar una mesa',
        pasos: [
          'Toca "Mesa", el botón con el signo de más.',
          'Ponle nombre, cuántas personas caben y su zona.',
          'Toca "Guardar".',
        ],
        nota: 'Si la zona ya existe escrita de otra forma, te pregunta cuál dejar.',
      },
    ],
  },
  {
    ruta: '/pos',
    para: 'Aquí tomas el pedido, lo mandas a cocina o barra y cierras la cuenta.',
    tareas: [
      {
        id: 'caja-mandar',
        titulo: 'Mandar un pedido a cocina',
        pasos: [
          'Entra desde la mesa y toca los platillos.',
          {
            pc: 'Revisa la cuenta a la derecha.',
            tel: 'Toca la barra de abajo para ver la cuenta.',
          },
          'Toca "A Producción".',
        ],
        nota: 'Si te equivocaste, por un momento puedes tocar "Regresar a la comanda" y no se manda.',
      },
      {
        id: 'caja-nota',
        titulo: 'Pedirlo sin cebolla, o de otra forma',
        pasos: [
          'En el renglón del platillo, toca el icono de la hojita.',
          'Elige cómo lo quiere o escribe la nota.',
          'Toca "Guardar cambios".',
        ],
        nota: 'Hazlo antes de mandarlo: la nota va sólo a lo que no ha salido.',
      },
      {
        id: 'caja-entregar',
        titulo: 'Marcar que ya entregaste',
        pasos: [
          'Abre la mesa que dice "Lista para entregar".',
          'Lleva los platillos.',
          'En la ronda, toca "Entregar".',
        ],
        nota: 'Si no se marca, al cobrar avisa que hay comida sin entregar.',
      },
      {
        id: 'caja-cancelar',
        titulo: 'Cancelar algo que ya se mandó',
        pasos: [
          'En la ronda, toca el botón de prohibido.',
          'Elige "Toda la ronda" o cuántas piezas de cada platillo.',
          'Escribe el motivo y di a dónde va: "Se tira" o "Consumo del personal".',
          'Pon el PIN de quien autoriza y toca "Confirmar cancelación".',
        ],
        nota: 'Lo que ya se entregó no se cancela: se queda en la cuenta.',
      },
      {
        id: 'caja-cuenta',
        titulo: 'Llevar la cuenta a la mesa',
        pasos: [
          'Abre la mesa y toca "Pedir Cuenta".',
          'Pon cuántas personas son.',
          'Toca "Imprimir cuenta".',
        ],
        nota: 'Si se perdió el papel, toca "Imprimir copia": no hace falta reabrir la cuenta.',
      },
      {
        id: 'caja-reabrir',
        titulo: 'Pidieron algo más y la cuenta ya salió',
        pasos: [
          'Abre la mesa y toca "Reabrir cuenta".',
          'Pon el PIN de quien autoriza y toca "Reabrir".',
          'Agrega lo que falta y vuelve a pedir la cuenta.',
        ],
      },
      {
        id: 'caja-separar',
        titulo: 'Dar cuentas separadas',
        pasos: [
          'Abre la mesa y toca "Separar cuenta".',
          'Elige qué se lleva este grupo.',
          'Toca "Imprimir su cuenta". Repite con cada grupo.',
        ],
        nota: 'Al pagar, cada cuenta se cobra con "Cobrar esta". El botón sólo sale si el local imprime un solo papel por cuenta.',
      },
      {
        id: 'caja-cobrar',
        grupo: 'Cobrar',
        si: 'cobra',
        titulo: 'Cobrar una mesa',
        pasos: [
          'Abre la mesa y toca "Cerrar Mesa y Cobrar".',
          {
            pc: 'Elige "Efectivo", "Tarjeta" o "Transferencia".',
            tel: 'Elige "Efectivo", "Tarjeta" o "Transfer."',
          },
          'Escribe con cuánto pagan y toca "Añadir Pago", o toca "Pagar Restante" si es exacto.',
          'Toca "Confirmar y Cerrar Cuenta".',
        ],
        nota: 'En efectivo te dice cuánto cambio dar. Si avisa que hay comida sin entregar, entrégala primero o toca "Cobrar igual".',
      },
      {
        id: 'caja-dos-pagos',
        grupo: 'Cobrar',
        si: 'cobra',
        titulo: 'Cobrar una parte con tarjeta y otra en efectivo',
        pasos: [
          'En el cobro, elige la primera forma de pago.',
          'Escribe esa parte y toca "Añadir Pago".',
          'Elige la otra forma de pago y toca "Pagar Restante".',
          'Toca "Confirmar y Cerrar Cuenta".',
        ],
      },
      {
        id: 'caja-descuento',
        grupo: 'Cobrar',
        si: 'cobra',
        titulo: 'Hacer un descuento',
        pasos: [
          'En el cobro, en "Descuento", toca "Agregar".',
          'Elige porcentaje o pesos y escribe cuánto.',
          'Toca "Aplicar descuento". Si tu puesto no lo autoriza, dice "Solicitar autorización" y pide un PIN.',
        ],
        nota: 'Para un solo platillo, usa el icono de porcentaje de su renglón. Ahí también está la cortesía.',
      },
      {
        id: 'caja-llevar',
        grupo: 'Cobrar',
        si: 'cobra',
        titulo: 'Vender sin mesa, para llevar',
        pasos: [
          'Entra a La Caja desde el menú, sin abrir una mesa.',
          'Toca los platillos.',
          'Toca "Cobrar Ticket" y cobra como siempre.',
        ],
      },
      {
        id: 'caja-mandar-a-caja',
        siNo: 'cobra',
        titulo: 'Tomar un pedido para llevar',
        pasos: [
          'Entra a La Caja desde el menú, sin abrir una mesa.',
          'Toca los platillos.',
          'Toca "Mandar a la caja". Ahí lo cobran.',
        ],
      },
    ],
  },
  {
    ruta: '/kds',
    para: 'Aquí ves lo que hay que preparar en tu estación y avisas cuando está listo.',
    tareas: [
      {
        id: 'comal-listo',
        titulo: 'Avisar que una comanda está lista',
        pasos: [
          'Elige tu estación arriba.',
          'Toca cada platillo que termines, o el botón verde de abajo para marcar toda la comanda.',
        ],
        nota: 'Si la marcas muy pronto te pregunta "¿Ya está lista?", por si fue un toque de más.',
      },
      {
        id: 'comal-regresar',
        titulo: 'Marqué una lista por error',
        pasos: [
          'Búscala abajo, en la franja de las listas.',
          'Toca "Regresar".',
        ],
        nota: 'Vuelve a la pantalla como pendiente.',
      },
      {
        id: 'comal-mostrador',
        titulo: 'Entregar un pedido para llevar',
        pasos: [
          'Márcalo listo.',
          'Abajo, en la franja de las listas, toca "Entregar".',
        ],
        nota: 'Los de mesa no traen ese botón: los entrega el mesero.',
      },
      {
        id: 'comal-bloqueado',
        titulo: 'No me deja marcar',
        pasos: [
          'Toca "Desbloquear con PIN".',
          'Pon el PIN de un encargado y toca "Habilitar".',
        ],
        nota: 'Pasa cuando tu puesto no trabaja en esa estación: puede mirar, pero no marcar.',
      },
      {
        id: 'comal-termino',
        titulo: 'Se terminó algo que se cuenta por pieza',
        pasos: [
          {
            pc: 'Toca "Se terminó", arriba.',
            tel: 'Toca el icono de la caja con el signo de menos, arriba.',
          },
          'Elige qué fue y cuántas piezas.',
          'Toca "Dar de baja".',
        ],
        nota: 'Sale sólo si en Ingredientes hay algo marcado para darse de baja así. Si te equivocas, toca "Deshacer".',
      },
      {
        id: 'comal-purgar',
        titulo: 'Quitar comandas que ya no van',
        pasos: [
          'Toca "Purgar", arriba.',
          'Elige las rondas, escribe el motivo y di a dónde va la comida.',
          'Pon el PIN del encargado de área y toca "Purgar" otra vez.',
        ],
        nota: 'Lo que quites sale de la cuenta de su mesa. Lo ya entregado se queda y se cobra.',
      },
    ],
  },
  {
    ruta: '/propinas',
    para: 'Aquí repartes las propinas que se cobraron.',
    tareas: [
      {
        id: 'propinas-repartir',
        titulo: 'Repartir las propinas',
        pasos: [
          'Elige el periodo: el turno, el día o la semana.',
          'Elige cómo: "Equitativo", "Por horas" o "Manual".',
          'Quita la palomita a quien no le toca.',
          'Toca "Registrar y vaciar bote" y luego "Confirmar".',
        ],
        nota: 'Con la caja abierta, lo repartido se resta del efectivo del corte. Un periodo ya repartido no se reparte otra vez.',
      },
    ],
  },
  {
    ruta: '/asistencias',
    para: 'Aquí cada quien marca su entrada y su salida con su PIN.',
    tareas: [
      {
        id: 'reloj-entrada',
        deTodos: true,
        titulo: 'Marcar mi entrada',
        pasos: ['En El Reloj, teclea tu PIN.', 'Toca "Entrada".'],
        nota: 'Si la caja sigue cerrada, tus pantallas se abren en cuanto la abran.',
      },
      {
        id: 'reloj-salida',
        deTodos: true,
        titulo: 'Marcar mi salida',
        pasos: ['En El Reloj, teclea tu PIN.', 'Toca "Salida".'],
        nota: 'Si te vas antes de cumplir tu jornada, pide que la autoricen con PIN.',
      },
      {
        id: 'reloj-quien',
        titulo: 'Ver quién está trabajando',
        pasos: [
          'En El Reloj, toca "Quién está trabajando".',
          'Pon tu PIN de encargado.',
        ],
        nota: 'Ahí mismo se cierra el registro de quien olvidó marcar su salida.',
        si: 'gestion',
      },
    ],
  },
  {
    ruta: '/dashboard',
    para: 'Aquí ves cómo va el día, y desde aquí se abre y se cierra la caja.',
    tareas: [
      {
        id: 'turno-abrir',
        deTodos: true,
        si: 'abre_caja',
        titulo: 'Abrir la caja',
        pasos: [
          'Toca "Abrir turno".',
          'Cuenta el efectivo que hay, por billetes y monedas.',
          'Toca "Iniciar Turno".',
        ],
        nota: 'Mientras la caja esté cerrada, los meseros y la cocina no pueden entrar.',
      },
      {
        id: 'turno-corte',
        deTodos: true,
        si: 'abre_caja',
        titulo: 'Hacer el corte y cerrar la caja',
        pasos: [
          'Cobra las mesas que sigan abiertas: con una pendiente no deja cerrar.',
          {
            pc: 'Toca "Cerrar turno". También está arriba del menú.',
            tel: 'Toca "Cerrar turno".',
          },
          'Cuenta el efectivo del cajón, por billetes y monedas.',
          'Pon el PIN de quien autoriza y toca "Confirmar Cierre".',
        ],
        nota: 'Al cerrar, los teléfonos salen solos y hay que volver a entrar en el turno que sigue.',
      },
      {
        id: 'turno-cajon',
        deTodos: true,
        si: 'abre_cajon',
        titulo: 'Abrir el cajón sin cobrar',
        pasos: ['Toca "Abrir cajón", en La Tabla.', 'Pon tu PIN.'],
        nota: 'Queda registrado quién lo abrió.',
      },
    ],
  },
];

/** El texto del paso para este aparato. */
export const textoDePaso = (paso, acoplado) =>
  typeof paso === 'string' ? paso : acoplado ? paso.pc : paso.tel;

const limpia = (ruta) => (ruta || '').replace(/\/+$/, '') || '/';

/**
 * Las pantallas con ayuda que le tocan a esta persona, cada una con sus tareas.
 * Mismo criterio que el menú: no se explica lo que no se puede abrir.
 *
 * @param {(ruta: string) => boolean} puedeVerRuta
 * @param {(flag: string) => boolean} flag
 */
export function ayudaVisible(puedeVerRuta, flag) {
  return AYUDA.map((p) => {
    const entra = puedeVerRuta(p.ruta);
    const carta = cartaDeRuta(p.ruta);
    return {
      ...p,
      nombre: carta?.nombre || '',
      modulo: carta?.modulo || '',
      entra,
      tareas: p.tareas.filter(
        (t) =>
          (entra || t.deTodos) &&
          (!t.si || flag(t.si)) &&
          (!t.siNo || !flag(t.siNo)),
      ),
    };
  }).filter((p) => p.tareas.length > 0);
}

/** La ayuda de la pantalla donde está la persona, o `null` si no hay. */
export const ayudaDe = (visibles, ruta) =>
  visibles.find((p) => p.entra && p.ruta === limpia(ruta)) || null;

/** Sus tareas, juntas por grupo y en el orden en que están escritas. */
export function porGrupo(tareas) {
  const grupos = [];
  for (const t of tareas) {
    const titulo = t.grupo || '';
    const g = grupos.find((x) => x.titulo === titulo);
    if (g) g.tareas.push(t);
    else grupos.push({ titulo, tareas: [t] });
  }
  return grupos;
}

export function buscarTarea(visibles, id) {
  for (const pantalla of visibles) {
    const tarea = pantalla.tareas.find((t) => t.id === id);
    if (tarea) return { tarea, pantalla };
  }
  return null;
}

/**
 * Busca en toda la ayuda, sin importar acentos. Tienen que estar todas las
 * palabras, en cualquier orden. Primero lo que acierta en el título y, dentro
 * de eso, lo de la pantalla donde está la persona.
 */
export function buscarAyuda(visibles, consulta, ruta) {
  const palabras = normalizar(consulta).split(/\s+/).filter(Boolean);
  if (!palabras.length) return [];
  const tiene = (texto) => palabras.every((w) => texto.includes(w));
  return visibles
    .flatMap((pantalla) =>
      pantalla.tareas.map((tarea) => {
        const titulo = normalizar(tarea.titulo);
        const todo = normalizar(
          [
            tarea.titulo,
            pantalla.nombre,
            pantalla.modulo,
            ...tarea.pasos.flatMap((p) =>
              typeof p === 'string' ? [p] : [p.pc, p.tel],
            ),
            tarea.nota || '',
          ].join(' '),
        );
        const aqui = pantalla.ruta === limpia(ruta) ? 0 : 1;
        return {
          tarea,
          pantalla,
          acierta: tiene(todo),
          peso: (tiene(titulo) ? 0 : 2) + aqui,
        };
      }),
    )
    .filter((r) => r.acierta)
    .sort((a, b) => a.peso - b.peso);
}
