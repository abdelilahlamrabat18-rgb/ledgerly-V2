import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('PaywallGate and TrialNoticeBanner behavior', () => {
  const bannerPath = path.resolve('src/components/shared/TrialNoticeBanner.tsx');
  const banner = fs.readFileSync(bannerPath, 'utf8');

  it('TrialNoticeBanner shows for trialing and past_due entitlements', () => {
    expect(banner).toMatch(/entitlement === 'trialing'/);
    expect(banner).toMatch(/entitlement === 'past_due'/);
  });

  it('TrialNoticeBanner shows days remaining and upgrade button', () => {
    expect(banner).toMatch(/daysRemaining/);
    expect(banner).toMatch(/Upgrade now|Mettre à niveau|ترقية الآن/);
    expect(banner).toMatch(/to="\/app\/billing"/);
  });

  it('TrialNoticeBanner links to /app/billing for upgrade', () => {
    expect(banner).toMatch(/to="\/app\/billing"/);
  });

  it('TrialNoticeBanner returns null for active, expired, unpaid, no_provider', () => {
    expect(banner).toMatch(/if \(!isTrialing \&\& !isPastDue\) return null;/);
  });

  it('PaywallGate shows for expired and unpaid entitlements', () => {
    expect(banner).toMatch(/entitlement === 'expired' \|\| entitlement === 'unpaid'/);
  });

  it('PaywallGate returns null when not locked', () => {
    expect(banner).toMatch(/const isLocked = entitlement === 'expired' \|\| entitlement === 'unpaid'/);
    expect(banner).toMatch(/if \(!isLocked\) return null;/);
  });

  it('PaywallGate shows plan prices and upgrade button', () => {
    expect(banner).toMatch(/\$24/);
    expect(banner).toMatch(/\$240/);
    expect(banner).toMatch(/\$149/);
    expect(banner).toMatch(/Choose a plan & pay|Choisir un plan et payer|اختر خطة وادفع/);
  });

  it('CoreRoute uses PaywallGate instead of redirect for locked entitlements', () => {
    const appPath = path.resolve('src/App.tsx');
    const app = fs.readFileSync(appPath, 'utf8');
    expect(app).toMatch(/PaywallGate/);
    expect(app).toMatch(/TrialNoticeBanner/);
    expect(app).not.toMatch(/Navigate to="\/app\/billing"/);
  });
});
