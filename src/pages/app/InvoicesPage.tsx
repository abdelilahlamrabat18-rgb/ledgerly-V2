import { FileText, Pencil, Plus, Search, Trash2, Download, ChevronDown, ChevronUp, Check, X, Calendar, DollarSign, User, Save, Edit2, Phone, Mail, Printer } from 'lucide-react';
import { useMemo, useState, useEffect } from 'react';
import { ConfirmDialog } from '../../components/shared/ConfirmDialog';
import { LoadingState } from '../../components/shared/LoadingState';
import { Modal } from '../../components/shared/Modal';
import { InvoicePrintModal } from '../../components/shared/InvoicePrintModal';
import { PageError } from '../../components/shared/PageError';
import { StatusPill } from '../../components/shared/StatusPill';
import { useEntity } from '../../hooks/useBusinessData';
import { useAuth } from '../../context/AuthContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useToast } from '../../context/ToastContext';
import type { Client, Invoice, InvoiceLineItem, InvoiceStatus, TVARate } from '../../types';
import { formatDate, today, validateAmount } from '../../lib/utils';
import { suggestNextInvoiceNumber, TVA_RATES, computeLineItemTotals, computeTVA } from '../../lib/tva';
import { toCSV, downloadCSV } from '../../lib/export';
import { buildWhatsAppReminderUrl, buildEmailReminderUrl } from '../../lib/whatsapp';
import { mergeBusinessProfile } from '../../lib/businessProfile';

type InvoiceForm = { invoice_number: string; client_id: string; amount: string; status: InvoiceStatus; issue_date: string; due_date: string; notes: string; tva_rate: TVARate | null; tva_amount: number | null; line_items: InvoiceLineItem[] };
const emptyForm: InvoiceForm = { invoice_number: '', client_id: '', amount: '', status: 'pending', issue_date: today(), due_date: '', notes: '', tva_rate: null, tva_amount: null, line_items: [] };

export function InvoicesPage() {
  const invoices = useEntity<Invoice>('invoices');
  const clients = useEntity<Client>('clients');
  const { user, profile } = useAuth();
  const { currency = 'USD', formatCurrency, language } = usePreferences();
  const sellerProfile = useMemo(
    () => mergeBusinessProfile(profile, user?.id, user?.email),
    [profile, user?.email, user?.id],
  );
  const { toast } = useToast();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [modal, setModal] = useState(false);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [form, setForm] = useState<InvoiceForm>(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<InvoiceForm>>({});
  // WhatsApp reminder / print state
  const [printTarget, setPrintTarget] = useState<Invoice | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => invoices.items.filter((invoice) => (status === 'all' || invoice.status === status) && `${invoice.invoice_number} ${invoice.client?.name || ''} ${invoice.client?.company || ''}`.toLowerCase().includes(query.toLowerCase())), [invoices.items, query, status]);

function openCreate() { setSelected(null); setForm({ ...emptyForm, invoice_number: suggestNextInvoiceNumber(invoices.items), tva_rate: sellerProfile.tva_rate ?? null }); setModal(true); }
function openEdit(invoice: Invoice) { setSelected(invoice); setForm({ invoice_number: invoice.invoice_number, client_id: invoice.client_id || '', amount: String(invoice.amount), status: invoice.status, issue_date: invoice.issue_date, due_date: invoice.due_date || '', notes: invoice.notes || '', tva_rate: invoice.tva_rate ?? null, tva_amount: invoice.tva_amount ?? null, line_items: invoice.line_items || [] }); setModal(true); }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!form.invoice_number.trim()) { toast('Invoice number is required.', 'error'); return; }
    const amount = validateAmount(form.amount);
    if (amount === null) { toast('Enter a valid invoice amount.', 'error'); return; }
    setSaving(true);
    try {
      const payload = { ...form, amount, client_id: form.client_id || null, due_date: form.due_date || null, tva_rate: form.tva_rate, tva_amount: form.tva_amount, line_items: form.line_items };
      if (selected) { await invoices.update(selected.id, payload); toast('Invoice updated.'); }
      else { await invoices.create(payload); toast('Invoice added.'); }
      setModal(false);
    } catch (err) { toast(err instanceof Error ? err.message : 'Unable to save invoice.', 'error'); }
    finally { setSaving(false); }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    try { await invoices.remove(deleteTarget.id); toast('Invoice deleted.'); setDeleteTarget(null); }
    catch (err) { toast(err instanceof Error ? err.message : 'Unable to delete invoice.', 'error'); }
    finally { setSaving(false); }
  }

  async function quickStatusChange(invoice: Invoice, newStatus: InvoiceStatus) {
    if (invoice.status === newStatus) return;
    try { await invoices.update(invoice.id, { status: newStatus }); toast(`Invoice marked as ${newStatus}.`); }
    catch (err) { toast(err instanceof Error ? err.message : 'Failed to update status.'); }
  }

  function sendWhatsAppReminder(invoice: Invoice) {
    const fullClient = clients.items.find((c) => c.id === invoice.client_id) ?? null;
    const clientName = fullClient?.company || fullClient?.name || invoice.client?.company || invoice.client?.name || 'Valued Client';
    const url = buildWhatsAppReminderUrl({
      phone: fullClient?.phone,
      language,
      clientName,
      invoiceNumber: invoice.invoice_number,
      balanceDue: invoice.balance_due ?? invoice.amount,
      dueDate: invoice.due_date,
      currency,
      sellerName: sellerProfile.business_name,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
    toast('WhatsApp reminder opened.');
  }

  function sendEmailReminder(invoice: Invoice) {
    const fullClient = clients.items.find((c) => c.id === invoice.client_id) ?? null;
    const clientName = fullClient?.company || fullClient?.name || invoice.client?.company || invoice.client?.name || 'Valued Client';
    const url = buildEmailReminderUrl({
      email: fullClient?.email,
      language,
      clientName,
      invoiceNumber: invoice.invoice_number,
      balanceDue: invoice.balance_due ?? invoice.amount,
      dueDate: invoice.due_date,
      currency,
      sellerName: sellerProfile.business_name,
    });
    window.location.href = url;
    toast('Email reminder opened.');
  }

  // Inline edit functions
  function startInlineEdit(invoice: Invoice) {
    setEditingId(invoice.id);
    setEditForm({
      invoice_number: invoice.invoice_number,
      client_id: invoice.client_id || '',
      amount: String(invoice.amount),
      status: invoice.status,
      issue_date: invoice.issue_date,
      due_date: invoice.due_date || '',
      notes: invoice.notes || '',
      tva_rate: invoice.tva_rate ?? null,
    });
  }

  function cancelInlineEdit() {
    setEditingId(null);
    setEditForm({});
  }

  async function saveInlineEdit(invoice: Invoice) {
    if (saving) return;
    const amount = validateAmount(editForm.amount || '');
    if (amount === null) { toast('Enter a valid invoice amount.', 'error'); return; }
    if (!editForm.invoice_number?.trim()) { toast('Invoice number is required.', 'error'); return; }
    setSaving(true);
    try {
      const payload = { 
        invoice_number: editForm.invoice_number,
        client_id: editForm.client_id || null,
        amount,
        status: editForm.status as InvoiceStatus,
        issue_date: editForm.issue_date,
        due_date: editForm.due_date || null,
        notes: editForm.notes || '',
        tva_rate: editForm.tva_rate ?? null,
      };
      await invoices.update(invoice.id, payload);
      toast('Invoice updated.');
      cancelInlineEdit();
    } catch (err) { toast(err instanceof Error ? err.message : 'Unable to save invoice.', 'error'); }
    finally { setSaving(false); }
  }

  const handleExport = () => {
    const headers = [
      { key: 'invoice_number', label: 'Invoice Number' },
      { key: 'client', label: 'Client' },
      { key: 'status', label: 'Status' },
      { key: 'issue_date', label: 'Issue Date' },
      { key: 'due_date', label: 'Due Date' },
      { key: 'amount', label: 'Amount' },
    ];
    const rows = filtered.map((inv) => ({
      invoice_number: inv.invoice_number,
      client: inv.client?.company || inv.client?.name || 'â€”',
      status: inv.status,
      issue_date: inv.issue_date,
      due_date: inv.due_date || '',
      amount: formatCurrency(inv.amount),
    }));
    downloadCSV(toCSV(rows, headers), `invoices-${today()}.csv`);
    setShowExportMenu(false);
  };

  async function handleBulkDelete() {
    setSaving(true);
    try { for (const id of selectedIds) await invoices.remove(id); toast('Selected invoices deleted.'); setSelectedIds(new Set()); }
    catch (err) { toast(err instanceof Error ? err.message : 'Unable to delete.', 'error'); }
    finally { setSaving(false); }
  }
  function handleBulkExport() {
    const rows = filtered.filter((i) => selectedIds.has(i.id)).map((inv) => ({ invoice_number: inv.invoice_number, client: inv.client?.company || inv.client?.name || 'â€”', status: inv.status, issue_date: inv.issue_date, due_date: inv.due_date || '', amount: formatCurrency(inv.amount) }));
    const headers = [{ key: 'invoice_number', label: 'Invoice Number' }, { key: 'client', label: 'Client' }, { key: 'status', label: 'Status' }, { key: 'issue_date', label: 'Issue Date' }, { key: 'due_date', label: 'Due Date' }, { key: 'amount', label: 'Amount' }];
    downloadCSV(toCSV(rows, headers), `invoices-selected-${today()}.csv`);
  }
  async function handleMarkAsPaid() {
    setSaving(true);
    try { for (const id of selectedIds) await invoices.update(id, { status: 'paid' }); toast('Selected invoices marked as paid.'); setSelectedIds(new Set()); }
    catch (err) { toast(err instanceof Error ? err.message : 'Unable to update.', 'error'); }
    finally { setSaving(false); }
  }
  const total = filtered.reduce((sum, invoice) => sum + Number(invoice.amount), 0);
  const statusOptions: InvoiceStatus[] = ['draft', 'pending', 'paid', 'overdue', 'cancelled'];

  return (
    <main className="page-wrap">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Money in</p>
          <h1 className="page-title">Invoices</h1>
          <p className="page-subtitle">Track what's been billed, paid, and still needs attention.</p>
        </div>
        <button className="button button-primary" onClick={openCreate}><Plus size={15} /> Add invoice</button>
      </div>
      {(invoices.error || clients.error) && <PageError message={invoices.error || clients.error || ''} onRetry={() => { void invoices.refresh(); void clients.refresh(); }} />}
      <section className="card table-card">
        <div className="table-toolbar">
          <div className="table-toolbar-left">
            <div className="inline-search"><Search size={14} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search invoicesâ€¦" /></div>
            <select className="filter-select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="pending">Pending</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ color: '#9aa4b2', fontSize: 10 }}>{formatCurrency(total)} shown</span>
            <div style={{ position: 'relative' }}>
              <button className="button button-secondary" onClick={() => setShowExportMenu(!showExportMenu)}><Download size={14} /> Export</button>
              {showExportMenu && <div className="export-dropdown" style={{ position: 'absolute', top: '100%', right: 0, marginTop: 6, background: '#fff', border: '1px solid #e8ebf1', borderRadius: 8, boxShadow: '0 8px 24px rgba(20,28,40,0.12)', zIndex: 50, minWidth: 200 }}>
                <button className="dropdown-item" onClick={handleExport} style={{ width: '100%', textAlign: 'left', padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: '#3d4852' }}>Export filtered (CSV)</button>
              </div>}
            </div>
          </div>
        </div>
        {selectedIds.size > 0 && (
          <div style={{ display: 'flex', gap: 8, padding: 8 }}>
            <button className="button button-danger" onClick={() => void handleBulkDelete()} disabled={saving}>Delete Selected ({selectedIds.size})</button>
            <button className="button button-secondary" onClick={handleBulkExport}>Export CSV</button>
            <button className="button button-secondary" onClick={() => void handleMarkAsPaid()} disabled={saving}>Mark as Paid</button>
          </div>
        )}
        {invoices.loading ? <LoadingState label="Loading invoicesâ€¦" /> : filtered.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><FileText size={19} /></div>
            <h3>{query || status !== 'all' ? 'No matching invoices' : 'No invoices yet'}</h3>
            <p>{query || status !== 'all' ? 'Try changing your search or filter.' : 'Add your first invoice to keep cash flow visible.'}</p>
            {!query && status === 'all' && <button className="button button-primary" onClick={openCreate}><Plus size={14} /> Add invoice</button>}
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr><th><input type="checkbox" checked={filtered.length > 0 && filtered.every((i) => selectedIds.has(i.id))} onChange={(e) => { const next = new Set(selectedIds); if (e.target.checked) filtered.forEach((i) => next.add(i.id)); else filtered.forEach((i) => next.delete(i.id)); setSelectedIds(next); }} /></th><th>Invoice</th><th>Client</th><th>Issue date</th><th>Due date</th><th>Status</th><th>Amount</th><th /></tr>
              </thead>
              <tbody>
                {filtered.map((invoice) => {
                  const isEditing = editingId === invoice.id;
                  const clientName = invoice.client?.company || invoice.client?.name || clients.items.find((client) => client.id === invoice.client_id)?.company || clients.items.find((client) => client.id === invoice.client_id)?.name || 'Unassigned';
                  return (
                     <tr key={invoice.id} style={isEditing ? { background: '#f2fbf7' } : {}}>
                       {isEditing ? (
                         <>
                           <td />
                          <td>
                            <input
                              className="form-input"
                              value={editForm.invoice_number || ''}
                              onChange={(e) => setEditForm({ ...editForm, invoice_number: e.target.value })}
                              autoFocus
                            />
                          </td>
                          <td>
                            <select
                              className="form-select"
                              value={editForm.client_id || ''}
                              onChange={(e) => setEditForm({ ...editForm, client_id: e.target.value })}
                            >
                              <option value="">Unassigned</option>
                              {clients.items.map((client) => (
                                <option key={client.id} value={client.id}>{client.company || client.name}</option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <input
                              className="form-input"
                              type="date"
                              value={editForm.issue_date || ''}
                              onChange={(e) => setEditForm({ ...editForm, issue_date: e.target.value })}
                            />
                          </td>
                          <td>
                            <input
                              className="form-input"
                              type="date"
                              value={editForm.due_date || ''}
                              onChange={(e) => setEditForm({ ...editForm, due_date: e.target.value })}
                            />
                          </td>
                          <td>
                            <select
                              className="form-select"
                              value={editForm.status || 'pending'}
                              onChange={(e) => setEditForm({ ...editForm, status: e.target.value as InvoiceStatus })}
                            >
                              {statusOptions.map((s) => (
                                <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <input
                              className="form-input"
                              type="number"
                              min="0"
                              step="0.01"
                              value={editForm.amount || ''}
                              onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })}
                              placeholder="0.00"
                            />
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button className="button button-primary" onClick={() => saveInlineEdit(invoice)} disabled={saving}>
                                {saving ? <Save size={14} /> : <Check size={14} />}
                              </button>
                              <button className="button button-ghost" onClick={cancelInlineEdit} aria-label="Cancel"><X size={14} /></button>
                            </div>
                          </td>
                        </>
                       ) : (
                         <>
                           <td><input type="checkbox" checked={selectedIds.has(invoice.id)} onChange={(e) => { const next = new Set(selectedIds); if (e.target.checked) next.add(invoice.id); else next.delete(invoice.id); setSelectedIds(next); }} /></td>
                           <td><strong>{invoice.invoice_number}</strong></td>
                          <td>{clientName}</td>
                          <td>{formatDate(invoice.issue_date, true)}</td>
                          <td>{formatDate(invoice.due_date, true)}</td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <StatusPill status={invoice.status} />
                              <div style={{ position: 'relative' }}>
                                <button className="icon-button" aria-label="Change status" onClick={(e) => { e.stopPropagation(); }}><ChevronDown size={12} /></button>
                                <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: 4, background: '#fff', border: '1px solid #e8ebf1', borderRadius: 6, boxShadow: '0 8px 24px rgba(20,28,40,0.12)', zIndex: 50, minWidth: 140 }}>
                                  {statusOptions.map((s) => (
                                    <button key={s} className="dropdown-item" onClick={(e) => { e.stopPropagation(); quickStatusChange(invoice, s); }} style={{ width: '100%', textAlign: 'left', padding: '8px 12px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: '#3d4852', borderTop: s === statusOptions[0] ? 'none' : '1px solid #f0f2f5' }}>
                                      {s.charAt(0).toUpperCase() + s.slice(1)}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td><strong>{formatCurrency(invoice.amount)}</strong></td>
                          <td>
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button className="button button-ghost" onClick={() => startInlineEdit(invoice)} aria-label="Edit invoice" title="Edit invoice"><Edit2 size={14} /></button>
                              {['pending', 'overdue', 'sent'].includes(invoice.status) && (
                                <>
                                  <button className="button button-ghost" onClick={() => sendWhatsAppReminder(invoice)} aria-label="Send WhatsApp reminder" title="WhatsApp reminder" style={{ color: '#1e7e4f' }}><Phone size={14} /></button>
                                  <button className="button button-ghost" onClick={() => sendEmailReminder(invoice)} aria-label="Send email reminder" title="Email reminder"><Mail size={14} /></button>
                                 </>
                               )}
                              <button className="button button-ghost" onClick={() => { setPrintTarget(invoice); }} aria-label="Download PDF / Print invoice" title="Download PDF / Print (Invoice or Devis)"><Printer size={14} /></button>
                              <button className="button button-ghost" onClick={() => { setDeleteTarget(invoice); }} aria-label="Delete invoice" title="Delete invoice"><Trash2 size={14} /></button>
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {modal && <InvoiceModal form={form} setForm={setForm} clients={clients.items} selected={Boolean(selected)} saving={saving} onClose={() => setModal(false)} onSubmit={save} />}
      {deleteTarget && <ConfirmDialog title="Delete this invoice?" message={`This will permanently remove ${deleteTarget.invoice_number} and cannot be undone.`} onClose={() => setDeleteTarget(null)} onConfirm={() => void confirmDelete()} loading={saving} />}
      {printTarget && (
        <InvoicePrintModal
          invoice={printTarget}
          client={clients.items.find((c) => c.id === printTarget.client_id) ?? null}
          seller={{
            name: sellerProfile.business_name,
            logo_url: sellerProfile.logo_url,
            address: sellerProfile.address,
            phone: sellerProfile.phone,
            email: sellerProfile.email,
            ice: profile?.ice ?? sellerProfile.ice,
            if: profile?.if ?? profile?.tax_id ?? sellerProfile.if_number,
            rc: profile?.rc ?? sellerProfile.rc,
          }}
          onClose={() => setPrintTarget(null)}
        />
      )}
    </main>
  );
}

function InvoiceModal({ form, setForm, clients, selected, saving, onClose, onSubmit }: { form: InvoiceForm; setForm: (form: InvoiceForm) => void; clients: Client[]; selected: boolean; saving: boolean; onClose: () => void; onSubmit: (event: React.FormEvent) => void }) {
  const { formatCurrency, language } = usePreferences();
  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>(form.line_items || []);

  useEffect(() => {
    setLineItems(form.line_items || []);
  }, [form.line_items]);

  const amount = validateAmount(form.amount);
  const rate = form.tva_rate;
  const hasLineItems = lineItems.length > 0;
  let ht: number, tva: number, ttc: number;
  let subtotal = 0;
  if (hasLineItems) {
    const calc = computeLineItemTotals(lineItems, rate);
    ht = calc.subtotal;
    tva = calc.tva;
    ttc = calc.total;
    subtotal = calc.subtotal;
  } else if (amount !== null) {
    const result = computeTVA(amount, rate);
    ht = result.ht;
    tva = result.tva;
    ttc = result.ttc;
  } else {
    ht = 0; tva = 0; ttc = 0;
  }

  useEffect(() => {
    if (amount !== null && tva !== (form.tva_amount ?? 0)) {
      setForm({ ...form, tva_amount: tva });
    }
    if (hasLineItems && subtotal !== (amount !== null ? amount : null)) {
      setForm({ ...form, amount: String(subtotal) });
    }
  }, [amount, tva, form.tva_amount, form, hasLineItems, subtotal, lineItems.length]);

  const field = (key: keyof InvoiceForm, value: string | null) => setForm({ ...form, [key]: value });

  const addLineItem = () => {
    const newItem: InvoiceLineItem = { id: `li-${Date.now()}`, description: '', quantity: 1, unit_price: 0, line_total: 0 };
    const next = [...lineItems, newItem];
    setLineItems(next);
    setForm({ ...form, line_items: next });
  };

  const removeLineItem = (id: string) => {
    const next = lineItems.filter((item) => item.id !== id);
    setLineItems(next);
    setForm({ ...form, line_items: next });
  };

  const updateLineItemField = (id: string, key: 'description' | 'quantity' | 'unit_price', value: string | number) => {
    const next = lineItems.map((item) => {
      if (item.id !== id) return item;
      const updated: InvoiceLineItem = { ...item, [key]: value };
      if (key === 'quantity' || key === 'unit_price') {
        updated.line_total = Math.round(Number(updated.quantity) * Number(updated.unit_price) * 100) / 100;
      }
      return updated;
    });
    setLineItems(next);
    setForm({ ...form, line_items: next });
  };

  return (
    <Modal title={selected ? 'Edit invoice' : 'Add an invoice'} subtitle="Capture the details you need to get paid on time." onClose={onClose}>
      <form onSubmit={onSubmit}>
        <div className="form-grid">
          <label className="form-field"><span className="form-label">Invoice number <em>*</em></span><input className="form-input" required value={form.invoice_number} onChange={(e) => field('invoice_number', e.target.value)} /></label>
          <label className="form-field"><span className="form-label">Client</span><select className="form-select" value={form.client_id} onChange={(e) => field('client_id', e.target.value)}><option value="">Unassigned</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.company || client.name}</option>)}</select></label>

          <div className="form-field full">
            <span className="form-label">Line items <em>*</em></span>
            <div style={{ border: '1px solid #e8ebf1', borderRadius: 8, overflow: 'hidden', marginTop: 4 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #1a202c', background: '#f8fafc' }}>
                    <th style={{ textAlign: 'left', padding: '8px 10px', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Description', 'Description', 'ÙˆØµÙ')}</th>
                    <th style={{ textAlign: 'right', padding: '8px 10px', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', whiteSpace: 'nowrap' }}>{t('Qty', 'QtÃ©', 'Ø§Ù„ÙƒÙ…ÙŠØ©')}</th>
                    <th style={{ textAlign: 'right', padding: '8px 10px', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', whiteSpace: 'nowrap' }}>{t('Unit price', 'Prix unitaire', 'Ø³Ø¹Ø± Ø§Ù„ÙˆØ­Ø¯Ø©')}</th>
                    <th style={{ textAlign: 'right', padding: '8px 10px', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', whiteSpace: 'nowrap' }}>{t('Line total', 'Total de ligne', 'Ø§Ù„Ù…Ø¬Ù…ÙˆØ¹ Ø§Ù„ÙØ±Ø¹ÙŠ Ù„Ù„Ø³Ø·Ø±')}</th>
                    <th style={{ padding: '8px 6px', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {lineItems.map((item) => (
                    <tr key={item.id} style={{ borderBottom: '1px solid #e8ebf1' }}>
                      <td style={{ padding: '10px', verticalAlign: 'top' }}>
                        <input className="form-input" value={item.description} onChange={(e) => updateLineItemField(item.id, 'description', e.target.value)} placeholder="Service or productâ€¦" />
                      </td>
                      <td style={{ padding: '10px', verticalAlign: 'top', textAlign: 'right' }}>
                        <input className="form-input" type="number" min="0" step="1" value={String(item.quantity)} onChange={(e) => updateLineItemField(item.id, 'quantity', e.target.value)} placeholder="1" style={{ width: 70 }} />
                      </td>
                      <td style={{ padding: '10px', verticalAlign: 'top', textAlign: 'right' }}>
                        <input className="form-input" type="number" min="0" step="0.01" value={String(item.unit_price)} onChange={(e) => updateLineItemField(item.id, 'unit_price', e.target.value)} placeholder="0.00" style={{ width: 100 }} />
                      </td>
                      <td style={{ padding: '10px', verticalAlign: 'top', textAlign: 'right', fontWeight: 600 }}>{formatCurrency(item.line_total)}</td>
                      <td style={{ padding: '10px', verticalAlign: 'top', textAlign: 'right' }}>
                        <button type="button" className="button button-ghost" onClick={() => removeLineItem(item.id)} style={{ padding: 4, fontSize: 10 }}><X size={12} /></button>
                      </td>
                    </tr>
                  ))}
                  {lineItems.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ padding: 20, textAlign: 'center', color: '#9aa4b2', fontSize: 11 }}>{t('No line items added yet. Add items below.', 'Aucune ligne ajoutÃ©e. Ajoutez des articles ci-dessous.', 'Ù„Ù… ØªØªÙ… Ø¥Ø¶Ø§ÙØ© Ø£ÙŠ Ø¹Ù†Ø§ØµØ± Ø¨Ø¹Ø¯. Ø£Ø¶Ù Ø§Ù„Ø¹Ù†Ø§ØµØ± Ø£Ø¯Ù†Ø§Ù‡.')}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <button type="button" className="button button-secondary" onClick={addLineItem} style={{ marginTop: 8, width: '100%', fontSize: 11, padding: '6px 12px' }}><Plus size={12} style={{ marginRight: 6 }} />{t('Add line item', 'Ajouter une ligne', 'Ø¥Ø¶Ø§ÙØ© Ø¨Ù†Ø¯')}</button>
          </div>

          <label className="form-field"><span className="form-label">{hasLineItems ? 'Amount (HT) â€” computed from line items' : 'Amount (HT) <em>*</em>'}</span><input className="form-input" min="0" step="0.01" type="number" value={form.amount} onChange={(e) => { field('amount', e.target.value); setLineItems([]); setForm({ ...form, line_items: [] }); }} placeholder="0.00" /></label>
          <label className="form-field"><span className="form-label">TVA rate</span><select className="form-select" value={form.tva_rate || ''} onChange={(e) => field('tva_rate', (e.target.value || null) as TVARate | null)}><option value="">None</option>{TVA_RATES.map((rate) => <option key={rate} value={rate}>{rate}</option>)}</select></label>
          <div className="form-field full" style={{ background: '#f2fbf7', border: '1px solid #e8f4ee', borderRadius: 8, padding: 12, marginTop: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, fontSize: 12, color: '#556274' }}>
              <div><div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>Subtotal (HT)</div><div style={{ fontWeight: 700 }}>{formatCurrency(ht)}</div></div>
              <div><div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>TVA</div><div style={{ fontWeight: 700 }}>{formatCurrency(tva)}</div></div>
              <div><div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>Total (TTC)</div><div style={{ fontWeight: 800, color: '#1e4d36' }}>{formatCurrency(ttc)}</div></div>
            </div>
          </div>
          <label className="form-field"><span className="form-label">Status</span><select className="form-select" value={form.status} onChange={(e) => field('status', e.target.value as InvoiceStatus)}><option value="draft">Draft</option><option value="pending">Pending</option><option value="paid">Paid</option><option value="overdue">Overdue</option><option value="cancelled">Cancelled</option></select></label>
          <label className="form-field"><span className="form-label">Issue date <em>*</em></span><input className="form-input" required type="date" value={form.issue_date} onChange={(e) => field('issue_date', e.target.value)} /></label>
          <label className="form-field"><span className="form-label">Due date</span><input className="form-input" type="date" value={form.due_date} onChange={(e) => field('due_date', e.target.value)} /></label>
          <label className="form-field full"><span className="form-label">Notes</span><textarea className="form-textarea" value={form.notes} onChange={(e) => field('notes', e.target.value)} placeholder="Payment terms or contextâ€¦" /></label>
        </div>
        <div className="form-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? 'Savingâ€¦' : selected ? 'Save changes' : 'Add invoice'}</button></div>
      </form>
    </Modal>
  );
}
