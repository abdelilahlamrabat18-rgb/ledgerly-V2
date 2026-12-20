import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { LedgerlyLockup } from '../components/LedgerlyLockup';
import { PLAN_CONFIGS, planFeatures } from '../config/plans';
import { useAuth } from '../context/AuthContext';
import { Head } from '../components/Head';
import {
  ensurePaddleInitialized,
  isPaddleInitialized,
  openPaddleCheckout,
} from '../lib/paddle';

type PlanId = keyof typeof PLAN_CONFIGS;

const PLAN_ORDER: PlanId[] = ['starter', 'pro'];

export function PricingPage() {
  const [annual, setAnnual] = useState(false);
  const [paddleReady, setPaddleReady] = useState<boolean>(false);
  const { user } = useAuth();

  useEffect(() => {
    void ensurePaddleInitialized().then((ready) => setPaddleReady(ready));
  }, []);

  const handleCheckout = async (priceId: string) => {
    const customerEmail = user?.email ?? undefined;
    const customData = {
      userId: user?.id ?? undefined,
    };
    const options: Record<string, unknown> = {
      items: [{ priceId, quantity: 1 }],
    };
    if (customerEmail) options.customer = { email: customerEmail };
    if (customData.userId) options.customData = customData;
    await openPaddleCheckout(options);
  };

  return (
    <div className="min-h-screen bg-[#FBF6EF] text-[#1A1714] py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <Head
        title="Pricing — Simple, transparent plans for Ledgerly"
        description="Ledgerly pricing: Starter at $15/month or $150/year, Pro at $29/month or $249/year. Cancel anytime. Export your data as CSV or JSON. 14-day refund policy."
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: 'Ledgerly Pricing',
          url: 'https://ledgerlyhq.app/pricing',
          description: 'Simple, transparent pricing for Ledgerly. Starter and Pro plans with monthly or annual billing. Cancel anytime.',
          publisher: {
            '@type': 'Organization',
            name: 'Ledgerly',
            url: 'https://ledgerlyhq.app',
          },
        }}
      />
      <Link to="/" className="inline-block mb-12">
        <LedgerlyLockup size={36} variant="light" />
      </Link>

      <div className="max-w-5xl mx-auto space-y-10">
        <div className="text-center space-y-4">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-[#1A1714] leading-tight">
            Simple, transparent pricing
          </h1>
          <p className="text-lg text-[#718096] max-w-2xl mx-auto">
            Ledgerly gives small businesses a simple, organized workspace for clients, invoices, expenses, and orders. Choose Starter or Pro, pay monthly or annually, and cancel anytime.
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

        <section id="faq" className="mt-12">
          <div className="text-center space-y-4">
            <h2 style={{ fontSize: '1.75rem', fontWeight: '800', color: '#1A1714', marginBottom: 12 }}>
              Frequently asked questions
            </h2>
          </div>
          <div className="faq-grid" style={{ maxWidth: 700, margin: '0 auto' }}>
            <FaqItem
              q="What's the difference between Starter and Pro?"
              a="Starter is for a single workspace with up to 1,500 rows imported per month and CSV/JSON exports. Pro supports up to 10 workspaces, 50,000 rows per month, XLSX/CSV/JSON exports, deeper analytics, and priority support."
            />
            <FaqItem
              q="Can I change plans or cancel anytime?"
              a="Yes. You can switch between Starter and Pro or cancel your subscription at any time from the Billing page. Cancellation stops future charges but does not trigger a refund for the current billing period."
            />
            <FaqItem
              q="Is there a refund policy?"
              a="Yes. Your first paid charge is covered by a 14-day refund window. If you're not satisfied, request a full refund within 14 days of your initial payment."
            />
            <FaqItem
              q="What payment methods are accepted?"
              a="Payments are processed through Paddle, our Merchant of Record. Applicable VAT or sales tax is calculated at checkout. Ledgerly does not store full card details."
            />
            <FaqItem
              q="Can I export my data if I cancel?"
              a="Yes. You can export clients, invoices, expenses, and orders as CSV or JSON at any time, even after cancellation. Your data is never locked in."
            />
          </div>
        </section>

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

function FaqItem({ q, a }: { q: string; a: string }) {
  return (
    <div style={{ borderBottom: '1px solid #e8ebf1', padding: '16px 0' }}>
      <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#1A1714', margin: '0 0 8px 0' }}>{q}</h3>
      <p style={{ fontSize: '0.95rem', color: '#4B5563', margin: 0, lineHeight: 1.5 }}>{a}</p>
    </div>
  );
}

export default PricingPage;
