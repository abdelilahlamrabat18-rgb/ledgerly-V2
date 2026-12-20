import { Link } from 'react-router-dom';
import { LedgerlyLockup } from '../components/LedgerlyLockup';
import { Head } from '../components/Head';

export function ContactPage() {
  return (
    <div className="min-h-screen bg-[#FBF6EF] text-[#1A1714] py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <Head
        title="Contact Ledgerly — Support & Billing Questions"
        description="Contact Ledgerly support at support@ledgerly.app. Questions about your subscription, Paddle checkout, refunds, or the workspace? We typically respond within 1–2 business days."
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: 'Ledgerly Contact',
          url: 'https://ledgerlyhq.app/contact',
          description: 'Contact Ledgerly for support and billing questions. Email support@ledgerly.app.',
          publisher: {
            '@type': 'Organization',
            name: 'Ledgerly',
            url: 'https://ledgerlyhq.app',
          },
        }}
      />
      <Link to="/" className="inline-block mb-10">
        <LedgerlyLockup size={32} variant="light" />
      </Link>

      <div className="max-w-3xl mx-auto space-y-8">
        <div className="text-center space-y-4">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#1A1714] leading-tight">
            Contact Us
          </h1>
          <p className="text-lg text-[#718096]">
            Have questions about Ledgerly, your subscription, or Paddle checkout? Reach out and we&apos;ll get back to you.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e8ebf1] p-8">
          <h2 className="text-xl font-extrabold text-[#1A1714] mb-4">Support</h2>
          <p className="text-[#4B5563] mb-6">
            Email our support team at <a href="mailto:support@ledgerly.app" className="text-[#F2652F] font-medium hover:underline">support@ledgerly.app</a>.
          </p>
          <p className="text-[#4B5563]">
            We typically respond within 1&ndash;2 business days. Include your workspace email and a description of your issue for the fastest response.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e8ebf1] p-8">
          <h2 className="text-xl font-extrabold text-[#1A1714] mb-4">Refund Policy</h2>
          <p className="text-[#4B5563] mb-4">
            All Ledgerly subscriptions come with a <strong>14-day refund window</strong> on your first paid charge. If you&apos;re not satisfied, request a full refund within 14 days of your initial payment and we&apos;ll process it back to your original payment method.
          </p>
          <p className="text-[#4B5563] mb-4">
            After 14 days, cancellations stop future charges but are not refunded. Renewal charges are non-refundable.
          </p>
          <p className="text-[#4B5563]">
            To request a refund, email <a href="mailto:support@ledgerly.app" className="text-[#F2652F] font-medium hover:underline">support@ledgerly.app</a> with your account email and workspace name.
          </p>
        </div>

        <section className="bg-white rounded-2xl border border-[#e8ebf1] p-8">
          <h2 className="text-xl font-extrabold text-[#1A1714] mb-4">Frequently asked questions</h2>
          <div className="space-y-4">
            <FaqItem
              q="How do I contact Ledgerly support?"
              a="Email support@ledgerly.app with your workspace email and a description of your issue. We typically respond within 1–2 business days."
            />
            <FaqItem
              q="How do I request a refund?"
              a="Email support@ledgerly.app with your account email, workspace name, and the date of the charge you want refunded. Refunds are available within 14 days of your first paid charge."
            />
            <FaqItem
              q="Who handles payments?"
              a="Ledgerly uses Paddle as its payment provider and Merchant of Record. All charges and refunds go through Paddle to your original payment method."
            />
          </div>
        </section>

        <div className="text-center">
          <Link to="/" className="text-[#F2652F] font-medium hover:underline">
            &larr; Back to Ledgerly
          </Link>
        </div>
      </div>
    </div>
  );
}

function FaqItem({ q, a }: { q: string; a: string }) {
  return (
    <div style={{ borderBottom: '1px solid #e8ebf1', padding: '12px 0' }}>
      <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#1A1714', margin: '0 0 6px 0' }}>{q}</h3>
      <p style={{ fontSize: '0.95rem', color: '#4B5563', margin: 0, lineHeight: 1.5 }}>{a}</p>
    </div>
  );
}

export default ContactPage;
