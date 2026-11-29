import { describe, expect, it } from 'vitest';
import type { Invoice } from '../src/types';
import {
  netProfit,
  netProfitMargin,
  profitResult,
  receivablesAging,
  breakEvenRevenue,
  breakEvenFromUnit,
  safeDivision,
  invoiceRemainingAmount,
  isInvoiceUnpaid,
} from '../src/lib/metrics';

function makeInvoice(overrides: Partial<Invoice>): Invoice {
  return {
    id: 'inv-1',
    user_id: 'u1',
    client_id: 'c1',
    invoice_number: 'FA-2026-0001',
    amount: 1000,
    amount_paid: 0,
    balance_due: 1000,
    status: 'pending',
    issue_date: '2026-02-10',
    due_date: '2026-02-10',
    notes: null,
    tva_rate: null,
    tva_amount: null,
    created_at: '2026-02-10T00:00:00Z',
    updated_at: '2026-02-10T00:00:00Z',
    ...overrides,
  };
}

describe('safeDivision', () => {
  it('divides normally', () => {
    expect(safeDivision(100, 4)).toBe(25);
  });
  it('returns 0 for zero denominator', () => {
    expect(safeDivision(100, 0)).toBe(0);
    expect(safeDivision(0, 0)).toBe(0);
  });
  it('returns 0 for non-finite inputs', () => {
    expect(safeDivision(NaN, 10)).toBe(0);
    expect(safeDivision(10, NaN)).toBe(0);
    expect(safeDivision(Infinity, 10)).toBe(0);
  });
});

describe('netProfit', () => {
  it('computes revenue minus expenses', () => {
    expect(netProfit(10000, 4000)).toBe(6000);
  });
  it('handles zero values', () => {
    expect(netProfit(0, 0)).toBe(0);
    expect(netProfit(5000, 0)).toBe(5000);
    expect(netProfit(0, 3000)).toBe(-3000);
  });
  it('treats non-finite as zero', () => {
    expect(netProfit(NaN, 1000)).toBe(-1000);
    expect(netProfit(1000, NaN)).toBe(1000);
  });
});

describe('netProfitMargin', () => {
  it('computes margin percentage', () => {
    expect(netProfitMargin(6000, 10000)).toBe(60);
  });
  it('returns 0 for zero revenue', () => {
    expect(netProfitMargin(1000, 0)).toBe(0);
    expect(netProfitMargin(0, 0)).toBe(0);
  });
  it('handles negative profit', () => {
    expect(netProfitMargin(-2000, 10000)).toBe(-20);
  });
  it('rounds to 2 decimals', () => {
    expect(netProfitMargin(3333, 10000)).toBe(33.33);
  });
});

describe('profitResult', () => {
  it('returns net profit, margin, revenue, expenses', () => {
    const result = profitResult(10000, 4000);
    expect(result.netProfit).toBe(6000);
    expect(result.netProfitMargin).toBe(60);
    expect(result.revenue).toBe(10000);
    expect(result.expenses).toBe(4000);
  });
  it('zero revenue returns zero margin', () => {
    const result = profitResult(0, 500);
    expect(result.netProfit).toBe(-500);
    expect(result.netProfitMargin).toBe(0);
  });
});

describe('invoiceRemainingAmount', () => {
  it('uses balance_due when positive', () => {
    expect(invoiceRemainingAmount(makeInvoice({ balance_due: 600, amount: 1000, amount_paid: 400 }))).toBe(600);
  });
  it('falls back to amount minus amount_paid', () => {
    expect(invoiceRemainingAmount(makeInvoice({ balance_due: 0, amount: 1000, amount_paid: 300 }))).toBe(700);
  });
  it('returns 0 for fully paid', () => {
    expect(invoiceRemainingAmount(makeInvoice({ balance_due: 0, amount: 500, amount_paid: 500 }))).toBe(0);
  });
});

describe('isInvoiceUnpaid', () => {
  it('returns true for pending with balance', () => {
    expect(isInvoiceUnpaid(makeInvoice({ status: 'pending', balance_due: 500 }))).toBe(true);
  });
  it('returns false for paid', () => {
    expect(isInvoiceUnpaid(makeInvoice({ status: 'paid', balance_due: 500 }))).toBe(false);
  });
  it('returns false for cancelled', () => {
    expect(isInvoiceUnpaid(makeInvoice({ status: 'cancelled', balance_due: 500 }))).toBe(false);
  });
  it('returns false when no remaining amount', () => {
    expect(isInvoiceUnpaid(makeInvoice({ status: 'pending', balance_due: 0, amount: 500, amount_paid: 500 }))).toBe(false);
  });
});

describe('receivablesAging', () => {
  const fixedNow = new Date('2026-06-15T12:00:00Z');

  it('returns empty buckets for no invoices', () => {
    const result = receivablesAging([], fixedNow);
    expect(result.totalOutstanding).toBe(0);
    expect(result.totalOverdue).toBe(0);
    expect(result.totalCurrent).toBe(0);
    expect(result.buckets).toHaveLength(4);
    expect(result.buckets.every((b) => b.amount === 0 && b.count === 0)).toBe(true);
  });

  it('classifies not-yet-due invoice as current', () => {
    const invoices = [makeInvoice({ due_date: '2026-07-01', balance_due: 500 })];
    const result = receivablesAging(invoices, fixedNow);
    expect(result.totalCurrent).toBe(500);
    expect(result.totalOverdue).toBe(0);
    expect(result.buckets.find((b) => b.key === 'current')?.amount).toBe(500);
  });

  it('classifies 1-30 days late', () => {
    const invoices = [makeInvoice({ due_date: '2026-06-01', balance_due: 300 })];
    const result = receivablesAging(invoices, fixedNow);
    expect(result.buckets.find((b) => b.key === '1-30')?.amount).toBe(300);
    expect(result.totalOverdue).toBe(300);
  });

  it('classifies 31-60 days late', () => {
    const invoices = [makeInvoice({ due_date: '2026-05-01', balance_due: 400 })];
    const result = receivablesAging(invoices, fixedNow);
    expect(result.buckets.find((b) => b.key === '31-60')?.amount).toBe(400);
    expect(result.totalOverdue).toBe(400);
  });

  it('classifies 60+ days late', () => {
    const invoices = [makeInvoice({ due_date: '2026-03-01', balance_due: 700 })];
    const result = receivablesAging(invoices, fixedNow);
    expect(result.buckets.find((b) => b.key === '60-plus')?.amount).toBe(700);
    expect(result.totalOverdue).toBe(700);
  });

  it('ignores paid and cancelled invoices', () => {
    const invoices = [
      makeInvoice({ id: 'a', status: 'paid', balance_due: 500, due_date: '2026-03-01' }),
      makeInvoice({ id: 'b', status: 'cancelled', balance_due: 500, due_date: '2026-03-01' }),
      makeInvoice({ id: 'c', status: 'pending', balance_due: 300, due_date: '2026-07-01' }),
    ];
    const result = receivablesAging(invoices, fixedNow);
    expect(result.totalOutstanding).toBe(300);
    expect(result.totalCurrent).toBe(300);
  });

  it('handles invoice with no due date as current', () => {
    const invoices = [makeInvoice({ due_date: null, balance_due: 250 })];
    const result = receivablesAging(invoices, fixedNow);
    expect(result.buckets.find((b) => b.key === 'current')?.amount).toBe(250);
  });

  it('sums multiple invoices across buckets', () => {
    const invoices = [
      makeInvoice({ id: 'a', due_date: '2026-07-01', balance_due: 100 }),
      makeInvoice({ id: 'b', due_date: '2026-06-01', balance_due: 200 }),
      makeInvoice({ id: 'c', due_date: '2026-05-01', balance_due: 300 }),
      makeInvoice({ id: 'd', due_date: '2026-03-01', balance_due: 400 }),
    ];
    const result = receivablesAging(invoices, fixedNow);
    expect(result.totalOutstanding).toBe(1000);
    expect(result.totalCurrent).toBe(100);
    expect(result.totalOverdue).toBe(900);
    expect(result.buckets.find((b) => b.key === '1-30')?.count).toBe(1);
    expect(result.buckets.find((b) => b.key === '31-60')?.count).toBe(1);
    expect(result.buckets.find((b) => b.key === '60-plus')?.count).toBe(1);
  });
});

describe('breakEvenRevenue', () => {
  it('computes break-even revenue from fixed costs and margin', () => {
    const result = breakEvenRevenue(5000, 50);
    expect(result.breakEvenRevenue).toBe(10000);
    expect(result.requiredSales).toBe(10000);
    expect(result.marginPercent).toBe(50);
    expect(result.monthlyFixedCosts).toBe(5000);
  });
  it('returns 0 for zero margin', () => {
    const result = breakEvenRevenue(5000, 0);
    expect(result.breakEvenRevenue).toBe(0);
    expect(result.requiredSales).toBe(0);
  });
  it('handles zero fixed costs', () => {
    const result = breakEvenRevenue(0, 50);
    expect(result.breakEvenRevenue).toBe(0);
  });
  it('treats non-finite as zero', () => {
    const result = breakEvenRevenue(NaN, 50);
    expect(result.breakEvenRevenue).toBe(0);
    const result2 = breakEvenRevenue(5000, NaN);
    expect(result2.breakEvenRevenue).toBe(0);
  });
});

describe('breakEvenFromUnit', () => {
  it('computes break-even units', () => {
    const result = breakEvenFromUnit(100, 40, 3000);
    expect(result.contributionMarginPerUnit).toBe(60);
    expect(result.breakEvenUnits).toBe(50);
  });
  it('returns 0 units when contribution <= 0', () => {
    expect(breakEvenFromUnit(100, 100, 3000).breakEvenUnits).toBe(0);
    expect(breakEvenFromUnit(100, 120, 3000).breakEvenUnits).toBe(0);
  });
  it('rounds up units', () => {
    const result = breakEvenFromUnit(100, 40, 3001);
    expect(result.breakEvenUnits).toBe(51);
  });
});
