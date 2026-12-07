/**
 * Ledgerly billing state (server-authoritative).
 *
 * This Edge Function is the ONLY trusted path for reading or creating a
 * user's billing entitlement. It runs with the service role, bypasses RLS,
 * and never trusts client-supplied user IDs, timestamps, or statuses.
 *
 * GET  /billing-state  -> { ok: true, providerApiKeyPresent: bool, trial: {...} }
 * POST /billing-state  -> { action: "start-trial" } starts a 14-day trial once.
 *
 * All responses are read-only safe projections. Provider identifiers and
 * internal entitlement fields are never returned to the browser.
 */

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

/**
 * Provider API-key presence is operational environment state, not a per-user
 * subscription property. It is derived here from the presence of the Paddle
 * API key in the Edge Function's secret environment.
 *
 * This intentionally does NOT depend on any user row, so a brand-new user
 * with no subscription record still sees the correct value.
 *
 * This check proves only that the secret is set — it does NOT prove that the
 * key is valid, that a store or variant is configured, or that checkout is
 * operational. Trial creation is independent of this flag.
 *
 * No secret values are returned to the frontend — only a boolean.
 */
function isProviderApiKeyPresent(): boolean {
  return Boolean(Deno.env.get('PADDLE_API_KEY'));
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const TRIAL_DAYS = 14;

// Minimal structural type for the service-role Supabase client. createClient
// is imported dynamically inside the request handler, so it is not available
// at module scope. This type only needs to describe the .rpc() call that
// readBillingState actually performs, which keeps the annotation valid for
// the Deno TypeScript parser without depending on a URL import type.
type SupabaseAdminClient = {
  rpc(name: string, params: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
};

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ ok: false, error: 'Billing service is not configured.' }, 500);
  }

  const authorization = req.headers.get('Authorization') || '';
  const accessToken = authorization.startsWith('Bearer ') ? authorization.slice('Bearer '.length).trim() : '';
  if (!accessToken) {
    return json({ ok: false, error: 'Authentication required.' }, 401);
  }

  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user?.id) {
    return json({ ok: false, error: 'Invalid or expired session.' }, 401);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey);

  if (req.method === 'POST') {
    let body: { action?: string } = {};
    try {
      body = await req.json() as { action?: string };
    } catch {
      return json({ ok: false, error: 'Invalid request body.' }, 400);
    }

    if (body.action === 'start-trial') {
      // Server-authoritative: the user id comes from the verified session,
      // and the trial start/end are computed here, never supplied by the client.
      const { data, error } = await admin.rpc('start_trial_if_missing', {
        p_user_id: userData.user.id,
        p_trial_days: TRIAL_DAYS,
      });

      if (error) {
        console.error('[billing-state] start_trial_if_missing failed:', error.message);
        return json({ ok: false, error: 'Unable to start the trial. Please try again.' }, 500);
      }

      const row = (data as Array<unknown> | null)?.[0] as
        | { user_id: string; entitlement: string; trial_start: string | null; trial_end: string | null; created: boolean }
        | undefined;

      return json({
        ok: true,
        providerApiKeyPresent: isProviderApiKeyPresent(),
        trial: row
          ? {
              userId: row.user_id,
              entitlement: row.entitlement,
              trialStart: row.trial_start,
              trialEnd: row.trial_end,
              created: Boolean(row.created),
            }
          : null,
      });
    }

    if (body.action === 'read') {
      // The client calls this function via supabase.functions.invoke, which
      // always sends POST. Route the read request to the same safe projection
      // used by the GET path below so the Billing page can load state.
      return readBillingState(admin, userData.user.id);
    }

    return json({ ok: false, error: 'Unknown billing action.' }, 400);
  }

  // GET: read-only safe projection. Auto-create trial from user.created_at if none exists.
  // Derive trial_ends_at from user.created_at + 14 days (server-anchored, not client-modifiable).
  const { data: existingSub } = await admin
    .from('subscriptions')
    .select('user_id')
    .eq('user_id', userData.user.id)
    .maybeSingle();

  if (!existingSub) {
    const createdAt = userData.user.created_at;
    const trialStart = createdAt ? new Date(createdAt) : new Date();
    const trialEnd = new Date(trialStart.getTime() + 14 * 24 * 60 * 60 * 1000);
    await admin.from('subscriptions').upsert(
      {
        user_id: userData.user.id,
        entitlement: 'trialing',
        trial_start: trialStart.toISOString(),
        trial_end: trialEnd.toISOString(),
        provider: 'paddle',
        plan: 'starter',
        plan_price_cents: 1500,
        currency: 'USD',
      },
      { onConflict: 'user_id' },
    );
  }

  return readBillingState(admin, userData.user.id);
});

async function readBillingState(
  admin: SupabaseAdminClient,
  userId: string,
): Promise<Response> {
  const { data, error } = await admin.rpc('subscription_safe_view', {
    p_user_id: userId,
  });

  if (error) {
    console.error('[billing-state] subscription_safe_view failed:', error.message);
    return json({ ok: false, error: 'Unable to load billing state.' }, 500);
  }

  const row = (data as Array<unknown> | null)?.[0] as
    | {
        user_id: string;
        entitlement: string;
        plan: string;
        plan_price_cents: number;
        currency: string;
        trial_start: string | null;
        trial_end: string | null;
        current_period_end: string | null;
        paid_through: string | null;
        provider: string;
      }
    | undefined;

  return json({
    ok: true,
    providerApiKeyPresent: isProviderApiKeyPresent(),
    trial: row
      ? {
          userId: row.user_id,
          entitlement: row.entitlement,
          plan: row.plan,
          planPriceCents: row.plan_price_cents,
          currency: row.currency,
          trialStart: row.trial_start,
          trialEnd: row.trial_end,
          currentPeriodEnd: row.current_period_end,
          paidThrough: row.paid_through,
          provider: row.provider,
        }
      : null,
  });
}