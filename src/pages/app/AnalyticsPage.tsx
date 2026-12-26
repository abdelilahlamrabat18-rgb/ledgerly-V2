import { BarChart3, Calendar, ChevronDown, ChevronUp, Clock, DollarSign, Download, FileText, Lock, Receipt, Search, TrendingUp, X, AlertTriangle, Percent, Calculator, CreditCard, ArrowRight, ExternalLink } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MetricCard } from '../../components/shared/MetricCard';
import { LoadingState } from '../../components/shared/LoadingState';
import { PageError } from '../../components/shared/PageError';
import { useEntity } from '../../hooks/useBusinessData';
import { usePreferences } from '../../context/PreferencesContext';
import { useAuth } from '../../context/AuthContext';
import { useBilling } from '../../context/BillingContext';
import { formatDate, today, validateAmount } from '../../lib/utils';
import { buildCashFlow, hasCashFlowData } from '../../lib/analytics';
import { receivablesAging, breakEvenRevenue } from '../../lib/metrics';
import { buildAnalyticsReport, analyticsFilename, generateCsvContent, generateJsonContent, generateXlsxBuffer, downloadCsv, downloadXlsx, downloadJson } from '../../lib/analyticsEngine';
import type { AnalyticsPeriod } from '../../lib/analyticsEngine';
import type { Client, Expense, Invoice, Order } from '../../types';
import { getPlanEntitlements } from '../../lib/entitlements';

type InvoiceStatusFilter = 'all' | 'paid' | 'draft' | 'pending' | 'overdue' | 'cancelled';
type OrderStatusFilter = 'all' | 'pending' | 'processing' | 'completed' | 'cancelled';

const PERIODS: AnalyticsPeriod[] = ['this_month', 'last_month', 'last_90_days', 'custom', 'all_time'];

function periodLabel(period: AnalyticsPeriod, language: 'en' | 'fr' | 'ar'): string {
  const labels: Record<AnalyticsPeriod, { en: string; fr: string; ar: string }> = {
    this_month: { en: 'This Month', fr: 'Ce mois', ar: 'هذا الشهر' },
    last_month: { en: 'Last Month', fr: 'Le mois dernier', ar: 'الشهر الماضي' },
    last_90_days: { en: 'Last 90 Days', fr: '90 derniers jours', ar: 'آخر 90 يومًا' },
    custom: { en: 'Custom Range', fr: 'Plage personnalisée', ar: 'نطاق مخصص' },
    all_time: { en: 'All Time', fr: 'Toute la période', ar: 'جميع الأوقات' },
  };
  const p = labels[period];
  switch (language) {
    case 'fr': return p.fr;
    case 'ar': return p.ar;
    default: return p.en;
  }
}

function formatDelta(delta: number): string {
  const d = Number.isFinite(delta) ? delta : 0;
  const sign = d >= 0 ? '+' : '';
  return `${sign}${d.toFixed(1)}%`;
}

function AnalyticsEmptyState({ message, linkLabel }: { message?: string; linkLabel?: string }) {
  const { language } = usePreferences();
  const navigate = useNavigate();
  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };
  return (
    <div className="chart-empty-state">
      <div className="empty-icon"><BarChart3 size={18} /></div>
      <strong>{t('No data available yet', 'Aucune donnée disponible pour le moment', 'لا توجد بيانات متاحة بعد')}</strong>
      <p>{message ?? t('Record a paid invoice or expense to build your analytics.', 'Enregistrez une facture payée ou une dépense pour générer vos analyses.', 'سجل فاتورة مدفوعة أو مصروف لبناء تحليلاتك.')}</p>
      <button className="button button-primary" onClick={() => navigate('/app/google-sheets')} style={{ marginTop: 10, padding: '8px 14px', fontSize: 12 }}>
        {linkLabel ?? t('Go to Data Import', 'Aller à l’import de données', 'الذهاب إلى استيراد البيانات')} <ArrowRight size={12} />
      </button>
    </div>
  );
}

export function AnalyticsPage() {
  const invoices = useEntity<Invoice>('invoices');
  const expenses = useEntity<Expense>('expenses');
  const clients = useEntity<Client>('clients');
  const orders = useEntity<Order>('orders');
  const { currency = 'USD', formatCurrency, formatDate: formatDatePref, language } = usePreferences();
  const { user, isDemo } = useAuth();
  const { state: billingState } = useBilling();
  const navigate = useNavigate();
  const loading = invoices.loading || expenses.loading || clients.loading || orders.loading;
  const error = invoices.error || expenses.error || clients.error || orders.error;
  const [period, setPeriod] = useState<AnalyticsPeriod>('all_time');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<InvoiceStatusFilter>('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatusFilter>('all');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [breakEvenState, setBreakEvenState] = useState<{ fixedCosts: number; marginPercent: number }>({ fixedCosts: 5000, marginPercent: 50 });

  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  // ---- Entitlement (Starter vs Pro) ----
  const planId = (billingState?.trial?.plan ?? 'starter') as 'starter' | 'pro';
  const { isPro } = getPlanEntitlements(isDemo ? 'pro' : planId);
  const availablePeriods = isPro ? PERIODS : PERIODS.filter((p) => p !== 'all_time');
  if (!availablePeriods.includes(period)) setPeriod('this_month');

  // ---- Dataset presence (raw items, not period-filtered) ----
  const datasetCounts = {
    invoices: invoices.items.length,
    expenses: expenses.items.length,
    clients: clients.items.length,
    orders: orders.items.length,
  };
  const datasetsWithData = Object.values(datasetCounts).filter((n) => n > 0).length;

  const now = new Date();
  const report = buildAnalyticsReport(
    invoices.items,
    expenses.items,
    orders.items,
    clients.items,
    period,
    period === 'custom' ? customStart : undefined,
    period === 'custom' ? customEnd : undefined,
    currency,
    language,
    now,
  );

  const { summary, tax, breakdowns } = report;
  const periodInvoices = report.records.invoices;
  const periodExpenses = report.records.expenses;

  // Status filters apply on top of the period selection
  const filteredInvoices = useMemo(() => {
    if (invoiceStatusFilter === 'all') return periodInvoices;
    return periodInvoices.filter((inv) => inv.status === invoiceStatusFilter);
  }, [periodInvoices, invoiceStatusFilter]);

  const revenueDelta = summary.revenueDeltaPercent;
  const expenseDelta = summary.expenseDeltaPercent;
  const breakEven = breakEvenRevenue(breakEvenState.fixedCosts, breakEvenState.marginPercent);

  const revenuePaidLabel = t('paid invoices', 'factures payées', 'فواتير مدفوعة');
  const vsPriorLabel = t('vs prior', 'vs période précédente', 'مقارنة بالسابقة');
  const expenseEntriesLabel = t('expense entries', 'entrées de dépenses', 'إدخالات مصروفات');

  const revenueDetail = `${summary.paidInvoiceCount} ${revenuePaidLabel} · ${formatDelta(revenueDelta)} ${vsPriorLabel}`;
  const expenseDetail = `${summary.expenseCount} ${expenseEntriesLabel} · ${formatDelta(expenseDelta)} ${vsPriorLabel}`;

  const handleExportXlsx = () => {
    if (!isPro) {
      navigate('/app/billing');
      setShowExportMenu(false);
      return;
    }
    const buffer = generateXlsxBuffer(report);
    downloadXlsx(buffer, analyticsFilename(period, 'xlsx'));
    setShowExportMenu(false);
  };
  const handleExportCsv = () => {
    const rows = [
      { metric: 'Period', value: report.metadata.periodLabel },
      { metric: 'Start date', value: report.metadata.startDate },
      { metric: 'End date', value: report.metadata.endDate },
      { metric: 'Revenue (HT)', value: summary.revenueHt },
      { metric: 'Revenue (TTC)', value: summary.revenueTtc },
      { metric: 'Total expenses', value: summary.totalExpenses },
      { metric: 'Net profit', value: summary.netProfit },
      { metric: 'Net profit margin %', value: summary.netProfitMargin },
      { metric: 'TVA collected', value: tax.collectedTotal },
      { metric: 'TVA deductible', value: tax.deductibleTotal },
      { metric: 'Net tax balance', value: tax.netTaxBalance },
      { metric: 'Unpaid balance', value: breakdowns.unpaidBalance },
      { metric: 'Overdue balance', value: breakdowns.overdueBalance },
    ];
    const headers = [
      { key: 'metric', label: 'Metric' },
      { key: 'value', label: 'Value' },
    ];
    downloadCsv(generateCsvContent(rows, headers), analyticsFilename(period, 'csv'));
    setShowExportMenu(false);
  };
  const handleExportJson = () => {
    downloadJson(generateJsonContent(report), analyticsFilename(period, 'json'));
    setShowExportMenu(false);
  };

  if (loading) return <main className="page-wrap"><LoadingState label="Loading your analytics…" /></main>;

  // ---- Full-page empty state: no datasets have any rows ----
  if (datasetsWithData === 0) {
    return (
      <main className="page-wrap">
        <div className="page-heading"><div><p className="eyebrow">{t('Performance', 'Performance', 'الأداء')}</p><h1 className="page-title">{t('Analytics', 'Analytique', 'التحليلات')}</h1><p className="page-subtitle">{t('A view of recorded paid invoices and expenses from your workspace.', 'Une vue des factures payées et des dépenses enregistrées dans votre espace de travail.', 'عرض للفواتير المدفوعة والنفقات المسجلة في مساحة العمل الخاصة بك.')}</p></div></div>
        <section className="card" style={{ maxWidth: 560, margin: '40px auto', textAlign: 'center', padding: 40 }}>
          <div className="empty-icon" style={{ fontSize: 40, marginBottom: 12, color: '#9aa4b2' }}><BarChart3 /></div>
          <h2 className="card-title">{t('No data to analyze yet', "Aucune donnée à analyser pour le moment", 'لا توجد بيانات للتحليل بعد')}</h2>
          <p style={{ color: '#718096', marginTop: 8, lineHeight: 1.6 }}>
            {t('Analytics unlocks once you import clients, invoices, expenses, or orders from a Google Sheet or CSV.', 'L’analyse se débloque une fois que vous avez importé des clients, factures, dépenses ou commandes depuis une feuille Google ou un fichier CSV.', 'يتم إلغاء قفل التحليلات بمجرد استيراد العملاء أو الفواتير أو المصروفات أو الطلبات من جدول بيانات Google أو ملف CSV.')}
          </p>
          <button className="button button-primary" onClick={() => navigate('/app/google-sheets')} style={{ marginTop: 16, padding: '10px 18px', fontWeight: 700 }}>
            {t('Go to Data Import', 'Aller à l’import de données', 'الذهاب إلى استيراد البيانات')} <ArrowRight size={12} />
          </button>
        </section>
      </main>
    );
  }
  return <main className="page-wrap">
    <div className="page-heading"><div><p className="eyebrow">{t('Performance', 'Performance', 'الأداء')}</p><h1 className="page-title">{t('Analytics', 'Analytique', 'التحليلات')}</h1><p className="page-subtitle">{t('A view of recorded paid invoices and expenses from your workspace.', 'Une vue des factures payées et des dépenses enregistrées dans votre espace de travail.', 'عرض للفواتير المدفوعة والنفقات المسجلة في مساحة العمل الخاصة بك.')}</p></div></div>
      <div className="analytics-toolbar" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative' }}>
          <button className="button button-secondary" onClick={() => setShowExportMenu(!showExportMenu)}><Download size={14} /> {t('Export report', 'Exporter le rapport', 'تصدير التقرير')}</button>
          {showExportMenu && <div className="export-dropdown" style={{ position: 'absolute', top: '100%', right: 0, marginTop: 6, background: '#fff', border: '1px solid #e8ebf1', borderRadius: 8, boxShadow: '0 8px 24px rgba(20,28,40,0.12)', zIndex: 50, minWidth: 200 }}>
            {!isPro && <div style={{ padding: '8px 12px', fontSize: 11, color: '#c26a2a', borderBottom: '1px solid #f0f2f5', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 800 }}>{t('Pro feature', 'Fonctionnalité Pro', 'ميزة Pro')}</div>}
            <button className="dropdown-item" onClick={handleExportXlsx} style={{ width: '100%', textAlign: 'left', padding: '10px 12px', background: 'none', border: 'none', cursor: isPro ? 'pointer' : 'default', fontSize: 12, color: isPro ? '#3d4852' : '#9aa4b2', borderTop: '1px solid #f0f2f5' }} disabled={!isPro}>
              <FileText size={12} style={{ marginRight: 6 }} />Excel (.xlsx){!isPro && <span style={{ fontSize: 10, color: '#c26a2a', marginLeft: 6 }}> (Pro)</span>}
            </button>
            <button className="dropdown-item" onClick={handleExportCsv} style={{ width: '100%', textAlign: 'left', padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: '#3d4852', borderTop: '1px solid #f0f2f5' }}><FileText size={12} style={{ marginRight: 6 }} />CSV (.csv)</button>
            <button className="dropdown-item" onClick={handleExportJson} style={{ width: '100%', textAlign: 'left', padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: '#3d4852', borderTop: '1px solid #f0f2f5' }}><FileText size={12} style={{ marginRight: 6 }} />JSON (.json)</button>
          </div>}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {availablePeriods.map((p) => (
            <button key={p} className={`button ${period === p ? 'button-primary' : 'button-secondary'}`} onClick={() => { setPeriod(p); if (p !== 'custom') { setCustomStart(''); setCustomEnd(''); } }} disabled={p === 'all_time' && !isPro} title={p === 'all_time' && !isPro ? t('All-time range is a Pro feature', 'La plage « Toute la période » est une fonctionnalité Pro', 'نطاق "جميع الأوقات" هو ميزة محترفة') : undefined}>
              {periodLabel(p, language)}
              {p === 'all_time' && isPro && <span style={{ fontSize: 10, color: '#c26a2a', marginLeft: 6 }}> (Pro)</span>}
            </button>
          ))}
          {period === 'custom' && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="date" className="form-input" style={{ width: 150 }} value={customStart} onChange={(e) => setCustomStart(e.target.value)} placeholder={t('Start date', 'Date de début', 'تاريخ البدء')} /><input type="date" className="form-input" style={{ width: 150 }} value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} placeholder={t('End date', 'Date de fin', 'تاريخ الانتهاء')} /></div>}
        </div>
        <select className="filter-select" value={invoiceStatusFilter} onChange={(e) => setInvoiceStatusFilter(e.target.value as InvoiceStatusFilter)} style={{ minWidth: 160 }}><option value="all">{t('All statuses', 'Tous les statuts', 'جميع الحالات')}</option><option value="paid">{t('Paid', 'Payé', 'مدفوع')}</option><option value="draft">{t('Draft', 'Brouillon', 'مسودة')}</option><option value="pending">{t('Pending', 'En attente', 'قيد الانتظار')}</option><option value="overdue">{t('Overdue', 'En retard', 'متأخرة')}</option><option value="cancelled">{t('Cancelled', 'Annulé', 'ملغاة')}</option></select>
      </div>
    {error && <PageError message={error} onRetry={() => { void invoices.refresh(); void expenses.refresh(); void clients.refresh(); void orders.refresh(); }} />}
    <div className="stats-grid">
      <MetricCard label={t('Revenue (HT)', 'Revenu (HT)', 'الإيرادات (ص.أ)')} value={formatCurrency(summary.revenueHt)} detail={revenueDetail} icon={DollarSign} tone="green" />
      <MetricCard label={t('Revenue (TTC)', 'Revenu (TTC)', 'الإيرادات (ش.ض)')} value={formatCurrency(summary.revenueTtc)} detail={t('Includes collected tax', 'Inclut la TVA', 'يشمل الضريبة المحصلة')} icon={CreditCard} tone="green" />
      <MetricCard label={t('Total expenses', 'Dépenses totales', 'مجموع المصروفات')} value={formatCurrency(summary.totalExpenses)} detail={expenseDetail} icon={Receipt} tone="orange" />
      <MetricCard label={t('Net profit', 'Bénéfice net', 'صافي الربح')} value={formatCurrency(summary.netProfit)} detail={summary.netProfit >= 0 ? t('Profit after expenses', 'Bénéfice après dépenses', 'ربح بعد المصروفات') : t('Loss after expenses', 'Perte après dépenses', 'خسارة بعد المصروفات')} icon={Percent} tone={summary.netProfit >= 0 ? 'green' : 'orange'} />
      <MetricCard label={t('Profit margin %', 'Marge bénéficiaire %', 'هامش الربح %')} value={summary.netProfitMargin.toFixed(1)} detail={`${summary.netProfitMargin.toFixed(1)} ${t('% of revenue kept as profit', '% du revenu conservé comme bénéfice', '% من الإيرادات المحتفظ بها كربح')}`} icon={Percent} tone="blue" />
      <MetricCard label={t('TVA collected', 'TVA collectée', 'الضريبة المحصلة')} value={formatCurrency(tax.collectedTotal)} detail={t('Tax on paid revenue', 'Taxe sur le revenu payé', 'ضريبة على الإيرادات المدفوعة')} icon={FileText} tone="blue" />
      <MetricCard label={t('TVA deductible', 'TVA déductible', 'الضريبة القابلة للخصم')} value={formatCurrency(tax.deductibleTotal)} detail={t('Tax on expenses', 'Taxe sur les dépenses', 'ضريبة على المصروفات')} icon={FileText} tone="orange" />
      <MetricCard label={t('Net tax balance', 'Solde TVA net', 'صافي رصيد الضريبة')} value={formatCurrency(tax.netTaxBalance)} detail={tax.netTaxBalance >= 0 ? t('Collected exceeds deductible', 'La collecte dépasse la déduction', 'التحصيل يتجاوز الخصم') : t('Deductible exceeds collected', 'La déduction dépasse la collecte', 'الخصم يتجاوز التحصيل')} icon={Clock} tone={tax.netTaxBalance >= 0 ? 'green' : 'orange'} />
    </div>
    <section className="card" style={{ marginTop: 18, border: '1px solid #e8ebf1', background: '#fbfdff' }}>
      <div className="card-header"><div><h2 className="card-title">{t('Business insights summary', 'Résumé des insights business', 'ملخص رؤى العمل')}</h2><p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>{t('Key figures at a glance for the selected period.', 'Chiffres clés en un coup d\'œil pour la période sélectionnée.', 'الأرقام الرئيسية بنظرة واحدة للفترة المختارة.')}</p></div></div>
      <div style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <div style={{ border: '1px solid #e8ebf1', borderRadius: 10, padding: 14, background: '#fff' }}>
          <div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 8 }}>{t('Top client', 'Meilleur client', 'أفضل عميل')}</div>
          {breakdowns.topClients.length ? (
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#1a202c' }}>{breakdowns.topClients[0].name}</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#2db47a', marginTop: 4 }}>{formatCurrency(breakdowns.topClients[0].revenue)}</div>
              <div style={{ fontSize: 11, color: '#718096', marginTop: 4 }}>{breakdowns.topClients[0].invoiceCount} invoice{breakdowns.topClients[0].invoiceCount !== 1 ? 's' : ''}</div>
            </div>
          ) : (
            <div style={{ fontSize: 13, color: '#718096' }}>{t('No paid invoices', 'Aucune facture payée', 'لا توجد فواتير مدفوعة')}</div>
          )}
        </div>
        <div style={{ border: '1px solid #e8ebf1', borderRadius: 10, padding: 14, background: '#fff' }}>
          <div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 8 }}>{t('Unpaid balance (overdue)', 'Solde impayé (en retard)', 'الرصيد غير المدفوع (متأخر)')}</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: breakdowns.overdueBalance > 0 ? '#c53030' : '#2db47a', marginBottom: 4 }}>{formatCurrency(breakdowns.overdueBalance)}</div>
          <div style={{ fontSize: 11, color: '#718096' }}>{t('Across overdue and unpaid invoices', 'Sur les factures en retard et impayées', 'عبر الفواتير المتأخرة وغير المدفوعة')}</div>
        </div>
        <div style={{ border: '1px solid #e8ebf1', borderRadius: 10, padding: 14, background: '#fff' }}>
          <div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 8 }}>{t('Highest expense category', 'Catégorie de dépenses la plus élevée', 'أعلى فئة مصروفات')}</div>
          {breakdowns.topExpenseCategories.length ? (
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#1a202c' }}>{breakdowns.topExpenseCategories[0].category}</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#b7791f', marginTop: 4 }}>{formatCurrency(breakdowns.topExpenseCategories[0].total)}</div>
              <div style={{ fontSize: 11, color: '#718096', marginTop: 4 }}>{breakdowns.topExpenseCategories[0].count} entr{breakdowns.topExpenseCategories[0].count === 1 ? 'y' : 'ies'}</div>
            </div>
          ) : (
            <div style={{ fontSize: 13, color: '#718096' }}>{t('No expenses', 'Aucune dépense', 'لا توجد مصروفات')}</div>
          )}
        </div>
      </div>
    </section>
    <section className="card" style={{ marginTop: 18 }}>
      <div className="card-header"><div><h2 className="card-title">{t('Top clients by revenue', 'Meilleurs clients par revenus', 'أفضل العملاء حسب الإيرادات')}</h2><p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>{t('Clients ranked by paid invoice revenue in the selected period.', 'Clients classés par revenu de factures payées sur la période sélectionnée.', 'العملاء مصنفون حسب إيرادات الفواتير المدفوعة خلال الفترة المختارة.')}</p></div></div>
      <div style={{ padding: 16 }}>
        {breakdowns.topClients.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #1a202c' }}>
                  <th style={{ textAlign: 'left', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Client', 'Client', 'العميل')}</th>
                  <th style={{ textAlign: 'right', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Revenue', 'Revenus', 'الإيرادات')}</th>
                  <th style={{ textAlign: 'right', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Invoices', 'Factures', 'الفواتير')}</th>
                </tr>
              </thead>
              <tbody>
                {breakdowns.topClients.map((c) => (
                  <tr key={c.clientId ?? c.name} style={{ borderBottom: '1px solid #e8ebf1' }}>
                    <td style={{ padding: '8px 0', verticalAlign: 'top' }}>{c.name}</td>
                    <td style={{ textAlign: 'right', padding: '8px 0', verticalAlign: 'top' }}>{formatCurrency(c.revenue)}</td>
                    <td style={{ textAlign: 'right', padding: '8px 0', verticalAlign: 'top' }}>{c.invoiceCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '24px 16px', color: '#718096' }}>{t('No paid invoices in this period.', 'Aucune facture payée sur cette période.', 'لا توجد فواتير مدفوعة خلال هذه الفترة.')}</div>
        )}
      </div>
    </section>
    <section className="card" style={{ marginTop: 18 }}>
      <div className="card-header"><div><h2 className="card-title">{t('Top expense categories', 'Catégories de dépenses principales', 'أفضل فئات المصروفات')}</h2><p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>{t('Expenses grouped by category in the selected period.', 'Dépenses regroupées par catégorie sur la période sélectionnée.', 'المصروفات مجمعة حسب الفئة خلال الفترة المختارة.')}</p></div></div>
      <div style={{ padding: 16 }}>
        {periodExpenses.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #1a202c' }}>
                  <th style={{ textAlign: 'left', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Category', 'Catégorie', 'الفئة')}</th>
                  <th style={{ textAlign: 'right', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Total', 'Total', 'المجموع')}</th>
                  <th style={{ textAlign: 'right', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Entries', 'Entrées', 'الإدخالات')}</th>
                </tr>
              </thead>
              <tbody>
                {breakdowns.topExpenseCategories.map((cat) => (
                  <tr key={cat.category} style={{ borderBottom: '1px solid #e8ebf1' }}>
                    <td style={{ padding: '8px 0', verticalAlign: 'top' }}>{cat.category}</td>
                    <td style={{ textAlign: 'right', padding: '8px 0', verticalAlign: 'top' }}>{formatCurrency(cat.total)}</td>
                    <td style={{ textAlign: 'right', padding: '8px 0', verticalAlign: 'top' }}>{cat.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <AnalyticsEmptyState message={t('Record expenses to see category totals.', 'Enregistrez des dépenses pour voir les totaux par catégorie.', 'سجل المصروفات لعرض الإجماليات حسب الفئة.')} linkLabel={t('Go to Data Import', 'Aller à l’import de données', 'الذهاب إلى استيراد البيانات')} />
        )}
      </div>
    </section>
    <div className="dashboard-grid">
      <section className="card"><div className="card-header"><div><h2 className="card-title">{t('Revenue & expenses', 'Revenus & dépenses', 'الإيرادات والمصروفات')}</h2><p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>{t('Monthly totals for the selected range', 'Totaux mensuels pour la plage sélectionnée', 'الإجمالي الشهري للنطاق المحدد')}</p></div></div>
        {hasCashFlowData(buildCashFlow(periodInvoices, periodExpenses, 12)) ? (
          <div className="chart-wrap" style={{ height: 300 }}>
            <ResponsiveContainer width="100%" height="100%"><AreaChart data={buildCashFlow(periodInvoices, periodExpenses, 12)} margin={{ top: 8, right: 15, left: -12, bottom: 0 }}><defs><linearGradient id="analyticsRevenue" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#8d7cf1" stopOpacity={.2} /><stop offset="95%" stopColor="#8d7cf1" stopOpacity={0} /></linearGradient><linearGradient id="analyticsExpense" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#f59b64" stopOpacity={.16} /><stop offset="95%" stopColor="#f59b64" stopOpacity={0} /></linearGradient></defs><CartesianGrid vertical={false} /><XAxis dataKey="month" tickLine={false} axisLine={false} /><YAxis tickLine={false} axisLine={false} tickFormatter={(value) => value >= 1000 ? `${formatCurrency(value / 1000).replace(/[^0-9.]/g, '')}k` : formatCurrency(value)} /><Tooltip formatter={(value) => formatCurrency(Number(value))} contentStyle={{ border: '1px solid #e8ebf1', borderRadius: 8, fontSize: 11 }} /><Area type="monotone" dataKey="income" name={t('Paid revenue', 'Revenus payés', 'الإيرادات المدفوعة')} stroke="#725cea" fill="url(#analyticsRevenue)" strokeWidth={2} /><Area type="monotone" dataKey="expenses" name={t('Expenses', 'Dépenses', 'المصروفات')} stroke="#f59b64" fill="url(#analyticsExpense)" strokeWidth={2} /></AreaChart></ResponsiveContainer>
          </div>
        ) : (
          <AnalyticsEmptyState message={t('Record a paid invoice or expense to build your revenue vs. expenses chart.', 'Enregistrez une facture payée ou une dépense pour générer votre graphique revenus vs. dépenses.', 'سجل فاتورة مدفوعة أو مصروف لبناء رسم بياني للإيرادات مقابل المصروفات.')} linkLabel={t('Go to Data Import', 'Aller à l’import de données', 'الذهاب إلى استيراد البيانات')} />
        )}
      </section>
      <section className="card"><div className="card-header"><div><h2 className="card-title">{t('Expenses by category', 'Dépenses par catégorie', 'المصروفات حسب الفئة')}</h2><p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>{t('Based on your recorded expenses', 'Basé sur vos dépenses enregistrées', 'استنادًا إلى مصروفاتك المسجلة')}</p></div></div>
        {breakdowns.topExpenseCategories.length ? (
          <div className="chart-wrap" style={{ height: 300 }}>
            <ResponsiveContainer width="100%" height="100%"><BarChart data={breakdowns.topExpenseCategories} layout="vertical" margin={{ top: 6, right: 14, left: 4, bottom: 0 }}><CartesianGrid horizontal={false} /><XAxis type="number" tickLine={false} axisLine={false} tickFormatter={(value) => value >= 1000 ? `${formatCurrency(value / 1000).replace(/[^0-9.]/g, '')}k` : formatCurrency(value)} /><YAxis dataKey="category" type="category" width={80} tickLine={false} axisLine={false} /><Tooltip formatter={(value) => formatCurrency(Number(value))} contentStyle={{ border: '1px solid #e8ebf1', borderRadius: 8, fontSize: 11 }} /><Bar dataKey="total" name={t('Expenses', 'Dépenses', 'المصروفات')} fill="#8d7cf1" radius={[0, 5, 5, 0]} /></BarChart></ResponsiveContainer>
          </div>
        ) : (
          <AnalyticsEmptyState message={t('Record expenses to see category totals.', 'Enregistrez des dépenses pour voir les totaux par catégorie.', 'سجل المصروفات لعرض الإجماليات حسب الفئة.')} linkLabel={t('Go to Data Import', 'Aller à l’import de données', 'الذهاب إلى استيراد البيانات')} />
        )}
      </section>
    </div>
    <section className="card" style={{ marginTop: 18 }}>
      <div className="card-header"><h2 className="card-title">{t('Receivables Aging', 'Vieille des créances', 'تقدم الذمم المدينة')}</h2><p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>{t('Unpaid invoices grouped by days past due', 'Factures impayées groupées par jours de retard', 'الفواتير غير المدفوعة مجمعة حسب أيام التأخير')}</p></div>
      <div style={{ padding: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
          {receivablesAging(periodInvoices, now).buckets.map((bucket) => {
            const isOverdue = bucket.key !== 'current';
            return (
              <div key={bucket.key} style={{ border: '1px solid #e8ebf1', borderRadius: 10, padding: 16, background: isOverdue ? '#fff5f5' : '#f2fbf7' }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: isOverdue ? '#c53030' : '#1e4d36', marginBottom: 8 }}>{t(bucket.label === 'Current' ? 'Current' : bucket.label === '1–30 days' ? '1–30 days' : bucket.label === '31–60 days' ? '31–60 days' : '60+ days', bucket.label === 'Current' ? 'Courant' : bucket.label === '1–30 days' ? '1–30 jours' : bucket.label === '31–60 days' ? '31–60 jours' : '60+ jours', bucket.label === 'Current' ? 'الحالي' : bucket.label === '1–30 days' ? '1–30 يومًا' : bucket.label === '31–60 days' ? '31–60 يومًا' : '60+ أيام')}</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: isOverdue ? '#c53030' : '#2db47a' }}>{formatCurrency(bucket.amount)}</div>
                <div style={{ fontSize: 11, color: '#718096', marginTop: 4 }}>{bucket.count} invoice{bucket.count !== 1 ? 's' : ''}</div>
              </div>
            );
          })}
        </div>
        {breakdowns.unpaidBalance === 0 && (
          <div style={{ textAlign: 'center', padding: '24px 16px', color: '#718096' }}>
            <AlertTriangle size={24} style={{ marginBottom: 8, color: '#9aa4b2' }} />
            <p>{t('No unpaid invoices. Great job!', 'Aucune facture impayée. Bravo !', 'لا توجد فواتير غير مدفوعة. عمل ممتاز!')}</p>
          </div>
        )}
      </div>
    </section>
    <section className="card" style={{ marginTop: 18 }}>
      <div className="card-header"><div><h2 className="card-title">{t('Break-even & margin calculator', 'Calculateur point mort & marge', 'حاسبة نقطة التعادل والهامش')}</h2><p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>{t('Find the revenue you need to cover fixed costs at your target margin.', 'Trouvez le revenu nécessaire pour couvrir vos coûts fixes à votre marge cible.', 'ابحث عن الإيرادات التي تحتاجها لتغطية التكاليف الثابتة بهامشك المستهدف.')}</p></div></div>
      <div style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <div className="form-field"><span className="form-label">{t('Monthly fixed costs', 'Coûts fixes mensuels', 'التكاليف الثابتة الشهرية')}</span><input className="form-input" type="number" min="0" step="0.01" value={String(breakEvenState.fixedCosts)} onChange={(e) => setBreakEvenState({ ...breakEvenState, fixedCosts: validateAmount(e.target.value) ?? 0 })} placeholder="0.00" /></div>
        <div className="form-field"><span className="form-label">{t('Target margin %', 'Marge cible %', 'الهامش المستهدف %')}</span><input className="form-input" type="number" min="0" max="100" step="0.01" value={String(breakEvenState.marginPercent)} onChange={(e) => setBreakEvenState({ ...breakEvenState, marginPercent: validateAmount(e.target.value) ?? 0 })} placeholder="0.00" /></div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, background: '#f2fbf7', borderRadius: 8, padding: 14, border: '1px solid #e8f4ee' }}>
          <div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 4 }}>{t('Break-even revenue', 'Revenu à l\'équilibre', 'إيرادات نقطة التعادل')}</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#1e4d36' }}>{formatCurrency(breakEven.breakEvenRevenue)}</div>
        </div>
        <div style={{ fontSize: 11, color: '#718096', marginTop: 8 }}>
          {t('At a %s%% margin, you need %s in revenue to cover %s in monthly fixed costs.', 'Avec une marge de %s%%, vous avez besoin de %s de revenus pour couvrir %s de coûts fixes mensuels.', 'بهامش %s%%, تحتاج إلى %s من الإيرادات لتغطية %s من التكاليف الثابتة الشهرية.').replace('%s', breakEven.marginPercent.toFixed(0)).replace('%s', formatCurrency(breakEven.breakEvenRevenue)).replace('%s', formatCurrency(breakEven.monthlyFixedCosts))}
        </div>
      </div>
    </section>
    {!isPro && (
      <section className="card" style={{ marginTop: 18, border: '1px dashed #e8ebf1', background: '#fdfafe' }}>
        <div style={{ padding: 18, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Lock size={16} style={{ color: '#c26a2a' }} />
          <div>
            <div style={{ fontWeight: 800, fontSize: 13, color: '#1a202c' }}>{t('Advanced analytics', 'Analytique avancée', 'التحليلات المتقدمة')}</div>
            <div style={{ fontSize: 11, color: '#718096', marginTop: 2 }}>{t('Extended date ranges (All Time) and Excel (.xlsx) export are Pro features. Core metrics and charts remain available on Starter.', 'Les plages étendues (Toute la période) et l’export Excel (.xlsx) sont des fonctionnalités Pro. Les métriques et graphiques principaux restent disponibles en Starter.', 'نطاقات التاريخ الممتدة (جميع الأوقات) وتصدير إكسل (.xlsx) هي ميزات Pro. تظل المقاييس والرسوم البيانية الأساسية متوفرة في البداية.')}</div>
          </div>
          <button className="button button-primary" onClick={() => navigate('/app/billing')} style={{ marginLeft: 'auto', padding: '8px 16px', fontSize: 12, fontWeight: 700 }}>{t('Upgrade to Pro', 'Passer à Pro', 'الترقية إلى Pro')}</button>
        </div>
      </section>
    )}
  </main>;
}
