import { MapPin, DollarSign, Check, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useToast } from '../../context/ToastContext';
import { Modal } from './Modal';
import type { UserProfile } from '../../context/AuthContext';
import type { TVARate } from '../../types';

interface CountryOption {
  code: string;
  name: string;
  defaultCurrency: string;
  defaultTvaRate: TVARate;
  tvaLabel: string;
}

const COUNTRIES: CountryOption[] = [
  {
    code: 'MA',
    name: 'Morocco',
    defaultCurrency: 'MAD',
    defaultTvaRate: '20%',
    tvaLabel: 'TVA 20% (standard Moroccan rate)',
  },
  {
    code: 'US',
    name: 'United States',
    defaultCurrency: 'USD',
    defaultTvaRate: '0%',
    tvaLabel: 'No VAT / sales tax',
  },
  {
    code: 'FR',
    name: 'France',
    defaultCurrency: 'EUR',
    defaultTvaRate: '20%',
    tvaLabel: 'TVA 20% (standard French rate)',
  },
  {
    code: 'AE',
    name: 'United Arab Emirates',
    defaultCurrency: 'AED',
    defaultTvaRate: '5%',
    tvaLabel: 'VAT 5% (standard UAE rate)',
  },
  {
    code: 'SA',
    name: 'Saudi Arabia',
    defaultCurrency: 'SAR',
    defaultTvaRate: '15%',
    tvaLabel: 'VAT 15% (standard Saudi rate)',
  },
  {
    code: 'EG',
    name: 'Egypt',
    defaultCurrency: 'EGP',
    defaultTvaRate: '14%',
    tvaLabel: 'VAT 14% (standard Egyptian rate)',
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    defaultCurrency: 'GBP',
    defaultTvaRate: '20%',
    tvaLabel: 'VAT 20% (standard UK rate)',
  },
  {
    code: 'CA',
    name: 'Canada',
    defaultCurrency: 'CAD',
    defaultTvaRate: '5%',
    tvaLabel: 'GST 5% (standard Canadian rate)',
  },
  {
    code: 'DE',
    name: 'Germany',
    defaultCurrency: 'EUR',
    defaultTvaRate: '19%',
    tvaLabel: 'MwSt 19% (standard German rate)',
  },
  {
    code: 'ES',
    name: 'Spain',
    defaultCurrency: 'EUR',
    defaultTvaRate: '21%',
    tvaLabel: 'IVA 21% (standard Spanish rate)',
  },
];

export function CountryCurrencyOnboarding({ onComplete }: { onComplete: () => void }) {
  const { profile, updateProfile, user } = useAuth();
  const { setCurrency, language } = usePreferences();
  const { toast } = useToast();
  const [country, setCountry] = useState<string>('');
  const [currency, setCurrencyState] = useState<string>('');
  const [tvaRate, setTvaRate] = useState<TVARate>('0%');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const selectedCountry = COUNTRIES.find((c) => c.code === country);

  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  const taxRateOptions = selectedCountry
    ? [
        { value: selectedCountry.defaultTvaRate, label: selectedCountry.tvaLabel },
        { value: '0%', label: 'No tax / 0%' },
      ]
    : [];

  const taxRateSection = selectedCountry ? (
    <div className="form-field full">
      <span className="form-label">Default tax rate</span>
      <select className="form-select" value={tvaRate} onChange={(e) => setTvaRate(e.target.value as TVARate)}>
        {taxRateOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
      <p style={{ margin: 4, color: '#9aa4b2', fontSize: 11 }}>{t('Applied to invoices and expenses when no rate is specified.', 'Applique aux factures et depenses quand aucun taux n est specifie.', 'يتم تطبيقه على الفواتير والنفقات عندما لا يتم تحديد معدل.')}</p>
    </div>
  ) : null;

const handleSkip = () => {
    try {
      const userId = user?.id ?? 'demo';
      localStorage.setItem(`ledgerly:onboarding-skipped:${userId}`, 'true');
    } catch { /* ignore */ }
    onComplete();
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaveError(null);
    if (!country || !currency) return;
    setSaving(true);
    try {
      await updateProfile({
        ...(profile as UserProfile),
        country,
        currency,
      } as UserProfile);
      // Immediately sync preferences context so the UI reflects the new currency
      setCurrency(currency);
      setCurrencyState(currency);
      toast('Workspace country and currency saved.');
      onComplete();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to save workspace details.';
      setSaveError(message);
      toast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={t('Set up your workspace', 'Configurer votre espace de travail', 'إعداد مساحة العمل الخاصة بك')} subtitle={t('Choose your country and default currency so invoices and taxes are calculated correctly.', 'Choisissez votre pays et votre devise par défaut afin que les factures et les taxes soient calculées correctement.', 'اختر بلدك وعملتك الافتراضية بحيث يتم حساب الفواتير والضرائب بشكل صحيح.')} onClose={onComplete}>
      {saveError && (
        <div style={{ marginBottom: 12, padding: 10, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, color: '#c53030', fontSize: 12 }}>
          {saveError}
        </div>
      )}
      <form onSubmit={handleSave}>
        <div className="form-grid">
          <label className="form-field full"><span className="form-label">Country <em>*</em></span><select className="form-select" required value={country} onChange={(e) => {
            setCountry(e.target.value);
            const found = COUNTRIES.find((c) => c.code === e.target.value);
            if (found) {
              setCurrencyState(found.defaultCurrency);
              setTvaRate(found.defaultTvaRate);
            }
          }}>
            <option value="">Select country</option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </select></label>
          {taxRateSection}
          <label className="form-field full"><span className="form-label">Default currency <em>*</em></span><select className="form-select" required value={currency} onChange={(e) => setCurrencyState(e.target.value)}>
            <option value="USD">USD – US Dollar</option>
            <option value="EUR">EUR – Euro</option>
            <option value="MAD">MAD – Moroccan Dirham</option>
            <option value="AED">AED – UAE Dirham</option>
            <option value="SAR">SAR – Saudi Riyal</option>
            <option value="GBP">GBP – British Pound</option>
            <option value="CAD">CAD – Canadian Dollar</option>
          </select></label>
        </div>
        <div className="form-actions"><button type="button" className="button button-secondary" onClick={handleSkip}>{t('Skip for now', 'Passer pour linstant', 'تجاوز في الوقت الحالي')}</button><button className="button button-primary" disabled={saving || !country || !currency}>{saving ? 'Saving…' : <><Check size={14} /> {t('Continue', 'Continuer', 'متابعة')}</>}</button></div>
      </form>
    </Modal>
  );
}

export function useOnboardingNeeded(profile: { country: string | null; currency: string | null } | null): boolean {
  if (!profile) return false;
  return !profile.country || !profile.currency;
}

export { COUNTRIES };
