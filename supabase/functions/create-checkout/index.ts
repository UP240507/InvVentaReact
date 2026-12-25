import Stripe from 'npm:stripe@17';
import { createClient } from 'jsr:@supabase/supabase-js@2';

// ─── Fase 1: crea la Checkout Session de Stripe para contratar/renovar ───────
// verify_jwt ON: solo usuarios autenticados. El tenant y los precios los
// resuelve el SERVIDOR (catálogo planes/addons) — el cliente solo dice QUÉ
// quiere (plan_id + addons[]), nunca cuánto cuesta.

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

const ELEVADOS_BASE = ['Admin', 'Gerente'];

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
    const STRIPE_KEY = Deno.env.get('STRIPE_SECRET_KEY');
    if (!STRIPE_KEY)
      return json({ error: 'Stripe no está configurado (STRIPE_SECRET_KEY).' }, 500);

    // 1. Caller autenticado
    const authHeader = req.headers.get('Authorization') ?? '';
    const caller = createClient(URL, ANON, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: quienLlama },
      error: errCaller,
    } = await caller.auth.getUser();
    if (errCaller || !quienLlama) return json({ error: 'No autenticado.' }, 401);

    const admin = createClient(URL, SERVICE, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 2. Tenant + flag gestion del caller (mismo patrón que crear-empleado-auth)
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

    const { data: filaRol } = await admin
      .from('roles_permisos')
      .select('capacidades')
      .eq('restaurante_id', tenantCaller)
      .eq('rol', rolCaller ?? '')
      .maybeSingle();
    const flagGestion = filaRol?.capacidades?.gestion;
    const esGestion =
      typeof flagGestion === 'boolean'
        ? flagGestion
        : ELEVADOS_BASE.includes(rolCaller ?? '');
    if (!esGestion)
      return json({ error: 'Tu rol no puede gestionar la suscripción.' }, 403);

    // 2.b CORREO VERIFICADO — candado antes de COBRAR, no antes de probar.
    //
    // Política (5-ago): el trial de 14 días arranca sin fricción, pero no se le
    // cobra a nadie cuyo correo no esté confirmado. El motivo es concreto: ese
    // correo es la ÚNICA forma que tiene el dueño de recuperar su contraseña.
    // Si se registró con algo inventado —`admin@suempresa.com` que no existe—
    // y además paga, acabamos con un cliente que paga y no puede entrar, y sin
    // buzón al que mandarle nada.
    //
    // Se pone aquí, en el servidor, y no solo en la pantalla: el cliente nunca
    // es la única barrera (mismo criterio que el resto de los gates de plan).
    //
    // Los correos SINTÉTICOS del staff operativo (`@staff.invventa.app`) nunca
    // llegan a este punto —no tienen el flag de gestión—, pero se rechazan
    // explícitamente por si algún día un rol elevado se creara con uno.
    const correoCaller = String(quienLlama.email ?? '').toLowerCase();
    if (correoCaller.endsWith('@staff.invventa.app'))
      return json(
        {
          error:
            'Esta cuenta es de uso interno y no puede contratar. Entra con el correo del administrador del restaurante.',
        },
        403,
      );

    if (!quienLlama.email_confirmed_at)
      return json(
        {
          error:
            'Antes de contratar tienes que confirmar tu correo. Te sirve para recuperar tu cuenta si olvidas la contraseña: sin eso, nadie puede devolverte el acceso.',
          codigo: 'correo_sin_confirmar',
          correo: correoCaller,
        },
        403,
      );

    // 3. Payload: qué plan y qué addons. Los precios salen del CATÁLOGO.
    const { plan_id, addons = [], success_url, cancel_url } = await req.json();
    if (!plan_id || !success_url || !cancel_url)
      return json({ error: 'Faltan plan_id, success_url o cancel_url.' }, 400);

    const { data: plan } = await admin
      .from('planes')
      .select('id, stripe_price_id, activo')
      .eq('id', plan_id)
      .maybeSingle();
    if (!plan?.activo)
      return json({ error: 'Ese plan no está disponible.' }, 400);
    if (!plan.stripe_price_id)
      return json({ error: 'El plan no tiene precio configurado en Stripe.' }, 500);

    const line_items = [{ price: plan.stripe_price_id, quantity: 1 }];
    const addonsValidos: string[] = [];
    for (const a of Array.isArray(addons) ? addons : []) {
      const { data: addon } = await admin
        .from('addons')
        .select('id, stripe_price_id, disponible')
        .eq('id', a)
        .maybeSingle();
      if (addon?.disponible && addon.stripe_price_id) {
        line_items.push({ price: addon.stripe_price_id, quantity: 1 });
        addonsValidos.push(addon.id);
      }
    }

    // 4. Customer de Stripe: reusar el del tenant si ya existe.
    const { data: sus } = await admin
      .from('suscripciones')
      .select('stripe_customer_id')
      .eq('restaurante_id', tenantCaller)
      .maybeSingle();

    const stripe = new Stripe(STRIPE_KEY, {
      httpClient: Stripe.createFetchHttpClient(),
    });

    let customerId = sus?.stripe_customer_id ?? null;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: quienLlama.email ?? undefined,
        metadata: { restaurante_id: tenantCaller },
      });
      customerId = customer.id;
    }

    // 4.b NADIE CONTRATA DOS VECES — el candado, no el letrero.
    //
    // `mode: 'subscription'` crea una suscripción NUEVA cada vez. Stripe no
    // impide que un mismo cliente tenga varias a la vez: es una función suya,
    // legítima para quien vende varios productos. Aquí no: una cuenta paga un
    // plan. El 26-sep, en pruebas, tres clics dejaron TRES suscripciones de
    // MXN 11,990 sobre el mismo cliente y la misma tarjeta, sin un solo error
    // en pantalla.
    //
    // Se le pregunta a STRIPE y no a nuestra tabla a propósito: la fila de
    // `suscripciones` la escribe el webhook, así que va un momento por detrás
    // —y si el webhook falló, va por detrás para siempre—. Quien sabe de
    // verdad qué se está cobrando es Stripe.
    //
    // `past_due` y `unpaid` cuentan como vivas: un pago que falló no borra la
    // suscripción, y contratar encima deja dos —la impagada y la nueva—. Lo
    // que hace falta en ese caso es cambiar la tarjeta, que es el portal.
    const VIVAS = ['active', 'trialing', 'past_due', 'unpaid'];
    if (sus?.stripe_customer_id) {
      const existentes = await stripe.subscriptions.list({
        customer: customerId,
        status: 'all',
        limit: 100,
      });
      const viva = existentes.data.find((x) => VIVAS.includes(x.status));
      if (viva)
        return json(
          {
            error:
              'Ya tienes una suscripcion activa. Para cambiar la tarjeta, el plan o cancelar, entra en «Tarjeta, facturas y cancelacion»: contratar otra vez te cobraria dos veces.',
            codigo: 'ya_tiene_suscripcion',
            suscripcion_id: viva.id,
            estado_stripe: viva.status,
          },
          409,
        );
    }

    // 5. Checkout Session (suscripción anual con renovación automática).
    //    El webhook hará la escritura en BD con los metadata de aquí.
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items,
      success_url,
      cancel_url,
      // automatic_tax: { enabled: true }, // ← activar cuando Stripe Tax esté configurado (IVA 16% MX)
      subscription_data: {
        metadata: { restaurante_id: tenantCaller, plan_id: plan.id },
      },
      metadata: {
        restaurante_id: tenantCaller,
        plan_id: plan.id,
        addons: JSON.stringify(addonsValidos),
      },
    });

    return json({ url: session.url });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
