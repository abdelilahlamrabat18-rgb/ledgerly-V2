import { describe, expect, it } from 'vitest';
import XLSX from 'xlsx';
import { format } from 'date-fns';
import type { AnalyticsPeriod, Client, Expense, Invoice, Order } from '../src/types';
import {
  buildAnalyticsReport,
  computePeriodRange,
  computePreviousPeriodRange,
  generateCsvContent,
  generateJsonContent,
  generateXlsxBuffer,
} from '../src/lib/analyticsEngine';
import { computeTVA, tvaRatePercent } from '../src/lib/tva';

const NOW = new Date('2026-06-15T12:00:00Z');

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
    issue_date: '2026-06-05',
    due_date: '2026-07-05',
    notes: null,
    tva_rate: '20%',
    tva_amount: 200,
    created_at: '2026-06-05T00:00:00Z',
    updated_at: '2026-06-05T00:00:00Z',
    ...overrides,
  };
}

function expense(overrides: Partial<Expense>): Expense {
  return {
    id: 'exp-1',
    user_id: 'u1',
    description: 'Office supplies',
    category: 'Office',
    amount: 400,
    date: '2026-06-05',
    tva_rate: '20%',
    tva_amount: 80,
    notes: null,
    created_at: '2026-06-05T00:00:00Z',
    ...overrides,
  };
}

function client(overrides: Partial<Client>): Client {
  return {
    id: 'c1',
    user_id: 'u1',
    name: 'Alice Corp',
    email: 'alice@example.com',
    phone: null,
    company: 'Alice Corp',
    address: null,
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function order(overrides: Partial<Order>): Order {
  return {
    id: 'ord-1',
    user_id: 'u1',
    client_id: 'c1',
    product: 'Widget',
    quantity: 2,
    total: 100,
    status: 'completed',
    order_date: '2026-06-05',
    notes: null,
    created_at: '2026-06-05T00:00:00Z',
    ...overrides,
  };
}

describe('computePeriodRange', () => {
  it('this_month covers the current calendar month', () => {
    const range = computePeriodRange('this_month', undefined, undefined, NOW);
    expect(format(range.start, 'yyyy-MM-dd')).toBe('2026-06-01');
    expect(format(range.end, 'yyyy-MM-dd')).toBe('2026-06-30');
  });

  it('last_month covers the previous calendar month', () => {
    const range = computePeriodRange('last_month', undefined, undefined, NOW);
    expect(format(range.start, 'yyyy-MM-dd')).toBe('2026-05-01');
    expect(format(range.end, 'yyyy-MM-dd')).toBe('2026-05-31');
  });

  it('last_90_days covers 90 days back from now', () => {
    const range = computePeriodRange('last_90_days', undefined, undefined, NOW);
    expect(format(range.start, 'yyyy-MM-dd')).toBe('2026-03-17');
    expect(format(range.end, 'yyyy-MM-dd')).toBe('2026-06-15');
  });

  it('custom uses the provided start and end', () => {
    const range = computePeriodRange('custom', '2026-01-01', '2026-01-31', NOW);
    expect(format(range.start, 'yyyy-MM-dd')).toBe('2026-01-01');
    expect(format(range.end, 'yyyy-MM-dd')).toBe('2026-01-31');
  });

  it('all_time starts from epoch', () => {
    const range = computePeriodRange('all_time', undefined, undefined, NOW);
    expect(format(range.start, 'yyyy-MM-dd')).toBe('1970-01-01');
  });
});

describe('computePreviousPeriodRange', () => {
  it('returns null for all_time', () => {
    const current = computePeriodRange('all_time', undefined, undefined, NOW);
    expect(computePreviousPeriodRange('all_time', current, undefined, undefined, NOW)).toBeNull();
  });

  it('returns an equal-length previous period for this_month', () => {
    const current = computePeriodRange('this_month', undefined, undefined, NOW);
    const prev = computePreviousPeriodRange('this_month', current, undefined, undefined, NOW)!;
    // Previous period should be May 2026 (30 days) ending before June 1
    expect(format(prev.start, 'yyyy-MM-dd')).toBe('2026-05-02');
    expect(format(prev.end, 'yyyy-MM-dd')).toBe('2026-05-31');
  });

  it('returns an equal-length previous period for last_90_days', () => {
    const current = computePeriodRange('last_90_days', undefined, undefined, NOW);
    const prev = computePreviousPeriodRange('last_90_days', current, undefined, undefined, NOW)!;
    expect(prev).not.toBeNull();
    expect(prev.end.getTime()).toBeLessThan(current.start.getTime());
    // Previous window should be approximately the same length (within one day)
    const lengthMs = current.end.getTime() - current.start.getTime();
    const prevLengthMs = prev.end.getTime() - prev.start.getTime();
    expect(Math.abs(prevLengthMs - lengthMs)).toBeLessThan(86400000);
  });
});

describe('buildAnalyticsReport core financials', () => {
  const invoices: Invoice[] = [
    invoice({ id: 'a', status: 'paid', amount: 1000, tva_amount: 200, tva_rate: '20%', client_id: 'c1', issue_date: '2026-06-05' }),
    invoice({ id: 'b', status: 'pending', amount: 500, tva_amount: 0, tva_rate: null, client_id: 'c1', issue_date: '2026-06-10', balance_due: 500 }),
    invoice({ id: 'c', status: 'paid', amount: 300, tva_amount: 30, tva_rate: '10%', client_id: 'c2', issue_date: '2026-06-20' }),
    invoice({ id: 'd', status: 'paid', amount: 2000, tva_amount: 400, tva_rate: '20%', client_id: 'c1', issue_date: '2026-05-15' }),
  ];
  const expenses: Expense[] = [
    expense({ id: 'x', amount: 400, category: 'Office', tva_amount: 80, tva_rate: '20%', date: '2026-06-05' }),
    expense({ id: 'y', amount: 100, category: 'Office', tva_amount: 0, tva_rate: null, date: '2026-06-10' }),
    expense({ id: 'z', amount: 500, category: 'Travel', tva_amount: 100, tva_rate: '20%', date: '2026-05-15' }),
  ];
  const clients: Client[] = [client({ id: 'c1' }), client({ id: 'c2', name: 'Bob Ltd' })];
  const orders: Order[] = [order()];

  it('filters to the selected period (this_month excludes last_month records)', () => {
    const report = buildAnalyticsReport(invoices, expenses, orders, clients, 'this_month', undefined, undefined, 'USD', 'en', NOW);
    expect(report.summary.invoiceCount).toBe(3);
    expect(report.records.invoices.map((i) => i.id)).toEqual(['a', 'b', 'c']);
  });

  it('includes all records for all_time', () => {
    const report = buildAnalyticsReport(invoices, expenses, orders, clients, 'all_time', undefined, undefined, 'USD', 'en', NOW);
    expect(report.summary.invoiceCount).toBe(4);
  });

  it('computes revenue HT and TTC', () => {
    const report = buildAnalyticsReport(invoices, expenses, orders, clients, 'this_month', undefined, undefined, 'USD', 'en', NOW);
    // Paid invoices in June: a (1000+200) + c (300+30) = 1300 HT, 1530 TTC
    expect(report.summary.revenueHt).toBe(1300);
    expect(report.summary.revenueTtc).toBe(1530);
  });

  it('computes total expenses for the period', () => {
    const report = buildAnalyticsReport(invoices, expenses, orders, clients, 'this_month', undefined, undefined, 'USD', 'en', NOW);
    expect(report.summary.totalExpenses).toBe(500);
  });

  it('computes net profit and margin', () => {
    const report = buildAnalyticsReport(invoices, expenses, orders, clients, 'this_month', undefined, undefined, 'USD', 'en', NOW);
    expect(report.summary.netProfit).toBe(800);
    expect(report.summary.netProfitMargin).toBeCloseTo(61.54, 1);
  });

  it('computes period-over-period revenue delta vs previous month', () => {
    const report = buildAnalyticsReport(invoices, expenses, orders, clients, 'this_month', undefined, undefined, 'USD', 'en', NOW);
    // Previous month (May): invoice d paid 2000, expense z 500
    // revenue delta = (1300 - 2000) / 2000 * 100 = -35
    expect(report.summary.revenueDeltaPercent).toBe(-35);
    // expense delta = (500 - 500) / 500 * 100 = 0
    expect(report.summary.expenseDeltaPercent).toBe(0);
  });

  it('is safe on zero baseline for delta', () => {
    const report = buildAnalyticsReport([], [], [], [], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    expect(report.summary.revenueDeltaPercent).toBe(0);
    expect(report.summary.expenseDeltaPercent).toBe(0);
    expect(report.summary.netProfit).toBe(0);
    expect(report.summary.netProfitMargin).toBe(0);
  });
});

describe('buildAnalyticsReport tax / TVA', () => {
  const invoices: Invoice[] = [
    invoice({ id: 'a', status: 'paid', amount: 1000, tva_amount: 200, tva_rate: '20%', issue_date: '2026-06-05' }),
    invoice({ id: 'c', status: 'paid', amount: 300, tva_amount: 30, tva_rate: '10%', issue_date: '2026-06-20' }),
  ];
  const expenses: Expense[] = [
    expense({ id: 'x', amount: 400, category: 'Office', tva_amount: 80, tva_rate: '20%', date: '2026-06-05' }),
    expense({ id: 'y', amount: 100, category: 'Office', tva_amount: 0, tva_rate: null, date: '2026-06-10' }),
  ];

  it('aggregates collected vs deductible tax', () => {
    const report = buildAnalyticsReport(invoices, expenses, [], [], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    // Collected: 200 + 30 = 230; Deductible: 80 + 0 = 80; Net: 150
    expect(report.tax.collectedTotal).toBe(230);
    expect(report.tax.deductibleTotal).toBe(80);
    expect(report.tax.netTaxBalance).toBe(150);
  });

  it('groups tax by rate', () => {
    const report = buildAnalyticsReport(invoices, expenses, [], [], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    const byRate = report.tax.byRate;
    const rate20 = byRate.find((b) => b.rate === '20%');
    const rate10 = byRate.find((b) => b.rate === '10%');
    expect(rate20?.collected).toBe(200);
    expect(rate20?.deductible).toBe(80);
    expect(rate10?.collected).toBe(30);
    expect(rate10?.deductible).toBe(0);
  });
});

describe('buildAnalyticsReport top breakdowns', () => {
  const invoices: Invoice[] = [
    invoice({ id: 'a', status: 'paid', amount: 1000, client_id: 'c1', issue_date: '2026-06-05' }),
    invoice({ id: 'c', status: 'paid', amount: 300, client_id: 'c2', issue_date: '2026-06-20' }),
    invoice({ id: 'b', status: 'pending', amount: 500, client_id: 'c1', issue_date: '2026-06-10', balance_due: 500 }),
  ];
  const expenses: Expense[] = [
    expense({ id: 'x', amount: 400, category: 'Office', date: '2026-06-05' }),
    expense({ id: 'y', amount: 100, category: 'Office', date: '2026-06-10' }),
    expense({ id: 'w', amount: 250, category: 'Travel', date: '2026-06-12' }),
  ];
  const clients: Client[] = [client({ id: 'c1' }), client({ id: 'c2', name: 'Bob Ltd' })];

  it('ranks top clients by revenue', () => {
    const report = buildAnalyticsReport(invoices, expenses, [], clients, 'this_month', undefined, undefined, 'USD', 'en', NOW);
    expect(report.breakdowns.topClients.length).toBe(2);
    expect(report.breakdowns.topClients[0].name).toBe('Alice Corp');
    expect(report.breakdowns.topClients[0].revenue).toBe(1000);
    expect(report.breakdowns.topClients[1].name).toBe('Bob Ltd');
    expect(report.breakdowns.topClients[1].revenue).toBe(300);
  });

  it('ranks top expense categories', () => {
    const report = buildAnalyticsReport(invoices, expenses, [], clients, 'this_month', undefined, undefined, 'USD', 'en', NOW);
    expect(report.breakdowns.topExpenseCategories[0].category).toBe('Office');
    expect(report.breakdowns.topExpenseCategories[0].total).toBe(500);
    expect(report.breakdowns.topExpenseCategories[1].category).toBe('Travel');
    expect(report.breakdowns.topExpenseCategories[1].total).toBe(250);
  });

  it('computes unpaid and overdue balance', () => {
    const report = buildAnalyticsReport(invoices, expenses, [], clients, 'this_month', undefined, undefined, 'USD', 'en', NOW);
    // Invoice b pending balance_due 500, due 2026-07-05 (future, not overdue as of 2026-06-15)
    expect(report.breakdowns.unpaidBalance).toBe(500);
    expect(report.breakdowns.overdueBalance).toBe(0);
    expect(report.breakdowns.unpaidInvoiceCount).toBe(1);
  });
});

describe('buildAnalyticsReport JSON structure', () => {
  it('produces a well-formed report payload', () => {
    const report = buildAnalyticsReport([invoice()], [expense()], [order()], [client()], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    expect(report.metadata.period).toBe('this_month');
    expect(report.metadata.periodLabel).toBe('This Month');
    expect(report.metadata.startDate).toBe('2026-06-01');
    expect(report.metadata.endDate).toBe('2026-06-30');
    expect(report.metadata.currency).toBe('USD');
    expect(report.metadata.generatedAt).toBe(NOW.toISOString());
    expect(report.summary).toHaveProperty('revenueHt');
    expect(report.summary).toHaveProperty('netProfit');
    expect(report.summary).toHaveProperty('netProfitMargin');
    expect(report.tax).toHaveProperty('collectedTotal');
    expect(report.tax).toHaveProperty('deductibleTotal');
    expect(report.tax).toHaveProperty('netTaxBalance');
    expect(report.tax).toHaveProperty('byRate');
    expect(report.breakdowns).toHaveProperty('topClients');
    expect(report.breakdowns).toHaveProperty('topExpenseCategories');
    expect(report.records).toHaveProperty('invoices');
    expect(report.records).toHaveProperty('expenses');
    expect(report.records).toHaveProperty('orders');
  });

  it('serializes to JSON without loss', () => {
    const report = buildAnalyticsReport([invoice()], [expense()], [], [], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    const json = generateJsonContent(report);
    const parsed = JSON.parse(json);
    expect(parsed.metadata.period).toBe('this_month');
    expect(parsed.summary.revenueHt).toBe(1000);
  });
});

describe('generateCsvContent formula injection & UTF-8 BOM', () => {
  const headers = [
    { key: 'invoice_number', label: 'Invoice #' },
    { key: 'client', label: 'Client' },
    { key: 'amount', label: 'Amount' },
    { key: 'notes', label: 'Notes' },
  ];

  it('prefixes cells starting with formula characters', () => {
    const rows = [
      { invoice_number: '=1+1', client: 'Normal', amount: 100, notes: 'ok' },
      { invoice_number: 'FA-1', client: '+100', amount: 200, notes: 'ok' },
      { invoice_number: 'FA-2', client: '-50', amount: 300, notes: 'ok' },
      { invoice_number: 'FA-3', client: '@admin', amount: 400, notes: 'ok' },
    ];
    const csv = generateCsvContent(rows, headers);
    const lines = csv.split('\n');
    // First data line (after BOM + header)
    expect(lines[1]).toContain("'=1+1");
    expect(lines[2]).toContain("'+100");
    expect(lines[3]).toContain("'-50");
    expect(lines[4]).toContain("'@admin");
  });

  it('starts with UTF-8 BOM', () => {
    const csv = generateCsvContent([], headers);
    expect(csv.startsWith('\uFEFF')).toBe(true);
  });

  it('quotes fields containing commas and escapes quotes', () => {
    const rows = [{ invoice_number: 'FA-1', client: 'Smith, John', amount: 100, notes: 'said "hi"' }];
    const csv = generateCsvContent(rows, headers);
    expect(csv).toContain('"Smith, John"');
    expect(csv).toContain('"said ""hi""');
  });
});

describe('generateXlsxBuffer', () => {
  it('generates a multi-sheet workbook', () => {
    const report = buildAnalyticsReport([invoice()], [expense()], [order()], [client()], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    const buffer = generateXlsxBuffer(report);
    expect(buffer instanceof Uint8Array || ArrayBuffer.isView(buffer)).toBe(true);
    expect(buffer.byteLength).toBeGreaterThan(0);

    const workbook = XLSX.read(buffer, { type: 'array' });
    expect(workbook.SheetNames).toContain('Summary');
    expect(workbook.SheetNames).toContain('Invoices');
    expect(workbook.SheetNames).toContain('Expenses');
    expect(workbook.SheetNames).toContain('Top Breakdowns');
  });

  it('contains formatted summary metrics on the Summary sheet', () => {
    const report = buildAnalyticsReport([invoice()], [expense()], [], [], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    const buffer = generateXlsxBuffer(report);
    const workbook = XLSX.read(buffer, { type: 'array' });
    const ws = workbook.Sheets['Summary'];
    // Find the Net profit row
    const cells = Object.values(ws).filter((c: any) => c && c.t === 's' && c.v === 'Net profit');
    expect(cells.length).toBeGreaterThan(0);
  });
});

describe('buildAnalyticsReport empty / single-dataset / multi-dataset resilience', () => {
  it('0 rows across all datasets produces no NaN / Infinity and zeros everywhere', () => {
    const report = buildAnalyticsReport([], [], [], [], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    const s = report.summary;
    expect(s.revenueHt).toBe(0);
    expect(s.revenueTtc).toBe(0);
    expect(s.totalExpenses).toBe(0);
    expect(s.netProfit).toBe(0);
    expect(s.netProfitMargin).toBe(0);
    expect(s.revenueDeltaPercent).toBe(0);
    expect(s.expenseDeltaPercent).toBe(0);
    expect(s.invoiceCount).toBe(0);
    expect(s.paidInvoiceCount).toBe(0);
    expect(s.expenseCount).toBe(0);
    expect(s.orderCount).toBe(0);
    expect(report.tax.collectedTotal).toBe(0);
    expect(report.tax.deductibleTotal).toBe(0);
    expect(report.tax.netTaxBalance).toBe(0);
    expect(report.tax.byRate).toEqual([]);
    expect(report.breakdowns.topClients).toEqual([]);
    expect(report.breakdowns.topExpenseCategories).toEqual([]);
    expect(report.breakdowns.unpaidBalance).toBe(0);
    expect(report.breakdowns.overdueBalance).toBe(0);
    // Every numeric field must be finite (no NaN / Infinity / -Infinity).
    const numbers = Object.values(s).filter((v): v is number => typeof v === 'number');
    numbers.forEach((n) => expect(Number.isFinite(n)).toBe(true));
    expect(Number.isFinite(report.tax.collectedTotal)).toBe(true);
    expect(Number.isFinite(report.tax.netTaxBalance)).toBe(true);
  });

  it('Invoices-only dataset renders valid revenue metrics without expenses or clients', () => {
    const invs = [
      invoice({ id: 'a', status: 'paid', amount: 1000, tva_amount: 200, tva_rate: '20%', client_id: 'c1', issue_date: '2026-06-05' }),
      invoice({ id: 'b', status: 'pending', amount: 500, tva_amount: 0, tva_rate: null, client_id: 'c1', issue_date: '2026-06-10', balance_due: 500 }),
    ];
    const report = buildAnalyticsReport(invs, [], [], [], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    const s = report.summary;
    expect(s.revenueHt).toBe(1000);
    expect(s.revenueTtc).toBe(1200);
    expect(s.totalExpenses).toBe(0);
    expect(s.netProfit).toBe(1000);
    expect(s.netProfitMargin).toBe(100);
    expect(s.invoiceCount).toBe(2);
    expect(s.paidInvoiceCount).toBe(1);
    expect(s.expenseCount).toBe(0);
    expect(s.orderCount).toBe(0);
    expect(report.breakdowns.topClients.length).toBe(1);
    expect(report.breakdowns.topExpenseCategories).toEqual([]);
    expect(report.breakdowns.unpaidBalance).toBe(500);
    Object.values(s).filter((v): v is number => typeof v === 'number').forEach((n) => expect(Number.isFinite(n)).toBe(true));
  });

  it('Expenses-only dataset renders valid expense metrics without revenue', () => {
    const exps = [
      expense({ id: 'x', amount: 400, category: 'Office', tva_amount: 80, tva_rate: '20%', date: '2026-06-05' }),
      expense({ id: 'y', amount: 100, category: 'Travel', tva_amount: 0, tva_rate: null, date: '2026-06-10' }),
    ];
    const report = buildAnalyticsReport([], exps, [], [], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    const s = report.summary;
    expect(s.revenueHt).toBe(0);
    expect(s.revenueTtc).toBe(0);
    expect(s.totalExpenses).toBe(500);
    expect(s.netProfit).toBe(-500);
    expect(s.netProfitMargin).toBe(0); // zero revenue => 0 margin, not -Infinity
    expect(s.expenseCount).toBe(2);
    expect(report.breakdowns.topExpenseCategories.length).toBe(2);
    expect(report.breakdowns.topClients).toEqual([]);
    Object.values(s).filter((v): v is number => typeof v === 'number').forEach((n) => expect(Number.isFinite(n)).toBe(true));
    expect(Number.isFinite(report.tax.netTaxBalance)).toBe(true);
  });

  it('Clients-only dataset yields zero financials but valid empty breakdowns', () => {
    const cls = [client({ id: 'c1', name: 'Alice Corp' }), client({ id: 'c2', name: 'Bob Ltd' })];
    const report = buildAnalyticsReport([], [], [], cls, 'this_month', undefined, undefined, 'USD', 'en', NOW);
    const s = report.summary;
    expect(s.revenueHt).toBe(0);
    expect(s.totalExpenses).toBe(0);
    expect(s.netProfit).toBe(0);
    expect(s.netProfitMargin).toBe(0);
    expect(s.invoiceCount).toBe(0);
    expect(report.breakdowns.topClients).toEqual([]);
    expect(report.breakdowns.topExpenseCategories).toEqual([]);
    Object.values(s).filter((v): v is number => typeof v === 'number').forEach((n) => expect(Number.isFinite(n)).toBe(true));
  });

  it('Orders-only dataset yields zero financials and valid order count', () => {
    const ords = [order({ id: 'o1', total: 100, status: 'completed', order_date: '2026-06-05' })];
    const report = buildAnalyticsReport([], [], ords, [], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    const s = report.summary;
    expect(s.revenueHt).toBe(0);
    expect(s.totalExpenses).toBe(0);
    expect(s.orderCount).toBe(1);
    expect(s.netProfit).toBe(0);
    Object.values(s).filter((v): v is number => typeof v === 'number').forEach((n) => expect(Number.isFinite(n)).toBe(true));
  });

  it('malformed amounts and dates never throw or produce NaN', () => {
    const badInvoices = [
      invoice({ id: 'a', amount: Number.NaN, status: 'paid', issue_date: 'not-a-date' }),
      invoice({ id: 'b', amount: Infinity, status: 'paid', issue_date: '2026-06-05' }),
      invoice({ id: 'c', amount: -500, status: 'paid', issue_date: '2026-06-05' }),
    ];
    const badExpenses = [
      expense({ id: 'x', amount: Number.NaN, date: 'bad-date' }),
      expense({ id: 'y', amount: Infinity, date: '2026-06-05' }),
    ];
    expect(() => buildAnalyticsReport(badInvoices, badExpenses, [], [], 'this_month', undefined, undefined, 'USD', 'en', NOW)).not.toThrow();
    const report = buildAnalyticsReport(badInvoices, badExpenses, [], [], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    Object.values(report.summary).filter((v): v is number => typeof v === 'number').forEach((n) => expect(Number.isFinite(n)).toBe(true));
    expect(Number.isFinite(report.tax.netTaxBalance)).toBe(true);
    expect(Number.isFinite(report.breakdowns.unpaidBalance)).toBe(true);
  });

  it('full multi-dataset calculation is consistent', () => {
    const invs = [
      invoice({ id: 'a', status: 'paid', amount: 1000, tva_amount: 200, tva_rate: '20%', client_id: 'c1', issue_date: '2026-06-05' }),
      invoice({ id: 'c', status: 'paid', amount: 300, tva_amount: 30, tva_rate: '10%', client_id: 'c2', issue_date: '2026-06-20' }),
    ];
    const exps = [expense({ id: 'x', amount: 400, category: 'Office', tva_amount: 80, tva_rate: '20%', date: '2026-06-05' })];
    const cls = [client({ id: 'c1' }), client({ id: 'c2', name: 'Bob Ltd' })];
    const ords = [order({ id: 'o1', total: 250, status: 'completed', order_date: '2026-06-05' })];
    const report = buildAnalyticsReport(invs, exps, ords, cls, 'all_time', undefined, undefined, 'USD', 'en', NOW);
    const s = report.summary;
    expect(s.revenueHt).toBe(1300);
    expect(s.totalExpenses).toBe(400);
    expect(s.netProfit).toBe(900);
    expect(s.netProfitMargin).toBeCloseTo(69.23, 1);
    expect(s.invoiceCount).toBe(2);
    expect(s.orderCount).toBe(1);
    expect(report.breakdowns.topClients.length).toBe(2);
    expect(report.breakdowns.topExpenseCategories.length).toBe(1);
    Object.values(s).filter((v): v is number => typeof v === 'number').forEach((n) => expect(Number.isFinite(n)).toBe(true));
    expect(Number.isFinite(report.tax.collectedTotal)).toBe(true);
    expect(Number.isFinite(report.tax.netTaxBalance)).toBe(true);
  });
});

describe('tvaRatePercent invalid rates', () => {
  it('returns 0 for null or undefined rate', () => {
    expect(tvaRatePercent(null)).toBe(0);
    expect(tvaRatePercent(undefined)).toBe(0);
  });

  it('returns 0 for empty string rate', () => {
    expect(tvaRatePercent('' as any)).toBe(0);
  });

  it('returns 0 for invalid rate string that is not a number', () => {
    expect(tvaRatePercent('abc%' as any)).toBe(0);
    expect(tvaRatePercent('foo' as any)).toBe(0);
  });

  it('returns the percent for valid rates', () => {
    expect(tvaRatePercent('20%')).toBe(20);
    expect(tvaRatePercent('0%')).toBe(0);
    expect(tvaRatePercent('10%')).toBe(10);
  });
});

describe('computeTVA invalid amounts', () => {
  it('returns zeros for NaN amount', () => {
    const result = computeTVA(Number.NaN, '20%');
    expect(result.ht).toBe(0);
    expect(result.tva).toBe(0);
    expect(result.ttc).toBe(0);
    expect(Number.isFinite(result.tva)).toBe(true);
    expect(Number.isFinite(result.ttc)).toBe(true);
  });

  it('returns zeros for Infinity amount', () => {
    const result = computeTVA(Infinity, '20%');
    expect(result.ht).toBe(0);
    expect(result.tva).toBe(0);
    expect(result.ttc).toBe(0);
  });

  it('clamps negative amounts to zero', () => {
    const result = computeTVA(-500, '20%');
    expect(result.ht).toBe(0);
    expect(result.tva).toBe(0);
    expect(result.ttc).toBe(0);
  });

  it('computes correct TVA for valid amounts', () => {
    const result = computeTVA(1000, '20%');
    expect(result.ht).toBe(1000);
    expect(result.tva).toBe(200);
    expect(result.ttc).toBe(1200);
  });
});

describe('buildAnalyticsReport invalid TVA rates never produce NaN', () => {
  it('paid invoices with invalid tva_rate produce finite tax values', () => {
    const badInvoices = [
      invoice({ id: 'a', status: 'paid', amount: 1000, tva_rate: 'abc%' as any, issue_date: '2026-06-05' }),
      invoice({ id: 'b', status: 'paid', amount: 500, tva_rate: null, issue_date: '2026-06-10' }),
      invoice({ id: 'c', status: 'paid', amount: 300, tva_rate: 'xyz' as any, issue_date: '2026-06-20' }),
    ];
    const report = buildAnalyticsReport(badInvoices, [], [], [], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    expect(Number.isFinite(report.summary.revenueHt)).toBe(true);
    expect(Number.isFinite(report.summary.revenueTtc)).toBe(true);
    expect(Number.isFinite(report.tax.collectedTotal)).toBe(true);
    expect(Number.isFinite(report.tax.deductibleTotal)).toBe(true);
    expect(Number.isFinite(report.tax.netTaxBalance)).toBe(true);
    expect(Number.isFinite(report.summary.netProfit)).toBe(true);
    expect(Number.isFinite(report.summary.netProfitMargin)).toBe(true);
    report.tax.byRate.forEach((b) => {
      expect(Number.isFinite(b.collected)).toBe(true);
      expect(Number.isFinite(b.deductible)).toBe(true);
    });
  });

  it('expenses with invalid tva_rate produce finite tax values', () => {
    const badExpenses = [
      expense({ id: 'x', amount: 400, category: 'Office', tva_rate: 'bad%' as any, date: '2026-06-05' }),
      expense({ id: 'y', amount: 100, category: 'Office', tva_rate: null, date: '2026-06-10' }),
    ];
    const report = buildAnalyticsReport([], badExpenses, [], [], 'this_month', undefined, undefined, 'USD', 'en', NOW);
    expect(Number.isFinite(report.summary.totalExpenses)).toBe(true);
    expect(Number.isFinite(report.tax.collectedTotal)).toBe(true);
    expect(Number.isFinite(report.tax.deductibleTotal)).toBe(true);
    expect(Number.isFinite(report.tax.netTaxBalance)).toBe(true);
    report.tax.byRate.forEach((b) => {
      expect(Number.isFinite(b.collected)).toBe(true);
      expect(Number.isFinite(b.deductible)).toBe(true);
    });
  });
});

