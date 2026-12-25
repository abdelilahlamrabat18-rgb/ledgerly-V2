import { Clock, AlertCircle, ArrowRight, CreditCard, LogOut } from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

interface TrialNoticeBannerProps {
  daysRemaining: number | null;
  entitlement: string;
  onUpgrade: () => void;
}

export function TrialNoticeBanner({ daysRemaining, entitlement, onUpgrade }: TrialNoticeBannerProps) {
  const { language } = usePreferences();
  const dir = language === 'ar' ? 'rtl' : 'ltr';

  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  const isTrialing = entitlement === 'trialing';
  const isPastDue = entitlement === 'past_due';

  if (!isTrialing && !isPastDue) return null;

  const displayDays = daysRemaining === null || daysRemaining === undefined ? 14 : daysRemaining;

  const title = isTrialing
    ? t(`Free trial: ${displayDays} days left`, `Essai gratuit : ${displayDays} jours restants`, `التجربة المجانية: ${displayDays} أيام متبقية`)
    : t('Payment past due', 'Paiement en retard', 'الدفع متأخر');

  const message = isTrialing
    ? t('Your workspace is on a free trial. Upgrade to keep using all features after the trial ends.', 'Votre espace de travail est en essai gratuit. Passez à un abonnement pour continuer à utiliser toutes les fonctionnalités après la fin de l’essai.', 'مساحة عملك في تجربة مجانية. ترقية للاستمرار في استخدام جميع الميزات بعد انتهاء الفترة التجريبية.')
    : t('Your payment is past due. Please update your billing to restore full access.', 'Votre paiement est en retard. Veuillez mettre à jour votre facturation pour restaurer l’accès complet.', 'دفعك متأخر. يرجى تحديث الفوترة لاستعادة الوصول الكامل.');

  return (
    <div
      className="trial-notice-banner"
      style={{
        direction: dir,
        background: isTrialing ? '#fdf6ec' : '#fef2f2',
        border: `1px solid ${isTrialing ? '#f59b64' : '#fecaca'}`,
        borderRadius: 8,
        padding: '14px 18px',
        marginBottom: 16,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 200 }}>
        <div style={{ color: isTrialing ? '#c26a2a' : '#c53030' }}>{isTrialing ? <Clock size={16} /> : <AlertCircle size={16} />}</div>
        <div>
          <div style={{ fontWeight: 700, color: '#1a202c', fontSize: 13 }}>{title}</div>
          <div style={{ fontSize: 11, color: '#718096', marginTop: 2 }}>{message}</div>
        </div>
      </div>
      <NavLink
        to="/app/billing"
        onClick={onUpgrade}
        className="button button-primary"
        style={{ padding: '8px 16px', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6 }}
      >
        {t('Upgrade now', 'Mettre à niveau', 'ترقية الآن')} <ArrowRight size={12} />
      </NavLink>
    </div>
  );
}

interface PaywallGateProps {
  entitlement: string;
  trialDaysRemaining: number | null;
  onUpgrade: () => void;
}

export function PaywallGate({ entitlement, trialDaysRemaining, onUpgrade }: PaywallGateProps) {
  const { language } = usePreferences();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const dir = language === 'ar' ? 'rtl' : 'ltr';

  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  const isLocked = entitlement === 'expired' || entitlement === 'unpaid';
  if (!isLocked) return null;

  const title = t('Trial expired', 'Essai expiré', 'انتهت الفترة التجريبية');
  const subtitle = t(
    'Your free trial has ended. Choose a plan to continue using Ledgerly.',
    'Votre essai gratuit est terminé. Choisissez un plan pour continuer à utiliser Ledgerly.',
    'انتهت الفترة التجريبية. اختر خطة للمتابعة مع Ledgerly.'
  );

  return (
    <div style={{ direction: dir, minHeight: '100vh', background: '#f7fafc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={{
        maxWidth: 520,
        width: '90%',
        background: '#fff',
        borderRadius: 12,
        boxShadow: '0 20px 60px rgba(20,28,40,0.25)',
        padding: 0,
      }}>
        <div style={{ padding: '32px 28px 24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: '#fef2f2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#c53030' }}>
              <AlertCircle size={24} />
            </div>
            <div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#1a202c' }}>{title}</div>
              <div style={{ fontSize: 14, color: '#718096', marginTop: 4 }}>{subtitle}</div>
            </div>
          </div>
          <div style={{ marginBottom: 24, padding: 16, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8 }}>
            <div style={{ fontSize: 11, color: '#c53030', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 6 }}>{t('Access locked', 'Accès verrouillé', 'الوصول مغلق')}</div>
            <div style={{ fontSize: 13, color: '#1a202c', lineHeight: 1.6 }}>
              {t(
                `Your trial ended ${trialDaysRemaining === 0 ? 'today' : ''}. Your data is safe and exportable, but you need an active subscription to create or edit invoices, clients, expenses, and orders.`,
                `Votre essai est terminé${trialDaysRemaining === 0 ? ' aujourd’hui' : ''}. Vos données sont sûres et exportables, mais un abonnement actif est nécessaire pour créer ou modifier des factures, clients, dépenses et commandes.`,
                `انتهت الفترة التجريبية${trialDaysRemaining === 0 ? ' اليوم' : ''}. بياناتك آمنة وقابلة للتصدير، لكنك بحاجة إلى اشتراك فعال لإنشاء أو تعديل الفواتير والعملاء والنفقات والطلبات.`
              )}
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12, marginBottom: 24 }}>
            <button
              className="button button-primary"
              onClick={() => navigate('/app/billing')}
              style={{ width: '100%', padding: '12px', fontWeight: 800, fontSize: 14 }}
            >
              <CreditCard size={14} style={{ marginRight: 8 }} />
              {t('Choose a plan & pay', 'Choisir un plan et payer', 'اختر خطة وادفع')}
            </button>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, fontSize: 11, color: '#718096' }}>
              <div><div style={{ fontWeight: 700, color: '#1a202c' }}>$24</div><div>{t('/month', '/mois', '/شهر')}</div></div>
              <div style={{ borderLeft: '1px solid #e8ebf1', borderRight: '1px solid #e8ebf1', padding: '0 8px' }}><div style={{ fontWeight: 700, color: '#1a202c' }}>$240</div><div>{t('/year', '/an', '/سنة')}</div></div>
              <div><div style={{ fontWeight: 700, color: '#1a202c' }}>$149</div><div>{t('lifetime', 'à vie', 'مدى الحياة')}</div></div>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              onClick={() => void signOut()}
              style={{ background: 'none', border: 'none', color: '#9aa4b2', cursor: 'pointer', fontSize: 12, padding: 0 }}
            >
              <LogOut size={14} style={{ marginRight: 6 }} />
              {t('Sign out', 'Se déconnecter', 'تسجيل الخروج')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
