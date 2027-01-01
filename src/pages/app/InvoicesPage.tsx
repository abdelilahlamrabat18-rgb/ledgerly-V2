import { FileText, Pencil, Plus, Search, Trash2, Download, ChevronDown, ChevronLeft, ChevronRight, Check, X, Save, Edit2, Phone, Mail, Printer } from 'lucide-react';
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
import { buildClientsMap, getInvoiceAmount, getInvoiceBalanceDue, resolveClientName } from '../../lib/finance';
import { toCSV, downloadCSV } from '../../lib/export';
import { buildWhatsAppReminderUrl, buildEmailReminderUrl } from '../../lib/whatsapp';
import { mergeBusinessProfile } from '../../lib/businessProfile';

type InvoiceForm = {
  invoice_number: string;
  client_id: string;
  amount: string;
  status: InvoiceStatus;
  issue_date: string;
  due_date: string;
  notes: string;
  tva_rate: TVARate | null;
  tva_amount: number | null;
  line_items: InvoiceLineItem[];
};

const emptyForm: InvoiceForm = {
  invoice_number: '',
  client_id: '',
  amount: '',
  status: 'pending',
  issue_date: today(),
  due_date: '',
  notes: '',
  tva_rate: null,
  tva_amount: null,
  line_items: [],
};

const STATUS_OPTIONS: InvoiceStatus[] = ['draft', 'pending', 'paid', 'overdue', 'cancelled'];
const PAGE_SIZE_OPTIONS = [25, 50, 100];

export function InvoicesPage() {
  const invoices = useEntity<Invoice>('invoices');
  const clients = useEntity<Client>('clients');
  const { user, profile } = useAuth();
  const { currency = 'USD', formatCurrency, language } = usePreferences();
  const sellerProfile = useMemo(
    () => mergeBusinessProfile(profile, user?.id, user?.email),
    [profile, user?.email, user?.id],
  );
  const clientsById = useMemo(() => buildClientsMap(clients.items), [clients.items]);
  const { toast } = useToast();

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [modal, setModal] = useState(false);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [form, setForm] = useState<InvoiceForm>(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [openStatusId, setOpenStatusId] = useState<string | null>(null);
  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<InvoiceForm>>({});
  // Print / reminder state
  const [printTarget, setPrintTarget] = useState<Invoice | null>(null);
  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  // Pagination state
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    if (!openStatusId && !showExportMenu) return;
    const handleOutsideClick = () => {
      setOpenStatusId(null);
      setShowExportMenu(false);
    };
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, [openStatusId, showExportMenu]);

  const getClientLabel = (invoice: Invoice, fallback = 'Unassigned client') =>
    resolveClientName(invoice as Invoice & { client_name?: string | null }, clientsById, fallback);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return invoices.items.filter((invoice) => {
      if (status !== 'all' && invoice.status !== status) return false;
      if (!q) return true;
      const clientLabel = resolveClientName(invoice as Invoice & { client_name?: string | null }, clientsById, '');
      const haystack = `${invoice.invoice_number} ${clientLabel} ${invoice.notes || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [clientsById, invoices.items, query, status]);

  // Keep page within valid range when filter/data changes.
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const pageEnd = Math.min(pageStart + pageSize, filtered.length);
  const pagedInvoices = useMemo(
    () => filtered.slice(pageStart, pageEnd),
    [filtered, pageEnd, pageStart],
  );

  useEffect(() => {
    setPage(1);
  }, [query, status, pageSize]);

  function openCreate() {
    setSelected(null);
    setForm({
      ...emptyForm,
      invoice_number: suggestNextInvoiceNumber(invoices.items),
      tva_rate: sellerProfile.tva_rate ?? null,
    });
    setModal(true);
  }

  function openEdit(invoice: Invoice) {
    setSelected(invoice);
    setForm({
      invoice_number: invoice.invoice_number,
      client_id: invoice.client_id || '',
      amount: String(getInvoiceAmount(invoice)),
      status: invoice.status,
      issue_date: invoice.issue_date,
      due_date: invoice.due_date || '',
      notes: invoice.notes || '',
      tva_rate: invoice.tva_rate ?? null,
      tva_amount: invoice.tva_amount ?? null,
      line_items: invoice.line_items || [],
    });
    setModal(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!form.invoice_number.trim()) {
      toast('Invoice number is required.', 'error');
      return;
    }
    const amount = validateAmount(form.amount);
    if (amount === null) {
      toast('Enter a valid invoice amount.', 'error');
      return;
    }
    setSaving(true);
    try {
      const { tva } = computeTVA(amount, form.tva_rate);
      const isPaid = form.status === 'paid';
      const payload = {
        invoice_number: form.invoice_number.trim(),
        client_id: form.client_id || null,
        amount,
        ...(isPaid ? { amount_paid: amount, balance_due: 0 } : {}),
        status: form.status,
        issue_date: form.issue_date,
        due_date: form.due_date || null,
        notes: form.notes || null,
        tva_rate: form.tva_rate,
        tva_amount: form.tva_amount ?? tva,
        line_items: form.line_items,
      };
      if (selected) {
        await invoices.update(selected.id, payload);
        toast('Invoice updated.');
      } else {
        await invoices.create({
          ...payload,
          amount_paid: isPaid ? amount : 0,
          balance_due: isPaid ? 0 : amount,
        });
        toast('Invoice added.');
      }
      setModal(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to save invoice.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await invoices.remove(deleteTarget.id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deleteTarget.id);
        return next;
      });
      toast('Invoice deleted.');
      setDeleteTarget(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to delete invoice.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function quickStatusChange(invoice: Invoice, newStatus: InvoiceStatus) {
    setOpenStatusId(null);
    if (invoice.status === newStatus) return;
    const amount = getInvoiceAmount(invoice);
    const patch: Record<string, unknown> = { status: newStatus };
    if (newStatus === 'paid') {
      patch.amount_paid = amount;
      patch.balance_due = 0;
    } else if (newStatus === 'pending' || newStatus === 'overdue' || newStatus === 'draft') {
      if (invoice.status === 'paid') {
        patch.amount_paid = 0;
        patch.balance_due = amount;
      }
    }
    try {
      await invoices.update(invoice.id, patch);
      toast(`Invoice marked as ${newStatus}.`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    }
  }

  function sendWhatsAppReminder(invoice: Invoice) {
    const fullClient = invoice.client_id ? clientsById.get(invoice.client_id) ?? null : null;
    const clientName = getClientLabel(invoice, 'Valued Client');
    const url = buildWhatsAppReminderUrl({
      phone: fullClient?.phone,
      language,
      clientName,
      invoiceNumber: invoice.invoice_number,
      balanceDue: getInvoiceBalanceDue(invoice),
      dueDate: invoice.due_date,
      currency,
      sellerName: sellerProfile.business_name,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
    toast('WhatsApp reminder opened.');
  }

  function sendEmailReminder(invoice: Invoice) {
    const fullClient = invoice.client_id ? clientsById.get(invoice.client_id) ?? null : null;
    const clientName = getClientLabel(invoice, 'Valued Client');
    const url = buildEmailReminderUrl({
      email: fullClient?.email,
      language,
      clientName,
      invoiceNumber: invoice.invoice_number,
      balanceDue: getInvoiceBalanceDue(invoice),
      dueDate: invoice.due_date,
      currency,
      sellerName: sellerProfile.business_name,
    });
    window.location.href = url;
    toast('Email reminder opened.');
  }

  function startInlineEdit(invoice: Invoice) {
    setOpenStatusId(null);
    setEditingId(invoice.id);
    setEditForm({
      invoice_number: invoice.invoice_number,
      client_id: invoice.client_id || '',
      amount: String(getInvoiceAmount(invoice)),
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
    if (amount === null) {
      toast('Enter a valid invoice amount.', 'error');
      return;
    }
    if (!editForm.invoice_number?.trim()) {
      toast('Invoice number is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const nextStatus = (editForm.status || invoice.status) as InvoiceStatus;
      const { tva } = computeTVA(amount, editForm.tva_rate ?? null);
      const payload: Record<string, unknown> = {
        invoice_number: editForm.invoice_number.trim(),
        client_id: editForm.client_id || null,
        amount,
        status: nextStatus,
        issue_date: editForm.issue_date,
        due_date: editForm.due_date || null,
        notes: editForm.notes || null,
        tva_rate: editForm.tva_rate ?? null,
        tva_amount: tva,
      };
      if (nextStatus === 'paid') {
        payload.amount_paid = amount;
        payload.balance_due = 0;
      } else if (nextStatus === 'cancelled') {
        payload.balance_due = 0;
      }
      await invoices.update(invoice.id, payload);
      toast('Invoice updated.');
      cancelInlineEdit();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to save invoice.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const exportCsvRows = (items: Invoice[], filename: string) => {
    const headers = [
      { key: 'invoice_number', label: 'Invoice Number' },
      { key: 'client', label: 'Client' },
      { key: 'status', label: 'Status' },
      { key: 'issue_date', label: 'Issue Date' },
      { key: 'due_date', label: 'Due Date' },
      { key: 'amount', label: 'Amount' },
      { key: 'balance_due', label: 'Balance Due' },
    ];
    const rows = items.map((inv) => ({
      invoice_number: inv.invoice_number,
      client: getClientLabel(inv, '—'),
      status: inv.status,
      issue_date: inv.issue_date,
      due_date: inv.due_date || '',
      amount: formatCurrency(getInvoiceAmount(inv)),
      balance_due: formatCurrency(getInvoiceBalanceDue(inv)),
    }));
    downloadCSV(toCSV(rows, headers), filename);
  };

  const handleExport = () => {
    exportCsvRows(filtered, `invoices-${today()}.csv`);
    setShowExportMenu(false);
  };

  async function handleBulkDelete() {
    setSaving(true);
    try {
      for (const id of selectedIds) await invoices.remove(id);
      toast('Selected invoices deleted.');
      setSelectedIds(new Set());
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to delete.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleBulkExport() {
    exportCsvRows(filtered.filter((i) => selectedIds.has(i.id)), `invoices-selected-${today()}.csv`);
    setShowExportMenu(false);
  }

  async function handleMarkAsPaid() {
    setSaving(true);
    try {
      for (const id of selectedIds) {
        const target = invoices.items.find((inv) => inv.id === id);
        const amount = getInvoiceAmount(target);
        await invoices.update(id, { status: 'paid', amount_paid: amount, balance_due: 0 });
      }
      toast('Selected invoices marked as paid.');
      setSelectedIds(new Set());
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to update.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const total = filtered.reduce((sum, invoice) => sum + getInvoiceAmount(invoice), 0);
  const allVisibleSelected = pagedInvoices.length > 0 && pagedInvoices.every((i) => selectedIds.has(i.id));

  return (
    <main className="page-wrap">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Money in</p>
          <h1 className="page-title">Invoices</h1>
          <p className="page-subtitle">Track what&apos;s been billed, paid, and still needs attention.</p>
        </div>
        <button className="button button-primary" onClick={openCreate}><Plus size={15} /> Add invoice</button>
      </div>
      {(invoices.error || clients.error) && (
        <PageError
          message={invoices.error || clients.error || ''}
          onRetry={() => { void invoices.refresh(); void clients.refresh(); }}
        />
      )}
      <section className="card table-card">
        <div className="table-toolbar">
          <div className="table-toolbar-left">
            <div className="inline-search">
              <Search size={14} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search invoices…" />
            </div>
            <select className="filter-select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="pending">Pending</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ color: '#9aa4b2', fontSize: 10 }}>
              {filtered.length} invoice{filtered.length === 1 ? '' : 's'} · {formatCurrency(total)}
            </span>
            <div style={{ position: 'relative' }}>
              <button
                className="button button-secondary"
                onClick={(e) => { e.stopPropagation(); setShowExportMenu((v) => !v); }}
              >
                <Download size={14} /> Export
              </button>
              {showExportMenu && (
                <div
                  className="export-dropdown"
                  onClick={(e) => e.stopPropagation()}
                  style={{ position: 'absolute', top: '100%', right: 0, marginTop: 6, background: '#fff', border: '1px solid #e8ebf1', borderRadius: 8, boxShadow: '0 8px 24px rgba(20,28,40,0.12)', zIndex: 50, minWidth: 200 }}
                >
                  <button
                    className="dropdown-item"
                    onClick={handleExport}
                    style={{ width: '100%', textAlign: 'left', padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: '#3d4852' }}
                  >
                    Export filtered (CSV)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        {selectedIds.size > 0 && (
          <div style={{ display: 'flex', gap: 8, padding: '10px 16px', alignItems: 'center', background: '#f8fafc', borderBottom: '1px solid #e8ebf1', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#3d4852', marginRight: 4 }}>{selectedIds.size} selected</span>
            <button className="button button-secondary" onClick={() => void handleMarkAsPaid()} disabled={saving}>Mark as Paid</button>
            <button className="button button-secondary" onClick={handleBulkExport}>Export CSV</button>
            <button
              className="button button-secondary"
              onClick={() => void handleBulkDelete()}
              disabled={saving}
              style={{ color: '#c53030', borderColor: '#f5c2c7' }}
            >
              Delete Selected ({selectedIds.size})
            </button>
            <button className="button button-ghost" onClick={() => setSelectedIds(new Set())} style={{ fontSize: 11 }}>Clear selection</button>
          </div>
        )}
        {invoices.loading ? (
          <LoadingState label="Loading invoices…" />
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><FileText size={19} /></div>
            <h3>{query || status !== 'all' ? 'No matching invoices' : 'No invoices yet'}</h3>
            <p>{query || status !== 'all' ? 'Try changing your search or filter.' : 'Add your first invoice to keep cash flow visible.'}</p>
            {!query && status === 'all' && <button className="button button-primary" onClick={openCreate}><Plus size={14} /> Add invoice</button>}
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 32 }}>
                      <input
                        type="checkbox"
                        aria-label="Select visible invoices"
                        checked={allVisibleSelected}
                        onChange={(e) => {
                          const next = new Set(selectedIds);
                          if (e.target.checked) pagedInvoices.forEach((i) => next.add(i.id));
                          else pagedInvoices.forEach((i) => next.delete(i.id));
                          setSelectedIds(next);
                        }}
                      />
                    </th>
                    <th>Invoice</th>
                    <th>Client</th>
                    <th>Issue date</th>
                    <th>Due date</th>
                    <th>Status</th>
                    <th>Amount</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pagedInvoices.map((invoice) => {
                    const isEditing = editingId === invoice.id;
                    const clientName = getClientLabel(invoice, 'Unassigned client');
                    const amount = getInvoiceAmount(invoice);
                    const balanceDue = getInvoiceBalanceDue(invoice);
                    const showBalanceHint = ['pending', 'overdue', 'sent'].includes(invoice.status) && balanceDue > 0 && balanceDue !== amount;
                    return (
                      <tr key={invoice.id} style={isEditing ? { background: '#f2fbf7' } : undefined}>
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
                                {STATUS_OPTIONS.map((s) => (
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
                                <button className="button button-primary" onClick={() => void saveInlineEdit(invoice)} disabled={saving} aria-label="Save inline edit">
                                  {saving ? <Save size={14} /> : <Check size={14} />}
                                </button>
                                <button className="button button-ghost" onClick={cancelInlineEdit} aria-label="Cancel"><X size={14} /></button>
                              </div>
                            </td>
                          </>
                        ) : (
                          <>
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`Select ${invoice.invoice_number}`}
                                checked={selectedIds.has(invoice.id)}
                                onChange={(e) => {
                                  const next = new Set(selectedIds);
                                  if (e.target.checked) next.add(invoice.id);
                                  else next.delete(invoice.id);
                                  setSelectedIds(next);
                                }}
                              />
                            </td>
                            <td><strong>{invoice.invoice_number}</strong></td>
                            <td>{clientName}</td>
                            <td>{formatDate(invoice.issue_date, true)}</td>
                            <td>{formatDate(invoice.due_date, true)}</td>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, position: 'relative' }}>
                                <StatusPill status={invoice.status} />
                                <button
                                  type="button"
                                  className="icon-button"
                                  aria-label="Change status"
                                  aria-expanded={openStatusId === invoice.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenStatusId((prev) => (prev === invoice.id ? null : invoice.id));
                                  }}
                                >
                                  <ChevronDown size={12} />
                                </button>
                                {openStatusId === invoice.id && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    style={{ position: 'absolute', top: '100%', left: 0, marginTop: 4, background: '#fff', border: '1px solid #e8ebf1', borderRadius: 6, boxShadow: '0 8px 24px rgba(20,28,40,0.12)', zIndex: 50, minWidth: 140 }}
                                  >
                                    {STATUS_OPTIONS.map((s) => (
                                      <button
                                        key={s}
                                        type="button"
                                        className="dropdown-item"
                                        onClick={() => void quickStatusChange(invoice, s)}
                                        style={{ width: '100%', textAlign: 'left', padding: '8px 12px', background: invoice.status === s ? '#f2fbf7' : 'none', border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: invoice.status === s ? 700 : 400, color: '#3d4852', borderTop: s === STATUS_OPTIONS[0] ? 'none' : '1px solid #f0f2f5' }}
                                      >
                                        {s.charAt(0).toUpperCase() + s.slice(1)}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </td>
                            <td>
                              <strong>{formatCurrency(amount)}</strong>
                              {showBalanceHint && (
                                <div style={{ fontSize: 10, color: '#c53030' }}>Due {formatCurrency(balanceDue)}</div>
                              )}
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 2 }}>
                                <button className="button button-ghost" onClick={() => startInlineEdit(invoice)} aria-label="Quick edit invoice" title="Quick edit row"><Edit2 size={14} /></button>
                                <button className="button button-ghost" onClick={() => openEdit(invoice)} aria-label="Edit invoice details" title="Edit details / line items"><Pencil size={14} /></button>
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
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 16px', borderTop: '1px solid #e8ebf1', flexWrap: 'wrap', fontSize: 12, color: '#64748b' }}>
              <div>
                Showing <strong>{pageStart + 1}–{pageEnd}</strong> of <strong>{filtered.length}</strong> invoice{filtered.length === 1 ? '' : 's'}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                  Rows
                  <select
                    className="filter-select"
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    style={{ padding: '4px 8px', fontSize: 11 }}
                  >
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={size}>{size}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  style={{ padding: '5px 8px' }}
                >
                  <ChevronLeft size={14} />
                </button>
                <span style={{ fontSize: 11, fontWeight: 600 }}>Page {currentPage} / {totalPages}</span>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                  style={{ padding: '5px 8px' }}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      {modal && (
        <InvoiceModal
          form={form}
          setForm={setForm}
          clients={clients.items}
          selected={Boolean(selected)}
          saving={saving}
          onClose={() => setModal(false)}
          onSubmit={save}
        />
      )}
      {deleteTarget && (
        <ConfirmDialog
          title="Delete this invoice?"
          message={`This will permanently remove ${deleteTarget.invoice_number} and cannot be undone.`}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => void confirmDelete()}
          loading={saving}
        />
      )}
      {printTarget && (
        <InvoicePrintModal
          invoice={printTarget}
          client={printTarget.client_id ? clientsById.get(printTarget.client_id) ?? null : null}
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

function InvoiceModal({
  form,
  setForm,
  clients,
  selected,
  saving,
  onClose,
  onSubmit,
}: {
  form: InvoiceForm;
  setForm: React.Dispatch<React.SetStateAction<InvoiceForm>>;
  clients: Client[];
  selected: boolean;
  saving: boolean;
  onClose: () => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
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
  let ht: number;
  let tva: number;
  let ttc: number;
  if (hasLineItems) {
    const calc = computeLineItemTotals(lineItems, rate);
    ht = calc.subtotal;
    tva = calc.tva;
    ttc = calc.total;
  } else if (amount !== null) {
    const result = computeTVA(amount, rate);
    ht = result.ht;
    tva = result.tva;
    ttc = result.ttc;
  } else {
    ht = 0;
    tva = 0;
    ttc = 0;
  }

  useEffect(() => {
    setForm((prev) => {
      const nextAmountStr = hasLineItems ? String(ht) : prev.amount;
      if (prev.tva_amount === tva && prev.amount === nextAmountStr) return prev;
      return { ...prev, tva_amount: tva, amount: nextAmountStr };
    });
  }, [hasLineItems, ht, setForm, tva]);

  const field = (key: keyof InvoiceForm, value: string | null) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const addLineItem = () => {
    const newItem: InvoiceLineItem = {
      id: `li-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      description: '',
      quantity: 1,
      unit_price: 0,
      line_total: 0,
    };
    const next = [...lineItems, newItem];
    setLineItems(next);
    setForm((prev) => ({ ...prev, line_items: next }));
  };

  const removeLineItem = (id: string) => {
    const next = lineItems.filter((item) => item.id !== id);
    setLineItems(next);
    setForm((prev) => ({ ...prev, line_items: next }));
  };

  const updateLineItemField = (id: string, key: 'description' | 'quantity' | 'unit_price', value: string | number) => {
    const nextItems = lineItems.map((item) => {
      if (item.id !== id) return item;
      const updated: InvoiceLineItem = { ...item, [key]: value } as InvoiceLineItem;
      if (key === 'quantity' || key === 'unit_price') {
        updated.line_total = Math.round(Number(updated.quantity || 0) * Number(updated.unit_price || 0) * 100) / 100;
      }
      return updated;
    });
    setLineItems(nextItems);
    setForm((prev) => ({ ...prev, line_items: nextItems }));
  };

  return (
    <Modal title={selected ? 'Edit invoice' : 'Add an invoice'} subtitle="Capture the details you need to get paid on time." onClose={onClose}>
      <form onSubmit={onSubmit}>
        <div className="form-grid">
          <label className="form-field"><span className="form-label">Invoice number <em>*</em></span><input className="form-input" required value={form.invoice_number} onChange={(e) => field('invoice_number', e.target.value)} /></label>
          <label className="form-field"><span className="form-label">Client</span><select className="form-select" value={form.client_id} onChange={(e) => field('client_id', e.target.value)}><option value="">Unassigned</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.company || client.name}</option>)}</select></label>

          <div className="form-field full">
            <span className="form-label">Line items</span>
            <div style={{ border: '1px solid #e8ebf1', borderRadius: 8, overflow: 'hidden', marginTop: 4 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #1a202c', background: '#f8fafc' }}>
                    <th style={{ textAlign: 'left', padding: '8px 10px', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Description', 'Description', 'وصف')}</th>
                    <th style={{ textAlign: 'right', padding: '8px 10px', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', whiteSpace: 'nowrap' }}>{t('Qty', 'Qté', 'الكمية')}</th>
                    <th style={{ textAlign: 'right', padding: '8px 10px', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', whiteSpace: 'nowrap' }}>{t('Unit price', 'Prix unitaire', 'سعر الوحدة')}</th>
                    <th style={{ textAlign: 'right', padding: '8px 10px', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', whiteSpace: 'nowrap' }}>{t('Line total', 'Total de ligne', 'إجمالي السطر')}</th>
                    <th style={{ padding: '8px 6px' }} />
                  </tr>
                </thead>
                <tbody>
                  {lineItems.map((item) => (
                    <tr key={item.id} style={{ borderBottom: '1px solid #e8ebf1' }}>
                      <td style={{ padding: '10px', verticalAlign: 'top' }}>
                        <input className="form-input" value={item.description} onChange={(e) => updateLineItemField(item.id, 'description', e.target.value)} placeholder="Service or product…" />
                      </td>
                      <td style={{ padding: '10px', verticalAlign: 'top', textAlign: 'right' }}>
                        <input className="form-input" type="number" min="0" step="1" value={String(item.quantity)} onChange={(e) => updateLineItemField(item.id, 'quantity', e.target.value)} placeholder="1" style={{ width: 70 }} />
                      </td>
                      <td style={{ padding: '10px', verticalAlign: 'top', textAlign: 'right' }}>
                        <input className="form-input" type="number" min="0" step="0.01" value={String(item.unit_price)} onChange={(e) => updateLineItemField(item.id, 'unit_price', e.target.value)} placeholder="0.00" style={{ width: 100 }} />
                      </td>
                      <td style={{ padding: '10px', verticalAlign: 'top', textAlign: 'right', fontWeight: 600 }}>{formatCurrency(item.line_total)}</td>
                      <td style={{ padding: '10px', verticalAlign: 'top', textAlign: 'right' }}>
                        <button type="button" className="button button-ghost" onClick={() => removeLineItem(item.id)} style={{ padding: 4, fontSize: 10 }} aria-label="Remove line item"><X size={12} /></button>
                      </td>
                    </tr>
                  ))}
                  {lineItems.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ padding: 20, textAlign: 'center', color: '#9aa4b2', fontSize: 11 }}>{t('No line items added yet. Add items below.', 'Aucune ligne ajoutée. Ajoutez des articles ci-dessous.', 'لم تتم إضافة أي عناصر بعد. أضف العناصر أدناه.')}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <button type="button" className="button button-secondary" onClick={addLineItem} style={{ marginTop: 8, width: '100%', fontSize: 11, padding: '6px 12px' }}>
              <Plus size={12} style={{ marginRight: 6 }} />{t('Add line item', 'Ajouter une ligne', 'إضافة بند')}
            </button>
          </div>

          <label className="form-field">
            <span className="form-label">{hasLineItems ? 'Amount (HT) — computed from line items' : <>Amount (HT) <em>*</em></>}</span>
            <input
              className="form-input"
              min="0"
              step="0.01"
              type="number"
              value={form.amount}
              onChange={(e) => { setLineItems([]); setForm((prev) => ({ ...prev, amount: e.target.value, line_items: [] })); }}
              placeholder="0.00"
            />
          </label>
          <label className="form-field">
            <span className="form-label">TVA rate</span>
            <select className="form-select" value={form.tva_rate || ''} onChange={(e) => field('tva_rate', (e.target.value || null) as TVARate | null)}>
              <option value="">None</option>
              {TVA_RATES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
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
          <label className="form-field full"><span className="form-label">Notes</span><textarea className="form-textarea" value={form.notes} onChange={(e) => field('notes', e.target.value)} placeholder="Payment terms or context…" /></label>
        </div>
        <div className="form-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>Cancel</button>
          <button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : selected ? 'Save changes' : 'Add invoice'}</button>
        </div>
      </form>
    </Modal>
  );
}
