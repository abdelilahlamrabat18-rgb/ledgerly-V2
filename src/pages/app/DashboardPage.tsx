import { ArrowUpRight, BriefcaseBusiness, DollarSign, FileText, Mail, Package, Phone, Receipt, TrendingUp, Wallet, ChevronUp, ChevronDown, Play, Percent } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { MetricCard } from '../../components/shared/MetricCard';
import { LoadingState } from '../../components/shared/LoadingState';
import { PageError } from '../../components/shared/PageError';
import { StatusPill } from '../../components/shared/StatusPill';
import { SampleDataBanner } from '../../components/shared/SampleDataBanner';
import { TVASummaryCard } from '../../components/shared/TVASummaryCard';
import { useAuth } from '../../context/AuthContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useEntity } from '../../hooks/useBusinessData';
import type { Client, Expense, Invoice, Order } from '../../types';
import { formatDate, formatCompactCurrency, parseISO, subDays, startOfDay, endOfDay, startOfMonth, endOfMonth, today } from '../../lib/utils';
import { buildCashFlow, hasCashFlowData, parseRecordDate } from '../../lib/analytics';
import { profitResult } from '../../lib/metrics';
import { buildClientsMap, getExpenseAmount, getInvoiceAmount, getInvoiceBalanceDue, getInvoicePaid, getOrderTotal, resolveClientName } from '../../lib/finance';
import { seedSampleData, clearSampleData, hasDemoRecords, isSampleDataActive } from '../../lib/sample-data';
import { buildWhatsAppReminderUrl, buildEmailReminderUrl } from '../../lib/whatsapp';
import { mergeBusinessProfile } from '../../lib/businessProfile';
import { useToast } from '../../context/ToastContext';

export function DashboardPage() {
  const { user, profile, displayName, isDemo } = useAuth();
  const { currency = 'USD', formatCurrency, language } = usePreferences();
  const { toast } = useToast();
  const sellerProfile = useMemo(() => mergeBusinessProfile(profile, user?.id, user?.email), [profile, user?.email, user?.id]);
  const clients = useEntity<Client>('clients');
  const invoices = useEntity<Invoice>('invoices');
  const expenses = useEntity<Expense>('expenses');
  const orders = useEntity<Order>('orders');
  const [seeding, setSeeding] = useState(false);
  const [clearing, setClearing] = useState(false);
  const loading = clients.loading || invoices.loading || expenses.loading || orders.loading;
  const error = clients.error || invoices.error || expenses.error || orders.error;

  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  const isEmpty = clients.items.length === 0 && invoices.items.length === 0 && expenses.items.length === 0 && orders.items.length === 0;
  const sampleActive = isSampleDataActive() || hasDemoRecords([...clients.items, ...invoices.items, ...expenses.items, ...orders.items]);

  const handleSeedSample = async () => {
    setSeeding(true);
    try {
      await seedSampleData(user?.id || 'demo');
      toast('Sample workspace loaded — explore the dashboard.', 'success');
      void clients.refresh();
      void invoices.refresh();
      void expenses.refresh();
      void orders.refresh();
    } catch (err) {
      console.error('[ledgerly][dashboard] seed sample data failed', err);
      toast(`Could not load sample data: ${err instanceof Error ? err.message : 'unknown error'}. Please try again.`, 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleClearSample = async () => {
    setClearing(true);
    try {
      await clearSampleData();
      toast('Demo data cleared.', 'success');
      void clients.refresh();
      void invoices.refresh();
      void expenses.refresh();
      void orders.refresh();
    } catch (err) {
      console.error('[ledgerly][dashboard] clear sample data failed', err);
      toast(`Could not clear demo data: ${err instanceof Error ? err.message : 'unknown error'}. Please try again.`, 'error');
    } finally {
      setClearing(false);
    }
  };

  const clientsById = useMemo(() => buildClientsMap(clients.items), [clients.items]);

  // Period-over-period comparison (last 30 days vs prior 30 days)
  const { revenue, expenseTotal, revenueDelta, expenseDelta } = useMemo(() => {
    const now = new Date();
    const currentEnd = endOfDay(now);
    const currentStart = startOfDay(subDays(now, 30));
    const previousEnd = new Date(currentStart.getTime() - 1);
    const previousStart = startOfDay(subDays(previousEnd, 30));

    const currentPaidInvoices = invoices.items.filter((inv) => {
      const d = parseRecordDate(inv.issue_date);
      return d && d >= currentStart && d <= currentEnd && inv.status === 'paid';
    });
    const previousPaidInvoices = invoices.items.filter((inv) => {
      const d = parseRecordDate(inv.issue_date);
      return d && d >= previousStart && d <= previousEnd && inv.status === 'paid';
    });
    const currentExpenses = expenses.items.filter((exp) => {
      const d = parseRecordDate(exp.date);
      return d && d >= currentStart && d <= currentEnd;
    });
    const previousExpenses = expenses.items.filter((exp) => {
      const d = parseRecordDate(exp.date);
      return d && d >= previousStart && d <= previousEnd;
    });

    const currentRevenue = currentPaidInvoices.reduce((sum, inv) => sum + getInvoiceAmount(inv), 0);
    const currentExpense = currentExpenses.reduce((sum, exp) => sum + getExpenseAmount(exp), 0);
    const prevRevenue = previousPaidInvoices.reduce((sum, inv) => sum + getInvoiceAmount(inv), 0);
    const prevExpense = previousExpenses.reduce((sum, exp) => sum + getExpenseAmount(exp), 0);

    const revenueDelta = prevRevenue > 0 ? ((currentRevenue - prevRevenue) / prevRevenue) * 100 : 0;
    const expenseDelta = prevExpense > 0 ? ((currentExpense - prevExpense) / prevExpense) * 100 : 0;

    return { revenue: currentRevenue, expenseTotal: currentExpense, revenueDelta, expenseDelta };
  }, [invoices.items, expenses.items]);

  const paidInvoices = invoices.items.filter((invoice) => invoice.status === 'paid');
  const openInvoices = invoices.items.filter((invoice) => ['pending', 'overdue', 'sent'].includes(invoice.status));
  const followUpInvoices = useMemo(() => {
    return [...openInvoices]
      .sort((a, b) => {
        if (a.status === 'overdue' && b.status !== 'overdue') return -1;
        if (b.status === 'overdue' && a.status !== 'overdue') return 1;
        const aTime = a.due_date ? new Date(a.due_date).getTime() : Number.MAX_SAFE_INTEGER;
        const bTime = b.due_date ? new Date(b.due_date).getTime() : Number.MAX_SAFE_INTEGER;
        return aTime - bTime;
      })
      .slice(0, 5);
  }, [openInvoices]);
  const outstanding = openInvoices.reduce((sum, invoice) => sum + getInvoiceBalanceDue(invoice), 0);
  const allTimePaid = paidInvoices.reduce((sum, inv) => sum + getInvoicePaid(inv), 0);
  const allTimeExpenses = expenses.items.reduce((sum, exp) => sum + getExpenseAmount(exp), 0);
  const displayRevenue = revenue > 0 ? revenue : allTimePaid;
  const displayExpense = expenseTotal > 0 ? expenseTotal : allTimeExpenses;
  const revenueIsAllTime = revenue === 0 && allTimePaid > 0;
  const expenseIsAllTime = expenseTotal === 0 && allTimeExpenses > 0;
  const profit = profitResult(displayRevenue, displayExpense);

  // Collection rate: all-time collected (paid + partial) vs all-time billable (excluding cancelled)
  const billableInvoices = invoices.items.filter((inv) => inv.status !== 'cancelled');
  const totalBilled = billableInvoices.reduce((sum, inv) => sum + getInvoiceAmount(inv), 0);
  const totalCollected = billableInvoices.reduce((sum, inv) => sum + getInvoicePaid(inv), 0);
  const collectionRate = totalBilled > 0 ? Math.min(100, (totalCollected / totalBilled) * 100) : 0;

  // MoM revenue delta: this month paid vs last month paid
  const nowM = new Date();
  const thisMonthStart = startOfMonth(nowM);
  const lastMonthEnd = new Date(thisMonthStart.getTime() - 1);
  const lastMonthStart = startOfMonth(lastMonthEnd);
  const thisMonthPaid = invoices.items.filter((inv) => {
    if (inv.status !== 'paid') return false;
    const d = parseRecordDate(inv.issue_date);
    return d && d >= thisMonthStart && d <= endOfDay(nowM);
  }).reduce((sum, inv) => sum + getInvoiceAmount(inv), 0);
  const lastMonthPaid = invoices.items.filter((inv) => {
    if (inv.status !== 'paid') return false;
    const d = parseRecordDate(inv.issue_date);
    return d && d >= lastMonthStart && d <= lastMonthEnd;
  }).reduce((sum, inv) => sum + getInvoiceAmount(inv), 0);
  const momRevenueDelta = lastMonthPaid > 0 ? ((thisMonthPaid - lastMonthPaid) / lastMonthPaid) * 100 : 0;

  // Top 5 clients by paid revenue
  const clientRevenue = new Map<string, { name: string; revenue: number }>();
  paidInvoices.forEach((inv) => {
    const name = resolveClientName(inv as Invoice & { client_name?: string | null }, clientsById, 'Unassigned client');
    const key = inv.client_id || name.toLowerCase();
    const prev = clientRevenue.get(key) || { name, revenue: 0 };
    clientRevenue.set(key, { name, revenue: prev.revenue + getInvoiceAmount(inv) });
  });
  const top5Clients = Array.from(clientRevenue.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const monthlyExpenseAvg = displayExpense / 12 || 0;
  const runwayMonths = monthlyExpenseAvg > 0 ? Math.max(0, (displayRevenue / monthlyExpenseAvg)).toFixed(1) : '∞';
  const recentInvoices = invoices.items.slice(0, 4);
  const chartData = buildCashFlow(invoices.items, expenses.items);
  const hasChartData = hasCashFlowData(chartData);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const greetingTitle = isDemo ? 'Good morning, Demo workspace' : displayName === 'Welcome' ? 'Welcome to your workspace' : `${greeting}, ${displayName}`;
  const todayLabel = format(new Date(), 'EEEE, MMMM d');
  const recentActivity = [
    ...clients.items.map((client) => ({ id: `client-${client.id}`, kind: 'client' as const, title: 'Client added', detail: client.company || client.name, createdAt: client.created_at })),
    ...invoices.items.map((invoice) => ({ id: `invoice-${invoice.id}`, kind: 'invoice' as const, title: `Invoice ${invoice.status}`, detail: invoice.invoice_number, createdAt: invoice.created_at })),
    ...expenses.items.map((expense) => ({ id: `expense-${expense.id}`, kind: 'expense' as const, title: 'Expense recorded', detail: expense.description, createdAt: expense.created_at })),
    ...orders.items.map((order) => ({ id: `order-${order.id}`, kind: 'order' as const, title: `Order ${order.status}`, detail: order.product, createdAt: order.created_at })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 4);

  const formatDelta = (delta: number) => {
    const sign = delta >= 0 ? '+' : '';
    return `${sign}${delta.toFixed(1)}%`;
  };

  const DeltaIndicator = ({ delta }: { delta: number }) => (
    <span style={{ fontSize: 11, fontWeight: 600, color: delta >= 0 ? '#2db47a' : '#c53030', marginLeft: 8 }}>
      {delta >= 0 ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      {formatDelta(delta)}
    </span>
  );

  if (loading) return <main className="page-wrap"><LoadingState /></main>;
  return <main className="page-wrap">
    <div className="page-heading"><div><p className="eyebrow">Overview · {todayLabel}</p><h1 className="page-title">{greetingTitle}</h1><p className="page-subtitle">Here's what's happening across your business today.</p></div><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Link className="button button-primary" to="/app/google-sheets"><ArrowUpRight size={15} /> Sync your sheet</Link>{isEmpty && !sampleActive && <button className="button button-secondary" disabled={seeding} onClick={handleSeedSample} style={{ fontWeight: 600 }}><Play size={14} style={{ marginRight: 6 }} />{seeding ? 'Loading…' : 'Load Sample Business Data'}</button>}{sampleActive && <button className="button button-secondary" disabled={clearing} onClick={handleClearSample} style={{ fontWeight: 600, color: '#c53030', borderColor: '#f5c2c7' }}>{clearing ? 'Clearing…' : 'Clear Demo Data'}</button>}</div></div>
    {error && <PageError message={error} onRetry={() => { void clients.refresh(); void invoices.refresh(); void expenses.refresh(); void orders.refresh(); }} />}
    <SampleDataBanner
      onDataSeeded={() => { void clients.refresh(); void invoices.refresh(); void expenses.refresh(); void orders.refresh(); }}
      onDataCleared={() => { void clients.refresh(); void invoices.refresh(); void expenses.refresh(); void orders.refresh(); }}
    />
    <div className="stats-grid">
      <MetricCard label="Total clients" value={String(clients.items.length)} detail={`${clients.items.length} ${clients.items.length === 1 ? 'client' : 'clients'} in your workspace`} icon={BriefcaseBusiness} tone="purple" />
      <MetricCard label={revenueIsAllTime ? 'Paid revenue (all time)' : 'Paid revenue (30d)'} value={formatCurrency(displayRevenue)} detail={`${paidInvoices.length} paid ${paidInvoices.length === 1 ? 'invoice' : 'invoices'} recorded`} icon={DollarSign} tone="green" trailing={<DeltaIndicator delta={revenueDelta} />} />
      <MetricCard label="Outstanding" value={formatCurrency(outstanding)} detail={`${openInvoices.length} ${openInvoices.length === 1 ? 'invoice' : 'invoices'} to follow up`} icon={FileText} tone="orange" />
      <MetricCard label={expenseIsAllTime ? 'Total expenses (all time)' : 'Total expenses (30d)'} value={formatCurrency(displayExpense)} detail={`${expenses.items.length} tracked ${expenses.items.length === 1 ? 'expense' : 'expenses'}`} icon={Receipt} tone="blue" trailing={<DeltaIndicator delta={expenseDelta} />} />
    </div>
    <div className="stats-grid" style={{ marginTop: 12 }}>
      <MetricCard label={t('Net profit', 'Bénéfice net', 'صافي الربح')} value={formatCurrency(profit.netProfit)} detail={profit.netProfit >= 0 ? t('Profit after expenses', 'Bénéfice après dépenses', 'ربح بعد المصروفات') : t('Loss after expenses', 'Perte après dépenses', 'خسارة بعد المصروفات')} icon={TrendingUp} tone={profit.netProfit >= 0 ? 'green' : 'orange'} />
      <MetricCard label={t('Profit margin %', 'Marge bénéficiaire %', 'هامش الربح %')} value={`${profit.netProfitMargin.toFixed(1)}%`} detail={`${profit.netProfitMargin.toFixed(1)}% ${t('of revenue kept as profit', 'du revenu conservé comme bénéfice', 'من الإيرادات المحتفظ بها كربح')}`} icon={Percent} tone="blue" />
      <MetricCard label="Runway" value={runwayMonths === '∞' ? '∞' : `${runwayMonths} months`} detail={monthlyExpenseAvg > 0 ? `At ${formatCurrency(monthlyExpenseAvg)}/month avg expense rate` : 'No expense data'} icon={Wallet} tone="purple" />
    </div>
    <div className="stats-grid" style={{ marginTop: 12 }}>
      <MetricCard label={t('Collection rate', 'Taux de recouvrement', 'نسبة التحصيل')} value={`${collectionRate.toFixed(1)}%`} detail={`${formatCurrency(totalCollected)} ${t('collected of', 'encaissé sur', 'محصل من')} ${formatCurrency(totalBilled)} ${t('billed', 'facturé', 'مفوتر')}`} icon={Percent} tone={collectionRate >= 80 ? 'green' : collectionRate >= 50 ? 'blue' : 'orange'} />
      <MetricCard label={t('MoM revenue', 'Revenu MoM', 'الإيرادات شهر مقابل شهر')} value={formatCurrency(thisMonthPaid)} detail={lastMonthPaid > 0 ? `${formatDelta(momRevenueDelta)} ${t('vs last month', 'vs le mois dernier', 'مقارنة بالشهر الماضي')}` : 'No prior month data'} icon={TrendingUp} tone={momRevenueDelta >= 0 ? 'green' : 'orange'} trailing={<DeltaIndicator delta={momRevenueDelta} />} />
    </div>
    {top5Clients.length > 0 && (
      <section className="card" style={{ marginTop: 12 }}>
        <div className="card-header"><div><h2 className="card-title">{t('Top 5 clients by revenue', 'Top 5 clients par revenus', 'أفضل 5 عملاء حسب الإيرادات')}</h2><p className="page-subtitle" style={{ fontSize: 10, marginTop: 4 }}>{t('Ranked by paid invoice revenue.', 'Classés par chiffre d\'affaires des factures payées.', 'مصنفون حسب إيرادات الفواتير المدفوعة.')}</p></div></div>
        <div style={{ padding: 16 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #1a202c' }}>
                <th style={{ textAlign: 'left', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Client', 'Client', 'العميل')}</th>
                <th style={{ textAlign: 'right', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Revenue', 'Revenus', 'الإيرادات')}</th>
              </tr>
            </thead>
            <tbody>
              {top5Clients.map((c) => (
                <tr key={c.name} style={{ borderBottom: '1px solid #e8ebf1' }}>
                  <td style={{ padding: '8px 0', verticalAlign: 'top' }}>{c.name}</td>
                  <td style={{ textAlign: 'right', padding: '8px 0', verticalAlign: 'top' }}>{formatCurrency(c.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    )}
    <TVASummaryCard invoices={invoices.items} expenses={expenses.items} />
    {followUpInvoices.length > 0 && (
      <section className="card" style={{ marginTop: 12 }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">{t('Needs Follow-Up', 'Relances à effectuer', 'تحتاج إلى متابعة')}</h2>
            <p className="page-subtitle" style={{ marginTop: 4, fontSize: 10 }}>
              {t('Overdue and unpaid invoices ready for a one-click WhatsApp or email reminder.', 'Factures en retard et impayées prêtes pour une relance WhatsApp ou email.', 'الفواتير المتأخرة وغير المدفوعة الجاهزة للتذكير عبر واتساب أو البريد الإلكتروني.')}
            </p>
          </div>
          <Link className="card-link" to="/app/invoices">{t('View all invoices', 'Voir les factures', 'عرض الفواتير')}</Link>
        </div>
        <div className="recent-list">
          {followUpInvoices.map((invoice) => {
            const fullClient = invoice.client_id ? clientsById.get(invoice.client_id) ?? null : null;
            const clientName = resolveClientName(invoice as Invoice & { client_name?: string | null }, clientsById, 'Unassigned client');
            const balanceDue = getInvoiceBalanceDue(invoice);
            const waUrl = buildWhatsAppReminderUrl({
              phone: fullClient?.phone,
              language,
              clientName,
              invoiceNumber: invoice.invoice_number,
              balanceDue,
              dueDate: invoice.due_date,
              currency,
              sellerName: sellerProfile.business_name,
            });
            const mailUrl = buildEmailReminderUrl({
              email: fullClient?.email,
              language,
              clientName,
              invoiceNumber: invoice.invoice_number,
              balanceDue,
              dueDate: invoice.due_date,
              currency,
              sellerName: sellerProfile.business_name,
            });
            return (
              <div className="recent-row" key={`followup-${invoice.id}`} style={{ gap: 12, flexWrap: 'wrap' }}>
                <div className="recent-icon" style={{ background: invoice.status === 'overdue' ? '#fff5f5' : '#fff8eb', color: invoice.status === 'overdue' ? '#c53030' : '#b7791f' }}>
                  <FileText size={14} />
                </div>
                <div className="recent-copy" style={{ minWidth: 160, flex: 1 }}>
                  <strong>{invoice.invoice_number} · {clientName}</strong>
                  <span>{invoice.due_date ? `${t('Due', 'Échéance', 'الاستحقاق')} ${formatDate(invoice.due_date, true)}` : t('No due date', 'Sans échéance', 'بلا تاريخ استحقاق')}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <StatusPill status={invoice.status} />
                  <strong style={{ fontSize: 13, minWidth: 90, textAlign: 'right' }}>{formatCurrency(balanceDue)}</strong>
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="button button-secondary"
                    style={{ fontSize: 11, padding: '6px 10px', color: '#1e7e4f', borderColor: '#b7e4c7' }}
                    aria-label={`WhatsApp reminder for ${invoice.invoice_number}`}
                  >
                    <Phone size={12} /> WhatsApp
                  </a>
                  <a
                    href={mailUrl}
                    className="button button-secondary"
                    style={{ fontSize: 11, padding: '6px 10px' }}
                    aria-label={`Email reminder for ${invoice.invoice_number}`}
                  >
                    <Mail size={12} /> Email
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    )}
    <div className="dashboard-grid">
      <section className="card"><div className="card-header"><div><h2 className="card-title">Cash flow</h2><p className="page-subtitle" style={{ marginTop: 4, fontSize: 10 }}>Paid invoices and recorded expenses · last 6 months</p></div><Link className="card-link" to="/app/analytics">View analytics</Link></div>
        {hasChartData ? <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 5, right: 17, left: -15, bottom: 0 }}><defs><linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#8d7cf1" stopOpacity={.2} /><stop offset="95%" stopColor="#8d7cf1" stopOpacity={0} /></linearGradient><linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#f59b64" stopOpacity={.16} /><stop offset="95%" stopColor="#f59b64" stopOpacity={0} /></linearGradient></defs><CartesianGrid vertical={false} /><XAxis dataKey="month" tickLine={false} axisLine={false} /><YAxis tickLine={false} axisLine={false} tickFormatter={(value) => formatCompactCurrency(Number(value), currency)} /><Tooltip formatter={(value) => formatCurrency(Number(value))} contentStyle={{ border: '1px solid #e8ebf1', borderRadius: 8, fontSize: 11 }} /><Area type="monotone" dataKey="income" name="Paid revenue" stroke="#725cea" fill="url(#incomeFill)" strokeWidth={2} /><Area type="monotone" dataKey="expenses" name="Expenses" stroke="#f59b64" fill="url(#expenseFill)" strokeWidth={2} /></AreaChart></ResponsiveContainer></div> : <ChartEmptyState onSeed={handleSeedSample} seeding={seeding} />}
      </section>
      <section className="card"><div className="card-header"><h2 className="card-title">Recent invoices</h2><Link className="card-link" to="/app/invoices">View all</Link></div><div className="recent-list">        {recentInvoices.length ? recentInvoices.map((invoice) => <div className="recent-row" key={invoice.id}><div className="recent-icon"><FileText size={14} /></div><div className="recent-copy"><strong>{invoice.invoice_number}</strong><span>{resolveClientName(invoice as Invoice & { client_name?: string | null }, clientsById, 'Unassigned client')}</span></div><div style={{ textAlign: 'right' }}><div className="recent-amount">{formatCurrency(getInvoiceAmount(invoice))}</div><div style={{ marginTop: 4 }}><StatusPill status={invoice.status} /></div></div></div>) : <div className="empty-state"><p>No invoices yet.</p><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}><Link className="card-link" to="/app/invoices">Add your first invoice</Link><button className="card-link" onClick={handleSeedSample} disabled={seeding} style={{ fontWeight: 600 }}>{seeding ? 'Loading…' : 'Explore with Sample Data'}</button></div></div>}</div></section>
    </div>
    <div className="dashboard-bottom">
      <section className="card"><div className="card-header"><h2 className="card-title">Latest orders</h2><Link className="card-link" to="/app/orders">View all</Link></div>        {orders.items.length ? <div className="table-scroll"><table><thead><tr><th>Order</th><th>Client</th><th>Status</th><th>Total</th></tr></thead><tbody>{orders.items.slice(0, 4).map((order) => <tr key={order.id}><td><div className="table-person"><span className="avatar" style={{ background: '#fff0e6', color: '#d9783c' }}><Package size={13} /></span><strong>{order.product}</strong></div></td><td>{resolveClientName(order as Order & { client_name?: string | null }, clientsById, '—')}</td><td><StatusPill status={order.status} /></td><td><strong>{formatCurrency(getOrderTotal(order))}</strong></td></tr>)}</tbody></table></div> : <div className="empty-state"><p>No orders yet.</p><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}><Link className="card-link" to="/app/orders">Add your first order</Link><button className="card-link" onClick={handleSeedSample} disabled={seeding} style={{ fontWeight: 600 }}>{seeding ? 'Loading…' : 'Explore with Sample Data'}</button></div></div>}</section>
      <section className="card"><div className="card-header"><h2 className="card-title">Recent activity</h2><Link className="card-link" to="/app/transactions">Transactions</Link></div><div className="recent-list">        {recentActivity.length ? recentActivity.map((item) => <div className="recent-row" key={item.id}><div className="recent-icon">{item.kind === 'client' ? <BriefcaseBusiness size={14} /> : item.kind === 'expense' ? <Receipt size={14} /> : item.kind === 'order' ? <Package size={14} /> : <FileText size={14} />}</div><div className="recent-copy"><strong>{item.title}</strong><span>{item.detail}</span></div><span style={{ fontSize: 9, color: '#a0a9b6', whiteSpace: 'nowrap' }}>{formatDate(item.createdAt, true)}</span></div>) : <div className="empty-state"><p>No activity yet.</p><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}><span style={{ fontSize: 10, color: '#9aa4b2' }}>New records will appear here.</span><button className="card-link" onClick={handleSeedSample} disabled={seeding} style={{ fontWeight: 600 }}>{seeding ? 'Loading…' : 'Explore with Sample Data'}</button></div></div>}</div></section>
    </div>
  </main>;
}

function ChartEmptyState({ onSeed, seeding }: { onSeed: () => void; seeding: boolean }) {
  return <div className="chart-empty-state"><div className="empty-icon"><Receipt size={18} /></div><strong>No data available yet</strong><p>Record paid invoices or expenses to see your cash flow.</p><button className="button button-primary" style={{ marginTop: 10, fontSize: 12 }} disabled={seeding} onClick={onSeed}>{seeding ? 'Loading…' : 'Load Sample Business Data'}</button></div>;
}
