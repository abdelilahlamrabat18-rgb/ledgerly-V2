import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useBilling } from '../../context/BillingContext';
import { getPlan, PLAN_CONFIGS } from '../../config/plans';
import { openPaddleCheckout, isPaddleInitialized, getPaddleInitError, ensurePaddleInitialized } from '../../lib/paddle';
import { useState, useEffect } from 'react';

export function TrialExpiredPage() {
  const { user } = useAuth();
  const { refresh, hasCoreAccess } = useBilling();
  const navigate = useNavigate();
  const [paddleReady, setPaddleReady] = useState(isPaddleInitialized());
  const [paddleError, setPaddleError] = useState<string | null>(getPaddleInitError());

  useEffect(() => {
    void ensurePaddleInitialized().then((ready) => {
      setPaddleReady(ready);
      setPaddleError(ready ? null : getPaddleInitError());
    });
  }, []);

  const plan = getPlan('starter');

  const handleOpenCheckout = async () => {
    if (!paddleReady) {
      return;
    }
    await openPaddleCheckout({
      items: [{ priceId: PLAN_CONFIGS.starter.priceIdMonthly, quantity: 1 }],
      ...(user?.email ? { customer: { email: user.email } } : {}),
      ...(user?.id ? { customData: { user_id: user.id, userId: user.id } } : {}),
    });
  };

  const handleRefresh = async () => {
    await refresh();
    if (hasCoreAccess) {
      navigate('/app/dashboard', { replace: true });
    }
  };

  const handleSignOut = () => {
    navigate('/login');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', padding: 24, textAlign: 'center' }}>
      <h1 style={{ fontSize: 28, fontWeight: 800, color: '#1A1714', marginBottom: 12 }}>Your 14-Day Trial Has Ended</h1>
      <p style={{ fontSize: 16, color: '#718096', marginBottom: 24, maxWidth: 500 }}>
        Your workspace data is safely preserved. Complete payment to unlock full access to your dashboard, clients, invoices, and more.
      </p>
      {paddleError && (
        <div style={{ marginBottom: 16, padding: 10, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, color: '#c53030', fontSize: 12, maxWidth: 400 }}>
          Payment provider not configured. Please contact support.
        </div>
      )}
      <div style={{ background: '#f9f9f9', borderRadius: 12, padding: 24, marginBottom: 24, maxWidth: 400, width: '100%' }}>
        <h2 style={{ fontSize: 20, fontWeight: 700, color: '#1A1714', marginBottom: 8 }}>{plan.name} Plan</h2>
        <p style={{ fontSize: 32, fontWeight: 800, color: '#F2652F', marginBottom: 4 }}>${plan.monthlyPrice.toFixed(2)}/month</p>
        <p style={{ fontSize: 12, color: '#9aa4b2', marginBottom: 16 }}>or ${plan.annualPrice.toFixed(2)}/year (save ${plan.monthlySavings})</p>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button
          onClick={() => void handleOpenCheckout()}
          disabled={!paddleReady}
          style={{ padding: '12px 24px', fontSize: 14, fontWeight: 700, background: paddleReady ? '#F2652F' : '#9aa4b2', color: '#fff', border: 'none', borderRadius: 8, cursor: paddleReady ? 'pointer' : 'not-allowed' }}
        >
          Complete Payment to Unlock Workspace
        </button>
        <button
          onClick={() => void handleRefresh()}
          style={{ padding: '12px 24px', fontSize: 14, fontWeight: 600, background: '#fff', color: '#3d4852', border: '1px solid #d7deea', borderRadius: 8, cursor: 'pointer' }}
        >
          I've Paid — Refresh Access
        </button>
        <button
          onClick={handleSignOut}
          style={{ padding: '12px 24px', fontSize: 14, fontWeight: 600, background: 'transparent', color: '#9aa4b2', border: 'none', cursor: 'pointer' }}
        >
          Sign Out
        </button>
      </div>
    </div>
  );
}