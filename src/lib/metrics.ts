import { parseISO, differenceInDays } from 'date-fns';
import type { Invoice } from '../types';

export type AgingBucketKey = 'current' | '1-30' | '31-60' | '60-plus';

export interface AgingBucket {
  key: AgingBucketKey;
  label: string;
  amount: number;
  count: number;
}

export interface ReceivablesAgingResult {
  buckets: AgingBucket[];
  totalOutstanding: number;
  totalOverdue: number;
  totalCurrent: number;
}

export interface BreakEvenResult {
  breakEvenRevenue: number;
  requiredSales: number;
  marginPercent: number;
  monthlyFixedCosts: number;
}

export interface ProfitResult {
  netProfit: number;
  netProfitMargin: number;
  revenue: number;
  expenses: number;
}

export function safeDivision(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return 0;
  return numerator / denominator;
}

export function netProfit(revenue: number, expenses: number): number {
  const r = Number.isFinite(revenue) ? revenue : 0;
  const e = Number.isFinite(expenses) ? expenses : 0;
  return r - e;
}

export function netProfitMargin(netProfit: number, revenue: number): number {
  const p = Number.isFinite(netProfit) ? netProfit : 0;
  const r = Number.isFinite(revenue) ? revenue : 0;
  if (r === 0) return 0;
  return Math.round((p / r) * 100 * 100) / 100;
}

export function profitResult(revenue: number, expenses: number): ProfitResult {
  const r = Number.isFinite(revenue) ? revenue : 0;
  const e = Number.isFinite(expenses) ? expenses : 0;
  const np = r - e;
  return { netProfit: np, netProfitMargin: netProfitMargin(np, r), revenue: r, expenses: e };
}

export function invoiceRemainingAmount(invoice: Invoice): number {
  const balance = Number.isFinite(invoice.balance_due) ? invoice.balance_due : 0;
  if (balance > 0) return balance;
  const amount = Number.isFinite(invoice.amount) ? invoice.amount : 0;
  const paid = Number.isFinite(invoice.amount_paid) ? invoice.amount_paid : 0;
  return Math.max(0, amount - paid);
}

export function isInvoiceUnpaid(invoice: Invoice): boolean {
  if (invoice.status === 'paid' || invoice.status === 'cancelled') return false;
  return invoiceRemainingAmount(invoice) > 0;
}

export function parseInvoiceDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  try {
    const date = parseISO(value);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
}

export function receivablesAging(invoices: Invoice[], now: Date = new Date()): ReceivablesAgingResult {
  const buckets: Record<AgingBucketKey, AgingBucket> = {
    current: { key: 'current', label: 'Current', amount: 0, count: 0 },
    '1-30': { key: '1-30', label: '1–30 days', amount: 0, count: 0 },
    '31-60': { key: '31-60', label: '31–60 days', amount: 0, count: 0 },
    '60-plus': { key: '60-plus', label: '60+ days', amount: 0, count: 0 },
  };

  let totalOutstanding = 0;
  let totalOverdue = 0;
  let totalCurrent = 0;

  for (const invoice of invoices ?? []) {
    if (!isInvoiceUnpaid(invoice)) continue;
    const amount = invoiceRemainingAmount(invoice);
    totalOutstanding += amount;

    const dueDate = parseInvoiceDate(invoice.due_date);
    if (!dueDate) {
      buckets.current.amount += amount;
      buckets.current.count += 1;
      totalCurrent += amount;
      continue;
    }

    const daysLate = differenceInDays(now, dueDate);
    if (daysLate <= 0) {
      buckets.current.amount += amount;
      buckets.current.count += 1;
      totalCurrent += amount;
    } else if (daysLate <= 30) {
      buckets['1-30'].amount += amount;
      buckets['1-30'].count += 1;
      totalOverdue += amount;
    } else if (daysLate <= 60) {
      buckets['31-60'].amount += amount;
      buckets['31-60'].count += 1;
      totalOverdue += amount;
    } else {
      buckets['60-plus'].amount += amount;
      buckets['60-plus'].count += 1;
      totalOverdue += amount;
    }
  }

  return {
    buckets: Object.values(buckets),
    totalOutstanding,
    totalOverdue,
    totalCurrent,
  };
}

export function breakEvenRevenue(monthlyFixedCosts: number, marginPercent: number): BreakEvenResult {
  const fixed = Number.isFinite(monthlyFixedCosts) ? monthlyFixedCosts : 0;
  const margin = Number.isFinite(marginPercent) ? marginPercent : 0;
  const marginRatio = safeDivision(margin, 100);
  const required = marginRatio === 0 ? 0 : Math.round((fixed / marginRatio) * 100) / 100;
  return { breakEvenRevenue: required, requiredSales: required, marginPercent: margin, monthlyFixedCosts: fixed };
}

export function breakEvenFromUnit(pricePerUnit: number, variableCostPerUnit: number, monthlyFixedCosts: number): { breakEvenUnits: number; contributionMarginPerUnit: number } {
  const price = Number.isFinite(pricePerUnit) ? pricePerUnit : 0;
  const variable = Number.isFinite(variableCostPerUnit) ? variableCostPerUnit : 0;
  const fixed = Number.isFinite(monthlyFixedCosts) ? monthlyFixedCosts : 0;
  const contribution = price - variable;
  const units = contribution <= 0 ? 0 : Math.ceil(fixed / contribution);
  return { breakEvenUnits: units, contributionMarginPerUnit: contribution };
}
