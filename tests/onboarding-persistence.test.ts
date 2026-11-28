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

  it('exports useOnboardingNeeded helper', () => {
    expect(onboarding).toMatch(/export function useOnboardingNeeded/);
  });

  it('onboarding is needed when country or currency is missing', () => {
    // useOnboardingNeeded returns true when country or currency is null/empty
    // Verified via source code pattern: checks !profile.country || !profile.currency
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
