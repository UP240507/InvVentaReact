// La llave que va dentro del compilado (0.3.15, llaves nuevas de Supabase).
//
// Supabase retira las llaves viejas (`anon`, un JWT que empieza con `eyJ`) a
// inicios de 2027. Una versión compilada con la vieja deja de conectarse ese
// día, y no hay forma de arreglarla sin instalar otra. Por eso el compilado se
// niega a salir con un JWT: la llave tiene que ser la publicable
// (`sb_publishable_…`). Decidido por Chris el 25-dic (D3).

/** Devuelve el motivo para no compilar, o `null` si la llave sirve. */
export function motivoContraLaLlave(llave) {
  const v = String(llave ?? '')
    .trim()
    .replace(/^["']|["']$/g, '');
  if (!v) return 'Falta VITE_SUPABASE_KEY.';
  if (v.startsWith('eyJ')) {
    return (
      'VITE_SUPABASE_KEY es la llave vieja (anon, un JWT). Supabase la retira a ' +
      'inicios de 2027: usa la publicable (sb_publishable_…), en Supabase > ' +
      'Settings > API Keys.'
    );
  }
  return null;
}

/** Plugin de Vite: sólo al compilar, nunca en `vite dev` ni en las pruebas. */
export function llaveDeLaApp() {
  return {
    name: 'invventa-llave-de-la-app',
    apply: 'build',
    configResolved(config) {
      const motivo = motivoContraLaLlave(config.env?.VITE_SUPABASE_KEY);
      if (motivo) throw new Error(`No se compila: ${motivo}`);
    },
  };
}
