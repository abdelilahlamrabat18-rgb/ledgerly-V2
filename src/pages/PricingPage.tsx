import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LedgerlyLockup } from '../components/LedgerlyLockup';
import { PLAN_CONFIGS, planFeatures } from '../config/plans';
import { useAuth } from '../context/AuthContext';

type PlanId = keyof typeof PLAN_CONFIGS;

const PLAN_ORDER: PlanId[] = ['starter', 'pro'];

export function PricingPage() {
  const [annual, setAnnual] = useState(false);
  const { user } = useAuth();

  const handleCheckout = (priceId: string) => {
    if (typeof window === 'undefined' || !(window as unknown as { Paddle?: unknown }).Paddle) {
      console.error('Paddle client is not loaded. Payment provider is not configured.');
      return;
    }
    const paddle = (window as unknown as { Paddle: { Checkout: { open: (options: unknown) => void } } }).Paddle;
    const customerEmail = user?.email ?? undefined;
    const customData = {
      userId: user?.id ?? undefined,
    };
    try {
      paddle.Checkout.open({
        items: [{ priceId, quantity: 1 }],
        ...(customerEmail ? { customer: { email: customerEmail } } : {}),
        ...(customData.userId ? { customData } : {}),
      });
    } catch (err) {
      console.error('Failed to open Paddle checkout:', err);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF6EF] text-[#1A1714] py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <Link to="/" className="inline-block mb-12">
        <LedgerlyLockup size={36} variant="light" />
      </Link>

      <div className="max-w-5xl mx-auto space-y-10">
        <div className="text-center space-y-4">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-[#1A1714] leading-tight">
            Simple, transparent pricing
          </h1>
          <p className="text-lg text-[#718096] max-w-2xl mx-auto">
            Ledgerly — Financial &amp; ledger workspace for founders and teams to track records, review totals, and manage finances with clarity.
          </p>
        </div>

        <div className="flex items-center justify-center gap-4 mb-2">
          <button
            onClick={() => setAnnual(false)}
            className={`px-6 py-2.5 rounded-lg font-medium text-sm transition-all ${
              !annual
                ? 'bg-[#F2652F] text-white shadow-sm'
                : 'bg-white text-[#1A1714] border border-[#e8ebf1]'
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setAnnual(true)}
            className={`px-6 py-2.5 rounded-lg font-medium text-sm transition-all ${
              annual
                ? 'bg-[#F2652F] text-white shadow-sm'
                : 'bg-white text-[#1A1714] border border-[#e8ebf1]'
            }`}
          >
            Annual <span className="text-xs font-normal ml-1 opacity-80">Save ~20%</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {PLAN_ORDER.map((planId) => {
            const plan = PLAN_CONFIGS[planId];
            const price = annual ? plan.annualPrice : plan.monthlyPrice;
            const priceId = annual ? plan.priceIdAnnual : plan.priceIdMonthly;
            const periodLabel = annual ? '/yr' : '/mo';
            const savings = annual ? plan.monthlySavings : 0;
            const popular = planId === 'pro';
            return (
              <article
                key={plan.id}
                className={`relative rounded-2xl border p-8 ${
                  popular
                    ? 'border-[#F2652F] bg-white shadow-xl'
                    : 'border-[#e8ebf1] bg-white'
                }`}
              >
                {popular && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#F2652F] text-white text-xs font-bold">
                    Most popular
                  </span>
                )}
                <div className="space-y-4">
                  <h2 className="text-2xl font-extrabold text-[#1A1714] tracking-tight">{plan.name}</h2>
                  <p className="text-sm text-[#718096]">{plan.description}</p>
                  <div className="space-y-3">
                    <div className="flex items-baseline gap-1">
                      <span className="text-4xl font-extrabold text-[#1A1714]">${price}</span>
                      <span className="text-sm text-[#718096]">{periodLabel}</span>
                    </div>
                    {annual && (
                      <p className="text-xs text-[#F2652F] font-bold">
                        {plan.annualPrice}/yr &middot; save ${plan.monthlySavings}/yr vs monthly
                      </p>
                    )}
                    {!annual && (
                      <p className="text-xs text-[#F2652F] font-bold">
                        Billed monthly &middot; switch to annual to save ${plan.monthlySavings}/yr
                      </p>
                    )}
                  </div>
                  <ul className="space-y-3 text-sm text-[#4B5563]">
                    {planFeatures(plan.id).map((feature) => (
                      <li key={feature} className="flex items-start gap-2">
                        <span className="flex-shrink-0 mt-0.5">✓</span>
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  onClick={() => handleCheckout(priceId)}
                  className={`w-full py-3 rounded-lg font-bold text-sm transition-all ${
                    popular
                      ? 'bg-[#F2652F] text-white shadow-sm hover:bg-[#e55a23]'
                      : 'bg-white text-[#1A1714] border border-[#e8ebf1] hover:bg-[#f9fafb]'
                  }`}
                >
                  Get Started
                </button>
              </article>
            );
          })}
        </div>

        <div className="bg-[#F2652F]/10 rounded-2xl p-6 mt-2 border border-[#F2652F]/20">
          <p className="text-sm text-[#1A1714] leading-relaxed">
            <strong>Prices in USD.</strong> Applicable VAT/sales tax calculated at checkout via Paddle. Cancel anytime.
          </p>
        </div>

        <nav className="mt-12 pt-8 border-t border-[#e8ebf1] flex flex-col sm:flex-row justify-center gap-4 text-sm text-[#718096]">
          <Link to="/terms" className="hover:text-[#1A1714] transition-colors">
            Terms of Service
          </Link>
          <Link to="/privacy" className="hover:text-[#1A1714] transition-colors">
            Privacy Policy
          </Link>
          <Link to="/refund-policy" className="hover:text-[#1A1714] transition-colors">
            Refund Policy
          </Link>
          <Link to="/contact" className="hover:text-[#1A1714] transition-colors">
            Contact
          </Link>
        </nav>
      </div>
    </div>
  );
}

export default PricingPage;
