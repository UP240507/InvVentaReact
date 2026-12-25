// El nombre de un cliente no puede ser el respaldo de otro (H47). Hasta la
// 0.3.15, un local sin `nombre_empresa` le mandaba a su proveedor un pedido
// firmado por "AZUL Restaurante", y su reloj checador lo saludaba igual.
import { it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(import.meta.dirname, '..');

it('ninguna pantalla usa "AZUL" como nombre de respaldo', () => {
  const malos = fs
    .readdirSync(RAIZ, { recursive: true })
    .filter((f) => /\.jsx?$/.test(f) && !/\.test\.jsx?$/.test(f))
    .filter((f) =>
      /(\|\||\?\?)\s*['"`]AZUL/.test(
        fs.readFileSync(path.join(RAIZ, f), 'utf8'),
      ),
    );
  expect(malos).toEqual([]);
});
