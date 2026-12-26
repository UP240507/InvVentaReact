// src/test/setup-dom.js
//
// Lo que sólo necesitan las pruebas que renderizan (proyecto «pantalla» de
// vitest.config.js): los matchers del DOM y desmontar después de cada prueba.
// Las de lógica no lo cargan: importar Testing Library arrastra react-dom en
// cada fichero aislado, y ahí no se renderiza nada.
import '@testing-library/jest-dom';
import { afterEach, vi } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

afterEach(() => {
  cleanup();
});

// Un segundo, que es lo que espera Testing Library, va justo en la máquina de
// Chris con la suite entera: `PosScreen.integration` falló el 26-dic y pasó
// ocho minutos después con el mismo código. Esperar más no
// esconde nada: lo que no aparece sigue fallando, sólo que más tarde.
configure({ asyncUtilTimeout: 5_000 });

// ── LA CAJA DE MENTIRA (0.3.9) ──────────────────────────────────────────────
// Desde la 0.3.9 el aparato ya no compara PIN: pregunta a la caja (o a la
// base) de quién es (`src/api/verificarPin.js`). Las pruebas de pantalla
// siguen describiendo a la gente con su PIN en la ficha (`pin`, `pin_acceso`,
// `pin_operativo`), porque es lo legible: «Sairi, 9876». Aquí se hace de caja
// con esas fichas, para que cada pantalla se pruebe por lo que hace con la
// respuesta y no por cómo se pregunta. El camino real (hub, base, freno) lo
// prueba `src/api/verificarPin.test.js`, que es de lógica y no carga esto.
// Una prueba que quiera otra respuesta mockea `api/verificarPin` en su fichero.
vi.mock('../api/verificarPin', async () => {
  const { useAppStore } = await import('../store/useAppStore');
  class PinFrenado extends Error {
    constructor(segundos) {
      super(`Demasiados intentos. Espera ${segundos} segundos.`);
      this.name = 'PinFrenado';
      this.segundos = segundos;
    }
  }
  const verificarPin = async (pin) => {
    const p = String(pin ?? '').trim();
    if (p.length < 4) return null;
    const app = useAppStore?.getState?.() || {};
    for (const s of app.staff || []) {
      if (s.pin === p || s.pin_acceso === p)
        return { tabla: 'staff', id: s.id, tipo: 'acceso' };
      if (s.pin_operativo === p)
        return { tabla: 'staff', id: s.id, tipo: 'operativo' };
    }
    for (const u of app.usuarios || []) {
      if (u.pin_operativo === p)
        return { tabla: 'usuarios', id: u.id, tipo: 'operativo' };
    }
    return null;
  };
  return { PinFrenado, verificarPin };
});
