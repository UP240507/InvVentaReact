// 99 · El tope de intentos por local en login-pin (C1, 17-dic; en el repo
// desde la 0.3.15 con la v16).
//
// login-pin frenaba sólo por IP: 10 fallos en 15 minutos. Pero la IP la puede
// inventar quien llama, así que con una IP distinta en cada intento no había
// freno. Desde C1 también hay un tope por local: 30 fallos en 15 minutos, sin
// importar la IP.
//
// Va AL FINAL A PROPÓSITO (por eso el 99): deja al local frenado 15 minutos
// para cualquier entrada por PIN. Ningún flujo puede ir después de éste.
import { test, expect } from '@playwright/test';

const URL_BASE = globalThis.process?.env?.VITE_SUPABASE_URL;
const LLAVE = globalThis.process?.env?.VITE_SUPABASE_KEY;
const CODIGO = globalThis.process?.env?.E2E_CODIGO;

// Un PIN que no es de nadie en la base local.
const PIN_DE_NADIE = '000009';

async function intento(ip) {
  const r = await fetch(`${URL_BASE}/functions/v1/login-pin`, {
    method: 'POST',
    headers: {
      apikey: LLAVE,
      Authorization: `Bearer ${LLAVE}`,
      'Content-Type': 'application/json',
      // login-pin toma esta cabecera primero; aquí la inventamos, que es
      // justo lo que haría quien quiere esquivar el freno por IP.
      'cf-connecting-ip': ip,
    },
    body: JSON.stringify({ codigo: CODIGO, pin: PIN_DE_NADIE }),
  });
  return { status: r.status, cuerpo: await r.json() };
}

test.setTimeout(120_000);

test('30 fallos en el local frenan aunque cada uno venga de otra IP', async () => {
  for (let i = 1; i <= 30; i += 1) {
    const r = await intento(`198.51.100.${i}`);
    expect(r.status, `intento ${i}`).toBe(401);
    expect(r.cuerpo.error).toBe('Código o PIN incorrecto.');
  }
  // El 31, desde una IP que nunca ha fallado.
  const frenado = await intento('203.0.113.7');
  expect(frenado.status).toBe(429);
  expect(frenado.cuerpo.error).toMatch(/Demasiados intentos/);
});
