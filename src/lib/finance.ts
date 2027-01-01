import type { Client, Expense, Invoice, Order } from '../types';

/**
 * Safely parse a numeric value coming from Supabase, imported spreadsheets,
 * or legacy columns (numbers, numeric strings, European/Moroccan strings like
 * "6 500,00 DH", null, undefined, NaN). Always returns a finite number (0 if invalid).
 */
export function toSafeNumber(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value !== 'string') return 0;
  const raw = value.trim();
  if (!raw) return 0;
  const withoutUnits = raw
    .replace(/\b(?:dhs?|mad|eur|usd|gbp|cad|tnd|dzd|xof|xaf)\b\.?/gi, '')
    .replace(/[$€£%]/g, '')
    .replace(/[\s\u00a0\u202f]+/g, '');
  const cleaned = withoutUnits.replace(/[^0-9.,-]/g, '');
  if (!cleaned) return 0;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  let normalized: string;
  if (lastComma >= 0 && lastDot >= 0) {
    normalized = lastComma > lastDot
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '');
  } else if (lastComma >= 0) {
    normalized = /^-?[1-9]\d{0,2}(,\d{3})+$/.test(cleaned)
      ? cleaned.replace(/,/g, '')
      : cleaned.replace(',', '.');
  } else {
    normalized = cleaned;
  }
  normalized = normalized.replace(/^\.+|\.+$/g, '');
  if (!normalized || normalized === '-') return 0;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Strict numeric parse returning `null` when a value is explicitly invalid
 * (used when callers need to count invalid rows, e.g. summariseInvoiceMetrics).
 */
export function parseStrictNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;
  const withoutUnits = raw
    .replace(/\b(?:dhs?|mad|eur|usd|gbp|cad|tnd|dzd|xof|xaf)\b\.?/gi, '')
    .replace(/[$€£%]/g, '')
    .replace(/[\s\u00a0\u202f]+/g, '');
  const cleaned = withoutUnits.replace(/[^0-9.,-]/g, '');
  if (!cleaned) return null;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  let normalized: string;
  if (lastComma >= 0 && lastDot >= 0) {
    normalized = lastComma > lastDot
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '');
  } else if (lastComma >= 0) {
    normalized = /^-?[1-9]\d{0,2}(,\d{3})+$/.test(cleaned)
      ? cleaned.replace(/,/g, '')
      : cleaned.replace(',', '.');
  } else {
    normalized = cleaned;
  }
  normalized = normalized.replace(/^\.+|\.+$/g, '');
  if (!normalized || normalized === '-') return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

type RecordLike = Record<string, unknown>;

export function getInvoiceAmount(invoice: Partial<Invoice> | null | undefined): number {
  if (!invoice) return 0;
  const rec = invoice as RecordLike;
  const primary = toSafeNumber(rec.amount);
  if (primary > 0) return primary;
  for (const key of ['total', 'subtotal', 'montant', 'grand_total']) {
    const candidate = toSafeNumber(rec[key]);
    if (candidate > 0) return candidate;
  }
  return Math.max(0, primary);
}

export function getInvoicePaid(invoice: Partial<Invoice> | null | undefined): number {
  if (!invoice) return 0;
  const amount = getInvoiceAmount(invoice);
  const paid = Math.max(0, toSafeNumber(invoice.amount_paid));
  if (invoice.status === 'paid') {
    return paid > 0 ? paid : amount;
  }
  return paid;
}

export function getInvoiceBalanceDue(invoice: Partial<Invoice> | null | undefined): number {
  if (!invoice) return 0;
  if (invoice.status === 'paid' || invoice.status === 'cancelled') return 0;
  const balance = toSafeNumber(invoice.balance_due);
  if (balance > 0) return balance;
  const amount = getInvoiceAmount(invoice);
  const paid = Math.max(0, toSafeNumber(invoice.amount_paid));
  return Math.max(0, amount - paid);
}

export function getExpenseAmount(expense: Partial<Expense> | null | undefined): number {
  if (!expense) return 0;
  const rec = expense as RecordLike;
  const primary = toSafeNumber(rec.amount);
  if (primary > 0) return primary;
  for (const key of ['total', 'cost', 'montant']) {
    const candidate = toSafeNumber(rec[key]);
    if (candidate > 0) return candidate;
  }
  return Math.max(0, primary);
}

export function getOrderTotal(order: Partial<Order> | null | undefined): number {
  if (!order) return 0;
  const rec = order as RecordLike;
  const primary = toSafeNumber(rec.total);
  if (primary > 0) return primary;
  for (const key of ['amount', 'price', 'montant']) {
    const candidate = toSafeNumber(rec[key]);
    if (candidate > 0) return candidate;
  }
  return Math.max(0, primary);
}

export function parseTvaPercent(rate: unknown): number {
  if (rate === null || rate === undefined) return 0;
  const n = toSafeNumber(String(rate).replace('%', ''));
  return n >= 0 && n <= 100 ? n : 0;
}

export function getInvoiceTvaAmount(invoice: Partial<Invoice> | null | undefined): number {
  if (!invoice) return 0;
  const explicit = toSafeNumber(invoice.tva_amount);
  if (explicit > 0) return Math.round(explicit * 100) / 100;
  const percent = parseTvaPercent(invoice.tva_rate);
  if (percent <= 0) return 0;
  return Math.round(getInvoiceAmount(invoice) * (percent / 100) * 100) / 100;
}

export function getExpenseTvaAmount(expense: Partial<Expense> | null | undefined): number {
  if (!expense) return 0;
  const explicit = toSafeNumber(expense.tva_amount);
  if (explicit > 0) return Math.round(explicit * 100) / 100;
  const percent = parseTvaPercent(expense.tva_rate);
  if (percent <= 0) return 0;
  return Math.round(getExpenseAmount(expense) * (percent / 100) * 100) / 100;
}

export function buildClientsMap(clients: Client[]): Map<string, Client> {
  const map = new Map<string, Client>();
  for (const client of clients) {
    if (client?.id) map.set(client.id, client);
  }
  return map;
}

export function resolveClientName(
  record: {
    client_id?: string | null;
    client_name?: string | null;
    client?: { name?: string | null; company?: string | null } | null;
    notes?: string | null;
  } | null | undefined,
  clients?: Client[] | Map<string, Client>,
  fallback = 'Unassigned client',
): string {
  if (!record) return fallback;
  if (record.client?.company?.trim()) return record.client.company.trim();
  if (record.client?.name?.trim()) return record.client.name.trim();
  if (record.client_id && clients) {
    const matched = clients instanceof Map
      ? clients.get(record.client_id)
      : clients.find((c) => c.id === record.client_id);
    if (matched?.company?.trim()) return matched.company.trim();
    if (matched?.name?.trim()) return matched.name.trim();
  }
  const legacyName = typeof record.client_name === 'string' ? record.client_name.trim() : '';
  if (legacyName) return legacyName;
  if (typeof record.notes === 'string') {
    const match = record.notes.match(/client\s*:\s*([^·|\n]+)/i);
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return fallback;
}
