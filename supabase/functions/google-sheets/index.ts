import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const decoder = new TextDecoder();
const allowedTargets = ['clients', 'invoices', 'expenses', 'orders'] as const;
type Target = typeof allowedTargets[number];

const ENTITY_IMPORT_ORDER: Target[] = ['clients', 'invoices', 'expenses', 'orders'];

interface GoogleTabMapping {
  targetEntity: Target | 'skip';
  included: boolean;
  mapping: Record<string, string>;
}

function normalizeHeader(value: string) {
  return String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function scoreEntity(headers: string[], target: Target) {
  const normalizedHeaders = headers.map(h => normalizeHeader(h));
  let score = 0;
  const keyFields: Record<Target, string[]> = {
    clients: ['name', 'email', 'company'],
    invoices: ['invoice_number', 'issue_date', 'due_date', 'amount', 'status'],
    expenses: ['description', 'amount', 'category', 'date'],
    orders: ['product', 'total', 'quantity', 'order_date', 'status'],
  };
  const entityFieldList: Record<Target, string[]> = {
    clients: ['name', 'email', 'phone', 'company', 'address', 'notes'],
    invoices: ['invoice_number', 'amount', 'amount_paid', 'balance_due', 'status', 'issue_date', 'due_date', 'notes', 'client_id', 'client_name'],
    expenses: ['description', 'category', 'amount', 'date', 'notes'],
    orders: ['product', 'quantity', 'total', 'status', 'order_date', 'notes', 'client_id', 'client_name'],
  };
  const keySet = new Set(keyFields[target]);
  for (const field of entityFieldList[target]) {
    const normalizedField = normalizeHeader(field);
    if (normalizedHeaders.includes(normalizedField)) {
      score += keySet.has(field) ? 3 : 1;
    }
  }
  return score;
}

function detectEntityFromHeaders(headers: string[]): Target {
  let best: Target = 'clients';
  let bestScore = -1;
  for (const target of ENTITY_IMPORT_ORDER) {
    const score = scoreEntity(headers, target);
    if (score > bestScore) {
      best = target;
      bestScore = score;
    }
  }
  return best;
}

function decodeBase64Url(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(normalized + '='.repeat((4 - normalized.length % 4) % 4)), (character) => character.charCodeAt(0));
}
async function decrypt(ciphertext: string) {
  const keyBase64 = Deno.env.get('GOOGLE_TOKEN_ENCRYPTION_KEY_B64');
  if (!keyBase64) throw new Error('Google token encryption is not configured.');
  const keyBytes = Uint8Array.from(atob(keyBase64), (character) => character.charCodeAt(0));
  if (keyBytes.length !== 32) throw new Error('Google token encryption key must decode to 32 bytes.');
  const bytes = decodeBase64Url(ciphertext);
  if (bytes.length <= 12) throw new Error('Stored Google connection token is invalid.');
  const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
  return decoder.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12)));
}
async function googleAccessToken(refreshToken: string) {
  const clientId = Deno.env.get('GOOGLE_CLIENT_ID');
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET');
  if (!clientId || !clientSecret) throw new Error('Google OAuth client secrets are missing from Supabase.');
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }),
  });
  const data = await response.json();
  if (!response.ok) {
    if (data.error === 'invalid_grant') throw new Error('Google authorization expired or was revoked. Disconnect and reconnect Google Sheets.');
    throw new Error(data.error_description || 'Unable to refresh Google authorization.');
  }
  return data.access_token as string;
}
async function googleGet(path: string, token: string) {
  const url = `https://sheets.googleapis.com/${path}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const text = await response.text();
  let data: unknown = undefined;
  try { data = JSON.parse(text); } catch {}
  if (!response.ok) {
    const urlForLog = url.split('?')[0];
    console.error('[google-sheets] Google API request failed:', { url: urlForLog, status: response.status, body: text.slice(0, 500) });

    const googleError = data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'object'
      ? (data as { error: { message?: string; code?: string; errors?: Array<{ reason?: string; domain?: string }> } }).error
      : undefined;

    const googleMessage = googleError?.message;
    const googleReason = googleError?.errors?.[0]?.reason;
    const googleDomain = googleError?.errors?.[0]?.domain;

    let message = googleMessage || `Google Sheets request failed (HTTP ${response.status}).`;
    if (response.status === 400) {
      message = 'The spreadsheet or sheet could not be read. Check the spreadsheet ID and sheet tab, then try again.';
    } else if (response.status === 403) {
      message = 'Access to this spreadsheet was denied. Make sure it is shared with the connected Google account and the Google Sheets API is enabled.';
    } else if (response.status === 404) {
      message = 'Spreadsheet or sheet tab not found. Check the spreadsheet ID and selected tab name.';
    }
    const err = new Error(message);
    (err as Error & { status?: number; reason?: string; domain?: string }).status = response.status;
    if (googleReason) (err as Error & { status?: number; reason?: string; domain?: string }).reason = googleReason;
    if (googleDomain) (err as Error & { status?: number; reason?: string; domain?: string }).domain = googleDomain;
    throw err;
  }
  return data;
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
function sheetRange(sheetName: string, lastRow: number) {
  const safeName = sheetName.replaceAll("'", "''");
  return `${encodeURIComponent(`'${safeName}'!A1:Z${lastRow}`)}`;
}
function parseAmount(value: string) {
  const cleaned = String(value || '').replace(/[$,\s]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}
function parseDate(value: string) {
  const text = String(value || '').trim();
  if (!text) return new Date().toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const usDate = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (usDate) {
    const year = usDate[3].length === 2 ? `20${usDate[3]}` : usDate[3];
    return `${year}-${usDate[1].padStart(2, '0')}-${usDate[2].padStart(2, '0')}`;
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString().slice(0, 10);
  return parsed.toISOString().slice(0, 10);
}
function requiredFields(target: Target) {
  if (target === 'clients') return ['name'];
  if (target === 'invoices') return ['invoice_number', 'amount'];
  if (target === 'expenses') return ['description', 'amount'];
  return ['product', 'total'];
}
function validateMapping(target: Target, headers: string[], mapping: Record<string, unknown>) {
  const required = requiredFields(target);
  for (const field of required) {
    const header = mapping[field];
    if (typeof header !== 'string' || !headers.includes(header)) {
      throw new Error(`Map a valid column to the required “${field.replaceAll('_', ' ')}” field.`);
    }
  }
  for (const header of Object.values(mapping)) {
    if (typeof header !== 'string' || !headers.includes(header)) throw new Error('A mapped column no longer exists. Load the data again.');
  }
}
function rowValue(row: string[], headers: string[], mapping: Record<string, unknown>, field: string) {
  const header = mapping[field];
  if (typeof header !== 'string') return '';
  const index = headers.indexOf(header);
  return index < 0 ? '' : String(row[index] ?? '').trim();
}
function mapRecord(target: Target, userId: string, headers: string[], row: string[], mapping: Record<string, unknown>) {
  const get = (field: string) => rowValue(row, headers, mapping, field);
  const common = { user_id: userId };
  if (target === 'clients') {
    const name = get('name');
    return name ? { ...common, name, email: get('email') || null, phone: get('phone') || null, company: get('company') || null, address: get('address') || null, notes: get('notes') || null } : null;
  }
  if (target === 'invoices') {
    const invoiceNumber = get('invoice_number');
    const amount = parseAmount(get('amount'));
    if (!invoiceNumber || amount === null || amount < 0) return null;
    const validStatus = ['draft', 'pending', 'paid', 'overdue', 'cancelled'];
    const status = get('status').toLowerCase();
    return { ...common, invoice_number: invoiceNumber, amount, status: validStatus.includes(status) ? status : 'draft', issue_date: parseDate(get('issue_date')), due_date: get('due_date') ? parseDate(get('due_date')) : null, notes: get('notes') || null };
  }
  if (target === 'expenses') {
    const description = get('description');
    const amount = parseAmount(get('amount'));
    if (!description || amount === null || amount < 0) return null;
    return { ...common, description, category: get('category') || 'Other', amount, date: parseDate(get('date')), notes: get('notes') || null };
  }
  const product = get('product');
  const total = parseAmount(get('total'));
  if (!product || total === null || total < 0) return null;
  const quantity = parseAmount(get('quantity')) || 1;
  const validStatus = ['pending', 'processing', 'completed', 'cancelled'];
  const status = get('status').toLowerCase();
  return { ...common, product, quantity: Math.max(1, Math.floor(quantity)), total, status: validStatus.includes(status) ? status : 'pending', order_date: parseDate(get('order_date')), notes: get('notes') || null };
}

/**
 * Evaluates the caller's billing entitlement from the server-authoritative
 * subscriptions row. Mirrors the policy in src/lib/billing.ts so the Edge
 * Function can decide independently of the browser.
 */
function evaluateEntitlement(record: { entitlement?: string | null; trial_end?: string | null; current_period_end?: string | null; paid_through?: string | null } | null): string {
  if (!record || !record.entitlement) return 'no_provider';
  const now = Date.now();
  const remaining = (iso: string | null | undefined) => {
    if (!iso) return null;
    const parsed = Date.parse(iso);
    return Number.isFinite(parsed) ? parsed - now : null;
  };
  switch (record.entitlement) {
    case 'trialing': {
      const trialEnd = remaining(record.trial_end);
      return trialEnd === null ? 'expired' : trialEnd > 0 ? 'trialing' : 'expired';
    }
    case 'active':
      return 'active';
    case 'past_due': {
      const paidThrough = remaining(record.paid_through);
      if (paidThrough !== null && paidThrough > 0) return 'past_due';
      const periodEnd = remaining(record.current_period_end);
      if (periodEnd !== null && periodEnd > 0) return 'past_due';
      return 'unpaid';
    }
    case 'cancelled': {
      const paidThrough = remaining(record.paid_through);
      return paidThrough !== null && paidThrough > 0 ? 'cancelled' : 'expired';
    }
    default:
      return record.entitlement;
  }
}

const CORE_ENTITLEMENTS = new Set(['trialing', 'active', 'no_provider']);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST for Google Sheets actions.' }, 405);

  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization) return json({ error: 'You must be signed in.' }, 401);
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      console.error('[google-sheets] Missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY function environment.');
      return json({ error: 'The Google Sheets service is not configured correctly. Contact the workspace administrator.' }, 500);
    }

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return json({ error: 'Your session could not be verified. Please sign in again.' }, 401);

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.action !== 'string') return json({ error: 'Choose a valid Google Sheets action.' }, 400);

    /**
     * Server-side entitlement check.
     *
     * Runs with the service-role client so it bypasses RLS, but the check is
     * still enforced here: the service role is not allowed to skip it. The
     * user ID is derived from the verified session above and never trusted
     * from client input. Fails closed — a lookup error or missing billing
     * state denies access rather than defaulting to allow.
     *
     * 'disconnect' is intentionally NOT gated: it is an account-management
     * action that must remain available after trial expiry.
     */
    if (body.action !== 'disconnect') {
      const { data: billingRow, error: billingError } = await admin
        .from('subscriptions')
        .select('entitlement, trial_end, current_period_end, paid_through')
        .eq('user_id', user.id)
        .maybeSingle();

      if (billingError) {
        console.error('[google-sheets] entitlement lookup failed:', billingError.message);
        return json({ error: 'We could not verify your subscription. Please try again.' }, 503);
      }

      const entitlement = evaluateEntitlement(
        billingRow as { entitlement?: string | null; trial_end?: string | null; current_period_end?: string | null; paid_through?: string | null } | null,
      );

      if (!CORE_ENTITLEMENTS.has(entitlement)) {
        return json(
          { error: 'Your trial has expired or your subscription is not active. Visit Billing to continue using Google Sheets.' },
          403,
        );
      }
    }

    if (body.action === 'disconnect') {
      const { error: secretDeleteError } = await admin.from('google_connection_secrets').delete().eq('user_id', user.id);
      if (secretDeleteError) throw new Error('Your Google authorization could not be removed. Please try again.');
      const { error: metadataDeleteError } = await admin.from('google_connections').delete().eq('user_id', user.id);
      if (metadataDeleteError) throw new Error('Your Google connection could not be removed. Please try again.');
      return json({ disconnected: true });
    }

    if (body.action === 'sync') {
      const spreadsheetId = typeof body.spreadsheetId === 'string' ? body.spreadsheetId.trim() : '';
      const sheetName = typeof body.sheetName === 'string' ? body.sheetName.trim() : '';
      if (!spreadsheetId || !sheetName) return json({ error: 'Provide a spreadsheet ID and sheet tab name.' }, 400);
      const { data: secret, error: secretError } = await admin.from('google_connection_secrets').select('refresh_token_ciphertext').eq('user_id', user.id).maybeSingle();
      if (secretError) throw new Error('Your Google connection could not be loaded. Please reconnect Google Sheets.');
      if (!secret) return json({ error: 'Connect Google Sheets before importing.' }, 400);
      const token = await googleAccessToken(await decrypt(secret.refresh_token_ciphertext));

      const range = sheetRange(sheetName, 5002);
      const result = await googleGet(`v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}`, token) as { values?: unknown[][] };
      const values = (result.values || []) as unknown[][];
      if (!values.length || !values[0].some((value) => String(value ?? '').trim())) return json({ error: 'This sheet is empty or has no header row. Add column headers and try again.' }, 400);
      if (values.length > 5001) return json({ error: 'This sheet has more than 5,000 data rows. Split it into smaller imports for the MVP.' }, 400);
      const headers = values[0].map((value) => String(value ?? '').trim());

      if (!allowedTargets.includes(body.target as Target)) return json({ error: 'Choose a supported import type.' }, 400);
      const mapping = body.mapping;
      if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) return json({ error: 'Map your columns before importing.' }, 400);
      const target = body.target as Target;
      validateMapping(target, headers, mapping as Record<string, unknown>);
      const dataRows = values.slice(1) as unknown[][];
      const records = dataRows
        .map((row) => row.map((cell) => String(cell ?? '')))
        .filter((row) => row.some((cell) => cell.trim()))
        .map((row) => mapRecord(target, user.id, headers, row, mapping as Record<string, unknown>))
        .filter((record): record is NonNullable<typeof record> => record !== null);

      if (records.length) {
        const { error } = await admin.from(target).insert(records as never[]);
        if (error) throw new Error(`Import failed: ${error.message}`);
      }
      const { error: connectionError } = await admin.from('google_connections').update({ spreadsheet_id: spreadsheetId, spreadsheet_name: String(body.spreadsheetName || ''), selected_sheet: sheetName }).eq('user_id', user.id);
      if (connectionError) console.warn('[google-sheets] Imported data, but spreadsheet metadata was not updated:', connectionError.message);
      return json({ imported: records.length, skipped: Math.max(dataRows.length - records.length, 0) });
    }

    if (body.action === 'list-tabs') {
      const spreadsheetId = typeof body.spreadsheetId === 'string' ? body.spreadsheetId.trim() : '';
      if (!spreadsheetId) return json({ error: 'Provide a spreadsheet ID.' }, 400);
      const { data: secret, error: secretError } = await admin.from('google_connection_secrets').select('refresh_token_ciphertext').eq('user_id', user.id).maybeSingle();
      if (secretError) throw new Error('Your Google connection could not be loaded. Please reconnect Google Sheets.');
      if (!secret) return json({ error: 'Connect Google Sheets before importing.' }, 400);
      const token = await googleAccessToken(await decrypt(secret.refresh_token_ciphertext));

      // Fetch spreadsheet metadata (tab list)
      const meta = await googleGet(`v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties(sheetId,title,index),properties(title)`, token) as { sheets?: Array<{ properties: { sheetId: number; title: string; index: number } }>; properties?: { title: string } };
      const spreadsheetName = meta?.properties?.title || null;
      const sheets = (meta?.sheets || []) as Array<{ properties: { sheetId: number; title: string; index: number } }>;

      // Batch-get the header row (row 1) for every tab in one call
      const ranges = sheets.map((s) => sheetRange(s.properties.title, 1));
      const batchUrl = `v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?` + ranges.map((r) => `ranges=${r}`).join('&');
      const batch = await googleGet(batchUrl, token) as { valueRanges?: Array<{ range: string; values?: unknown[][] }> } | null;
      const valueRanges = batch?.valueRanges || [];

      // Map range -> values for header lookup
      const headersBySheet = new Map<string, string[]>();
      for (const vr of valueRanges) {
        const rangeMatch = vr.range.match(/'?([^']+)'?!1:1/) || vr.range.match(/([^!]+)!1:1/);
        const sheetName = rangeMatch ? rangeMatch[1] : '';
        const values = (vr.values || []) as unknown[][];
        headersBySheet.set(sheetName, values[0] ? values[0].map((v) => String(v ?? '').trim()) : []);
      }

      const tabList = sheets.map((s) => {
        const title = s.properties.title;
        const headers = headersBySheet.get(title) || [];
        return {
          sheetId: s.properties.sheetId,
          sheetName: title,
          index: s.properties.index,
          headers,
          rowCount: Math.max(headers.length ? 1 : 0, 0),
          detectedEntity: headers.length ? detectEntityFromHeaders(headers) : 'clients',
        };
      });

      return json({
        spreadsheetId,
        spreadsheetName,
        sheets: tabList,
      });
    }

    if (body.action === 'preview-tab') {
      const spreadsheetId = typeof body.spreadsheetId === 'string' ? body.spreadsheetId.trim() : '';
      const sheetName = typeof body.sheetName === 'string' ? body.sheetName.trim() : '';
      if (!spreadsheetId || !sheetName) return json({ error: 'Provide a spreadsheet ID and sheet tab name.' }, 400);
      const { data: secret, error: secretError } = await admin.from('google_connection_secrets').select('refresh_token_ciphertext').eq('user_id', user.id).maybeSingle();
      if (secretError) throw new Error('Your Google connection could not be loaded. Please reconnect Google Sheets.');
      if (!secret) return json({ error: 'Connect Google Sheets before importing.' }, 400);
      const token = await googleAccessToken(await decrypt(secret.refresh_token_ciphertext));

      const range = sheetRange(sheetName, 5002);
      const result = await googleGet(`v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}`, token) as { values?: unknown[][] };
      const values = (result.values || []) as unknown[][];
      if (!values.length || !values[0].some((value) => String(value ?? '').trim())) return json({ error: 'This sheet is empty or has no header row. Add column headers and try again.' }, 400);
      if (values.length > 5001) return json({ error: 'This sheet has more than 5,000 data rows.' }, 400);
      const headers = values[0].map((value) => String(value ?? '').trim());
      const dataRows = values.slice(1).map((row) => row.map((cell) => String(cell ?? ''))).filter((row) => row.some((cell) => cell.trim()));
      return json({
        spreadsheetId,
        sheetName,
        headers,
        rows: dataRows,
        rowCount: dataRows.length,
        detectedEntity: headers.length ? detectEntityFromHeaders(headers) : 'clients',
      });
    }

    if (body.action === 'sync-multi') {
      const spreadsheetId = typeof body.spreadsheetId === 'string' ? body.spreadsheetId.trim() : '';
      const spreadsheetName = typeof body.spreadsheetName === 'string' ? body.spreadsheetName.trim() : '';
      const tabMappings = body.tabMappings;
      if (!spreadsheetId) return json({ error: 'Provide a spreadsheet ID.' }, 400);
      if (!tabMappings || typeof tabMappings !== 'object' || Array.isArray(tabMappings)) return json({ error: 'Provide per-tab mappings.' }, 400);

      const { data: secret, error: secretError } = await admin.from('google_connection_secrets').select('refresh_token_ciphertext').eq('user_id', user.id).maybeSingle();
      if (secretError) throw new Error('Your Google connection could not be loaded. Please reconnect Google Sheets.');
      if (!secret) return json({ error: 'Connect Google Sheets before importing.' }, 400);
      const token = await googleAccessToken(await decrypt(secret.refresh_token_ciphertext));

      const mappings = tabMappings as Record<string, { targetEntity?: string; included?: boolean; mapping?: Record<string, unknown> }>;

      // Process tabs in dependency order: Clients → Invoices → Expenses → Orders
      const results: Array<{ sheetName: string; targetEntity: string; imported: number; skipped: number }> = [];
      let totalImported = 0;
      let totalSkipped = 0;

      for (const targetEntity of ENTITY_IMPORT_ORDER) {
        for (const [sheetName, mapping] of Object.entries(mappings)) {
          if (!mapping || mapping.included === false) continue;
          if (mapping.targetEntity !== targetEntity && mapping.targetEntity !== 'skip') continue;
          if (mapping.targetEntity === 'skip') continue;

          const target = mapping.targetEntity as Target;
          const colMapping = mapping.mapping;
          if (!colMapping || typeof colMapping !== 'object' || Array.isArray(colMapping)) continue;

          const range = sheetRange(sheetName, 5002);
          const result = await googleGet(`v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}`, token) as { values?: unknown[][] };
          const values = (result.values || []) as unknown[][];
          if (!values.length || !values[0].some((value) => String(value ?? '').trim())) continue;
          if (values.length > 5001) continue;
          const headers = values[0].map((value) => String(value ?? '').trim());

          try {
            validateMapping(target, headers, colMapping as Record<string, unknown>);
          } catch {
            continue; // Skip tabs with invalid mapping
          }

          const dataRows = values.slice(1) as unknown[][];
          const records = dataRows
            .map((row) => row.map((cell) => String(cell ?? '')))
            .filter((row) => row.some((cell) => cell.trim()))
            .map((row) => mapRecord(target, user.id, headers, row, colMapping as Record<string, unknown>))
            .filter((record): record is NonNullable<typeof record> => record !== null);

          let imported = 0;
          let skipped = Math.max(dataRows.length - records.length, 0);
          let recordsToImport = records;

          if (recordsToImport.length) {
            try {
              const { error } = await admin.from(target).insert(recordsToImport as never[]);
              if (error) throw new Error(`Import failed for ${sheetName}: ${error.message}`);
              imported = recordsToImport.length;
            } catch (err) {
              console.error(`[google-sheets] sync-multi insert failed for ${sheetName}`, err);
              skipped += recordsToImport.length;
              recordsToImport = [];
            }
          }

          totalImported += imported;
          totalSkipped += skipped;
          results.push({ sheetName, targetEntity: target, imported, skipped });
        }
      }

      // Persist tab mappings on the connection record
      const persistMappings: Record<string, GoogleTabMapping> = {};
      for (const [sheetName, mapping] of Object.entries(mappings)) {
        persistMappings[sheetName] = {
          targetEntity: (mapping.targetEntity as EntityName | 'skip') || 'skip',
          included: mapping.included !== false,
          mapping: (mapping.mapping as Record<string, string>) || {},
        };
      }
      const { error: connError } = await admin.from('google_connections').upsert({
        user_id: user.id,
        provider: 'google',
        spreadsheet_id: spreadsheetId,
        spreadsheet_name: spreadsheetName || null,
        tab_mappings: persistMappings,
      }, { onConflict: 'user_id' });
      if (connError) console.warn('[google-sheets] synced data, but tab_mappings not persisted:', connError.message);

      return json({
        spreadsheetId,
        spreadsheetName,
        results,
        totalImported,
        totalSkipped,
      });
    }

    return json({ error: 'Unsupported Google Sheets action.' }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to process your Google Sheet.';
    const errorStatus = error instanceof Error ? (error as Error & { status?: number }).status : undefined;
    const errorReason = error instanceof Error ? (error as Error & { reason?: string }).reason : undefined;
    const errorDomain = error instanceof Error ? (error as Error & { domain?: string }).domain : undefined;
    const status = typeof errorStatus === 'number' ? errorStatus : 500;
    console.error('[google-sheets] Request failed:', { message, status, reason: errorReason, domain: errorDomain });
    return json({ error: message, reason: errorReason, domain: errorDomain }, status);
  }
});


