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

  if (loading || profileLoading) return <RouteLoading />;
  if (!user && !isDemo) return <Navigate to="/login" state={{ from: location.pathname }} replace />;

  // Always allow access to billing and settings even during onboarding
  // so users are never trapped and can always upgrade or complete setup.
  const isBillingOrSettings = location.pathname === '/app/billing' || location.pathname === '/app/settings';

  if (!isDemo && needsOnboarding && !isBillingOrSettings) {
    return <CountryCurrencyOnboarding onComplete={() => navigate('/app/billing')} />;
  }

  return <AppShell><Outlet /></AppShell>;
}
