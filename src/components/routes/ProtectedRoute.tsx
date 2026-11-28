import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { RouteLoading } from '../../App';
import { AppShell } from '../../components/layout/AppShell';
import { CountryCurrencyOnboarding, useOnboardingNeeded } from '../shared/CountryCurrencyOnboarding';

export function ProtectedRoute() {
  const { user, loading, isDemo, profile, profileLoading } = useAuth();
  const location = useLocation();
  const needsOnboarding = useOnboardingNeeded(profile);

  if (loading || profileLoading) return <RouteLoading />;
  if (!user && !isDemo) return <Navigate to="/login" state={{ from: location.pathname }} replace />;

  if (!isDemo && needsOnboarding) {
    return <CountryCurrencyOnboarding onComplete={() => {}} />;
  }

  return <AppShell><Outlet /></AppShell>;
}
