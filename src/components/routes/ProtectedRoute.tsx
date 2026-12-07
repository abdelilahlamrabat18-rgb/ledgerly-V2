import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { RouteLoading } from '../../App';
import { AppShell } from '../../components/layout/AppShell';
import { CountryCurrencyOnboarding, useOnboardingNeeded } from '../shared/CountryCurrencyOnboarding';

export function ProtectedRoute() {
  const { user, loading, isDemo, profile, profileLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const needsOnboarding = useOnboardingNeeded(profile);

  // Check if onboarding was skipped (persisted in localStorage)
  const skippedKey = `ledgerly:onboarding-skipped:${user?.id ?? 'demo'}`;
  const wasSkipped = (() => {
    try { return localStorage.getItem(skippedKey) === 'true'; } catch { return false; }
  })();

  if (loading || profileLoading) return <RouteLoading />;
  if (!user && !isDemo) return <Navigate to="/login" state={{ from: location.pathname }} replace />;

  const isBillingOrSettings = location.pathname === '/app/billing' || location.pathname === '/app/settings';

  if (!isDemo && needsOnboarding && !wasSkipped && !isBillingOrSettings) {
    return <CountryCurrencyOnboarding onComplete={() => {
      // Persist skip so it doesn't re-trigger
      try { localStorage.setItem(skippedKey, 'true'); } catch { /* ignore */ }
      navigate(location.pathname, { replace: true });
    }} />;
  }

  return <AppShell><Outlet /></AppShell>;
}
