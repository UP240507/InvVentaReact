import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });

// (Proyecto L, tanda 3) Los flags 'gestion' y 'elevado' viven en
// roles_permisos.capacidades; esta lista queda como FALLBACK para roles base.
const ELEVADOS_BASE = ['Admin', 'Gerente'];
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

    // 1. Caller autenticado (verify-jwt por defecto: solo gestión).
    const authHeader = req.headers.get('Authorization') ?? '';
    const caller = createClient(URL, ANON, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: quienLlama },
      error: errCaller,
    } = await caller.auth.getUser();
    if (errCaller || !quienLlama) return json({ error: 'No autenticado.' }, 401);

    // 2. Service role.
    const admin = createClient(URL, SERVICE, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 3. Rol + tenant del caller.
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
        { error: 'Tu rol no puede actualizar credenciales.' },
        403,
      );

    // 4. Datos. rol opcional (si no llega, se usa el de la fila staff).
    //    v2: email opcional — SOLO aplica a elevados (los operativos conservan
    //    su correo sintetico estable, es su ancla de login por PIN).
    const { staffId, rol, password, email } = await req.json();
    if (!staffId) return json({ error: 'Falta staffId.' }, 400);

    // 5. Localizar al empleado EN EL TENANT del caller y traer su auth_id.
    const { data: emp } = await admin
      .from('staff')
      .select('id, rol, auth_id, email')
      .eq('id', staffId)
      .eq('restaurante_id', tenantCaller)
      .maybeSingle();
    if (!emp)
      return json({ error: 'Empleado no encontrado en tu restaurante.' }, 404);
    if (!emp.auth_id)
      return json(
        {
          error:
            'El empleado no tiene cuenta de acceso. Vuelve a darlo de alta para crearla.',
        },
        409,
      );

    // 6. Construir la actualizacion segun el FLAG 'elevado' del rol efectivo.
    const rolEfectivo = (rol ?? emp.rol) as string;
    const esElevado = flagConFallback(
      await capacidadesDe(rolEfectivo),
      'elevado',
      rolEfectivo,
    );

    const cambios: Record<string, unknown> = {
      user_metadata: { rol: rolEfectivo, staff_id: emp.id },
    };
    let emailNuevo: string | null = null;

    if (esElevado) {
      // v2: email y password son INDEPENDIENTES. Cambiar solo el correo no
      // obliga a resetear la contrasena (caso: altas pre-v3 sin correo real).
      if (email != null && String(email).trim() !== '') {
        const e = String(email).trim().toLowerCase();
        if (!EMAIL_RE.test(e))
          return json({ error: 'El correo no es valido.' }, 400);
        emailNuevo = e;
        cambios.email = e;
        cambios.email_confirm = true;
      }
      if (password != null && String(password) !== '') {
        if (String(password).length < 8)
          return json(
            {
              error:
                'Los roles elevados requieren contrasena de al menos 8 caracteres.',
            },
            400,
          );
        cambios.password = String(password);
      }
      if (!cambios.email && !cambios.password)
        return json(
          { error: 'Nada que actualizar: manda correo y/o contrasena.' },
          400,
        );
    } else {
      // Operativo (0.3.9, S1): la contraseña ya no sale del PIN. Se sortea una
      // que no guarda nadie, y login-pin entra por enlace. Así, un elevado
      // que pasa a operativo deja de poder entrar con la contraseña que tenía.
      // El PIN se cambia con `poner_pin`, no aquí; la 0.3.8 todavía lo manda
      // y se ignora.
      const b = new Uint8Array(32);
      crypto.getRandomValues(b);
      cambios.password = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    }

    // 7. Actualizar la cuenta de Auth.
    const { error: errUpd } = await admin.auth.admin.updateUserById(
      emp.auth_id,
      cambios,
    );
    if (errUpd) {
      const dupEmail = /already.*(registered|exists)|duplicate/i.test(
        errUpd.message,
      );
      return json(
        {
          error: dupEmail
            ? `El correo ${emailNuevo} ya tiene una cuenta. Usa otro.`
            : `No se pudo actualizar la credencial: ${errUpd.message}`,
        },
        400,
      );
    }

    // 8. Espejar el correo efectivo en staff (consistencia servidor-side; el
    //    cliente tambien lo escribe, pero esto garantiza que nunca diverjan).
    if (emailNuevo) {
      await admin
        .from('staff')
        .update({ email: emailNuevo })
        .eq('id', emp.id)
        .eq('restaurante_id', tenantCaller);
    }

    return json({
      ok: true,
      auth_id: emp.auth_id,
      email: emailNuevo ?? emp.email,
    });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
