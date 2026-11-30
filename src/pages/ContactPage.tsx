import { Link } from 'react-router-dom';
import { LedgerlyLockup } from '../components/LedgerlyLockup';

export function ContactPage() {
  return (
    <div className="min-h-screen bg-[#FBF6EF] text-[#1A1714] py-12 px-4 sm:px-6 lg:px-8 font-sans">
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

        <div className="text-center">
          <Link to="/" className="text-[#F2652F] font-medium hover:underline">
            &larr; Back to Ledgerly
          </Link>
        </div>
      </div>
    </div>
  );
}

export default ContactPage;
