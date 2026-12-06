import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import type { ReactNode } from 'react';
import { BillingProvider, useBilling } from './BillingContext';
import { fetchBillingState } from '../services/billing';
import { AuthProvider } from './AuthContext';
import type { BillingTrial, Entitlement } from '../lib/billing';

vi.mock('../services/billing', () => ({
  fetchBillingState: vi.fn(),
  startTrialOnce: vi.fn(),
}));
vi.mock('./AuthContext', () => {
  const mockUser = { id: 'u1' };
  return {
    useAuth: () => ({ user: mockUser, loading: false, isDemo: false }),
    AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  };
});
vi.mock('./ToastContext', () => ({
  useOptionalToast: () => ({}),
}));

function Harness() {
  const billing = useBilling();
  return (
    <div>
      <span data-testid="state">{JSON.stringify(billing.state ?? null)}</span>
      <span data-testid="loading">{String(billing.loading)}</span>
      <span data-testid="refreshing">{String(billing.refreshing)}</span>
      <span data-testid="error">{billing.error ?? ''}</span>
      <button onClick={() => void billing.refresh()} data-testid="refresh">refresh</button>
    </div>
  );
}

function wrapper({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <BillingProvider>{children}</BillingProvider>
    </AuthProvider>
  );
}

const TRIAL: BillingTrial = {
  userId: 'u1',
  entitlement: 'trialing',
  plan: 'starter',
  planPriceCents: 1500,
  currency: 'usd',
  trialStart: '2026-01-01T00:00:00.000Z',
  trialEnd: '2999-01-01T00:00:00.000Z',
  currentPeriodEnd: null,
  paidThrough: null,
  provider: 'stub',
};

beforeEach(() => {
  vi.resetModules();
  vi.mocked(fetchBillingState).mockReset();
});

describe('BillingContext.refresh', () => {
  it('shows loading only on the initial load, then loads data', async () => {
    vi.mocked(fetchBillingState).mockResolvedValue({
      ok: true,
      providerApiKeyPresent: false,
      trial: TRIAL,
    });
    const { getByTestId } = render(<Harness />, { wrapper });
    expect(getByTestId('loading').textContent).toBe('true');
    expect(getByTestId('refreshing').textContent).toBe('false');
    await waitFor(() => expect(getByTestId('loading').textContent).toBe('false'));
    expect(getByTestId('refreshing').textContent).toBe('false');
    expect(getByTestId('state')).not.toBe('null');
  });

  it('keeps existing billing data visible during a background refresh instead of wiping it', async () => {
    vi.mocked(fetchBillingState).mockResolvedValue({
      ok: true,
      providerApiKeyPresent: false,
      trial: TRIAL,
    });
    const { getByTestId } = render(<Harness />, { wrapper });
    await waitFor(() => expect(getByTestId('loading').textContent).toBe('false'));
    expect(getByTestId('state')).not.toBe('null');

    fireEvent.click(getByTestId('refresh'));

    // Background refresh: refreshing true, loading stays false, state preserved (no wipe).
    expect(getByTestId('refreshing').textContent).toBe('true');
    expect(getByTestId('loading').textContent).toBe('false');
    expect(getByTestId('state')).not.toBe('null');

    await waitFor(() => expect(getByTestId('refreshing').textContent).toBe('false'));
    expect(getByTestId('loading').textContent).toBe('false');
    expect(getByTestId('state')).not.toBe('null');
    expect(getByTestId('error').textContent).toBe('');
  });

  it('keeps prior state and shows an error when a background refresh fails', async () => {
    vi.mocked(fetchBillingState).mockResolvedValue({
      ok: true,
      providerApiKeyPresent: false,
      trial: TRIAL,
    });
    const { getByTestId } = render(<Harness />, { wrapper });
    await waitFor(() => expect(getByTestId('loading').textContent).toBe('false'));
    expect(getByTestId('state')).not.toBe('null');

    vi.mocked(fetchBillingState).mockRejectedValue(new Error('service down'));
    fireEvent.click(getByTestId('refresh'));

    await waitFor(() => expect(getByTestId('error').textContent).toBe('service down'));
    expect(getByTestId('refreshing').textContent).toBe('false');
    expect(getByTestId('loading').textContent).toBe('false');
    // Prior state is preserved, not wiped to null.
    expect(getByTestId('state')).not.toBe('null');
  });
});
