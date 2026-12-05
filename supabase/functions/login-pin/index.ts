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

// ── El PIN operativo (0.3.8) ────────────────────────────────────────────────
// Devuelve `{ ok: respuesta }` si entró, `{ error, status }` si el PIN es de
// alguien que no puede entrar, o `{}` si el PIN no es operativo de nadie.
//
// POR QUÉ LA SESIÓN DE SU PROPIA CUENTA Y NO UNA SEGUNDA (diseño 04-dic §4)
// Una segunda cuenta de Auth le daría a la persona dos identidades en
// Auditoría y en la RLS de la 0.3.9. Los elevados tienen correo y contraseña
// reales, así que no hay contraseña que derivar del PIN como con los
// operativos: la sesión se abre con un enlace mágico que se genera y se
// verifica aquí mismo, sin mandar correo.
//
// El modo operativo (las pantallas de mesero) lo aplica la app con
// `modo: 'operativo'`; la sesión es la de la persona, con su RLS de siempre.
async function entrarConPinOperativo(
  // deno-lint-ignore no-explicit-any
  admin: any,
  URL: string,
  ANON: string,
  restauranteId: string,
  pin: string,
): Promise<{ ok?: unknown; error?: string; status?: number }> {
  const { data: s } = await admin
    .from('staff')
    .select('id, nombre, rol, auth_id, activo')
    .eq('restaurante_id', restauranteId)
    .eq('pin_operativo', pin)
    .maybeSingle();
  let persona: { id: number; nombre: string; rol: string; auth_id: string | null } | null = null;
  let esEmpleado = false;
  if (s) {
    // Al darlo de baja, su PIN operativo deja de servir con él (Chris, 04-dic).
    if (s.activo === false) return { error: 'Empleado inactivo.', status: 403 };
    persona = s;
    esEmpleado = true;
  } else {
    const { data: u } = await admin
      .from('usuarios')
      .select('id, nombre, rol, auth_id')
      .eq('restaurante_id', restauranteId)
      .eq('pin_operativo', pin)
      .maybeSingle();
    if (!u) return {};
    persona = u;
  }
  if (!persona?.auth_id) {
    return { error: 'La cuenta no está activada. Pide al administrador darla de alta.', status: 409 };
  }

  const { data: cuenta, error: errCuenta } = await admin.auth.admin.getUserById(persona.auth_id);
  const email = cuenta?.user?.email;
  if (errCuenta || !email) return { error: 'No se pudo iniciar sesión.', status: 401 };

  const { data: enlace, error: errEnlace } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });
  const tokenHash = enlace?.properties?.hashed_token;
  if (errEnlace || !tokenHash) return { error: 'No se pudo iniciar sesión.', status: 401 };

  const anon = createClient(URL, ANON, { auth: { persistSession: false } });
  const { data: verif, error: errVerif } = await anon.auth.verifyOtp({
    type: 'email',
    token_hash: tokenHash,
  });
  if (errVerif || !verif?.session) return { error: 'No se pudo iniciar sesión.', status: 401 };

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
      session: {
        access_token: verif.session.access_token,
        refresh_token: verif.session.refresh_token,
      },
    },
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const URL = Deno.env.get('SUPABASE_URL')!;
    const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;

    const { codigo, pin } = await req.json();
    if (!codigo || !pin) return json({ error: 'Faltan código de restaurante o PIN.' }, 400);

    const admin = createClient(URL, SERVICE, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // IP del cliente (detrás del proxy de Supabase).
    const ip =
      (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
      req.headers.get('x-real-ip') ||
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
      return json({ error: 'Código de restaurante inválido.' }, 404);
    }

    // 2. Buscar staff por (restaurante_id, pin) — único por índice 026.
    const { data: staff } = await admin
      .from('staff')
      .select('id, nombre, rol, auth_id, activo')
      .eq('restaurante_id', rest.id)
      .eq('pin', String(pin))
      .maybeSingle();
    if (!staff) {
      // 2b. EL PIN OPERATIVO (0.3.8, el salvavidas). El dueño, el gerente y los
      //     cargos administrativos que operan tienen un segundo PIN con el que
      //     entran a las pantallas de mesero. La base garantiza que no
      //     coincide con el PIN de nadie (disparador `verificar_pin_operativo`),
      //     así que buscarlo después del normal no esconde a nadie.
      const operativo = await entrarConPinOperativo(admin, URL, ANON, rest.id, String(pin));
      if (operativo.error) {
        await registrarIntento(rest.id, false);
        return json({ error: operativo.error }, operativo.status);
      }
      if (operativo.ok) {
        await limpiarFallos();
        await registrarIntento(rest.id, true);
        return json(operativo.ok);
      }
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
      await registrarIntento(rest.id, false);
      return json({ error: 'Tu rol inicia sesión con contraseña, no con PIN.' }, 403);
    }

    // 4. La cuenta debe estar activada (el alta ya corrió).
    if (!staff.auth_id) {
      await registrarIntento(rest.id, false);
      return json({ error: 'La cuenta del empleado no está activada. Pide al administrador darlo de alta.' }, 409);
    }

    // 5. Autenticar con la credencial derivada del PIN (coincide con la del alta).
    const email = `emp.${staff.id}@staff.invventa.app`;
    const password = `pin.${pin}.${staff.id}`;
    const anon = createClient(URL, ANON, { auth: { persistSession: false } });
    const { data: signIn, error: errSign } = await anon.auth.signInWithPassword({ email, password });
    if (errSign || !signIn.session) {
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
      session: {
        access_token: signIn.session.access_token,
        refresh_token: signIn.session.refresh_token,
      },
    });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
