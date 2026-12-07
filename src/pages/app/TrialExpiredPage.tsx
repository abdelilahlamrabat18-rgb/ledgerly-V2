import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useBilling } from '../../context/BillingContext';
import { getPlan } from '../../config/plans';

export function TrialExpiredPage() {
  const { user } = useAuth();
  const { refresh } = useBilling();
  const navigate = useNavigate();

  const handleOpenCheckout = () => {
    // Paddle checkout would be opened here with customData: { user_id: user.id }
    // For now, redirect to billing page
    navigate('/app/billing');
  };

  const handleRefresh = async () => {
    await refresh();
    // If access restored, navigate to dashboard
  };

  const handleSignOut = () => {
    // Sign out logic
    navigate('/login');
  };

  const plan = getPlan('starter');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', padding: 24, textAlign: 'center' }}>
      <h1 style={{ fontSize: 28, fontWeight: 800, color: '#1A1714', marginBottom: 12 }}>Your 14-Day Trial Has Ended</h1>
      <p style={{ fontSize: 16, color: '#718096', marginBottom: 24, maxWidth: 500 }}>
        Your workspace data is safely preserved. Complete payment to unlock full access to your dashboard, clients, invoices, and more.
      </p>
      <div style={{ background: '#f9f9f9', borderRadius: 12, padding: 24, marginBottom: 24, maxWidth: 400, width: '100%' }}>
        <h2 style={{ fontSize: 20, fontWeight: 700, color: '#1A1714', marginBottom: 8 }}>{plan.name} Plan</h2>
        <p style={{ fontSize: 32, fontWeight: 800, color: '#F2652F', marginBottom: 4 }}>${plan.monthlyPrice.toFixed(2)}/month</p>
        <p style={{ fontSize: 12, color: '#9aa4b2', marginBottom: 16 }}>or ${plan.annualPrice.toFixed(2)}/year (save ${plan.monthlySavings})</p>
        <ul style={{ textAlign: 'left', fontSize: 13, color: '#3d4852', marginBottom: 16, paddingLeft: 20 }}>
          <li>Up to {plan.maxWorkspaces} workspace{plan.maxWorkspaces === 1 ? '' : 's'}</li>
          <li>{plan.maxMonthlyImportedRows.toLocaleString()} rows imported per month</li>
          <li>{plan.allowedExportFormats.map((f: string) => f.toUpperCase()).join(', ')} exports</li>
        </ul>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button
          onClick={handleOpenCheckout}
          style={{ padding: '12px 24px', fontSize: 14, fontWeight: 700, background: '#F2652F', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' }}
        >
          Complete Payment to Unlock Workspace
        </button>
        <button
          onClick={handleRefresh}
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
