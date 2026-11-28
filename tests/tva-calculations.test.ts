import { describe, expect, it } from 'vitest';
import type { Invoice, Expense, TVARate } from '../src/types';
import { suggestNextInvoiceNumber, computeTVA, aggregateTVASummary, tvaRatePercent } from '../src/lib/tva';

function invoice(overrides: Partial<Invoice>): Invoice {
  return {
    id: 'inv-1',
    user_id: 'u1',
    client_id: 'c1',
    invoice_number: 'FA-2026-0001',
    amount: 1000,
    amount_paid: 0,
    balance_due: 1000,
    status: 'paid',
    issue_date: '2026-02-10',
    due_date: '2026-03-10',
    notes: null,
    tva_rate: null,
    tva_amount: null,
    created_at: '2026-02-10T00:00:00Z',
    updated_at: '2026-02-10T00:00:00Z',
    ...overrides,
  };
}

function expense(overrides: Partial<Expense>): Expense {
  return {
    id: 'exp-1',
    user_id: 'u1',
    description: 'Office supplies',
    category: 'Office',
    amount: 200,
    date: '2026-02-05',
    tva_rate: null,
    tva_amount: null,
    notes: null,
    created_at: '2026-02-05T00:00:00Z',
    ...overrides,
  };
}

describe('sequential invoice numbering', () => {
  it('suggests FA-YYYY-0001 when no invoices exist', () => {
    expect(suggestNextInvoiceNumber([], 2026)).toBe('FA-2026-0001');
  });

  it('increments the sequence based on existing numbers for the year', () => {
    const invs = [
      invoice({ invoice_number: 'FA-2026-0001' }),
      invoice({ invoice_number: 'FA-2026-0005' }),
      invoice({ invoice_number: 'FA-2026-0003' }),
    ];
    expect(suggestNextInvoiceNumber(invs, 2026)).toBe('FA-2026-0006');
  });

  it('ignores invoices from other years', () => {
    const invs = [invoice({ invoice_number: 'FA-2025-9999' })];
    expect(suggestNextInvoiceNumber(invs, 2026)).toBe('FA-2026-0001');
  });

  it('pads to 4 digits', () => {
    const invs = [invoice({ invoice_number: 'FA-2026-0009' })];
    expect(suggestNextInvoiceNumber(invs, 2026)).toBe('FA-2026-0010');
  });

  it('allows custom overrides (non-sequential numbers do not break)', () => {
    const invs = [invoice({ invoice_number: 'CUSTOM-99' })];
    expect(suggestNextInvoiceNumber(invs, 2026)).toBe('FA-2026-0001');
  });
});

describe('TVA HT/TTC calculation', () => {
  it('computes zero TVA for 0% rate', () => {
    expect(computeTVA(1000, '0%')).toEqual({ ht: 1000, tva: 0, ttc: 1000 });
  });

  it('computes TVA for 20% rate', () => {
    expect(computeTVA(1000, '20%')).toEqual({ ht: 1000, tva: 200, ttc: 1200 });
  });

  it('computes TVA for 7% rate', () => {
    expect(computeTVA(1000, '7%')).toEqual({ ht: 1000, tva: 70, ttc: 1070 });
  });

  it('computes TVA for 14% rate', () => {
    expect(computeTVA(1000, '14%')).toEqual({ ht: 1000, tva: 140, ttc: 1140 });
  });

  it('handles null rate as 0%', () => {
    expect(computeTVA(1000, null)).toEqual({ ht: 1000, tva: 0, ttc: 1000 });
  });

  it('parses rate percent correctly', () => {
    expect(tvaRatePercent('20%')).toBe(20);
    expect(tvaRatePercent(null)).toBe(0);
    expect(tvaRatePercent(undefined)).toBe(0);
  });

  it('rounds fractional amounts', () => {
    expect(computeTVA(1000.555, '20%').tva).toBeCloseTo(200.11, 1);
  });
});

describe('TVA summary aggregation', () => {
  it('aggregates monthly TVA collected vs deductible', () => {
    const invoices: Invoice[] = [
      invoice({ issue_date: '2026-02-10', amount: 1000, tva_rate: '20%', status: 'paid' }),
      invoice({ issue_date: '2026-02-15', amount: 500, tva_rate: '10%', status: 'pending' }),
      invoice({ issue_date: '2026-02-20', amount: 300, tva_rate: '0%', status: 'draft' }),
    ];
    const expenses: Expense[] = [
      expense({ date: '2026-02-05', amount: 200, tva_rate: '20%' }),
      expense({ date: '2026-02-10', amount: 100, tva_rate: '7%' }),
    ];

    const summary = aggregateTVASummary(invoices, expenses, 'month', 2026, 2);

    expect(summary.period).toBe('month 2026 #2');
    // HT: 1000 + 500 (draft excluded? no - draft not in list; only paid/sent/pending/overdue counted)
    // Actually paid 1000 + pending 500 = 1500 HT; draft 300 excluded
    expect(summary.ht).toBe(1500);
    // TVA collected: 1000*20% + 500*10% = 200 + 50 = 250
    expect(summary.tva_collected).toBe(250);
    // TVA deductible: 200*20% + 100*7% = 40 + 7 = 47
    expect(summary.tva_deductible).toBe(47);
    // Net payable: 250 - 47 = 203
    expect(summary.net_payable).toBe(203);
    expect(summary.invoice_count).toBe(3);
    expect(summary.expense_count).toBe(2);
  });

  it('aggregates quarterly TVA', () => {
    const invoices: Invoice[] = [
      invoice({ issue_date: '2026-01-10', amount: 1000, tva_rate: '20%', status: 'paid' }),
      invoice({ issue_date: '2026-04-10', amount: 1000, tva_rate: '20%', status: 'paid' }),
    ];
    const expenses: Expense[] = [];

    const q1 = aggregateTVASummary(invoices, expenses, 'quarter', 2026, 1);
    expect(q1.ht).toBe(1000);
    expect(q1.tva_collected).toBe(200);

    const q2 = aggregateTVASummary(invoices, expenses, 'quarter', 2026, 2);
    expect(q2.ht).toBe(1000);
    expect(q2.tva_collected).toBe(200);
  });

  it('returns zeros for empty data', () => {
    const summary = aggregateTVASummary([], [], 'month', 2026, 1);
    expect(summary.ht).toBe(0);
    expect(summary.tva_collected).toBe(0);
    expect(summary.tva_deductible).toBe(0);
    expect(summary.net_payable).toBe(0);
    expect(summary.invoice_count).toBe(0);
    expect(summary.expense_count).toBe(0);
  });

  it('excludes draft invoices from collected TVA', () => {
    const invoices: Invoice[] = [
      invoice({ issue_date: '2026-02-10', amount: 1000, tva_rate: '20%', status: 'draft' }),
    ];
    const summary = aggregateTVASummary(invoices, [], 'month', 2026, 2);
    expect(summary.tva_collected).toBe(0);
  });
});
