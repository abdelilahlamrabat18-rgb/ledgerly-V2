import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useBilling } from '../../context/BillingContext';
import { useAuth } from '../../context/AuthContext';
import { getPlan, PLAN_CONFIGS } from '../../config/plans';
import {
  ensurePaddleInitialized,
  getPaddleInitError,
  isPaddleInitialized,
  isPaddleInitializing,
  openPaddleCheckout,
} from '../../lib/paddle';

export function BillingPage() {
  const { isDemo } = useAuth();
  const { user } = useAuth();
  const { state, loading, error, hasCoreAccess, refresh, trialDaysRemaining, plan: resolvedPlan } = useBilling();
  const [paddleReady, setPaddleReady] = useState<boolean>(isPaddleInitialized());
  const [paddleInitializing, setPaddleInitializing] = useState<boolean>(isPaddleInitializing());
  const [paddleError, setPaddleError] = useState<string | null>(getPaddleInitError());

  const trial = state?.trial ?? null;
  const planId = ((resolvedPlan ?? trial?.plan) ?? 'starter') as 'starter' | 'pro';
  const plan = getPlan(planId);

  const openPaddleUpgrade = async () => {
    await openPaddleCheckout({
      items: [{ priceId: PLAN_CONFIGS.pro.priceIdMonthly, quantity: 1 }],
      ...(user?.email ? { customer: { email: user.email } } : {}),
      ...(user?.id ? { customData: { user_id: user.id, userId: user.id } } : {}),
    });
  };

  const openPaddleTrial = async () => {
    await openPaddleCheckout({
      items: [{ priceId: PLAN_CONFIGS.starter.priceIdMonthly, quantity: 1 }],
      ...(user?.email ? { customer: { email: user.email } } : {}),
      ...(user?.id ? { customData: { user_id: user.id, userId: user.id } } : {}),
    });
  };

  if (loading) {
    return (
      <main className="page-wrap">
        <div className="page-heading"><div><p className="eyebrow">Membership</p><h1 className="page-title">Billing &amp; subscription</h1></div></div>
        <div className="card" style={{ padding: 24 }}><p>Loading billing state…</p></div>
      </main>
    );
  }

  useEffect(() => {
    void ensurePaddleInitialized().then((ready) => {
      setPaddleReady(ready);
      setPaddleInitializing(false);
      setPaddleError(ready ? null : getPaddleInitError());
    });
    setPaddleInitializing(isPaddleInitializing());
    setPaddleError(getPaddleInitError());
  }, []);

  return (
    <main className="page-wrap">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Membership</p>
          <h1 className="page-title">Billing &amp; subscription</h1>
          <p className="page-subtitle">Manage how Ledgerly works for your business.</p>
        </div>
      </div>

      {error && (
        <div className="notice" style={{ marginBottom: 18 }}>
          <div>{error}</div>
          <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="button button-secondary" onClick={() => void refresh()}>
              Retry
            </button>
            <span style={{ color: '#9aa4b2', fontSize: 10 }}>
              If this keeps happening, the billing service may not be configured yet.
            </span>
          </div>
        </div>
      )}
      {isDemo && <div className="notice" style={{ marginBottom: 18 }}>Demo mode is a local preview. It cannot start a real trial or accept payment.</div>}

      <section className="card" style={{ padding: 20, marginBottom: 18 }}>
        <div className="card-header"><div><h2 className="card-title">Current plan</h2><p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>What your workspace has access to right now.</p></div></div>
        <div style={{ padding: '3px 20px 12px' }}>
          <div className="settings-row">
            <div className="settings-row-copy"><strong>Plan</strong><span>{plan.name}</span></div>
            <span style={{ color: '#2db47a', fontSize: 10, fontWeight: 800 }}>{trial ? trial.entitlement : `Paddle · ${plan.name}`}</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy"><strong>Price</strong><span>${plan.monthlyPrice.toFixed(2)} USD / month or ${plan.annualPrice.toFixed(2)} USD / year</span></div>
            <span style={{ color: '#667385', fontSize: 10 }}>After trial · save ${plan.monthlySavings}/yr with annual</span>
          </div>
          {trial?.trialEnd && (
            <div className="settings-row">
              <div className="settings-row-copy"><strong>Trial ends</strong><span>{new Date(trial.trialEnd).toLocaleString()}</span></div>
              <span style={{ color: hasCoreAccess ? '#2db47a' : '#e0554a', fontSize: 10, fontWeight: 800 }}>{hasCoreAccess ? 'Access active' : 'Access locked'}</span>
            </div>
          )}
        </div>
      </section>

      <section className="card" style={{ padding: 20, marginBottom: 18 }}>
        <div className="card-header"><div><h2 className="card-title">Your plan &amp; limits</h2><p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>What your Starter or Pro plan includes right now.</p></div></div>
        <div style={{ padding: '3px 20px 12px', display: 'grid', gap: 10 }}>
          <div className="settings-row">
            <div className="settings-row-copy"><strong>Plan</strong><span>{plan.name}</span></div>
            <span style={{ color: plan.id === 'pro' ? '#F2652F' : '#1A1714', fontSize: 10, fontWeight: 800 }}>{plan.name}</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy"><strong>Workspaces</strong><span>Up to {plan.maxWorkspaces} workspace{plan.maxWorkspaces === 1 ? '' : 's'}</span></div>
            <span style={{ color: '#F2652F', fontSize: 10, fontWeight: 800 }}>{plan.maxWorkspaces === 1 ? 'Single workspace' : 'Multi-workspace'}</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy"><strong>Monthly imported rows</strong><span>{plan.maxMonthlyImportedRows.toLocaleString()} rows/month</span></div>
            <span style={{ color: '#667385', fontSize: 10 }}>Allowance resets at the start of each month.</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy"><strong>Export formats</strong><span>{plan.allowedExportFormats.map((f) => f.toUpperCase()).join(', ').replace(/, ([^,]*)$/, ' & $1')}</span></div>
            <span style={{ color: '#667385', fontSize: 10 }}>{plan.allowedExportFormats.includes('xlsx') ? 'Full multi-format export' : 'CSV &amp; JSON export'}</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy"><strong>Analytics</strong><span>{plan.advancedAnalytics ? 'Deeper breakdowns &amp; comparisons' : 'Core summary metrics'}</span></div>
            <span style={{ color: '#667385', fontSize: 10 }}>{plan.advancedAnalytics ? 'Advanced analytics unlocked' : 'Core metrics only'}</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy"><strong>Support</strong><span>{plan.prioritySupport ? 'Priority email support' : 'Standard email support'}</span></div>
            <span style={{ color: '#667385', fontSize: 10 }}>{plan.prioritySupport ? 'Priority response' : 'support@ledgerly.app'}</span>
          </div>
        </div>
        <div style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {plan.id === 'pro' ? (
            <span style={{ color: '#F2652F', fontSize: 10, fontWeight: 800 }}>You are on Pro</span>
          ) : (
            <>
              {paddleInitializing ? (
                <span style={{ color: '#667385', fontSize: 10 }}>Initializing payment…</span>
              ) : paddleError ? (
                <>
                  <span style={{ color: '#e0554a', fontSize: 10 }}>
                    Checkout unavailable ({paddleError}).{' '}
                    <Link to="/pricing" style={{ color: '#F2652F', textDecoration: 'underline', fontWeight: 700 }}>
                      See plans → Upgrade to Pro
                    </Link>
                  </span>
                </>
              ) : (
                <>
                  <button
                    onClick={() => void openPaddleUpgrade()}
                    className="button button-primary"
                    style={{ fontSize: 11, padding: '10px 16px' }}
                    disabled={isDemo || !paddleReady}
                  >
                    Upgrade to Pro
                  </button>
                  <Link to="/pricing" className="button button-ghost" style={{ fontSize: 10, padding: '10px 14px' }}>
                    See plans
                  </Link>
                </>
              )}
            </>
          )}
          <a href="/refund-policy" className="button button-ghost" style={{ fontSize: 10, padding: '10px 14px' }}>
            Refund policy
          </a>
        </div>
      </section>

      <section className="card" style={{ padding: 20, marginBottom: 18 }}>
        <div className="card-header"><div><h2 className="card-title">Subscription</h2><p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>Manage your plan and payment.</p></div></div>
        <div style={{ padding: '3px 20px 12px' }}>
          {trial?.entitlement === 'trialing' && (
            <div>
              <p style={{ margin: 0, color: '#667385', fontSize: 12, lineHeight: 1.6 }}>
                Free Trial Active — {trialDaysRemaining ?? 0} days left. Your 14-day trial ends on {trial?.trialEnd ? new Date(trial.trialEnd).toLocaleDateString() : 'soon'}.
              </p>
              <div style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="button button-primary" style={{ fontSize: 11, padding: '10px 16px' }} disabled={isDemo || !paddleReady} onClick={() => void openPaddleTrial()}>
                  Subscribe to Starter (${plan.monthlyPrice.toFixed(2)}/mo)
                </button>
                <button className="button button-secondary" style={{ fontSize: 11, padding: '10px 16px' }} disabled={isDemo || !paddleReady} onClick={() => void openPaddleUpgrade()}>
                  Upgrade to Pro
                </button>
              </div>
            </div>
          )}
          {trial?.entitlement === 'trial_expired' && (
            <div>
              <p style={{ margin: 0, color: '#c53030', fontSize: 12, lineHeight: 1.6, fontWeight: 600 }}>
                Your 14-day free trial has ended.
              </p>
              <div style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="button button-primary" style={{ fontSize: 11, padding: '10px 16px' }} disabled={isDemo || !paddleReady} onClick={() => void openPaddleTrial()}>
                  Pay Now — Starter (${plan.monthlyPrice.toFixed(2)}/mo)
                </button>
                <button className="button button-secondary" style={{ fontSize: 11, padding: '10px 16px' }} disabled={isDemo || !paddleReady} onClick={() => void openPaddleUpgrade()}>
                  Pay Now — Pro
                </button>
              </div>
            </div>
          )}
          {trial?.entitlement === 'active' && (
            <div>
              <p style={{ margin: 0, color: '#2db47a', fontSize: 12, lineHeight: 1.6, fontWeight: 600 }}>
                Active Subscription
              </p>
              <p style={{ margin: '4px 0 0', color: '#667385', fontSize: 11 }}>
                Plan: {plan.name} · ${plan.monthlyPrice.toFixed(2)}/mo
              </p>
            </div>
          )}
          <span style={{ display: 'block', marginTop: 10, color: '#9aa4b2', fontSize: 10 }}>
            {paddleInitializing
              ? 'Initializing payment provider…'
              : paddleReady
                ? 'Paddle checkout ready.'
                : 'Payment provider not yet configured.'}
          </span>
        </div>
      </section>

      <section className="card" style={{ padding: 20 }}>
        <div className="card-header"><div><h2 className="card-title">Billing actions</h2><p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>These are separate, deliberate actions.</p></div></div>
        <div style={{ padding: '3px 20px 12px' }}>
          <div className="settings-row">
            <div className="settings-row-copy"><strong>Cancel subscription</strong><span>Keeps your account and business data. Access continues through the paid-through date.</span></div>
            <span style={{ color: '#9aa4b2', fontSize: 10, fontWeight: 800 }}>Coming soon</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy"><strong>Disconnect Google</strong><span>Removes the Google Sheets connection from Settings. Does not cancel billing.</span></div>
            <span style={{ color: '#9aa4b2', fontSize: 10, fontWeight: 800 }}>See Settings</span>
          </div>
           <div className="settings-row">
             <div className="settings-row-copy"><strong>Refund policy</strong><span>14-day refund window on initial subscription payments.</span></div>
             <a href="/refund-policy" className="button button-ghost" style={{ fontSize: 10 }}>View policy</a>
           </div>
        </div>
      </section>
    </main>
  );
}