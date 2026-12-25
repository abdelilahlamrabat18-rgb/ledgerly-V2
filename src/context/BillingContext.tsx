import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { useOptionalToast } from './ToastContext';
import { fetchBillingState, startTrialOnce } from '../services/billing';
import {
  evaluateEntitlement,
  hasCoreAccess,
  isTrialing,
  isPaid,
  normalizeProviderApiKeyPresent,
  type Entitlement,
  type BillingState,
  type BillingTrial,
} from '../lib/billing';

interface BillingContextValue {
  state: BillingState | null;
  entitlement: Entitlement;
  plan: string | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  trialActive: boolean;
  hasCoreAccess: boolean;
  isPaid: boolean;
  providerConfigured: boolean;
  trialEnd: string | null;
  trialDaysRemaining: number | null;
  refresh: () => Promise<void>;
  startTrial: () => Promise<void>;
}

const BillingContext = createContext<BillingContextValue | null>(null);

const DEFAULT_ENTITLEMENT: Entitlement = 'trialing';

/**
 * Permanent founder allowlist. These emails always receive active Pro
 * access regardless of backend subscription state. The env var
 * VITE_FOUNDER_EMAILS supports additional founders; this hardcoded value
 * guarantees the account owner never loses access even if the env var is
 * missing from a deployment environment.
 */
const FOUNDER_EMAIL = 'abdelilahlamrabat18@gmail.com';

function isFounderEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (normalized === FOUNDER_EMAIL) return true;
  const founderEmails = (import.meta.env.VITE_FOUNDER_EMAILS || '')
    .split(',')
    .map((e: string) => e.trim().toLowerCase())
    .filter(Boolean);
  return founderEmails.includes(normalized);
}

function calculateDaysRemaining(trialEnd: string | null): number | null {
  if (!trialEnd) return null;
  const end = new Date(trialEnd).getTime();
  const now = Date.now();
  const diff = end - now;
  if (diff <= 0) return 0;
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function BillingProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading, isDemo } = useAuth();
  const toast = useOptionalToast()?.toast;

  const [state, setState] = useState<BillingState | null>(null);
  const [entitlement, setEntitlement] = useState<Entitlement>(DEFAULT_ENTITLEMENT);
  const [plan, setPlan] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [providerConfigured, setProviderConfigured] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const hasLoadedRef = useRef(false);

  const refresh = useCallback(async () => {
    if (isDemo) {
      setState(null);
      setEntitlement(DEFAULT_ENTITLEMENT);
      setProviderConfigured(false);
      setError(null);
      setLoading(false);
      setRefreshing(false);
      hasLoadedRef.current = true;
      return;
    }
    if (!user || authLoading) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const isInitialLoad = !hasLoadedRef.current;
    if (isInitialLoad) {
      setLoading(true);
      setRefreshing(false);
    } else {
      setRefreshing(true);
      setLoading(false);
    }
    setError(null);
    try {
      const result = await fetchBillingState();
      setState(result);
      const isFounder = isFounderEmail(user?.email);
      const baseEntitlement = result.trial ? evaluateEntitlement(result.trial) : 'trialing';
      if (isFounder) {
        setEntitlement('active');
        setPlan('pro');
      } else {
        setEntitlement(baseEntitlement);
        setPlan(result.trial?.plan ?? null);
      }
      setProviderConfigured(normalizeProviderApiKeyPresent(result.providerApiKeyPresent));
      hasLoadedRef.current = true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load billing state.';
      setError(message);
      if (isInitialLoad) {
        setState(null);
        setEntitlement(DEFAULT_ENTITLEMENT);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, authLoading, isDemo]);

  const startTrial = useCallback(async () => {
    if (isDemo) {
      toast?.('Demo mode is a local preview and cannot start a real trial.', 'error');
      return;
    }
    setError(null);
    try {
      const result = await startTrialOnce();
      setState(result);
      setEntitlement(evaluateEntitlement(result.trial));
      setProviderConfigured(normalizeProviderApiKeyPresent(result.providerApiKeyPresent));
      toast?.('Your 14-day trial has started.', 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start your trial.';
      setError(message);
      toast?.(message, 'error');
    }
  }, [isDemo, toast]);

  useEffect(() => {
    if (authLoading) return;
    void refresh();
  }, [refresh, authLoading]);

  // Refresh entitlement when data changes (e.g. after a webhook-updated row).
  useEffect(() => {
    const handleDataChanged = () => { void refresh(); };
    const handleBillingChanged = () => { void refresh(); };
    window.addEventListener('ledgerly:data-updated', handleDataChanged);
    window.addEventListener('ledgerly:billing-updated', handleBillingChanged);
    return () => {
      window.removeEventListener('ledgerly:data-updated', handleDataChanged);
      window.removeEventListener('ledgerly:billing-updated', handleBillingChanged);
    };
  }, [refresh]);

  const trial = state?.trial ?? null;
  const isFounder = isFounderEmail(user?.email);
  const trialEnd = isFounder ? null : trial?.trialEnd ?? null;
  const trialDaysRemaining = isFounder ? null : calculateDaysRemaining(trialEnd);

  const value = useMemo<BillingContextValue>(() => ({
    state,
    entitlement,
    plan,
    loading,
    refreshing,
    error,
    trialActive: isTrialing(entitlement),
    hasCoreAccess: hasCoreAccess(entitlement),
    isPaid: isPaid(entitlement),
    providerConfigured,
    trialEnd,
    trialDaysRemaining,
    refresh,
    startTrial,
  }), [state, entitlement, plan, loading, refreshing, error, providerConfigured, trialEnd, trialDaysRemaining, refresh, startTrial]);

  return <BillingContext.Provider value={value}>{children}</BillingContext.Provider>;
}

export function useBilling() {
  const context = useContext(BillingContext);
  if (!context) throw new Error('useBilling must be used inside BillingProvider');
  return context;
}

export { BillingContext };
