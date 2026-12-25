import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// 32 bytes al azar en hexadecimal. Nadie la guarda ni la necesita: la cuenta
// de un operativo sólo se abre por enlace desde login-pin.
function contrasenaAleatoria(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });

// (Proyecto L, tanda 3) Los flags 'gestion' (quién administra staff) y
// 'elevado' (contraseña vs PIN) viven en roles_permisos.capacidades; esta
// lista queda como FALLBACK para roles base sin fila todavía.
const ELEVADOS_BASE = ['Admin', 'Gerente'];
// Validación pragmática de correo (suficiente para bloquear vacíos y basura).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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

    // 1. Validar que QUIEN llama está autenticado (su propio JWT). La función
    //    va con verify_jwt = false (config.toml) y valida ella misma: el JWT
    //    se comprueba aquí con getUser, y el permiso de gestión en el paso 3.
    //    Sin sesión válida no pasa de esta línea (H7).
    const authHeader = req.headers.get('Authorization') ?? '';
    const caller = createClient(URL, ANON, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: quienLlama },
      error: errCaller,
    } = await caller.auth.getUser();
    if (errCaller || !quienLlama) return json({ error: 'No autenticado.' }, 401);

    // 2. Cliente service role (bypassa RLS, crea cuentas de Auth, upsert staff).
    const admin = createClient(URL, SERVICE, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 3. Confirmar rol y tenant del caller.
    let rolCaller: string | undefined;
    let tenantCaller: string | undefined;
    const { data: u } = await admin
      .from('usuarios')
      .select('rol, restaurante_id')
      .eq('auth_id', quienLlama.id)
      .maybeSingle();
    if (u) {
      rolCaller = u.rol;
      tenantCaller = u.restaurante_id;
    } else {
      const { data: s } = await admin
        .from('staff')
        .select('rol, restaurante_id')
        .eq('auth_id', quienLlama.id)
        .maybeSingle();
      rolCaller = s?.rol;
      tenantCaller = s?.restaurante_id;
    }
    if (!tenantCaller)
      return json({ error: 'No se pudo resolver tu restaurante.' }, 403);

    // Flags data-driven del tenant con fallback a la base histórica.
    const capacidadesDe = async (rol: string) => {
      const { data } = await admin
        .from('roles_permisos')
        .select('capacidades')
        .eq('restaurante_id', tenantCaller)
        .eq('rol', rol)
        .maybeSingle();
      return (data?.capacidades ?? null) as Record<string, unknown> | null;
    };
    const flagConFallback = (
      cap: Record<string, unknown> | null,
      flag: string,
      rol: string,
    ) => {
      const v = cap?.[flag];
      return typeof v === 'boolean' ? v : ELEVADOS_BASE.includes(rol);
    };

    const capCaller = await capacidadesDe(rolCaller ?? '');
    if (!flagConFallback(capCaller, 'gestion', rolCaller ?? ''))
      return json(
        { error: 'Tu rol no puede dar de alta empleados.' },
        403,
      );

    // 4. Payload: objeto staff COMPLETO + password aparte (nunca dentro de staff).
    const body = await req.json();
    const staff = (body?.staff ?? {}) as Record<string, unknown>;
    const password = body?.password;
    const staffId = staff.id;
    const nombre = staff.nombre;
    const rol = staff.rol as string;
    // El PIN viaja aparte desde la 0.3.9 y la fila de staff ya no lo guarda en
    // claro. La 0.3.8 aún lo manda dentro de `staff`: se acepta mientras dure
    // la transición (migración B).
    const pin = String(body?.pin ?? staff.pin ?? '').trim();

    if (!staffId || !rol || !pin)
      return json(
        { error: 'Faltan datos del empleado (id, rol, pin).' },
        400,
      );
    // Defensa en profundidad: el tenant lo decide el servidor, no el cliente.
    if (staff.restaurante_id && staff.restaurante_id !== tenantCaller)
      return json(
        { error: 'No puedes crear empleados en otro restaurante.' },
        403,
      );

    // 4.5 Fase 1 (enforcement): límite de EMPLEADOS ACTIVOS del plan. El
    //     cliente ya avisa en UX; ESTA es la barrera real (service role).
    //     Se excluye el propio staffId (re-alta del mismo empleado no debe
    //     contar doble) y solo cuenta activos (desactivar libera cupo).
    const { data: sus } = await admin
      .from('suscripciones')
      .select('plan, estado, planes(limites)')
      .eq('restaurante_id', tenantCaller)
      .maybeSingle();
    // Espejo del seed 20260725170733 por si la suscripción no embebe el plan.
    const LIMITE_FALLBACK: Record<string, number> = {
      fundador: 10, basico: 10, pro: 25, empresarial: 60,
    };
    const limiteEmpleados =
      (sus?.planes as { limites?: { empleados?: number } } | null)?.limites
        ?.empleados ?? LIMITE_FALLBACK[sus?.plan ?? ''] ?? 10;
    const { count: activos } = await admin
      .from('staff')
      .select('id', { count: 'exact', head: true })
      .eq('restaurante_id', tenantCaller)
      .neq('id', staffId)
      .not('activo', 'is', false);
    if ((activos ?? 0) >= limiteEmpleados)
      return json(
        {
          error: `Tu plan permite hasta ${limiteEmpleados} empleados activos. Desactiva uno o mejora tu plan.`,
        },
        403,
      );

    // 5. Credencial de la cuenta según el FLAG 'elevado' del rol.
    //    ELEVADOS: entran por CORREO REAL + contraseña en /login.
    //    v3: su cuenta de Auth se crea con staff.email (obligatorio y válido);
    //    antes se creaba con el correo sintético → nadie podía iniciar sesión.
    //    OPERATIVOS: correo sintético estable + contraseña aleatoria que no
    //    guarda nadie (0.3.9, S1): login-pin entra por enlace. Hasta la 0.3.8
    //    era `pin.<PIN>.<id>`, y con la llave pública se podía probar PIN
    //    directo contra Auth.
    const esElevado = flagConFallback(await capacidadesDe(rol), 'elevado', rol);
    let authPassword: string;
    let email: string;
    if (esElevado) {
      if (!password || String(password).length < 8)
        return json(
          { error: 'Los roles elevados requieren contraseña de al menos 8 caracteres.' },
          400,
        );
      authPassword = String(password);
      const emailReal = String(staff.email ?? '').trim().toLowerCase();
      if (!EMAIL_RE.test(emailReal))
        return json(
          {
            error:
              'Los roles elevados requieren un correo válido: con él iniciarán sesión.',
          },
          400,
        );
      email = emailReal;
    } else {
      authPassword = contrasenaAleatoria();
      email = `emp.${staffId}@staff.invventa.app`;
    }

    // 6. Crear la cuenta de Auth (sin correo de confirmación).
    const { data: creado, error: errCrear } = await admin.auth.admin.createUser({
      email,
      password: authPassword,
      email_confirm: true,
      user_metadata: {
        nombre,
        rol,
        staff_id: staffId,
        restaurante_id: tenantCaller,
      },
    });
    if (errCrear) {
      const dupEmail = /already.*(registered|exists)|duplicate/i.test(
        errCrear.message,
      );
      return json(
        {
          error: dupEmail
            ? `El correo ${email} ya tiene una cuenta. Usa otro correo.`
            : `No se pudo crear la cuenta: ${errCrear.message}`,
        },
        400,
      );
    }
    const authId = creado.user.id;

    // 7. UPSERT ATÓMICO de la fila staff con auth_id ya seteado.
    //    Forzamos restaurante_id = tenant del caller, espejamos puesto≡rol,
    //    persistimos el email efectivo y NUNCA el password ni el PIN: el PIN
    //    va a `pines`, con hash (0.3.9).
    const filaStaff: Record<string, unknown> = {
      ...staff,
      email,
      restaurante_id: tenantCaller,
      puesto: rol,
      auth_id: authId,
      activo: staff.activo !== false,
    };
    delete filaStaff.password;
    delete filaStaff.pin;
    delete filaStaff.pin_acceso;
    delete filaStaff.pin_operativo;

    const { data: yaExistia } = await admin
      .from('staff')
      .select('id')
      .eq('id', staffId)
      .maybeSingle();

    const { error: errUpsert } = await admin.from('staff').upsert(filaStaff);
    // El PIN, con su hash. Si choca con el de alguien del local, se deshace
    // todo: la cuenta y, si la fila era nueva, la fila.
    const { error: errPin } = errUpsert
      ? { error: null }
      : await admin.rpc('guardar_pin_interno', {
          p_restaurante: tenantCaller,
          p_staff: staffId,
          p_usuario: null,
          p_tipo: 'acceso',
          p_pin: pin,
        });
    if (errUpsert || errPin) {
      // ROLLBACK: borrar la cuenta recién creada para no dejar huérfano de Auth.
      await admin.auth.admin.deleteUser(authId).catch(() => {});
      if (errPin && !yaExistia) {
        await admin.from('staff').delete().eq('id', staffId).then(() => {}, () => {});
      }
      if (errPin) {
        return json(
          {
            error:
              errPin.code === '23505'
                ? 'Ese PIN ya lo usa alguien del local. Elige otro.'
                : `No se pudo guardar el PIN: ${errPin.message}`,
          },
          400,
        );
      }
      // El PIN es único por local (`uq_staff_restaurante_pin`). Hasta la
      // 0.3.8 también lo era entre todos los locales (`staff_pin_unique`), y
      // este mensaje le decía a un dueño que el PIN «ya estaba en uso» aunque
      // lo usara otro restaurante (H27). Se reconoce sólo el índice del local:
      // otro duplicado no es un PIN repetido y se dice tal cual.
      const dupPin = /uq_staff_restaurante_pin/i.test(errUpsert.message);
      return json(
        {
          error: dupPin
            ? 'Ese PIN ya lo usa otro empleado del local. Elige otro.'
            : `No se pudo guardar el empleado: ${errUpsert.message}`,
        },
        400,
      );
    }

    return json({ ok: true, auth_id: authId, email });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
