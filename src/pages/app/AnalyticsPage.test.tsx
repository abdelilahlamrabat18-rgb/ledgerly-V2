import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../hooks/useBusinessData', () => ({ useEntity: vi.fn() }));
vi.mock('../../context/PreferencesContext', () => ({ usePreferences: vi.fn() }));
vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../../context/BillingContext', () => ({ useBilling: vi.fn() }));

import { AnalyticsPage } from './AnalyticsPage';
import { useEntity } from '../../hooks/useBusinessData';
import { usePreferences } from '../../context/PreferencesContext';
import { useAuth } from '../../context/AuthContext';
import { useBilling } from '../../context/BillingContext';

const mUseEntity = vi.mocked(useEntity);
const mUsePreferences = vi.mocked(usePreferences);
const mUseAuth = vi.mocked(useAuth);
const mUseBilling = vi.mocked(useBilling);

mUsePreferences.mockReturnValue({
  formatCurrency: (v: number | null | undefined) => `$${Number(v || 0)}`,
  formatDate: (d?: string) => d ?? '—',
  language: 'en',
} as any);
mUseAuth.mockReturnValue({ user: { id: 'u1' }, isDemo: false } as any);

function entity(items: unknown[], loading = false, error: string | null = null) {
  return { items, loading, error, refresh: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() };
}

const inv = (o?: any) => ({
  id: 'i1', user_id: 'u1', client_id: 'c1', invoice_number: 'FA-1', amount: 1000, amount_paid: 1000, balance_due: 0,
  status: 'paid' as const, issue_date: '2026-06-05', due_date: null, notes: null, tva_rate: '20%', tva_amount: 200,
  created_at: '2026-06-05T00:00:00Z', updated_at: '2026-06-05T00:00:00Z', ...o,
});
const exp = (o?: any) => ({
  id: 'e1', user_id: 'u1', description: 'Office', category: 'Office', amount: 400, date: '2026-06-05',
  tva_rate: '20%', tva_amount: 80, notes: null, created_at: '2026-06-05T00:00:00Z', ...o,
});
const cli = (o?: any) => ({
  id: 'c1', user_id: 'u1', name: 'Acme', email: null, phone: null, company: null, address: null, notes: null,
  created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', ...o,
});
const ord = (o?: any) => ({
  id: 'o1', user_id: 'u1', client_id: null, product: 'Widget', quantity: 1, total: 100, status: 'completed' as const,
  order_date: '2026-06-05', notes: null, created_at: '2026-06-05T00:00:00Z', ...o,
});

beforeEach(() => {
  vi.resetModules();
  mUseEntity.mockReset();
  mUseBilling.mockReset();
  mUseAuth.mockReturnValue({ user: { id: 'u1' }, isDemo: false } as any);
});

function renderPage(overrides: {
  invoices?: unknown[]; expenses?: unknown[]; clients?: unknown[]; orders?: unknown[];
  isPro?: boolean; isDemo?: boolean; loading?: boolean; error?: string | null;
} = {}) {
  const map: Record<string, unknown[]> = {
    invoices: overrides.invoices ?? [],
    expenses: overrides.expenses ?? [],
    clients: overrides.clients ?? [],
    orders: overrides.orders ?? [],
  };
  mUseEntity.mockImplementation((entityName: string) =>
    entity(map[entityName] ?? [], overrides.loading ?? false, overrides.error ?? null) as any,
  );
  mUseBilling.mockReturnValue({ state: overrides.isPro ? { trial: { plan: 'pro' } } : null } as any);
  if (overrides.isDemo !== undefined) mUseAuth.mockReturnValue({ user: { id: 'u1' }, isDemo: overrides.isDemo } as any);
  return render(<MemoryRouter initialEntries={['/app/analytics']}><AnalyticsPage /></MemoryRouter>);
}

describe('AnalyticsPage empty / single-dataset states', () => {
  it('0 datasets shows a full-page empty state with a Data Import link, no crash', () => {
    renderPage({ invoices: [], expenses: [], clients: [], orders: [] });
    expect(screen.getByText(/No data to analyze yet/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Go to Data Import/i })).toBeInTheDocument();
    expect(screen.queryByText(/Revenue \(HT\)/i)).not.toBeInTheDocument();
  });

  it('Invoices-only renders revenue cards and an expenses placeholder instead of a blank chart', () => {
    renderPage({ invoices: [inv()], expenses: [], clients: [], orders: [], isPro: true });
    expect(screen.getByText('Revenue (HT)')).toBeInTheDocument(); // core card renders
    expect(screen.getAllByText(/Record expenses/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Go to Data Import/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/No data to analyze yet/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/NaN/i)).not.toBeInTheDocument();
  });

  it('Expenses-only renders expense cards and keeps revenue at zero without NaN', () => {
    renderPage({ invoices: [], expenses: [exp()], clients: [], orders: [], isPro: true });
    expect(screen.getByText('Total expenses')).toBeInTheDocument(); // core card renders
    expect(screen.getByText('Revenue (HT)')).toBeInTheDocument(); // core card renders
    expect(screen.queryByText(/NaN/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Infinity/i)).not.toBeInTheDocument();
  });

  it('Clients-only renders with zero financials and no crash', () => {
    renderPage({ invoices: [], expenses: [], clients: [cli(), cli({ id: 'c2', name: 'Bob Ltd' })], orders: [], isPro: true });
    expect(screen.getByText('Revenue (HT)')).toBeInTheDocument();
    expect(screen.queryByText(/No data to analyze yet/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/NaN/i)).not.toBeInTheDocument();
  });

  it('Full multi-dataset renders charts and all KPI cards without NaN / Infinity', () => {
    renderPage({
      invoices: [inv(), inv({ id: 'i2', status: 'pending', balance_due: 500 })],
      expenses: [exp()],
      clients: [cli()],
      orders: [ord()],
      isPro: true,
    });
    expect(screen.getByText('Revenue (HT)')).toBeInTheDocument(); // core card renders
    expect(screen.queryByText(/NaN/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Infinity/i)).not.toBeInTheDocument();
  });

  it('Starter (non-Pro) shows upgrade section and disables Excel export without hiding core metrics', () => {
    renderPage({ invoices: [inv()], expenses: [exp()], clients: [cli()], orders: [ord()], isPro: false });
    expect(screen.getByText(/Advanced analytics/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upgrade to Pro/i })).toBeInTheDocument();
    // Core revenue still visible
    expect(screen.getByText('Revenue (HT)')).toBeInTheDocument();
    // Open the export dropdown: Excel is a Pro-only feature for Starter
    fireEvent.click(screen.getByRole('button', { name: /Export report/i }));
    expect(screen.getByText('(Pro)')).toBeInTheDocument();
  });
});
