import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });

// (Proyecto L, tanda 3) El flag 'elevado' vive en roles_permisos.capacidades;
// esta lista queda como FALLBACK para roles base sin fila todavía.
const ELEVADOS_BASE = ['Admin', 'Gerente'];

// ── Rate-limit / lockout ───────────────────────────────────────────────────────
// login-pin es PÚBLICA: no hay identidad para limitar, así que limitamos por IP.
// PIN de 6 dígitos = 10^6 combos → sin freno es fuerza-bruteable. Un escáner desde
// una IP dispara cientos/miles de fallos → lo cortamos; los tropiezos legítimos del
// staff (que comparten la IP del restaurante) rara vez pasan el umbral, y la ventana
// deslizante se auto-sana con el tiempo.
const VENTANA_MIN = 15; // ventana deslizante
const MAX_FALLOS = 10; // fallos por IP en la ventana antes de bloquear
// (Seguridad C1, 17-dic-2026) La IP la puede inventar quien llama, así que
// además hay un tope por local que no depende de la IP.
const MAX_FALLOS_LOCAL = 30; // fallos por local en la ventana antes de bloquear
const ERROR_GENERICO = 'Código o PIN incorrecto.';

// El session_id del access token, para marcar la sesión como operativa.
function sessionIdDe(accessToken: string): string | null {
  try {
    const parte = accessToken.split('.')[1];
    const b64 = parte.replace(/-/g, '+').replace(/_/g, '/');
    const relleno = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(atob(relleno));
    return typeof payload?.session_id === 'string' ? payload.session_id : null;
  } catch {
    return null;
  }
}

// ── La sesión sin contraseña (0.3.9, S1) ──────────────────────────────────
// Hasta la 0.3.8 la cuenta de un operativo tenía la contraseña
// `pin.<PIN>.<id>`, y con la llave pública se podía probar PIN directo contra
// Auth, sin pasar por el límite de esta función. Desde la 0.3.9 esas cuentas
// tienen una contraseña aleatoria que no guarda nadie, y toda entrada por PIN
// abre la sesión con un enlace mágico que se genera y se verifica aquí mismo,
// sin mandar correo. Es el camino que ya usaba el PIN operativo.
async function sesionPorEnlace(
  // deno-lint-ignore no-explicit-any
  admin: any,
  URL: string,
  ANON: string,
  authId: string,
): Promise<{ access_token: string; refresh_token: string } | null> {
  const { data: cuenta, error: errCuenta } = await admin.auth.admin.getUserById(authId);
  const email = cuenta?.user?.email;
  if (errCuenta || !email) return null;

  const { data: enlace, error: errEnlace } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });
  const tokenHash = enlace?.properties?.hashed_token;
  if (errEnlace || !tokenHash) return null;

  const anon = createClient(URL, ANON, { auth: { persistSession: false } });
  const { data: verif, error: errVerif } = await anon.auth.verifyOtp({
    type: 'email',
    token_hash: tokenHash,
  });
  if (errVerif || !verif?.session) return null;
  return {
    access_token: verif.session.access_token,
    refresh_token: verif.session.refresh_token,
  };
}

// ── El PIN operativo (0.3.8) ────────────────────────────────────────────────
// Devuelve `{ ok: respuesta }` si entró o `{ error, status }` si el PIN es de
// alguien que no puede entrar. La persona ya viene resuelta por hash.
//
// POR QUÉ LA SESIÓN DE SU PROPIA CUENTA Y NO UNA SEGUNDA (diseño 04-dic §4)
// Una segunda cuenta de Auth le daría a la persona dos identidades en
// Auditoría y en la RLS de la 0.3.9.
//
// El modo operativo (las pantallas de mesero) lo aplica la app con
// `modo: 'operativo'`; la sesión es la de la persona, con su RLS de siempre.
async function entrarConPinOperativo(
  // deno-lint-ignore no-explicit-any
  admin: any,
  URL: string,
  ANON: string,
  restauranteId: string,
  quien: { tabla: string; id: number },
): Promise<{ ok?: unknown; error?: string; status?: number }> {
  let persona: { id: number; nombre: string; rol: string; auth_id: string | null } | null = null;
  const esEmpleado = quien.tabla === 'staff';
  if (esEmpleado) {
    const { data: s } = await admin
      .from('staff')
      .select('id, nombre, rol, auth_id, activo')
      .eq('restaurante_id', restauranteId)
      .eq('id', quien.id)
      .maybeSingle();
    if (!s) return { error: 'PIN incorrecto.', status: 401 };
    // Al darlo de baja, su PIN operativo deja de servir con él (Chris, 04-dic).
    if (s.activo === false) return { error: 'Empleado inactivo.', status: 403 };
    persona = s;
  } else {
    const { data: u } = await admin
      .from('usuarios')
      .select('id, nombre, rol, auth_id')
      .eq('restaurante_id', restauranteId)
      .eq('id', quien.id)
      .maybeSingle();
    if (!u) return { error: 'PIN incorrecto.', status: 401 };
    persona = u;
  }
  if (!persona?.auth_id) {
    return { error: 'La cuenta no está activada. Pide al administrador darla de alta.', status: 409 };
  }

  const sesion = await sesionPorEnlace(admin, URL, ANON, persona.auth_id);
  if (!sesion) return { error: 'No se pudo iniciar sesión.', status: 401 };

  // (Seguridad C1, 17-dic-2026) Esta sesión es operativa: la base le da
  // permisos de Mesero aunque la cuenta sea del dueño o de un Admin. Si no se
  // puede marcar, no se entrega la sesión.
  const sessionId = sessionIdDe(sesion.access_token);
  const { error: errMarca } = sessionId
    ? await admin
        .from('sesiones_operativas')
        .insert({ session_id: sessionId, restaurante_id: restauranteId })
    : { error: new Error('sin session_id') };
  if (errMarca) {
    try {
      await admin.auth.admin.signOut(sesion.access_token, 'local');
    } catch {
      /* noop */
    }
    return { error: 'No se pudo iniciar sesión.', status: 500 };
  }

  // ¿Checa? El dueño y el Admin no (D12). Ausente cuenta como que sí, como en
  // la app; y el dueño (sin fila de staff) tampoco, aunque su rol no lo diga.
  const { data: filaRol } = await admin
    .from('roles_permisos')
    .select('capacidades')
    .eq('restaurante_id', restauranteId)
    .eq('rol', persona.rol)
    .maybeSingle();
  const checa = esEmpleado && filaRol?.capacidades?.checa !== false;

  return {
    ok: {
      ok: true,
      modo: 'operativo',
      empleado: { id: persona.id, nombre: persona.nombre, rol: persona.rol, esEmpleado, checa },
      session: sesion,
    },
  };
}

// Llaves (25-dic, 0.3.15): Supabase retira anon y service_role a inicios de
// 2027. Se usa la llave nueva (SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS,
// un JSON por nombre; la nuestra es `default`) si el proyecto la tiene, y si
// no, la vieja. Así la misma función sirve antes y después de apagar las
// viejas. Es el patrón que Chris dejó en las funciones `-verde` el 17-dic.
const llave = (nuevas: string, vieja: string): string => {
  try {
    const v = JSON.parse(Deno.env.get(nuevas) ?? '{}')?.default;
    if (typeof v === 'string' && v) return v;
  } catch {
    /* sin llaves nuevas todavía */
  }
  return Deno.env.get(vieja)!;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const URL = Deno.env.get('SUPABASE_URL')!;
    const SERVICE = llave('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
    const ANON = llave('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');

    const { codigo, pin } = await req.json();
    if (!codigo || !pin) return json({ error: 'Faltan código de restaurante o PIN.' }, 400);

    const admin = createClient(URL, SERVICE, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // IP del cliente. (Seguridad C1) Primero la que pone Cloudflare, que quien
    // llama no puede elegir; x-forwarded-for queda al final.
    const ip =
      (req.headers.get('cf-connecting-ip') || '').trim() ||
      (req.headers.get('x-real-ip') || '').trim() ||
      (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
      'desconocida';

    const desdeISO = new Date(Date.now() - VENTANA_MIN * 60_000).toISOString();

    // Registra un intento y poda de esta IP lo más viejo que la ventana (mantiene
    // la tabla acotada sin depender de un cron).
    const registrarIntento = async (restauranteId: string | null, exito: boolean) => {
      try {
        await admin
          .from('login_intentos')
          .insert({ restaurante_id: restauranteId, ip, exito });
        await admin.from('login_intentos').delete().eq('ip', ip).lt('created_at', desdeISO);
      } catch {
        /* el rate-limit no debe tumbar el login si la tabla falla */
      }
    };

    const limpiarFallos = async () => {
      try {
        await admin
          .from('login_intentos')
          .delete()
          .eq('ip', ip)
          .eq('exito', false)
          .gte('created_at', desdeISO);
      } catch {
        /* noop */
      }
    };

    // 0. Throttle por IP ANTES de tocar nada. NO registramos el intento bloqueado
    //    (así la ventana puede vencer en lugar de renovarse en cada golpe).
    const { count } = await admin
      .from('login_intentos')
      .select('id', { count: 'exact', head: true })
      .eq('ip', ip)
      .eq('exito', false)
      .gte('created_at', desdeISO);
    if ((count ?? 0) >= MAX_FALLOS) {
      return json(
        { error: 'Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.' },
        429,
      );
    }

    // 1. Resolver tenant por código (case-insensitive).
    const codigoNorm = String(codigo).trim().toUpperCase();
    const { data: rest } = await admin
      .from('restaurantes')
      .select('id, nombre')
      .ilike('codigo', codigoNorm)
      .maybeSingle();
    if (!rest) {
      await registrarIntento(null, false);
      return json({ error: ERROR_GENERICO }, 401);
    }

    // 1b. (Seguridad C1) Tope por local, sin importar la IP.
    const { count: fallosLocal } = await admin
      .from('login_intentos')
      .select('id', { count: 'exact', head: true })
      .eq('restaurante_id', rest.id)
      .eq('exito', false)
      .gte('created_at', desdeISO);
    if ((fallosLocal ?? 0) >= MAX_FALLOS_LOCAL) {
      return json(
        { error: 'Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.' },
        429,
      );
    }

    // 2. ¿De quién es este PIN en este local? Por hash (0.3.9): la base ya no
    //    compara el PIN en claro. `buscar_pin_servidor` sólo la ejecuta
    //    service_role.
    const { data: hallados, error: errBusca } = await admin.rpc('buscar_pin_servidor', {
      p_restaurante: rest.id,
      p_pin: String(pin),
    });
    if (errBusca) return json({ error: 'No se pudo iniciar sesión.' }, 500);
    const quien = Array.isArray(hallados) ? hallados[0] : null;
    if (!quien) {
      await registrarIntento(rest.id, false);
      return json({ error: ERROR_GENERICO }, 401);
    }

    // 2b. EL PIN OPERATIVO (0.3.8, el salvavidas). El dueño, el gerente y los
    //     cargos administrativos que operan tienen un segundo PIN con el que
    //     entran a las pantallas de mesero.
    if (quien.tipo === 'operativo') {
      const operativo = await entrarConPinOperativo(admin, URL, ANON, rest.id, quien);
      if (operativo.error) {
        await registrarIntento(rest.id, false);
        return json({ error: operativo.error }, operativo.status);
      }
      await limpiarFallos();
      await registrarIntento(rest.id, true);
      return json(operativo.ok);
    }

    const { data: staff } = await admin
      .from('staff')
      .select('id, nombre, rol, auth_id, activo')
      .eq('restaurante_id', rest.id)
      .eq('id', quien.id)
      .maybeSingle();
    if (!staff) {
      await registrarIntento(rest.id, false);
      return json({ error: 'PIN incorrecto.' }, 401);
    }
    if (staff.activo === false) {
      await registrarIntento(rest.id, false);
      return json({ error: 'Empleado inactivo.' }, 403);
    }

    // 3. Roles ELEVADOS entran con contraseña, no por PIN. El flag es
    //    data-driven (roles_permisos.capacidades.elevado) con fallback a la
    //    base histórica — así los roles libres del tenant también aplican.
    const { data: filaRol } = await admin
      .from('roles_permisos')
      .select('capacidades')
      .eq('restaurante_id', rest.id)
      .eq('rol', staff.rol)
      .maybeSingle();
    const flagElevado = filaRol?.capacidades?.elevado;
    const esElevado =
      typeof flagElevado === 'boolean'
        ? flagElevado
        : ELEVADOS_BASE.includes(staff.rol);
    if (esElevado) {
      // (Seguridad C1) Mismo mensaje que un PIN equivocado, para no confirmar
      // que el PIN existe.
      await registrarIntento(rest.id, false);
      return json({ error: ERROR_GENERICO }, 401);
    }

    // 4. La cuenta debe estar activada (el alta ya corrió).
    if (!staff.auth_id) {
      await registrarIntento(rest.id, false);
      return json({ error: 'La cuenta del empleado no está activada. Pide al administrador darlo de alta.' }, 409);
    }

    // 5. Abrir la sesión por enlace (S1): la contraseña no sale del PIN.
    const sesion = await sesionPorEnlace(admin, URL, ANON, staff.auth_id);
    if (!sesion) {
      await registrarIntento(rest.id, false);
      return json({ error: 'No se pudo iniciar sesión. Verifica con el administrador.' }, 401);
    }

    // 6. Éxito: limpiar los fallos recientes de esta IP (resetea el contador para
    //    quien tropezó y luego acertó) y registrar el éxito.
    await limpiarFallos();
    await registrarIntento(rest.id, true);

    return json({
      ok: true,
      empleado: { id: staff.id, nombre: staff.nombre, rol: staff.rol },
      session: sesion,
    });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
