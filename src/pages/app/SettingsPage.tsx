import { Bell, Building2, Check, Globe, LockKeyhole, Mail, MapPin, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useAuth } from '../../context/AuthContext';
import { useWorkspacePreset } from '../../context/WorkspacePresetContext';
import { INDUSTRY_PRESETS } from '../../config/industryPresets';
import type { IndustryPresetId } from '../../config/industryPresets';

export function SettingsPage() {
  const { user, isDemo, displayName, profile, profileLoading, profileError, updateProfile } = useAuth();
  const { currency, language, setCurrency, setLanguage, supportedCurrencies, supportedLanguages } = usePreferences();
  const { toast } = useToast();
  const { preset, presetId, setPresetId } = useWorkspacePreset();
  const [name, setName] = useState(displayName === 'Welcome' ? '' : displayName);
  const [businessName, setBusinessName] = useState(profile?.business_name || '');
  const [ice, setIce] = useState(profile?.ice || '');
  const [taxId, setTaxId] = useState(profile?.if || profile?.tax_id || '');
  const [rc, setRc] = useState(profile?.rc || '');
  const [country, setCountry] = useState(profile?.country || '');
  const [profileCurrency, setProfileCurrency] = useState(profile?.currency || 'USD');
  const [saving, setSaving] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const [currencySearch, setCurrencySearch] = useState('');
  const [showCurrencyMenu, setShowCurrencyMenu] = useState(false);

  useEffect(() => {
    if (!profileLoading) {
      setName(profile?.name || displayName || '');
      setBusinessName(profile?.business_name || '');
      setIce(profile?.ice || '');
      setTaxId(profile?.if || profile?.tax_id || '');
      setRc(profile?.rc || '');
      setCountry(profile?.country || '');
      setProfileCurrency(profile?.currency || 'USD');
    }
  }, [displayName, profile, profileLoading]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    const result = await updateProfile({ 
      name: name.trim() || null, 
      business_name: businessName.trim() || null,
      ice: ice.trim() || null,
      if: taxId.trim() || null,
      tax_id: taxId.trim() || null,
      rc: rc.trim() || null,
      country: country.trim() || null,
      currency: profileCurrency.trim() || null,
    });
    setSaving(false);
    if (result.error) toast(result.error.message, 'error');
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
              <label className="form-field"><span className="form-label">ICE (tax ID)</span><input className="form-input" value={ice} onChange={(event) => setIce(event.target.value)} placeholder="ICE / tax identifier" /></label>
              <label className="form-field"><span className="form-label">IF (tax ID)</span><input className="form-input" value={taxId} onChange={(event) => setTaxId(event.target.value)} placeholder="IF / tax identifier" /></label>
              <label className="form-field"><span className="form-label">RC (trade register)</span><input className="form-input" value={rc} onChange={(event) => setRc(event.target.value)} placeholder="RC / trade register" /></label>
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
              <label className="form-field"><span className="form-label">Default currency</span><select className="form-select" value={profileCurrency} onChange={(e) => setProfileCurrency(e.target.value)}>
                <option value="USD">USD – US Dollar</option>
                <option value="EUR">EUR – Euro</option>
                <option value="MAD">MAD – Moroccan Dirham</option>
                <option value="AED">AED – UAE Dirham</option>
                <option value="SAR">SAR – Saudi Riyal</option>
                <option value="GBP">GBP – British Pound</option>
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
                            onClick={() => { setCurrency(code); setShowCurrencyMenu(false); setCurrencySearch(''); }}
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