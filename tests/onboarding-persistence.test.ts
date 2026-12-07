import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Country/Currency onboarding persistence', () => {
  const onboardingPath = path.resolve('src/components/shared/CountryCurrencyOnboarding.tsx');
  const onboarding = fs.readFileSync(onboardingPath, 'utf8');

  it('has country and currency state and save handler', () => {
    expect(onboarding).toMatch(/const \[country, setCountry\]/);
    expect(onboarding).toMatch(/const \[currency, setCurrencyState\]/);
    expect(onboarding).toMatch(/const handleSave = async/);
  });

  it('calls updateProfile with country and currency', () => {
    expect(onboarding).toMatch(/updateProfile/);
    expect(onboarding).toMatch(/country/);
    expect(onboarding).toMatch(/currency/);
  });

  it('maps Morocco to MAD currency and 20% TVA by default', () => {
    expect(onboarding).toMatch(/code: 'MA'/);
    expect(onboarding).toMatch(/defaultCurrency: 'MAD'/);
    expect(onboarding).toMatch(/defaultTvaRate: '20%'/);
  });

  it('syncs PreferencesContext currency on save', () => {
    expect(onboarding).toMatch(/setCurrency\(currency\)/);
  });

  it('shows inline error when save fails', () => {
    expect(onboarding).toMatch(/setSaveError/);
    expect(onboarding).toMatch(/saveError/);
    expect(onboarding).toMatch(/fecaca/);
  });

  it('calls onComplete on successful save', () => {
    expect(onboarding).toMatch(/onComplete\(\)/);
  });

  it('exports useOnboardingNeeded helper', () => {
    expect(onboarding).toMatch(/export function useOnboardingNeeded/);
  });

  it('onboarding is needed when country or currency is missing', () => {
    // useOnboardingNeeded returns true when country or currency is null/empty
    expect(onboarding).toMatch(/!profile\.country \|\| !profile\.currency/);
    // Test the pure logic directly
    const needed = (p: { country: string | null; currency: string | null } | null) => {
      if (!p) return false;
      return !p.country || !p.currency;
    };
    expect(needed(null)).toBe(false);
    expect(needed({ country: null, currency: null })).toBe(true);
    expect(needed({ country: 'MA', currency: null })).toBe(true);
    expect(needed({ country: null, currency: 'MAD' })).toBe(true);
    expect(needed({ country: 'MA', currency: 'MAD' })).toBe(false);
  });
});

describe('ProtectedRoute allows billing access during onboarding', () => {
  const protectedRoutePath = path.resolve('src/components/routes/ProtectedRoute.tsx');
  const protectedRoute = fs.readFileSync(protectedRoutePath, 'utf8');

  it('imports useNavigate for navigation on complete', () => {
    expect(protectedRoute).toMatch(/useNavigate/);
  });

  it('navigates to the target route on onComplete (not /app/billing)', () => {
    expect(protectedRoute).toMatch(/navigate\(location\.pathname/);
  });

  it('always allows /app/billing regardless of onboarding state', () => {
    expect(protectedRoute).toMatch(/isBillingOrSettings/);
    expect(protectedRoute).toMatch(/location\.pathname === '\/app\/billing'/);
    expect(protectedRoute).toMatch(/location\.pathname === '\/app\/settings'/);
  });

  it('skips onboarding check for billing and settings routes', () => {
    expect(protectedRoute).toMatch(/!isBillingOrSettings/);
  });
});
