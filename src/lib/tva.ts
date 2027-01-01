import type { Invoice, Expense, TVASummary, TVARate, InvoiceLineItem } from '../types';
import { getExpenseAmount, getExpenseTvaAmount, getInvoiceAmount, getInvoiceTvaAmount, parseTvaPercent, toSafeNumber } from './finance';

export const TVA_RATES: TVARate[] = ['0%', '5%', '7%', '10%', '14%', '15%', '19%', '20%', '21%'];

export function tvaRatePercent(rate: TVARate | null | undefined): number {
  return parseTvaPercent(rate);
}

export function computeTVA(amount: number, rate: TVARate | null | undefined): { ht: number; tva: number; ttc: number } {
  const ht = Math.max(0, toSafeNumber(amount));
  const percent = tvaRatePercent(rate);
  const tva = Math.round((ht * percent) / 100 * 100) / 100;
  const ttc = Math.round((ht + tva) * 100) / 100;
  return { ht, tva, ttc };
}

export function formatTVARate(rate: TVARate | null | undefined, language: 'en' | 'fr' | 'ar'): string {
  if (!rate) return rate === null ? '—' : '0%';
  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };
  return rate === '0%' ? t('0%', '0%', '0%') : rate;
}

export function suggestNextInvoiceNumber(invoices: Invoice[], year = new Date().getFullYear()): string {
  const prefix = `FA-${year}-`;
  let max = 0;
  const re = new RegExp(`^${prefix}(\\d{4})$`);
  for (const inv of invoices) {
    const m = inv.invoice_number.match(re);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

export function aggregateTVASummary(
  invoices: Invoice[],
  expenses: Expense[],
  period: 'month' | 'quarter' | 'all',
  year: number,
  monthOrQuarter: number, // 1-12 for month, 1-4 for quarter
): TVASummary {
  const start = new Date(Date.UTC(year, 0, 1));
  let end: Date;

  if (period === 'month') {
    start.setUTCFullYear(year);
    start.setUTCMonth(monthOrQuarter - 1);
    start.setUTCDate(1);
    end = new Date(Date.UTC(year, monthOrQuarter, 1));
  } else {
    const qStartMonth = (monthOrQuarter - 1) * 3;
    start.setUTCFullYear(year);
    start.setUTCMonth(qStartMonth);
    start.setUTCDate(1);
    end = new Date(Date.UTC(year, qStartMonth + 3, 1));
  }

  const inPeriod = (dateStr: string | null | undefined): boolean => {
    if (period === 'all') return true;
    if (!dateStr) return false;
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return false;
    return d >= start && d < end;
  };

  const periodInvoices = invoices.filter((inv) => inPeriod(inv.issue_date));
  const periodExpenses = expenses.filter((exp) => inPeriod(exp.date));

  let ht = 0;
  let tvaCollected = 0;
  for (const inv of periodInvoices) {
    const iHt = getInvoiceAmount(inv);
    const iTva = getInvoiceTvaAmount(inv);
    // Only count collected TVA on issued/paid/pending/overdue invoices
    if (['paid', 'sent', 'pending', 'overdue'].includes(inv.status)) {
      ht += iHt;
      tvaCollected += iTva;
    }
  }

  let tvaDeductible = 0;
  for (const exp of periodExpenses) {
    const eTva = getExpenseTvaAmount(exp);
    tvaDeductible += eTva;
  }

  const netPayable = Math.round((tvaCollected - tvaDeductible) * 100) / 100;

  return {
    period: period === 'all' ? 'All time' : `${period} ${year} #${monthOrQuarter}`,
    ht: Math.round(ht * 100) / 100,
    tva_collected: Math.round(tvaCollected * 100) / 100,
    tva_deductible: Math.round(tvaDeductible * 100) / 100,
    net_payable: netPayable,
    invoice_count: periodInvoices.length,
    expense_count: periodExpenses.length,
  };
}

export interface LineItemCalculation {
  subtotal: number;
  tva: number;
  total: number;
  lineItemsWithTotals: InvoiceLineItem[];
}

export function computeLineItemTotals(
  lineItems: InvoiceLineItem[],
  tvaRate: TVARate | null | undefined
): LineItemCalculation {
  const itemsWithTotals = lineItems.map((item) => ({
    ...item,
    line_total: Math.round(item.quantity * item.unit_price * 100) / 100,
  }));
  const subtotal = Math.round(itemsWithTotals.reduce((sum, item) => sum + item.line_total, 0) * 100) / 100;
  const { tva, ttc } = computeTVA(subtotal, tvaRate);
  return { subtotal, tva, total: ttc, lineItemsWithTotals: itemsWithTotals };
}
