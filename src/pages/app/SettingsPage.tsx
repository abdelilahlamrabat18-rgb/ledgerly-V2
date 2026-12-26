import { Bell, Building2, Check, Globe, Image, LockKeyhole, Mail, Phone, Play, Trash2, Upload, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useAuth } from '../../context/AuthContext';
import { useWorkspacePreset } from '../../context/WorkspacePresetContext';
import { INDUSTRY_PRESETS } from '../../config/industryPresets';
import type { IndustryPresetId } from '../../config/industryPresets';
import { listEntity } from '../../services/dataService';
import { clearSampleData, hasDemoRecords, isSampleDataActive, seedSampleData } from '../../lib/sample-data';
import { loadBusinessProfile, saveBusinessProfile } from '../../lib/businessProfile';
import { TVA_RATES } from '../../lib/tva';
import type { TVARate } from '../../types';

export function SettingsPage() {
  const { user, isDemo, displayName, profile, profileLoading, profileError, updateProfile } = useAuth();
  const { currency, language, setCurrency, setLanguage, supportedCurrencies, supportedLanguages } = usePreferences();
  const { toast } = useToast();
  const { preset, presetId, setPresetId } = useWorkspacePreset();
  const [name, setName] = useState(displayName === 'Welcome' ? '' : displayName);
  const [businessName, setBusinessName] = useState(profile?.business_name || '');
  const [logoUrl, setLogoUrl] = useState('');
  const [address, setAddress] = useState('');
  const [businessPhone, setBusinessPhone] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [ice, setIce] = useState(profile?.ice || '');
  const [taxId, setTaxId] = useState(profile?.if || profile?.tax_id || '');
  const [rc, setRc] = useState(profile?.rc || '');
  const [defaultTvaRate, setDefaultTvaRate] = useState<TVARate | ''>('');
  const [country, setCountry] = useState(profile?.country || '');
  const [profileCurrency, setProfileCurrency] = useState(profile?.currency || currency || 'USD');
  const [saving, setSaving] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const [currencySearch, setCurrencySearch] = useState('');
  const [showCurrencyMenu, setShowCurrencyMenu] = useState(false);
  const [workspaceEmpty, setWorkspaceEmpty] = useState(true);
  const [demoActive, setDemoActive] = useState(() => isSampleDataActive());
  const [demoBusy, setDemoBusy] = useState(false);

  useEffect(() => {
    if (!profileLoading) {
      const local = loadBusinessProfile(user?.id);
      setName(profile?.name || displayName || '');
      setBusinessName(profile?.business_name || local.business_name || '');
      setLogoUrl(local.logo_url || '');
      setAddress(local.address || '');
      setBusinessPhone(local.phone || '');
      setBusinessEmail(local.email || user?.email || '');
      setIce(profile?.ice || local.ice || '');
      setTaxId(profile?.if || profile?.tax_id || local.if_number || '');
      setRc(profile?.rc || local.rc || '');
      setDefaultTvaRate(local.tva_rate || '');
      setCountry(profile?.country || '');
      const resolvedCurrency = profile?.currency || currency || 'USD';
      setProfileCurrency(resolvedCurrency);
    }
  }, [currency, displayName, profile, profileLoading, user?.email, user?.id]);

  function handleLogoUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('Please choose an image file (PNG, JPG, SVG, or WebP).', 'error');
      return;
    }
    if (file.size > 500 * 1024) {
      toast('Logo image is too large (max 500 KB).', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  }

  useEffect(() => {
    let cancelled = false;
    const checkWorkspace = async () => {
      try {
        const [c, i, e, o] = await Promise.all([
          listEntity<{ notes?: string | null }>('clients'),
          listEntity<{ notes?: string | null }>('invoices'),
          listEntity<{ notes?: string | null }>('expenses'),
          listEntity<{ notes?: string | null }>('orders'),
        ]);
        if (cancelled) return;
        const all = [...c, ...i, ...e, ...o];
        setWorkspaceEmpty(all.length === 0);
        setDemoActive(isSampleDataActive() || hasDemoRecords(all));
      } catch {
        if (!cancelled) setDemoActive(isSampleDataActive());
      }
    };
    void checkWorkspace();
    const onUpdated = () => { void checkWorkspace(); };
    window.addEventListener('ledgerly:data-updated', onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener('ledgerly:data-updated', onUpdated);
    };
  }, [user?.id, isDemo]);

  const handleLoadSample = async () => {
    setDemoBusy(true);
    try {
      await seedSampleData(user?.id || 'demo');
      setDemoActive(true);
      setWorkspaceEmpty(false);
      toast('Sample business data loaded.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load sample data.', 'error');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearSample = async () => {
    setDemoBusy(true);
    try {
      await clearSampleData();
      setDemoActive(false);
      toast('Demo data cleared.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not clear demo data.', 'error');
    } finally {
      setDemoBusy(false);
    }
  };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    const normalizedCurrency = (profileCurrency.trim() || 'USD').toUpperCase();
    // Always persist currency & extended business profile fields locally (works without extra DB columns).
    setCurrency(normalizedCurrency);
    saveBusinessProfile({
      business_name: businessName.trim() || null,
      logo_url: logoUrl.trim() || null,
      address: address.trim() || null,
      phone: businessPhone.trim() || null,
      email: businessEmail.trim() || null,
      ice: ice.trim() || null,
      if_number: taxId.trim() || null,
      rc: rc.trim() || null,
      tva_rate: defaultTvaRate || null,
    }, user?.id);
    const result = await updateProfile({ 
      name: name.trim() || null, 
      business_name: businessName.trim() || null,
      ice: ice.trim() || null,
      if: taxId.trim() || null,
      tax_id: taxId.trim() || null,
      rc: rc.trim() || null,
      country: country.trim() || null,
      currency: profileCurrency.trim().toUpperCase() || null,
    });
    setSaving(false);
    if (result.error) toast(`${result.error.message} Local business profile & currency were still saved.`, 'error');
    else toast('Settings saved.');
  }

  const filteredCurrencies = supportedCurrencies.filter((code: string) => {
    const displayName = new Intl.DisplayNames(language, { type: 'currency' }).of(code) || code;
    return code.toLowerCase().includes(currencySearch.toLowerCase()) || displayName.toLowerCase().includes(currencySearch.toLowerCase());
  });

  const currentLang = supportedLanguages.find((l: { code: string }) => l.code === language) || supportedLanguages[0];
  const currencyDisplayName = new Intl.DisplayNames(language, { type: 'currency' }).of(currency) || currency;

  return (
    <main className="page-wrap">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Your workspace</p>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">Make Ledgerly feel like it belongs to your business.</p>
        </div>
      </div>
      {profileError && <div className="notice" style={{ marginBottom: 18 }}>We couldn't load your saved profile details. You can still edit and retry saving them.</div>}
      <div className="google-layout">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Profile & business</h2>
              <p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>This is how your workspace identifies you.</p>
            </div>
          </div>
          <form style={{ padding: 20 }} onSubmit={(event) => void save(event)}>
            <div className="form-grid">
              <label className="form-field full"><span className="form-label">Your name</span><input className="form-input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" /></label>
              <label className="form-field full"><span className="form-label">Email address</span><div style={{ position: 'relative' }}><Mail size={14} style={{ position: 'absolute', left: 11, top: 11, color: '#9ca5b1' }} /><input className="form-input" style={{ paddingLeft: 32, color: '#8c97a6' }} value={user?.email || (isDemo ? 'Demo workspace' : '')} disabled /></div></label>
              <label className="form-field full"><span className="form-label">Business name</span><input className="form-input" value={businessName} onChange={(event) => setBusinessName(event.target.value)} placeholder="Your business name" /></label>
              <div className="form-field full">
                <span className="form-label">Company logo</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
                  <div style={{ width: 52, height: 52, borderRadius: 10, border: '1px solid #e8ebf1', background: '#fafbfc', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                    {logoUrl ? (
                      <img src={logoUrl} alt="Company logo preview" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                    ) : (
                      <Image size={18} color="#9aa4b2" />
                    )}
                  </div>
                  <input className="form-input" style={{ flex: 1, minWidth: 180 }} value={logoUrl} onChange={(event) => setLogoUrl(event.target.value)} placeholder="https://… or upload an image (max 500 KB)" />
                  <label className="button button-secondary" style={{ cursor: 'pointer', fontSize: 11, padding: '8px 12px' }}>
                    <Upload size={13} /> Upload
                    <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleLogoUpload} />
                  </label>
                  {logoUrl && (
                    <button type="button" className="button button-ghost" onClick={() => setLogoUrl('')} style={{ fontSize: 11, color: '#c53030' }}>Remove</button>
                  )}
                </div>
              </div>
              <label className="form-field full"><span className="form-label">Business address</span><input className="form-input" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Street, city, postal code" /></label>
              <label className="form-field"><span className="form-label">Business phone</span><div style={{ position: 'relative' }}><Phone size={14} style={{ position: 'absolute', left: 11, top: 11, color: '#9ca5b1' }} /><input className="form-input" style={{ paddingLeft: 32 }} value={businessPhone} onChange={(event) => setBusinessPhone(event.target.value)} placeholder="+212 6 00 00 00 00" /></div></label>
              <label className="form-field"><span className="form-label">Business email</span><div style={{ position: 'relative' }}><Mail size={14} style={{ position: 'absolute', left: 11, top: 11, color: '#9ca5b1' }} /><input className="form-input" style={{ paddingLeft: 32 }} type="email" value={businessEmail} onChange={(event) => setBusinessEmail(event.target.value)} placeholder="billing@yourcompany.com" /></div></label>
              <label className="form-field"><span className="form-label">ICE (tax ID)</span><input className="form-input" value={ice} onChange={(event) => setIce(event.target.value)} placeholder="ICE / tax identifier" /></label>
              <label className="form-field"><span className="form-label">IF (tax ID)</span><input className="form-input" value={taxId} onChange={(event) => setTaxId(event.target.value)} placeholder="IF / tax identifier" /></label>
              <label className="form-field"><span className="form-label">RC (trade register)</span><input className="form-input" value={rc} onChange={(event) => setRc(event.target.value)} placeholder="RC / trade register" /></label>
              <label className="form-field"><span className="form-label">Default TVA rate</span><select className="form-select" value={defaultTvaRate} onChange={(e) => setDefaultTvaRate((e.target.value || '') as TVARate | '')}>
                <option value="">None</option>
                {TVA_RATES.map((rate) => <option key={rate} value={rate}>{rate}</option>)}
              </select></label>
              <label className="form-field"><span className="form-label">Country</span><select className="form-select" value={country} onChange={(e) => setCountry(e.target.value)}>
                <option value="">Select country</option>
                <option value="MA">Morocco (Maroc)</option>
                <option value="US">United States</option>
                <option value="FR">France</option>
                <option value="AE">United Arab Emirates</option>
                <option value="SA">Saudi Arabia</option>
                <option value="EG">Egypt</option>
                <option value="GB">United Kingdom</option>
                <option value="CA">Canada</option>
                <option value="DE">Germany</option>
                <option value="ES">Spain</option>
              </select></label>
              <label className="form-field"><span className="form-label">Default currency</span><select className="form-select" value={profileCurrency} onChange={(e) => { const next = e.target.value; setProfileCurrency(next); setCurrency(next); }}>
                <option value="MAD">MAD – Moroccan Dirham (DH)</option>
                <option value="EUR">EUR – Euro (€)</option>
                <option value="USD">USD – US Dollar ($)</option>
                <option value="GBP">GBP – British Pound (£)</option>
                <option value="AED">AED – UAE Dirham</option>
                <option value="SAR">SAR – Saudi Riyal</option>
                <option value="CAD">CAD – Canadian Dollar</option>
              </select></label>
            </div>
            <div className="form-actions"><button className="button button-primary" disabled={saving || profileLoading}>{saving ? 'Saving...' : <><Check size={14} /> Save changes</>}</button></div>
          </form>
        </section>
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Preferences</h2>
              <p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>Choose your currency, language, and notification settings.</p>
            </div>
          </div>
          <div style={{ padding: '3px 20px 12px' }}>
            <div className="settings-list">
              <div className="settings-row">
                <div className="settings-row-icon"><Globe size={14} /></div>
                <div className="settings-row-copy"><strong>Currency</strong><span>All amounts displayed in this currency.</span></div>
                <div style={{ position: 'relative' }}>
                  <button className="button button-secondary" onClick={() => setShowCurrencyMenu(!showCurrencyMenu)} style={{ minWidth: 180 }}>
                    {currencyDisplayName} <span style={{ color: '#9aa4b2', fontSize: 10, marginLeft: 8 }}>{currency}</span>
                  </button>
                  {showCurrencyMenu && <div style={{ position: 'absolute', bottom: '100%', right: 0, marginBottom: 8, background: '#fff', border: '1px solid #e8ebf1', borderRadius: 8, boxShadow: '0 -8px 24px rgba(20,28,40,0.12)', zIndex: 50, minWidth: 280, maxHeight: 320, overflow: 'auto' }}>
                    <div style={{ padding: 8 }}>
                      <input
                        type="text"
                        placeholder="Search currencies..."
                        value={currencySearch}
                        onChange={(e) => setCurrencySearch(e.target.value)}
                        style={{ width: '100%', padding: '8px 10px', border: '1px solid #e8ebf1', borderRadius: 6, fontSize: 12, marginBottom: 8, outline: 'none' }}
                      />
                      {filteredCurrencies.map((code: string) => {
                        const displayName = new Intl.DisplayNames(language, { type: 'currency' }).of(code) || code;
                        return (
                          <button
                            key={code}
                            onClick={() => { setCurrency(code); setProfileCurrency(code); setShowCurrencyMenu(false); setCurrencySearch(''); }}
                            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', background: currency === code ? '#f2fbf7' : 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: currency === code ? '#1e4d36' : '#3d4852', borderRadius: 6, textAlign: 'left' }}
                          >
                            <span>{displayName}</span>
                            <span style={{ color: '#9aa4b2', fontSize: 10 }}>{code}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>}
                </div>
              </div>
              <div className="settings-row">
                <div className="settings-row-icon"><Globe size={14} /></div>
                <div className="settings-row-copy"><strong>Language</strong><span>Interface language and formatting.</span></div>
                <select className="filter-select" value={language} onChange={(e) => setLanguage(e.target.value as 'en' | 'fr' | 'ar')} style={{ minWidth: 180 }}>
                  {supportedLanguages.map((lang: { code: string; nativeName: string; name: string }) => <option key={lang.code} value={lang.code}>{lang.nativeName} ({lang.name})</option>)}
                </select>
              </div>
              <div className="settings-row">
                <div className="settings-row-icon"><Bell size={14} /></div>
                <div className="settings-row-copy"><strong>Activity updates</strong><span>Show helpful activity notifications.</span></div>
                <button type="button" className={`toggle ${notifications ? 'on' : ''}`} onClick={() => setNotifications(!notifications)} aria-label="Toggle activity updates" />
              </div>
              <div className="settings-row">
                <div className="settings-row-icon"><Building2 size={14} /></div>
                <div className="settings-row-copy"><strong>Workspace mode</strong><span>{isDemo ? 'Preview data · local only' : 'Live Supabase workspace'}</span></div>
                <span style={{ color: '#2db47a', fontSize: 10, fontWeight: 800 }}>{isDemo ? 'Preview' : 'Active'}</span>
              </div>
              <div className="settings-row">
                <div className="settings-row-icon"><LockKeyhole size={14} /></div>
                <div className="settings-row-copy"><strong>Data protection</strong><span>Database policies restrict records to your account.</span></div>
                <span style={{ color: '#2db47a', fontSize: 10, fontWeight: 800 }}>On</span>
              </div>
            </div>
          </div>
        </section>
      </div>
      <section className="card" style={{ marginTop: 18 }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">Workspace Industry Preset</h2>
            <p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>Choose how Ledgerly labels your entities and adapts workspace copy to your business model.</p>
          </div>
          <Building2 size={17} color="#9ba5b3" />
        </div>
        <div style={{ padding: 20, display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          {(Object.keys(INDUSTRY_PRESETS) as IndustryPresetId[]).map((id) => {
            const p = INDUSTRY_PRESETS[id];
            const active = presetId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => { setPresetId(id); toast(`Workspace preset updated to ${p.name}.`); }}
                style={{
                  textAlign: 'left',
                  padding: 16,
                  borderRadius: 10,
                  border: active ? '2px solid #F2652F' : '1px solid #e8ebf1',
                  background: active ? '#fff7f3' : '#fff',
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <span style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.06em', color: active ? '#F2652F' : '#9aa4b2', background: active ? '#fde8e0' : '#f1f3f6', padding: '2px 6px', borderRadius: 4 }}>{p.badge}</span>
                  <strong style={{ fontSize: 13, color: '#1A1714' }}>{p.name}</strong>
                  {active && <Check size={14} color="#F2652F" style={{ marginLeft: 'auto' }} />}
                </div>
                <p style={{ margin: '0 0 8px', fontSize: 11, color: '#718096', lineHeight: 1.4 }}>{p.description}</p>
                <p style={{ margin: 0, fontSize: 10, color: '#9aa4b2' }}>
                  {p.entityLabels.clientsPlural} · {p.entityLabels.ordersPlural} · {p.entityLabels.invoicesPlural}
                </p>
              </button>
            );
          })}
        </div>
      </section>
      <section className="card" style={{ marginTop: 18 }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">Sample demo data</h2>
            <p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>Populate realistic sample clients, invoices, orders, and expenses tagged with [demo] so you can explore charts immediately.</p>
          </div>
          <Play size={17} color="#9ba5b3" />
        </div>
        <div style={{ padding: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <p style={{ margin: 0, color: '#667385', fontSize: 12 }}>
            {demoActive
              ? 'Demo records are currently loaded in your workspace. Clear them anytime to keep only your real data.'
              : workspaceEmpty
                ? 'Your workspace is empty. Load sample data to preview dashboards and analytics.'
                : 'Your workspace already has records. You can still load sample records tagged with [demo] and remove them later.'}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {!demoActive && (
              <button type="button" className="button button-primary" disabled={demoBusy} onClick={() => void handleLoadSample()}>
                <Play size={14} /> {demoBusy ? 'Loading…' : 'Load Sample Business Data'}
              </button>
            )}
            {demoActive && (
              <button type="button" className="button button-secondary" disabled={demoBusy} onClick={() => void handleClearSample()} style={{ color: '#c53030', borderColor: '#f5c2c7' }}>
                <Trash2 size={14} /> {demoBusy ? 'Clearing…' : 'Clear Demo Data'}
              </button>
            )}
          </div>
        </div>
      </section>
      <section className="card" style={{ marginTop: 18 }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">Account security</h2>
            <p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>Your password and sign-in settings are managed by Supabase Auth.</p>
          </div>
          <UserRound size={17} color="#9ba5b3" />
        </div>
        <div style={{ padding: 20 }}>
          <p style={{ margin: 0, color: '#667385', fontSize: 12, lineHeight: 1.6 }}>Use the password reset flow from the sign-in page if you need to change your password. Sessions are persisted and can be revoked by signing out.</p>
        </div>
      </section>
    </main>
  );
}