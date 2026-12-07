// Ids de cliente que la base acepta como uuid, también en el teléfono (H51).
//
// El teléfono abre la app por http://192.168.x.x:3000, que no es un contexto
// seguro, y ahí el navegador no expone `crypto.randomUUID`. El respaldo que
// había (`${Date.now()}-${hex}`) no es uuid: la base contestaba 22P02 y la
// tarea moría en la cola. Medido en la barrida de la 0.3.10 (07-dic): un turno
// abierto desde el teléfono del cajero nunca llegó a la base.
//
// `crypto.getRandomValues` sí existe sin https. Math.random queda sólo para un
// entorno sin `crypto`, que hoy no hay: el id sale con forma de uuid igual.
//
// Sin imports a propósito: lo usa useAppStore (ver H48).

const HEX = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, '0'),
);

function bytesAlAzar(c) {
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') return c.getRandomValues(b);
  for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  return b;
}

/** Un uuid v4. `c` es el `crypto` del navegador; se pasa en las pruebas. */
export function nuevoUuid(c = globalThis.crypto) {
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const b = bytesAlAzar(c);
  b[6] = (b[6] & 0x0f) | 0x40; // versión 4
  b[8] = (b[8] & 0x3f) | 0x80; // variante RFC 4122
  const h = Array.from(b, (x) => HEX[x]);
  return (
    h.slice(0, 4).join('') +
    '-' +
    h.slice(4, 6).join('') +
    '-' +
    h.slice(6, 8).join('') +
    '-' +
    h.slice(8, 10).join('') +
    '-' +
    h.slice(10, 16).join('')
  );
}
