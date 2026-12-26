import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format, parseISO, subDays, startOfDay, endOfDay, startOfMonth, endOfMonth } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function formatGroupedNumber(value: number, groupSep: string, decimalSep: string, decimals = 2): string {
  const fixed = Math.abs(value).toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, groupSep);
  return decimals > 0 ? `${grouped}${decimalSep}${decPart}` : grouped;
}

export function formatMoney(value: number | null | undefined, currency = 'USD', locale = 'en-US'): string {
  const num = Number.isFinite(Number(value)) ? Number(value) : 0;
  const code = String(currency || 'USD').trim().toUpperCase();
  const sign = num < 0 ? '-' : '';
  if (code === 'MAD') {
    return `${sign}${formatGroupedNumber(num, ' ', ',', 2)} DH`;
  }
  if (code === 'EUR') {
    return `${sign}${formatGroupedNumber(num, ' ', ',', 2)} €`;
  }
  if (code === 'USD') {
    return `${sign}$${formatGroupedNumber(num, ',', '.', 2)}`;
  }
  if (code === 'GBP') {
    return `${sign}£${formatGroupedNumber(num, ',', '.', 2)}`;
  }
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${sign}${formatGroupedNumber(num, ' ', ',', 2)} ${code}`;
  }
}

export function formatCompactCurrency(value: number | null | undefined, currency = 'USD'): string {
  const num = Number.isFinite(Number(value)) ? Number(value) : 0;
  const code = String(currency || 'USD').trim().toUpperCase();
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  const compact = abs >= 1000 ? `${Math.round(abs / 100) / 10}k` : String(Math.round(abs));
  if (code === 'MAD') return `${sign}${compact} DH`;
  if (code === 'EUR') return `${sign}${compact} €`;
  if (code === 'USD') return `${sign}$${compact}`;
  if (code === 'GBP') return `${sign}£${compact}`;
  return `${sign}${compact} ${code}`;
}

export function createCurrencyFormatter(locale: string, currency: string) {
  return (value: number | null | undefined) => formatMoney(value, currency, locale);
}

export function formatCurrency(value: number | null | undefined, locale = 'en-US', currency = 'USD') {
  return formatMoney(value, currency, locale);
}

export function formatDate(value: string | null | undefined, withYear = false) {
  if (!value) return '—';
  try { return format(parseISO(value), withYear ? 'MMM d, yyyy' : 'MMM d'); } catch { return value; }
}

export function initials(name: string | null | undefined) {
  return (name || 'You').split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

export function today() { return format(new Date(), 'yyyy-MM-dd'); }

export function toNumber(value: FormDataEntryValue | null) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function validateAmount(value: string | null | undefined) {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function validateQuantity(value: string | null | undefined) {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : null;
}

export { parseISO, subDays, startOfDay, endOfDay, startOfMonth, endOfMonth };
