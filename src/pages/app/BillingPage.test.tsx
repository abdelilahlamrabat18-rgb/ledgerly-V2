import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { resetPaddleState } from '../../lib/paddle';
import type { BillingState, Entitlement } from '../../lib/billing';

vi.mock('../../lib/paddle', () => ({
  ...vi.importActual('../../lib/paddle'),
  resetPaddleState: vi.fn(() => {}),
  isPaddleInitialized: () => true,
  isPaddleInitializing: () => false,
  getPaddleInitError: () => null,
  ensurePaddleInitialized: () => Promise.resolve(true),
  openPaddleCheckout: vi.fn(() => Promise.resolve(true)),
}));

const authMock = { user: { id: 'u1', email: 'a@b.com' }, isDemo: false };
const billingMock: {
  state: BillingState | null;
  loading: boolean;
  error: string | null;
  hasCoreAccess: boolean;
  refresh: ReturnType<typeof vi.fn>;
} = {
  state: null,
  loading: false,
  error: null,
  hasCoreAccess: true,
  refresh: vi.fn(),
};

vi.mock('../../context/AuthContext', () => ({ useAuth: () => authMock }));
vi.mock('../../context/BillingContext', () => ({ useBilling: () => billingMock }));

import { BillingPage } from './BillingPage';

beforeEach(() => {
  resetPaddleState();
  authMock.user = { id: 'u1', email: 'a@b.com' };
  authMock.isDemo = false;
  billingMock.state = null;
  billingMock.loading = false;
  billingMock.error = null;
  billingMock.hasCoreAccess = true;
  billingMock.refresh.mockClear();
});

const renderPage = () => render(<BillingPage />, { wrapper: MemoryRouter });

describe('BillingPage', () => {
  it('shows a visible loading state instead of blank while loading', () => {
    billingMock.loading = true;
    renderPage();
    expect(screen.queryByText(/Loading billing state/i)).not.toBeNull();
  });

  it('renders a visible error notice with retry instead of blank on error', () => {
    billingMock.error = 'Unable to load billing state.';
    renderPage();
    expect(screen.queryByText(/Unable to load billing state/i)).not.toBeNull();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeNull();
  });

  it('renders a visible no-record notice when there is no trial', () => {
    renderPage();
    expect(screen.queryByText(/No billing record found yet/i)).not.toBeNull();
  });

  it('renders trial details when a trial is present', () => {
    billingMock.state = {
      ok: true,
      trial: {
        userId: 'u1',
        entitlement: 'trialing' as Entitlement,
        plan: 'starter',
        planPriceCents: 1500,
        currency: 'usd',
        trialStart: '2026-01-01T00:00:00.000Z',
        trialEnd: '2999-01-01T00:00:00.000Z',
        currentPeriodEnd: null,
        paidThrough: null,
        provider: 'stub',
      },
    } as BillingState;
    renderPage();
    expect(screen.queryByText(/Trial active/i)).not.toBeNull();
    expect(screen.queryByText(/Upgrade to Pro/i)).not.toBeNull();
  });
});
