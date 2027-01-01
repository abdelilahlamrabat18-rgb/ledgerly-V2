import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { usePreferences } from '../../context/PreferencesContext';
import type { Invoice, Expense } from '../../types';
import { aggregateTVASummary } from '../../lib/tva';
import { toCSV, downloadCSV } from '../../lib/export';

interface TVASummaryCardProps {
  invoices: Invoice[];
  expenses: Expense[];
}

export function TVASummaryCard({ invoices, expenses }: TVASummaryCardProps) {
  const { language, formatCurrency: fc } = usePreferences();
  const [period, setPeriod] = useState<'all' | 'month' | 'quarter'>('all');
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [index, setIndex] = useState<number>(new Date().getMonth() + 1);

  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  const summary = useMemo(() => aggregateTVASummary(invoices, expenses, period, year, index), [invoices, expenses, period, year, index]);

  const handleExportCSV = () => {
    const rows = [
      { label: t('Period', 'Période', 'الفترة'), value: summary.period },
      { label: t('HT (subtotal)', 'HT (sous-total)', 'المجموع الفرعي (ض.أ)'), value: fc(summary.ht) },
      { label: t('TVA collected', 'TVA collectée', 'ضريبة القيمة المضافة المحصلة'), value: fc(summary.tva_collected) },
      { label: t('TVA deductible', 'TVA déductible', 'ضريبة القيمة المضافة القابلة للخصم'), value: fc(summary.tva_deductible) },
      { label: t('Net TVA payable', 'TVA nette à payer', 'صافي ضريبة القيمة المضافة المستحقة'), value: fc(summary.net_payable) },
      { label: t('Invoices', 'Factures', 'الفواتير'), value: summary.invoice_count },
      { label: t('Expenses', 'Dépenses', 'المصروفات'), value: summary.expense_count },
    ];
    downloadCSV(toCSV(rows, [{ key: 'label', label: 'Item' }, { key: 'value', label: 'Value' }]), `tva-summary-${summary.period.replace(/\s/g, '-')}.csv`);
  };

  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const quarterLabels = ['Q1', 'Q2', 'Q3', 'Q4'];
  const indexOptions = useMemo(() => {
    if (period === 'month') {
      return months.map((m, i) => ({ value: i + 1, label: t(m, m, m) }));
    }
    return quarterLabels.map((q, i) => ({ value: i + 1, label: t(q, q, q) }));
  }, [period, t]);

  return (
    <section className="card" style={{ padding: 20, marginTop: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <div>
          <h3 style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600, color: '#2d3748' }}>{t('TVA / Tax summary', 'Récapitulatif TVA', 'ملخص ضريبة القيمة المضافة')}</h3>
          <p style={{ margin: 0, fontSize: 12, color: '#718096' }}>{t('HT, collected vs deductible TVA, and net payable.', 'HT, TVA collectée vs déductible, et net à payer.', 'مجموع الفرعي، الضريبة المضافة المحصلة مقابل القابلة للخصم، والصافي المستحق.')}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select value={period} onChange={(e) => setPeriod(e.target.value as 'all' | 'month' | 'quarter')} style={{ padding: '6px 8px', fontSize: 11 }}>
            <option value="all">{t('All time', 'Toute la période', 'جميع الأوقات')}</option>
            <option value="month">{t('Month', 'Mois', 'شهر')}</option>
            <option value="quarter">{t('Quarter', 'Trimestre', 'ربع سنة')}</option>
          </select>
          {period !== 'all' && (
            <>
              <select value={year} onChange={(e) => setYear(Number(e.target.value))} style={{ padding: '6px 8px', fontSize: 11 }}>
                {[new Date().getFullYear() - 2, new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1].map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <select value={index} onChange={(e) => setIndex(Number(e.target.value))} style={{ padding: '6px 8px', fontSize: 11 }}>
                {indexOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </>
          )}
          <button
            type="button"
            className="button button-secondary"
            onClick={handleExportCSV}
            style={{ fontSize: 11, padding: '6px 10px', fontWeight: 600 }}
            ><Download size={12} style={{ marginRight: 4 }} /> {t('Export CSV', 'Exporter CSV', 'تصدير CSV')}
          </button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
        <div style={{ padding: 12, background: '#fafbfc', border: '1px solid #e8ebf1', borderRadius: 8 }}>
          <div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>{t('Total HT', 'Total HT', 'المجموع الفرعي')}</div>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#2d3748' }}>{fc(summary.ht)}</div>
        </div>
        <div style={{ padding: 12, background: '#fafbfc', border: '1px solid #e8ebf1', borderRadius: 8 }}>
          <div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>{t('TVA collected', 'TVA collectée', 'الضريبة المضافة المحصلة')}</div>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#1e4d36' }}>{fc(summary.tva_collected)}</div>
        </div>
        <div style={{ padding: 12, background: '#fafbfc', border: '1px solid #e8ebf1', borderRadius: 8 }}>
          <div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>{t('TVA deductible', 'TVA déductible', 'الضريبة المضافة القابلة للخصم')}</div>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#c53030' }}>{fc(summary.tva_deductible)}</div>
        </div>
        <div style={{ padding: 12, background: summary.net_payable > 0 ? '#fff5f5' : '#f2fbf7', border: '1px solid #e8ebf1', borderRadius: 8 }}>
          <div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>{t('Net TVA payable', 'TVA nette à payer', 'صافي الضريبة المضافة المستحقة')}</div>
          <div style={{ fontSize: 18, fontWeight: 800, color: summary.net_payable > 0 ? '#c53030' : '#1e4d36' }}>{fc(summary.net_payable)}</div>
        </div>
      </div>
      <div style={{ marginTop: 10, display: 'flex', gap: 16, fontSize: 11, color: '#718096' }}>
        <div><strong>{t('Invoices', 'Factures', 'الفواتير')}</strong>: {summary.invoice_count}</div>
        <div><strong>{t('Expenses', 'Dépenses', 'المصروفات')}</strong>: {summary.expense_count}</div>
        <div><strong>{t('Period', 'Période', 'الفترة')}</strong>: {summary.period}</div>
      </div>
    </section>
  );
}
