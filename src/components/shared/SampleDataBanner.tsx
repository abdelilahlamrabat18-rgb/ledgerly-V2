import { X, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { usePreferences } from '../../context/PreferencesContext';
import { useToast } from '../../context/ToastContext';
import { seedSampleData, clearSampleData, isSampleDataActive } from '../../lib/sample-data';

interface SampleDataBannerProps {
  onDataSeeded?: () => void;
  onDataCleared?: () => void;
}

export function SampleDataBanner({ onDataSeeded, onDataCleared }: SampleDataBannerProps = {}) {
  const { language } = usePreferences();
  const { toast } = useToast();
  const [dismissed, setDismissed] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [clearing, setClearing] = useState(false);

  const dir = language === 'ar' ? 'rtl' : 'ltr';

  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  const active = isSampleDataActive() && !dismissed;

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await seedSampleData('demo');
      toast(t(
        'Sample workspace loaded — explore the dashboard.',
        'Espace démo chargé — explorez le tableau de bord.',
        'تم تحميل مساحة العمل التجريبية — استكشف لوحة التحكم.'
      ), 'success');
      onDataSeeded?.();
    } catch (err) {
      toast(t(
        'Could not load sample data. Please try again.',
        'Impossible de charger les données de démo. Réessayez.',
        'تعذر تحميل البيانات التجريبية. يرجى المحاولة مرة أخرى.'
      ), 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      await clearSampleData();
      setDismissed(true);
      toast(t(
        'Sample data cleared.',
        'Données de démo supprimées.',
        'تم مسح البيانات التجريبية.'
      ), 'success');
      onDataCleared?.();
    } catch (err) {
      toast(t(
        'Could not clear sample data. Please try again.',
        'Impossible de supprimer les données de démo. Réessayez.',
        'تعذر مسح البيانات التجريبية. يرجى المحاولة مرة أخرى.'
      ), 'error');
    } finally {
      setClearing(false);
    }
  };

  if (!active) return null;

  const title = t(
    'Explore with sample data',
    'Explorez avec des données de démo',
    'استكشف باستخدام بيانات تجريبية'
  );
  const body = t(
    'See how Ledgerly looks with clients, invoices, expenses, and orders already loaded.',
    "Découvrez Ledgerly avec des clients, factures, dépenses et commandes déjà chargés.",
    'شاهد كيف يبدو تطبيق Ledgerly مع العملاء والفواتير والنفقات والطلبات المحملة مسبقاً.'
  );
  const seedLabel = seeding ? t('Loading…', 'Chargement…', 'جاري التحميل…') : t('Load Sample Business Data', 'Charger les données de démo', 'تحميل بيانات تجريبية');
  const clearLabel = clearing ? t('Clearing…', 'Suppression…', 'جاري المسح…') : t('Clear Demo Data', 'Effacer les données démo', 'مسح البيانات التجريبية');
  const dismissLabel = t('Dismiss', 'Ignorer', 'تجاهل');

  return (
    <div
      role="banner"
      aria-label="sample-data"
      style={{
        direction: dir,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '10px 14px',
        background: '#fffbeb',
        border: '1px solid #fde68a',
        borderRadius: 8,
        marginBottom: 14,
        fontSize: 12,
        color: '#5b4a1a',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
        <Play size={14} style={{ color: '#d97706', flexShrink: 0 }} />
        <div style={{ minWidth: 0 }}>
          <strong style={{ display: 'block', fontSize: 13 }}>{title}</strong>
          <span style={{ fontSize: 11, color: '#7c6412', lineHeight: 1.4 }}>{body}</span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
        <button
          className="button button-ghost"
          onClick={handleSeed}
          disabled={seeding}
          style={{ fontSize: 11, padding: '6px 10px', border: '1px solid #d97706', color: '#d97706', background: '#fff' }}
        >
          {seedLabel}
        </button>
        <button
          className="button button-ghost"
          onClick={handleClear}
          disabled={clearing}
          style={{ fontSize: 11, padding: '6px 10px', border: '1px solid #c53030', color: '#c53030', background: '#fff' }}
        >
          {clearLabel}
        </button>
        <button className="icon-button" onClick={() => setDismissed(true)} aria-label={dismissLabel}>
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
