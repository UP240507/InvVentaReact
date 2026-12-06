// El id de la sesión de Auth que va dentro del token (H32, 0.3.10).
//
// La base corta sesiones, no usuarios: el mismo mesero puede tener su
// teléfono y otro aparato, y la caja del dueño no cae con su teléfono. Para
// registrar la caja o decirle al hub qué sesión revocar hace falta ese id, y
// viaja en el claim `session_id` del JWT.
//
// Leer el token aquí no es verificarlo: eso lo hace la base. Un token
// manipulado sólo consigue registrar una sesión que la RLS no le va a dejar.
export function sesionDeToken(token) {
  if (typeof token !== 'string') return null;
  const partes = token.split('.');
  if (partes.length < 2) return null;
  try {
    const b64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
    const relleno = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const cuerpo = JSON.parse(atob(relleno));
    const id = cuerpo?.session_id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}
