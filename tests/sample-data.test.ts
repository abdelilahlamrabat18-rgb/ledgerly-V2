import { describe, expect, it, beforeEach } from 'vitest';
import { formatWhatsAppReminderMessage } from '../src/lib/whatsapp';
import {
  SAMPLE_CLIENTS,
  SAMPLE_INVOICES,
  SAMPLE_EXPENSES,
  SAMPLE_ORDERS,
  isSampleDataActive,
  setSampleDataActive,
} from '../src/lib/sample-data';

// Mock window.localStorage for node environment
const store: Record<string, string> = {};
const mockWindow = {
  localStorage: {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; },
  },
};
Object.defineProperty(globalThis, 'window', { value: mockWindow, writable: true });

describe('formatWhatsAppReminderMessage (localized)', () => {
  const base = {
    clientName: 'Nora Martinez',
    invoiceNumber: 'INV-2001',
    balanceDue: 4850,
    dueDate: '2026-03-20',
  };

  it('renders English with client name, invoice, amount, due date', () => {
    const msg = formatWhatsAppReminderMessage({ language: 'en', ...base });
    expect(msg).toContain('Nora Martinez');
    expect(msg).toContain('INV-2001');
    expect(msg).toMatch(/\$4/);
    expect(msg).toContain('2026');
    expect(msg).toContain('20');
    expect(msg).toContain('Thank you,');
  });

  it('renders French with client name, invoice, amount, due date', () => {
    const msg = formatWhatsAppReminderMessage({ language: 'fr', ...base });
    expect(msg).toContain('Nora Martinez');
    expect(msg).toContain('INV-2001');
    expect(msg).toContain('850');
    expect(msg).toContain('2026');
    expect(msg).toContain('Cordialement,');
  });

  it('renders Arabic (RTL) with client name, invoice, amount, due date', () => {
    const msg = formatWhatsAppReminderMessage({ language: 'ar', ...base });
    expect(msg).toContain('Nora Martinez');
    expect(msg).toContain('INV-2001');
    expect(msg).toContain('شكراً،');
  });

  it('uses balance due when provided', () => {
    const msg = formatWhatsAppReminderMessage({ language: 'en', ...base, balanceDue: 750 });
    expect(msg).toMatch(/\$750/);
  });

  it('handles null due date gracefully', () => {
    const msg = formatWhatsAppReminderMessage({ language: 'en', ...base, dueDate: null });
    expect(msg).toContain('not specified');
  });
});

describe('sample data arrays', () => {
  it('SAMPLE_CLIENTS has required fields and sample-prefixed ids', () => {
    expect(SAMPLE_CLIENTS.length).toBeGreaterThan(0);
    for (const c of SAMPLE_CLIENTS) {
      expect(c.id.startsWith('sample-')).toBe(true);
      expect(c.name).toBeTruthy();
      expect(c.company).toBeTruthy();
    }
  });

  it('SAMPLE_INVOICES has a mix of paid, pending, overdue statuses', () => {
    const statuses = new Set(SAMPLE_INVOICES.map((i) => i.status));
    expect(statuses.has('paid')).toBe(true);
    expect(statuses.has('pending')).toBe(true);
    expect(statuses.has('overdue')).toBe(true);
    for (const inv of SAMPLE_INVOICES) {
      expect(inv.id.startsWith('sample-')).toBe(true);
      expect(inv.balance_due).toBeDefined();
    }
  });

  it('SAMPLE_EXPENSES and SAMPLE_ORDERS are non-empty with sample ids', () => {
    expect(SAMPLE_EXPENSES.length).toBeGreaterThan(0);
    expect(SAMPLE_ORDERS.length).toBeGreaterThan(0);
    for (const e of SAMPLE_EXPENSES) expect(e.id.startsWith('sample-')).toBe(true);
    for (const o of SAMPLE_ORDERS) expect(o.id.startsWith('sample-')).toBe(true);
  });
});

describe('sample data active flag (localStorage)', () => {
  beforeEach(() => {
    try { localStorage.removeItem('ledgerly:sample-data-active'); } catch {}
  });

  it('defaults to inactive', () => {
    expect(isSampleDataActive()).toBe(false);
  });

  it('sets and reads active flag', () => {
    setSampleDataActive(true);
    expect(isSampleDataActive()).toBe(true);
    setSampleDataActive(false);
    expect(isSampleDataActive()).toBe(false);
  });
});
