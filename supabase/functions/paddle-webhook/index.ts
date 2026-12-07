/**
 * Paddle webhook handler for Ledgerly.
 *
 * Verifies the Paddle-Signature header using PADDLE_WEBHOOK_SECRET,
 * handles subscription lifecycle events, and upserts the user's
 * subscription/entitlement state in Supabase.
 *
 * POST /paddle-webhook
 */

import { createHmac } from 'node:crypto';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, paddle-signature',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function verifySignature(body: string, signatureHeader: string | null, secret: string): boolean {
  if (!signatureHeader || !secret) return false;
  // Paddle-Signature format: ts=...;h1=...
  const parts = signatureHeader.split(';');
  const tsPart = parts.find((p) => p.startsWith('ts='));
  const h1Part = parts.find((p) => p.startsWith('h1='));
  if (!tsPart || !h1Part) return false;
  const ts = tsPart.slice(3);
  const h1 = h1Part.slice(3);
  const signedPayload = `${ts}:${body}`;
  const expected = createHmac('sha256', secret).update(signedPayload).digest('hex');
  return expected === h1;
}

function mapPaddleStatusToEntitlement(status: string): string {
  switch (status) {
    case 'active':
      return 'active';
    case 'trialing':
      return 'trialing';
    case 'past_due':
      return 'past_due';
    case 'canceled':
    case 'cancelled':
      return 'cancelled';
    case 'paused':
      return 'past_due';
    default:
      return 'unpaid';
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const secret = Deno.env.get('PADDLE_WEBHOOK_SECRET');
  if (!secret) {
    return json({ error: 'Webhook secret not configured' }, 500);
  }

  const rawBody = await req.text();
  const signature = req.headers.get('Paddle-Signature');

  if (!verifySignature(rawBody, signature, secret)) {
    return json({ error: 'Invalid signature' }, 401);
  }

  let event: { event_type?: string; data?: Record<string, unknown> };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const eventType = event.event_type;
  const data = event.data || {};

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: 'Supabase not configured' }, 500);
  }

  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  const admin = createClient(supabaseUrl, serviceRoleKey);

  // Extract user ID from custom data
  const customData = (data.custom_data || {}) as Record<string, unknown>;
  const userId = String(customData.userId || customData.user_id || '');

  if (!userId) {
    // For transaction.completed, try to find user by customer email
    // Otherwise skip
    if (eventType !== 'transaction.completed') {
      return json({ error: 'No user ID in event' }, 400);
    }
  }

  const customerId = String(data.customer_id || '');
  const subscriptionId = String(data.id || data.subscription_id || '');
  const status = String(data.status || '');

  switch (eventType) {
    case 'subscription.created':
    case 'subscription.activated':
    case 'subscription.updated': {
      const entitlement = mapPaddleStatusToEntitlement(status);
      const currentPeriodEnd = data.current_billing_period
        ? (data.current_billing_period as Record<string, unknown>).ends_at
        : null;
      const trialEnd = data.trial_dates
        ? (data.trial_dates as Record<string, unknown>).ends_at
        : null;

      await admin
        .from('subscriptions')
        .upsert(
          {
            user_id: userId,
            entitlement,
            provider: 'paddle',
            provider_subscription_id: subscriptionId || null,
            provider_customer_id: customerId || null,
            provider_status: status,
            current_period_end: currentPeriodEnd,
            trial_end: trialEnd,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' },
        );
      break;
    }

    case 'subscription.canceled': {
      await admin
        .from('subscriptions')
        .upsert(
          {
            user_id: userId,
            entitlement: 'cancelled',
            provider: 'paddle',
            provider_subscription_id: subscriptionId || null,
            provider_customer_id: customerId || null,
            provider_status: status || 'canceled',
            cancelled_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' },
        );
      break;
    }

    case 'subscription.past_due': {
      await admin
        .from('subscriptions')
        .upsert(
          {
            user_id: userId,
            entitlement: 'past_due',
            provider: 'paddle',
            provider_subscription_id: subscriptionId || null,
            provider_customer_id: customerId || null,
            provider_status: status || 'past_due',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' },
        );
      break;
    }

    case 'transaction.completed': {
      // Update subscription to active if payment completed
      if (userId) {
        await admin
          .from('subscriptions')
          .upsert(
            {
              user_id: userId,
              entitlement: 'active',
              provider: 'paddle',
              provider_customer_id: customerId || null,
              provider_status: 'completed',
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' },
          );
      }
      break;
    }

    default:
      // Acknowledge unhandled events without error
      break;
  }

  return json({ received: true });
});
