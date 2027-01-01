import { format, parseISO, subDays, startOfDay, endOfDay, startOfMonth, endOfMonth, subMonths } from 'date-fns';
import * as XLSX from 'xlsx';
import type { Client, Expense, Invoice, Order, TVARate } from '../types';
import { getExpenseAmount, getExpenseTvaAmount, getInvoiceAmount, getInvoiceBalanceDue, getInvoiceTvaAmount, resolveClientName, toSafeNumber } from './finance';
import { profitResult, safeDivision } from './metrics';
import { today } from './utils';

export type AnalyticsPeriod = 'this_month' | 'last_month' | 'last_90_days' | 'custom' | 'all_time';

export interface PeriodRange {
  start: Date;
  end: Date;
  label: string;
}

export interface ReportMetadata {
  period: AnalyticsPeriod;
  periodLabel: string;
  startDate: string;
  endDate: string;
  generatedAt: string;
  currency: string;
}

export interface AnalyticsSummary {
  revenueHt: number;
  revenueTtc: number;
  totalExpenses: number;
  netProfit: number;
  netProfitMargin: number;
  revenueDeltaPercent: number;
  expenseDeltaPercent: number;
  invoiceCount: number;
  paidInvoiceCount: number;
  expenseCount: number;
  orderCount: number;
}

export interface TaxRateBucket {
  rate: TVARate | null;
  label: string;
  collected: number;
  deductible: number;
}

export interface TaxSummary {
  collectedTotal: number;
  deductibleTotal: number;
  netTaxBalance: number;
  byRate: TaxRateBucket[];
}

export interface TopClient {
  clientId: string | null;
  name: string;
  revenue: number;
  invoiceCount: number;
}

export interface TopCategory {
  category: string;
  total: number;
  count: number;
}

export interface TopBreakdowns {
  topClients: TopClient[];
  topExpenseCategories: TopCategory[];
  unpaidBalance: number;
  overdueBalance: number;
  unpaidInvoiceCount: number;
}

export interface AnalyticsReport {
  metadata: ReportMetadata;
  summary: AnalyticsSummary;
  tax: TaxSummary;
  breakdowns: TopBreakdowns;
  records: {
    invoices: Invoice[];
    expenses: Expense[];
    orders: Order[];
  };
}

const PERIOD_LABELS: Record<AnalyticsPeriod, { en: string; fr: string; ar: string }> = {
  this_month: { en: 'This Month', fr: 'Ce mois', ar: 'هذا الشهر' },
  last_month: { en: 'Last Month', fr: 'Le mois dernier', ar: 'الشهر الماضي' },
  last_90_days: { en: 'Last 90 Days', fr: '90 derniers jours', ar: 'آخر 90 يومًا' },
  custom: { en: 'Custom Range', fr: 'Plage personnalisée', ar: 'نطاق مخصص' },
  all_time: { en: 'All Time', fr: 'Toute la période', ar: 'جميع الأوقات' },
};

function periodLabel(period: AnalyticsPeriod, language: 'en' | 'fr' | 'ar'): string {
  const p = PERIOD_LABELS[period];
  switch (language) {
    case 'fr': return p.fr;
    case 'ar': return p.ar;
    default: return p.en;
  }
}

function dateKey(d: Date): string {
  return format(d, 'yyyy-MM-dd');
}

export function computePeriodRange(period: AnalyticsPeriod, customStart?: string, customEnd?: string, now: Date = new Date()): PeriodRange {
  switch (period) {
    case 'this_month': {
      const start = startOfMonth(now);
      const end = endOfMonth(now);
      return { start, end, label: periodLabel(period, 'en') };
    }
    case 'last_month': {
      const start = startOfMonth(subMonths(now, 1));
      const end = endOfMonth(subMonths(now, 1));
      return { start, end, label: periodLabel(period, 'en') };
    }
    case 'last_90_days': {
      const start = startOfDay(subDays(now, 90));
      const end = endOfDay(now);
      return { start, end, label: periodLabel(period, 'en') };
    }
    case 'custom': {
      const start = customStart ? startOfDay(parseISO(customStart)) : startOfDay(now);
      const end = customEnd ? endOfDay(parseISO(customEnd)) : endOfDay(now);
      return { start, end, label: periodLabel(period, 'en') };
    }
    case 'all_time':
    default: {
      return { start: new Date(0), end: new Date('9999-12-31T23:59:59.999Z'), label: periodLabel(period, 'en') };
    }
  }
}

export function computePreviousPeriodRange(
  period: AnalyticsPeriod,
  current: PeriodRange,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date()
): PeriodRange | null {
  if (period === 'all_time') return null;
  const windowMs = current.end.getTime() - current.start.getTime();
  const prevEnd = new Date(current.start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - windowMs);
  return {
    start: startOfDay(prevStart),
    end: endOfDay(prevEnd),
    label: `Previous ${periodLabel(period, 'en')}`,
  };
}

function inRange(dateStr: string | null | undefined, range: PeriodRange): boolean {
  if (!dateStr) return false;
  const d = parseISO(dateStr);
  if (Number.isNaN(d.getTime())) return false;
  const dStr = format(d, 'yyyy-MM-dd');
  const startStr = format(range.start, 'yyyy-MM-dd');
  const endStr = format(range.end, 'yyyy-MM-dd');
  return dStr >= startStr && dStr <= endStr;
}

function filterByDateRange<T>(items: T[], range: PeriodRange, dateOf: (item: T) => string | null | undefined): T[] {
  return items.filter((item) => inRange(dateOf(item), range));
}

function num(value: unknown): number {
  return toSafeNumber(value);
}

function clientNameFor(invoice: Invoice, clients: Client[]): string {
  if (invoice.client?.name?.trim()) return invoice.client.name.trim();
  if (invoice.client?.company?.trim()) return invoice.client.company.trim();
  if (invoice.client_id) {
    const c = clients.find((cl) => cl.id === invoice.client_id);
    if (c?.name?.trim()) return c.name.trim();
    if (c?.company?.trim()) return c.company.trim();
  }
  return resolveClientName(invoice as Invoice & { client_name?: string | null }, clients, 'Unassigned');
}

export function buildAnalyticsReport(
  invoices: Invoice[],
  expenses: Expense[],
  orders: Order[],
  clients: Client[],
  period: AnalyticsPeriod,
  customStart?: string,
  customEnd?: string,
  currency = 'USD',
  language: 'en' | 'fr' | 'ar' = 'en',
  now: Date = new Date()
): AnalyticsReport {
  const range = computePeriodRange(period, customStart, customEnd, now);
  const prevRange = computePreviousPeriodRange(period, range, customStart, customEnd, now);

  const periodInvoices = filterByDateRange(invoices, range, (i) => i.issue_date);
  const periodExpenses = filterByDateRange(expenses, range, (e) => e.date);
  const periodOrders = filterByDateRange(orders, range, (o) => o.order_date);

  const prevInvoices = prevRange ? filterByDateRange(invoices, prevRange, (i) => i.issue_date) : [];
  const prevExpenses = prevRange ? filterByDateRange(expenses, prevRange, (e) => e.date) : [];

  const paidInvoices = periodInvoices.filter((i) => i.status === 'paid');
  const revenueHt = paidInvoices.reduce((s, i) => s + getInvoiceAmount(i), 0);
  const revenueTtc = paidInvoices.reduce((s, i) => s + getInvoiceAmount(i) + getInvoiceTvaAmount(i), 0);

  const totalExpenses = periodExpenses.reduce((s, e) => s + getExpenseAmount(e), 0);
  const profit = profitResult(revenueHt, totalExpenses);

  const prevPaidInvoices = prevInvoices.filter((i) => i.status === 'paid');
  const prevRevenueHt = prevPaidInvoices.reduce((s, i) => s + getInvoiceAmount(i), 0);
  const prevTotalExpenses = prevExpenses.reduce((s, e) => s + getExpenseAmount(e), 0);

  const revenueDeltaPercent = Math.round(safeDivision(revenueHt - prevRevenueHt, prevRevenueHt) * 100 * 100) / 100;
  const expenseDeltaPercent = Math.round(safeDivision(totalExpenses - prevTotalExpenses, prevTotalExpenses) * 100 * 100) / 100;

  // Tax / TVA summary
  let collectedTotal = 0;
  let deductibleTotal = 0;
  const byRateMap = new Map<TVARate | null, { collected: number; deductible: number }>();

  for (const inv of paidInvoices) {
    const tva = getInvoiceTvaAmount(inv);
    collectedTotal += tva;
    const rate = inv.tva_rate ?? null;
    const bucket = byRateMap.get(rate) || { collected: 0, deductible: 0 };
    bucket.collected += tva;
    byRateMap.set(rate, bucket);
  }
  for (const exp of periodExpenses) {
    const tva = getExpenseTvaAmount(exp);
    deductibleTotal += tva;
    const rate = exp.tva_rate ?? null;
    const bucket = byRateMap.get(rate) || { collected: 0, deductible: 0 };
    bucket.deductible += tva;
    byRateMap.set(rate, bucket);
  }

  const byRate: TaxRateBucket[] = Array.from(byRateMap.entries()).map(([rate, vals]) => ({
    rate,
    label: rate === null ? tNoRate(language) : rate,
    collected: Math.round(vals.collected * 100) / 100,
    deductible: Math.round(vals.deductible * 100) / 100,
  })).sort((a, b) => (b.collected + b.deductible) - (a.collected + a.deductible));

  const netTaxBalance = Math.round((collectedTotal - deductibleTotal) * 100) / 100;

  // Top clients by revenue
  const clientMap = new Map<string | null, { name: string; revenue: number; count: number }>();
  for (const inv of paidInvoices) {
    const name = clientNameFor(inv, clients);
    const key = inv.client_id || name;
    const cur = clientMap.get(key) || { name, revenue: 0, count: 0 };
    cur.revenue += getInvoiceAmount(inv);
    cur.count += 1;
    clientMap.set(key, cur);
  }
  const topClients: TopClient[] = Array.from(clientMap.entries()).map(([clientId, vals]) => ({
    clientId,
    name: vals.name,
    revenue: Math.round(vals.revenue * 100) / 100,
    invoiceCount: vals.count,
  })).sort((a, b) => b.revenue - a.revenue).slice(0, 10);

  // Top expense categories
  const catMap = new Map<string, { total: number; count: number }>();
  for (const exp of periodExpenses) {
    const cat = exp.category?.trim() || tOther(language);
    const cur = catMap.get(cat) || { total: 0, count: 0 };
    cur.total += getExpenseAmount(exp);
    cur.count += 1;
    catMap.set(cat, cur);
  }
  const topExpenseCategories: TopCategory[] = Array.from(catMap.entries()).map(([category, vals]) => ({
    category,
    total: Math.round(vals.total * 100) / 100,
    count: vals.count,
  })).sort((a, b) => b.total - a.total).slice(0, 10);

  // Unpaid / overdue balance within period
  const unpaidInvoices = periodInvoices.filter((i) => i.status !== 'paid' && i.status !== 'cancelled');
  let unpaidBalance = 0;
  let overdueBalance = 0;
  for (const inv of unpaidInvoices) {
    const remaining = getInvoiceBalanceDue(inv);
    unpaidBalance += remaining;
    const dueDate = inv.due_date ? parseISO(inv.due_date) : null;
    if (inv.status === 'overdue' || (dueDate && !Number.isNaN(dueDate.getTime()) && dueDate < now)) {
      overdueBalance += remaining;
    }
  }

  const summary: AnalyticsSummary = {
    revenueHt: Math.round(revenueHt * 100) / 100,
    revenueTtc: Math.round(revenueTtc * 100) / 100,
    totalExpenses: Math.round(totalExpenses * 100) / 100,
    netProfit: profit.netProfit,
    netProfitMargin: profit.netProfitMargin,
    revenueDeltaPercent,
    expenseDeltaPercent,
    invoiceCount: periodInvoices.length,
    paidInvoiceCount: paidInvoices.length,
    expenseCount: periodExpenses.length,
    orderCount: periodOrders.length,
  };

  const tax: TaxSummary = {
    collectedTotal: Math.round(collectedTotal * 100) / 100,
    deductibleTotal: Math.round(deductibleTotal * 100) / 100,
    netTaxBalance,
    byRate,
  };

  const breakdowns: TopBreakdowns = {
    topClients,
    topExpenseCategories,
    unpaidBalance: Math.round(unpaidBalance * 100) / 100,
    overdueBalance: Math.round(overdueBalance * 100) / 100,
    unpaidInvoiceCount: unpaidInvoices.length,
  };

  const metadata: ReportMetadata = {
    period,
    periodLabel: periodLabel(period, language),
    startDate: dateKey(range.start),
    endDate: dateKey(range.end),
    generatedAt: now.toISOString(),
    currency,
  };

  return { metadata, summary, tax, breakdowns, records: { invoices: periodInvoices, expenses: periodExpenses, orders: periodOrders } };
}

function tNoRate(language: 'en' | 'fr' | 'ar'): string {
  switch (language) {
    case 'fr': return 'Aucun taux';
    case 'ar': return 'لا يوجد معدل';
    default: return 'No rate';
  }
}

function tOther(language: 'en' | 'fr' | 'ar'): string {
  switch (language) {
    case 'fr': return 'Autre';
    case 'ar': return 'أخرى';
    default: return 'Other';
  }
}

/* ---------- CSV (UTF-8 with BOM, formula-injection safe) ---------- */

const FORMULA_DANGEROUS = /^[=+\-@\t\r]/;

function sanitizeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (FORMULA_DANGEROUS.test(str)) return `'${str}`;
  return str;
}

function escapeCsvField(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function generateCsvContent(rows: Record<string, unknown>[], headers: { key: string; label: string }[]): string {
  const headerLine = headers.map((h) => escapeCsvField(sanitizeCell(h.label))).join(',');
  const dataLines = rows.map((row) =>
    headers.map((h) => escapeCsvField(sanitizeCell(row[h.key]))).join(',')
  );
  return '\uFEFF' + [headerLine, ...dataLines].join('\n');
}

export function downloadCsv(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/* ---------- XLSX (multi-sheet workbook) ---------- */

type Cell = { t: 's' | 'n' | 'd' | 'b'; v: unknown };

function cell(v: unknown, t: Cell['t'] = 's'): Cell {
  return { t, v: t === 's' ? String(v ?? '') : v };
}

function aoaToSheet(rows: Cell[][]): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  let rangeRef: { s: { c: number; r: number }; e: { c: number; r: number } } | null = null;
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      const cellObj = rows[r][c];
      const cellRef = XLSX.utils.encode_cell({ c, r });
      ws[cellRef] = cellObj as any;
      if (!rangeRef) {
        rangeRef = { s: { c, r }, e: { c, r } };
      } else {
        rangeRef.e.c = Math.max(rangeRef.e.c, c);
        rangeRef.e.r = Math.max(rangeRef.e.r, r);
      }
    }
  }
  if (rangeRef) ws['!ref'] = XLSX.utils.encode_range(rangeRef.s, rangeRef.e);
  return ws;
}

export function generateXlsxBuffer(report: AnalyticsReport): Uint8Array {
  const wb = XLSX.utils.book_new();

  // Summary sheet
  const { summary, tax, breakdowns, metadata } = report;
  const summaryRows: Cell[][] = [
    [cell('Ledgerly Analytics Report', 's'), cell('', 's')],
    [cell('Period', 's'), cell(metadata.periodLabel, 's')],
    [cell('Start date', 's'), cell(metadata.startDate, 's')],
    [cell('End date', 's'), cell(metadata.endDate, 's')],
    [cell('Generated at', 's'), cell(metadata.generatedAt, 's')],
    [cell('Currency', 's'), cell(metadata.currency, 's')],
    [cell('', 's'), cell('', 's')],
    [cell('Revenue (HT)', 's'), cell(summary.revenueHt, 'n')],
    [cell('Revenue (TTC)', 's'), cell(summary.revenueTtc, 'n')],
    [cell('Total expenses', 's'), cell(summary.totalExpenses, 'n')],
    [cell('Net profit', 's'), cell(summary.netProfit, 'n')],
    [cell('Net profit margin %', 's'), cell(summary.netProfitMargin, 'n')],
    [cell('Revenue delta %', 's'), cell(summary.revenueDeltaPercent, 'n')],
    [cell('Expense delta %', 's'), cell(summary.expenseDeltaPercent, 'n')],
    [cell('Invoice count', 's'), cell(summary.invoiceCount, 'n')],
    [cell('Paid invoices', 's'), cell(summary.paidInvoiceCount, 'n')],
    [cell('Expense count', 's'), cell(summary.expenseCount, 'n')],
    [cell('Order count', 's'), cell(summary.orderCount, 'n')],
    [cell('', 's'), cell('', 's')],
    [cell('TVA collected', 's'), cell(tax.collectedTotal, 'n')],
    [cell('TVA deductible', 's'), cell(tax.deductibleTotal, 'n')],
    [cell('Net tax balance', 's'), cell(tax.netTaxBalance, 'n')],
    [cell('', 's'), cell('', 's')],
    [cell('Unpaid balance', 's'), cell(breakdowns.unpaidBalance, 'n')],
    [cell('Overdue balance', 's'), cell(breakdowns.overdueBalance, 'n')],
    [cell('Unpaid invoices', 's'), cell(breakdowns.unpaidInvoiceCount, 'n')],
  ];
  XLSX.utils.book_append_sheet(wb, aoaToSheet(summaryRows), 'Summary');

  // Invoices sheet
  const invoiceHeaders: { key: string; label: string }[] = [
    { key: 'invoice_number', label: 'Invoice #' },
    { key: 'client', label: 'Client' },
    { key: 'status', label: 'Status' },
    { key: 'issue_date', label: 'Issue date' },
    { key: 'amount_ht', label: 'Amount HT' },
    { key: 'tva_amount', label: 'TVA' },
    { key: 'amount_ttc', label: 'Amount TTC' },
    { key: 'balance_due', label: 'Balance due' },
  ];
  const invoiceRows: Cell[][] = [invoiceHeaders.map((h) => cell(h.label, 's'))];
  for (const inv of report.records.invoices) {
    const amountHt = num(inv.amount);
    const tva = num(inv.tva_amount);
    const amountTtc = amountHt + tva;
    invoiceRows.push([
      cell(inv.invoice_number, 's'),
      cell(inv.client?.name || inv.client?.company || 'Unassigned', 's'),
      cell(inv.status, 's'),
      cell(inv.issue_date, 's'),
      cell(amountHt, 'n'),
      cell(tva, 'n'),
      cell(amountTtc, 'n'),
      cell(num(inv.balance_due), 'n'),
    ]);
  }
  XLSX.utils.book_append_sheet(wb, aoaToSheet(invoiceRows), 'Invoices');

  // Expenses sheet
  const expenseHeaders: { key: string; label: string }[] = [
    { key: 'description', label: 'Description' },
    { key: 'category', label: 'Category' },
    { key: 'date', label: 'Date' },
    { key: 'amount', label: 'Amount' },
    { key: 'tva_rate', label: 'TVA rate' },
    { key: 'tva_amount', label: 'TVA' },
  ];
  const expenseRows: Cell[][] = [expenseHeaders.map((h) => cell(h.label, 's'))];
  for (const exp of report.records.expenses) {
    expenseRows.push([
      cell(exp.description, 's'),
      cell(exp.category || '', 's'),
      cell(exp.date, 's'),
      cell(num(exp.amount), 'n'),
      cell(exp.tva_rate ?? '', 's'),
      cell(num(exp.tva_amount), 'n'),
    ]);
  }
  XLSX.utils.book_append_sheet(wb, aoaToSheet(expenseRows), 'Expenses');

  // Top Breakdowns sheet
  const breakdownRows: Cell[][] = [
    [cell('Top Breakdowns', 's')],
    [cell('', 's')],
    [cell('Top clients by revenue', 's'), cell('', 's')],
    [cell('Client', 's'), cell('Revenue', 'n'), cell('Invoices', 'n')],
  ];
  for (const c of breakdowns.topClients) {
    breakdownRows.push([cell(c.name, 's'), cell(c.revenue, 'n'), cell(c.invoiceCount, 'n')]);
  }
  breakdownRows.push([cell('', 's'), cell('', 's'), cell('', 's')]);
  breakdownRows.push([cell('Top expense categories', 's'), cell('', 's')]);
  breakdownRows.push([cell('Category', 's'), cell('Total', 'n'), cell('Count', 'n')]);
  for (const cat of breakdowns.topExpenseCategories) {
    breakdownRows.push([cell(cat.category, 's'), cell(cat.total, 'n'), cell(cat.count, 'n')]);
  }
  XLSX.utils.book_append_sheet(wb, aoaToSheet(breakdownRows), 'Top Breakdowns');

  return XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' }) as unknown as Uint8Array;
}

export function downloadXlsx(buffer: Uint8Array, filename: string) {
  const blob = new Blob([buffer as unknown as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/* ---------- JSON ---------- */

export function generateJsonContent(report: AnalyticsReport): string {
  return JSON.stringify(report, null, 2);
}

export function downloadJson(content: string, filename: string) {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function analyticsFilename(period: AnalyticsPeriod, ext: 'xlsx' | 'csv' | 'json'): string {
  return `ledgerly-analytics-${period}-${today()}.${ext}`;
}
