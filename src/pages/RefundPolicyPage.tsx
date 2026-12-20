import React from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../context/PreferencesContext';
import { LedgerlyLockup } from '../components/LedgerlyLockup';
import { Head } from '../components/Head';

export function RefundPolicyPage() {
  const { language } = usePreferences();

  return (
    <div className="marketing min-h-screen py-12 px-4 sm:px-6 lg:px-8" dir={language === 'ar' ? 'rtl' : 'ltr'}>
      <Head
        title="Refund Policy — Ledgerly"
        description="Ledgerly Refund Policy: 14-day refund window for initial subscription payments. Effective November 30, 2026."
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: 'Ledgerly Refund Policy',
          url: 'https://ledgerlyhq.app/refund-policy',
          description: 'Ledgerly Refund Policy explaining the 14-day refund window and how to request a refund.',
          publisher: {
            '@type': 'Organization',
            name: 'Ledgerly',
            url: 'https://ledgerlyhq.app',
          },
        }}
      />
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="flex items-center gap-2.5 mb-4">
          <LedgerlyLockup size={24} variant="light" />
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: '#1A1714' }}>
            Ledgerly Refund Policy
          </h1>
        </div>
        <p className="text-sm" style={{ color: '#718096' }}>
          Effective date: November 30, 2026 | Last updated: November 30, 2026
        </p>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>1. Overview</h2>
          <p className="leading-relaxed">
            Ledgerly offers transparent, simple pricing with a 14-day refund window for initial subscription payments.
            We want you to be confident in your purchase. If you are not satisfied, you can request a refund within
            14 days of your first paid charge.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>2. Pricing Plans</h2>
          <p className="leading-relaxed">
            Ledgerly offers the following subscription plans. All prices are in USD and exclude applicable taxes.
          </p>
          <ul className="list-disc list-inside space-y-2 leading-relaxed pl-4">
            <li><strong>Starter:</strong> $15 per month or $150 per year (billed annually) — cancel anytime.</li>
            <li><strong>Pro:</strong> $29 per month or $249 per year (billed annually) — our most popular plan.</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>3. 14-Day Refund Window</h2>
          <p className="leading-relaxed">
            The 14-day refund window applies to the <strong>first paid charge</strong> on a new subscription (Starter or Pro).
            If you request a refund within 14 calendar days of that charge, we will refund the full amount to your original
            payment method.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>4. Exclusions</h2>
          <ul className="list-disc list-inside space-y-2 leading-relaxed pl-4">
            <li>Renewal charges after the initial 14-day window are not refundable.</li>
            <li>Partial months, unused time, and already-consumed billing cycles are not prorated or refunded.</li>
            <li>Chargebacks or payment disputes initiated with your bank/card issuer are handled under the payment provider's
              process and may delay resolution.</li>
            <li>Promotional or discounted offers may have separate terms stated at purchase.</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>5. Data Export Rights</h2>
          <p className="leading-relaxed">
            You own your data. At any time — during an active subscription, after cancellation, or after a refund — you can
            export all your Ledgerly data (Clients, Invoices, Expenses, Orders) as CSV from the app. No subscription is
            required to access the export feature. Your data remains accessible in the platform for 30 days after
            cancellation or refund, after which it may be purged in accordance with our data retention policy.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>6. How to Request a Refund</h2>
          <p className="leading-relaxed">
            To request a refund, email <strong>support@ledgerly.app</strong> with the following information:
          </p>
          <ul className="list-disc list-inside space-y-2 leading-relaxed pl-4">
            <li>Your account email address</li>
            <li>Your workspace name</li>
            <li>The date of the charge you want refunded</li>
            <li>(Optional) Brief reason for the refund request</li>
          </ul>
          <p className="leading-relaxed">
            We typically respond within 2 business days. Approved refunds are processed within 5–10 business days back to
            the original payment method. Refund timing may vary by payment provider.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>7. Cancellation vs. Refund</h2>
          <p className="leading-relaxed">
            Cancelling a subscription stops future charges but does not automatically trigger a refund for the current
            billing period. If you are within the 14-day window for your first charge, you must explicitly request a refund
            as described above. You can cancel at any time from the Billing page in the app.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>8. Payment Provider</h2>
          <p className="leading-relaxed">
            Ledgerly uses <strong>Paddle</strong> as its payment provider and Merchant of Record. All refunds are issued
            through Paddle to the original payment method. Ledgerly does not store full card details. For questions about a
            specific refund status, you can also contact Paddle support with the charge ID provided in your receipt.
          </p>
        </section>

        <section style={{ borderTop: '1px solid rgba(26, 23, 20, 0.12)', paddingTop: 24 }}>
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>9. Contact</h2>
          <p className="leading-relaxed">
            Service: Ledgerly<br />
            Website: https://www.ledgerlyhq.app<br />
            Refunds & Billing Support: The Ledgerly Team (support@ledgerly.app)
          </p>
        </section>

        <div style={{ borderTop: '1px solid rgba(26, 23, 20, 0.12)', paddingTop: 24, marginTop: 8 }}>
          <Link to="/" className="text-sm flex items-center gap-1" style={{ color: '#F2652F', textDecoration: 'none' }}>
            <LedgerlyLockup size={14} variant="light" />
            <span>Back to Ledgerly</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default RefundPolicyPage;
