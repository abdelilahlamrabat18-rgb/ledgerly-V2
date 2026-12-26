import type { Client, EntityName, Expense, Invoice, Order } from '../types';
import { createEntitiesBatch, deleteEntity, listEntity } from '../services/dataService';

export const DEMO_MARKER = '[demo]';
const SAMPLE_FLAG_KEY = 'ledgerly:sample-data-active';
const SAMPLE_ID_PREFIX = 'sample-';

export function hasDemoRecords(records: Array<{ notes?: string | null }>): boolean {
  return records.some((r) => typeof r.notes === 'string' && r.notes.toLowerCase().includes(DEMO_MARKER));
}

const now = new Date();
const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (offsetDays: number) => {
  const d = new Date(now);
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const sampleUserId = 'demo';

export const SAMPLE_CLIENTS: Client[] = [
  {
    id: `${SAMPLE_ID_PREFIX}client-1`,
    user_id: sampleUserId,
    name: 'Nora Martinez',
    email: 'nora@northstar.studio',
    phone: '(415) 555-0182',
    company: 'Northstar Studio',
    address: 'San Francisco, CA',
    notes: 'Prefers email invoicing. [demo]',
    created_at: isoDate(-135),
    updated_at: isoDate(-30),
  },
  {
    id: `${SAMPLE_ID_PREFIX}client-2`,
    user_id: sampleUserId,
    name: 'Marcus Lee',
    email: 'marcus@fieldwork.co',
    phone: '(212) 555-0134',
    company: 'Fieldwork Co.',
    address: 'Brooklyn, NY',
    notes: 'Net-15 terms. [demo]',
    created_at: isoDate(-110),
    updated_at: isoDate(-25),

  },
  {
    id: `${SAMPLE_ID_PREFIX}client-3`,
    user_id: sampleUserId,
    name: 'Aisha Patel',
    email: 'aisha@apexwellness.com',
    phone: '(312) 555-0198',
    company: 'Apex Wellness',
    address: 'Chicago, IL',
    notes: 'Wellness retainer client. [demo]',
    created_at: isoDate(-85),
    updated_at: isoDate(-10),

  },
  {
    id: `${SAMPLE_ID_PREFIX}client-4`,
    user_id: sampleUserId,
    name: 'Oliver Chen',
    email: 'oliver@goodform.design',
    phone: '(206) 555-0128',
    company: 'Goodform Design',
    address: 'Seattle, WA',
    notes: 'Quarterly billing. [demo]',
    created_at: isoDate(-60),
    updated_at: isoDate(-5),

  },
  {
    id: `${SAMPLE_ID_PREFIX}client-5`,
    user_id: sampleUserId,
    name: 'Jasmine Brooks',
    email: 'jasmine@commonthread.org',
    phone: '(512) 555-0166',
    company: 'Common Thread',
    address: 'Austin, TX',
    notes: 'Nonprofit campaign partner. [demo]',
    created_at: isoDate(-30),
    updated_at: isoDate(-2),

  },
];

export const SAMPLE_INVOICES: Invoice[] = [
  {
    id: `${SAMPLE_ID_PREFIX}invoice-1`,
    user_id: sampleUserId,
    client_id: `${SAMPLE_ID_PREFIX}client-1`,
    client: { name: 'Nora Martinez', company: 'Northstar Studio' },
    invoice_number: 'INV-2001',
    amount: 4850,
    amount_paid: 4850,
    balance_due: 0,
    status: 'paid',
    issue_date: isoDate(-40),
    due_date: isoDate(-10),
    notes: 'Website redesign — final. [demo]',
    created_at: isoDate(-125),
    updated_at: isoDate(-100),
  },
  {
    id: `${SAMPLE_ID_PREFIX}invoice-2`,
    user_id: sampleUserId,
    client_id: `${SAMPLE_ID_PREFIX}client-2`,
    client: { name: 'Marcus Lee', company: 'Fieldwork Co.' },
    invoice_number: 'INV-2002',
    amount: 2750,
    amount_paid: 0,
    balance_due: 2750,
    status: 'pending',
    issue_date: isoDate(-20),
    due_date: isoDate(10),
    notes: 'Monthly retainer — March. [demo]',
    created_at: isoDate(-20),
    updated_at: isoDate(-20),
  },
  {
    id: `${SAMPLE_ID_PREFIX}invoice-3`,
    user_id: sampleUserId,
    client_id: `${SAMPLE_ID_PREFIX}client-3`,
    client: { name: 'Aisha Patel', company: 'Apex Wellness' },
    invoice_number: 'INV-2003',
    amount: 3200,
    amount_paid: 0,
    balance_due: 3200,
    status: 'overdue',
    issue_date: isoDate(-50),
    due_date: isoDate(-20),
    notes: 'Wellness campaign — overdue. [demo]',
    created_at: isoDate(-50),
    updated_at: isoDate(-20),
  },
  {
    id: `${SAMPLE_ID_PREFIX}invoice-4`,
    user_id: sampleUserId,
    client_id: `${SAMPLE_ID_PREFIX}client-4`,
    client: { name: 'Oliver Chen', company: 'Goodform Design' },
    invoice_number: 'INV-2004',
    amount: 1900,
    amount_paid: 1900,
    balance_due: 0,
    status: 'paid',
    issue_date: isoDate(-75),
    due_date: isoDate(-45),
    notes: 'Product photography. [demo]',
    created_at: isoDate(-75),
    updated_at: isoDate(-45),
  },
  {
    id: `${SAMPLE_ID_PREFIX}invoice-5`,
    user_id: sampleUserId,
    client_id: `${SAMPLE_ID_PREFIX}client-5`,
    client: { name: 'Jasmine Brooks', company: 'Common Thread' },
    invoice_number: 'INV-2005',
    amount: 1250,
    amount_paid: 500,
    balance_due: 750,
    status: 'pending',
    issue_date: isoDate(-10),
    due_date: isoDate(20),
    notes: 'Content sprint — partial. [demo]',
    created_at: isoDate(-10),
    updated_at: isoDate(-3),
  },
  {
    id: `${SAMPLE_ID_PREFIX}invoice-6`,
    user_id: sampleUserId,
    client_id: `${SAMPLE_ID_PREFIX}client-1`,
    client: { name: 'Nora Martinez', company: 'Northstar Studio' },
    invoice_number: 'INV-2006',
    amount: 6500,
    amount_paid: 6500,
    balance_due: 0,
    status: 'paid',
    issue_date: isoDate(-14),
    due_date: isoDate(16),
    notes: 'Growth advisory sprint. [demo]',
    created_at: isoDate(-14),
    updated_at: isoDate(-7),
  },
];

export const SAMPLE_EXPENSES: Expense[] = [
  {
    id: `${SAMPLE_ID_PREFIX}expense-1`,
    user_id: sampleUserId,
    description: 'Adobe Creative Cloud',
    category: 'Software',
    amount: 79,
    date: isoDate(-25),
    notes: 'Monthly subscription. [demo]',
    created_at: isoDate(-120),
  },
  {
    id: `${SAMPLE_ID_PREFIX}expense-2`,
    user_id: sampleUserId,
    description: 'Coworking membership',
    category: 'Workspace',
    amount: 320,
    date: isoDate(-70),
    notes: 'Desk + meeting rooms. [demo]',
    created_at: isoDate(-70),
  },
  {
    id: `${SAMPLE_ID_PREFIX}expense-3`,
    user_id: sampleUserId,
    description: 'Client lunch — Northstar',
    category: 'Meals',
    amount: 146,
    date: isoDate(-18),
    notes: 'Project kickoff lunch. [demo]',
    created_at: isoDate(-18),
  },
  {
    id: `${SAMPLE_ID_PREFIX}expense-4`,
    user_id: sampleUserId,
    description: 'Domain renewals',
    category: 'Software',
    amount: 112,
    date: isoDate(-12),
    notes: 'ledgerlyhq.app + 2 domains. [demo]',
    created_at: isoDate(-12),
  },
  {
    id: `${SAMPLE_ID_PREFIX}expense-5`,
    user_id: sampleUserId,
    description: 'Printer supplies',
    category: 'Office',
    amount: 68,
    date: isoDate(-8),
    notes: 'Toner and paper. [demo]',
    created_at: isoDate(-8),
  },
];

export const SAMPLE_ORDERS: Order[] = [
  {
    id: `${SAMPLE_ID_PREFIX}order-1`,
    user_id: sampleUserId,
    client_id: `${SAMPLE_ID_PREFIX}client-1`,
    client: { name: 'Nora Martinez', company: 'Northstar Studio' },
    product: 'Brand strategy package',
    quantity: 1,
    total: 4850,
    status: 'completed',
    order_date: isoDate(-30),
    notes: 'Phase 1 complete. [demo]',
    created_at: isoDate(-30),
  },
  {
    id: `${SAMPLE_ID_PREFIX}order-2`,
    user_id: sampleUserId,
    client_id: `${SAMPLE_ID_PREFIX}client-2`,
    client: { name: 'Marcus Lee', company: 'Fieldwork Co.' },
    product: 'Website content sprint',
    quantity: 1,
    total: 2750,
    status: 'processing',
    order_date: isoDate(-18),
    notes: 'In drafting. [demo]',
    created_at: isoDate(-18),
  },
  {
    id: `${SAMPLE_ID_PREFIX}order-3`,
    user_id: sampleUserId,
    client_id: `${SAMPLE_ID_PREFIX}client-3`,
    client: { name: 'Aisha Patel', company: 'Apex Wellness' },
    product: 'Wellness campaign',
    quantity: 1,
    total: 3200,
    status: 'pending',
    order_date: isoDate(-12),
    notes: 'Approved, starting soon. [demo]',
    created_at: isoDate(-12),
  },
  {
    id: `${SAMPLE_ID_PREFIX}order-4`,
    user_id: sampleUserId,
    client_id: `${SAMPLE_ID_PREFIX}client-4`,
    client: { name: 'Oliver Chen', company: 'Goodform Design' },
    product: 'Product photography',
    quantity: 2,
    total: 1900,
    status: 'completed',
    order_date: isoDate(-8),
    notes: 'Delivered. [demo]',
    created_at: isoDate(-8),
  },
];

function isSampleId(id: string | undefined): boolean {
  return Boolean(id) && String(id).startsWith(SAMPLE_ID_PREFIX);
}

/**
 * Delete previously seeded sample records tracked in localStorage so that
 * re-seeding is idempotent and never creates duplicates. Does not touch the
 * active flag or dispatch events (the caller re-seeds and re-dispatches once).
 */
async function deleteTrackedSampleRecords(): Promise<void> {
  const entities: EntityName[] = ['clients', 'invoices', 'expenses', 'orders'];
  for (const entity of entities) {
    const ids = sampleIdsOf(entity);
    for (const id of ids) {
      try { await deleteEntity(entity, id); } catch {}
    }
  }
}

function sampleIdsOf(entity: EntityName): Set<string> {
  const key = `${SAMPLE_FLAG_KEY}:${entity}`;
  try {
    const raw = window.localStorage.getItem(key);
    return new Set<string>(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function saveSampleIds(entity: EntityName, ids: Set<string>) {
  const key = `${SAMPLE_FLAG_KEY}:${entity}`;
  try {
    window.localStorage.setItem(key, JSON.stringify([...ids]));
  } catch {}
}

export function isSampleDataActive(): boolean {
  try {
    return window.localStorage.getItem(SAMPLE_FLAG_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSampleDataActive(active: boolean) {
  try {
    if (active) window.localStorage.setItem(SAMPLE_FLAG_KEY, 'true');
    else window.localStorage.removeItem(SAMPLE_FLAG_KEY);
  } catch {}
}

/**
 * Seed sample data into the workspace. In demo mode this mutates the in-memory
 * demoStore via createEntitiesBatch; in remote mode it inserts via Supabase.
 * Returns the set of created record IDs per entity so they can be cleared later.
 */
export async function seedSampleData(userId: string): Promise<Record<EntityName, string[]>> {
  const created: Record<EntityName, string[]> = {
    clients: [],
    invoices: [],
    expenses: [],
    orders: [],
    payments: [],
  };

  // Idempotent: clear previously seeded sample records before re-seeding.
  await deleteTrackedSampleRecords();

  // Clients first (invoices/orders reference them).
  try {
    const clients = await createEntitiesBatch<Client>('clients', SAMPLE_CLIENTS.map((c) => ({ ...c, user_id: userId })), userId);
    created.clients = clients.map((c) => String(c.id));
  } catch (err) {
    console.error('[ledgerly][sample] seed clients failed', { error: err });
    throw new Error(`Failed to seed sample clients: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Map sample client ids -> created ids so invoices/orders reference real ids.
  const clientIdMap = new Map(SAMPLE_CLIENTS.map((c, i) => [c.id, created.clients[i]]));

  try {
    const invoicesWithClients = SAMPLE_INVOICES.map((inv) => ({
      ...inv,
      client_id: clientIdMap.get(inv.client_id!) || inv.client_id,
      user_id: userId,
    }));
    const createdInvoices = await createEntitiesBatch<Invoice>('invoices', invoicesWithClients, userId);
    created.invoices = createdInvoices.map((inv) => String(inv.id));
  } catch (err) {
    console.error('[ledgerly][sample] seed invoices failed', { error: err });
    throw new Error(`Failed to seed sample invoices: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const expenses = await createEntitiesBatch<Expense>('expenses', SAMPLE_EXPENSES.map((e) => ({ ...e, user_id: userId })), userId);
    created.expenses = expenses.map((e) => String(e.id));
  } catch (err) {
    console.error('[ledgerly][sample] seed expenses failed', { error: err });
    throw new Error(`Failed to seed sample expenses: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const ordersWithClients = SAMPLE_ORDERS.map((ord) => ({
      ...ord,
      client_id: clientIdMap.get(ord.client_id!) || ord.client_id,
      user_id: userId,
    }));
    const createdOrders = await createEntitiesBatch<Order>('orders', ordersWithClients, userId);
    created.orders = createdOrders.map((o) => String(o.id));
  } catch (err) {
    console.error('[ledgerly][sample] seed orders failed', { error: err });
    throw new Error(`Failed to seed sample orders: ${err instanceof Error ? err.message : String(err)}`);
  }

  const allIds = [...created.clients, ...created.invoices, ...created.expenses, ...created.orders];
  ['clients', 'invoices', 'expenses', 'orders'].forEach((entity) =>
    saveSampleIds(entity as EntityName, new Set(created[entity as EntityName]))
  );
  try { window.localStorage.setItem(SAMPLE_FLAG_KEY, 'true'); } catch {}
  try { window.dispatchEvent(new Event('ledgerly:data-updated')); } catch {}

  return created;
}

/**
 * Clear all previously seeded sample records. Removes them from demoStore
 * (demo mode) or deletes via Supabase (remote mode). Clears tracking flags.
 */
export async function clearSampleData(): Promise<void> {
  // Delete children referencing clients first, then clients.
  const entities: EntityName[] = ['invoices', 'orders', 'expenses', 'clients'];
  for (const entity of entities) {
    const idsToDelete = new Set<string>(sampleIdsOf(entity));
    try {
      const existing = await listEntity<{ id?: string; notes?: string | null }>(entity);
      for (const record of existing) {
        if (record.id && typeof record.notes === 'string' && record.notes.toLowerCase().includes(DEMO_MARKER)) {
          idsToDelete.add(String(record.id));
        }
      }
    } catch {
      // Proceed with tracked IDs only.
    }
    for (const id of idsToDelete) {
      try { await deleteEntity(entity, id); } catch {}
    }
    saveSampleIds(entity, new Set());
  }
  try { window.localStorage.removeItem(SAMPLE_FLAG_KEY); } catch {}
  try { window.dispatchEvent(new Event('ledgerly:data-updated')); } catch {}
}
