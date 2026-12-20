import React from 'react';
import { Link } from 'react-router-dom';
import { LedgerlyLockup } from '../components/LedgerlyLockup';
import { Head } from '../components/Head';

export function PrivacyPage() {
  return (
    <div className="marketing min-h-screen py-12 px-4 sm:px-6 lg:px-8">
      <Head
        title="Privacy Policy — Ledgerly"
        description="Ledgerly Privacy Policy: what information we collect, how we protect it, and your choices. Effective November 30, 2026."
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: 'Ledgerly Privacy Policy',
          url: 'https://ledgerlyhq.app/privacy',
          description: 'Ledgerly Privacy Policy explaining data collection, use, and user rights.',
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
            Ledgerly Privacy Policy
          </h1>
        </div>
        <p className="text-sm" style={{ color: '#718096' }}>
          Effective date: November 30, 2026 | Last updated: November 30, 2026
        </p>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>1. Introduction</h2>
          <p className="leading-relaxed">
            Ledgerly provides a business management platform that helps individuals and businesses organize and understand business information, including data maintained in Google Sheets. This Privacy Policy explains what information Ledgerly collects, how Ledgerly protects it, and the choices available to users of the platform.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>2. Information Collected</h2>
          <p className="leading-relaxed">
            Account information includes user names, email addresses, authentication identifiers, and account maintenance data. When a user connects Google Sheets, Ledgerly accesses the Google account email address, selected spreadsheet identifiers, sheet data required to display business metrics, and authorization credentials.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>3. Use of Information</h2>
          <p className="leading-relaxed">
            Information is used exclusively to create and maintain accounts, authenticate users, connect to requested Google Sheets, display business analytics, maintain service operations, and prevent unauthorized access. Ledgerly does not use Google user data for advertising, nor does Ledgerly sell Google user data.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>4. Google API Services and Google User Data</h2>
          <p className="leading-relaxed">
            Ledgerly&apos;s use and transfer of information received from Google APIs complies with the Google API Services User Data Policy, including Limited Use requirements. Google user data is not sold, used for advertising, or utilized to train generalized artificial intelligence or machine learning models.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>5. Storage and Security</h2>
          <p className="leading-relaxed">
            Ledgerly employs technical and organizational safeguards designed to protect platform information. Authorization credentials required for Google Sheets connections are stored in encrypted form.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>6. Data Sharing and Third-Party Services</h2>
          <p className="leading-relaxed">
            Personal information and Google user data are never sold. Infrastructure providers and Paddle (our payment provider and Merchant of Record) are utilized strictly to operate the platform subject to appropriate confidentiality and security obligations.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>7. Data Retention and Deletion</h2>
          <p className="leading-relaxed">
            Information is retained only as long as reasonably necessary to deliver platform services. Users may request account and data deletion by contacting the Ledgerly Team at support@ledgerly.app.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>8. Disconnecting Google Sheets</h2>
          <p className="leading-relaxed">
            Users may revoke Ledgerly&apos;s access to Google Account data at any time via Google Account security settings.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>9. User Choices and Rights</h2>
          <p className="leading-relaxed">
            Subject to local laws, users hold the right to request access, correction, or deletion of personal information associated with their Ledgerly account.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>10. Children&apos;s Privacy</h2>
          <p className="leading-relaxed">
            Ledgerly is a business productivity service and is not intended for individuals under the age of 13.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>11. International Data Processing</h2>
          <p className="leading-relaxed">
            Platform information may be processed or stored across international infrastructure locations depending on hosting providers.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>12. Changes to This Privacy Policy</h2>
          <p className="leading-relaxed">
            Material updates to this policy will adjust the "Last updated" date and provide additional notice where required.
          </p>
        </section>

        <section style={{ borderTop: '1px solid rgba(26, 23, 20, 0.12)', paddingTop: 24 }}>
          <h2 className="text-xl font-semibold" style={{ color: '#1A1714' }}>13. Contact</h2>
          <p className="leading-relaxed">
            Service: Ledgerly<br />
            Website: https://www.ledgerlyhq.app<br />
            Privacy Contact: The Ledgerly Team (support@ledgerly.app)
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

export default PrivacyPage;
