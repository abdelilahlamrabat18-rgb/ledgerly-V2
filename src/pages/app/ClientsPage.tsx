import { Mail, MoreHorizontal, Pencil, Phone, Plus, Search, Trash2, UserRound, Download, Check, X, Save, Edit2, Printer } from 'lucide-react';
import { useMemo, useState, useEffect } from 'react';
import { ConfirmDialog } from '../../components/shared/ConfirmDialog';
import { LoadingState } from '../../components/shared/LoadingState';
import { Modal } from '../../components/shared/Modal';
import { PageError } from '../../components/shared/PageError';
import { useEntity } from '../../hooks/useBusinessData';
import { usePreferences } from '../../context/PreferencesContext';
import { useToast } from '../../context/ToastContext';
import type { Client, Invoice } from '../../types';
import { formatDate, initials, today } from '../../lib/utils';
import { toCSV, downloadCSV } from '../../lib/export';
import { computeTVA } from '../../lib/tva';

type ClientForm = { name: string; email: string; phone: string; company: string; address: string; notes: string };
const emptyForm: ClientForm = { name: '', email: '', phone: '', company: '', address: '', notes: '' };

export function ClientsPage() {
  const { items, loading, error, create, update, remove, refresh } = useEntity<Client>('clients');
  const { items: allInvoices, loading: invoicesLoading } = useEntity<Invoice>('invoices');
  const { formatDate: formatDateLocale, language } = usePreferences();
  const { toast } = useToast();
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState<'create' | 'edit' | 'details' | null>(null);
  const [selected, setSelected] = useState<Client | null>(null);
  const [form, setForm] = useState<ClientForm>(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null);
  const [saving, setSaving] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [printStatement, setPrintStatement] = useState<Client | null>(null);
  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<ClientForm>>({});

  const filtered = useMemo(() => items.filter((client) => `${client.name} ${client.company || ''} ${client.email || ''}`.toLowerCase().includes(query.toLowerCase())), [items, query]);

  const clientInvoices = (client: Client) => allInvoices.filter((inv) => inv.client_id === client.id);

  function openCreate() { setSelected(null); setForm(emptyForm); setModal('create'); }
  function openEdit(client: Client) { setSelected(client); setForm({ name: client.name, email: client.email || '', phone: client.phone || '', company: client.company || '', address: client.address || '', notes: client.notes || '' }); setModal('edit'); }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      if (modal === 'edit' && selected) { await update(selected.id, form); toast('Client updated.'); }
      else { await create(form); toast('Client added to your workspace.'); }
      setModal(null);
    } catch (err) { toast(err instanceof Error ? err.message : 'Unable to save client.', 'error'); }
    finally { setSaving(false); }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    try { await remove(deleteTarget.id); toast('Client deleted.'); setDeleteTarget(null); }
    catch (err) { toast(err instanceof Error ? err.message : 'Unable to delete client.', 'error'); }
    finally { setSaving(false); }
  }

  // Inline edit functions
  function startInlineEdit(client: Client) {
    setEditingId(client.id);
    setEditForm({
      name: client.name,
      email: client.email || '',
      phone: client.phone || '',
      company: client.company || '',
      address: client.address || '',
      notes: client.notes || '',
    });
  }

  function cancelInlineEdit() {
    setEditingId(null);
    setEditForm({});
  }

  async function saveInlineEdit(client: Client) {
    if (saving) return;
    if (!editForm.name?.trim()) { toast('Name is required.', 'error'); return; }
    setSaving(true);
    try {
      const payload = {
        name: editForm.name,
        email: editForm.email || null,
        phone: editForm.phone || null,
        company: editForm.company || null,
        address: editForm.address || null,
        notes: editForm.notes || null,
      };
      await update(client.id, payload);
      toast('Client updated.');
      cancelInlineEdit();
    } catch (err) { toast(err instanceof Error ? err.message : 'Unable to save client.', 'error'); }
    finally { setSaving(false); }
  }

  const handleExport = () => {
    const headers = [
      { key: 'name', label: 'Name' },
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' },
      { key: 'company', label: 'Company' },
      { key: 'address', label: 'Address' },
      { key: 'created_at', label: 'Added' },
    ];
    const rows = filtered.map((client) => ({
      name: client.name,
      email: client.email || '',
      phone: client.phone || '',
      company: client.company || '',
      address: client.address || '',
      created_at: client.created_at,
    }));
    downloadCSV(toCSV(rows, headers), `clients-${today()}.csv`);
    setShowExportMenu(false);
  };

  return (
    <main className="page-wrap">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Relationships</p>
          <h1 className="page-title">Clients</h1>
          <p className="page-subtitle">Keep every important relationship in one place.</p>
        </div>
        <button className="button button-primary" onClick={openCreate}><Plus size={15} /> Add client</button>
      </div>
      {error && <PageError message={error} onRetry={() => void refresh()} />}
      <section className="card table-card">
        <div className="table-toolbar">
          <div className="table-toolbar-left">
            <div className="inline-search"><Search size={14} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search clients…" /></div>
            <span style={{ color: '#9aa4b2', fontSize: 10 }}>{filtered.length} {filtered.length === 1 ? 'client' : 'clients'}</span>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <button className="button button-secondary" onClick={() => setShowExportMenu(!showExportMenu)}><Download size={14} /> Export</button>
              {showExportMenu && <div className="export-dropdown" style={{ position: 'absolute', top: '100%', right: 0, marginTop: 6, background: '#fff', border: '1px solid #e8ebf1', borderRadius: 8, boxShadow: '0 8px 24px rgba(20,28,40,0.12)', zIndex: 50, minWidth: 200 }}>
                <button className="dropdown-item" onClick={handleExport} style={{ width: '100%', textAlign: 'left', padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: '#3d4852' }}>Export filtered (CSV)</button>
              </div>}
            </div>
          </div>
        </div>
        {loading ? <LoadingState label="Loading clients…" /> : filtered.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><UserRound size={19} /></div>
            <h3>{query ? 'No clients found' : 'No clients yet'}</h3>
            <p>{query ? 'Try a different search term.' : 'Connect a Google Sheet or add your first client.'}</p>
            {!query && <button className="button button-primary" onClick={openCreate}><Plus size={14} /> Add your first client</button>}
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr><th>Client</th><th>Contact</th><th>Company</th><th>Added</th><th /></tr>
              </thead>
              <tbody>
                {filtered.map((client) => {
                  const isEditing = editingId === client.id;
                  return (
                    <tr key={client.id} style={isEditing ? { background: '#f2fbf7' } : {}}>
                      {isEditing ? (
                        <>
                          <td>
                            <input
                              className="form-input"
                              value={editForm.name || ''}
                              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                              autoFocus
                            />
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <input className="form-input" type="email" placeholder="Email" value={editForm.email || ''} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
                              <input className="form-input" placeholder="Phone" value={editForm.phone || ''} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
                            </div>
                          </td>
                          <td>
                            <input
                              className="form-input"
                              placeholder="Company"
                              value={editForm.company || ''}
                              onChange={(e) => setEditForm({ ...editForm, company: e.target.value })}
                            />
                          </td>
                          <td>
                            <input
                              className="form-input"
                              placeholder="Address"
                              value={editForm.address || ''}
                              onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                            />
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button className="button button-primary" onClick={() => saveInlineEdit(client)} disabled={saving}>
                                {saving ? <Save size={14} /> : <Check size={14} />}
                              </button>
                              <button className="button button-ghost" onClick={cancelInlineEdit} aria-label="Cancel"><X size={14} /></button>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td><div className="table-person"><span className="avatar">{initials(client.name)}</span><div><strong>{client.name}</strong><span>{client.address || 'No address added'}</span></div></div></td>
                          <td><div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>{client.email && <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Mail size={11} />{client.email}</span>}{client.phone && <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Phone size={11} />{client.phone}</span>}</div></td>
                          <td>{client.company || '—'}</td>
                          <td>{client.created_at ? formatDateLocale(client.created_at, true) : '—'}</td>
                          <td>
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button className="button button-ghost" onClick={() => { setSelected(client); setModal('details'); }} aria-label="View client"><MoreHorizontal size={14} /></button>
                              <button className="button button-ghost" onClick={() => startInlineEdit(client)} aria-label="Edit client"><Edit2 size={14} /></button>
                              <button className="button button-ghost" onClick={() => { setDeleteTarget(client); }} aria-label="Delete client"><Trash2 size={14} /></button>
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
      {modal === 'create' || modal === 'edit' ? <ClientFormModal mode={modal} form={form} setForm={setForm} onClose={() => setModal(null)} onSubmit={save} saving={saving} /> : null}
      {modal === 'details' && selected && <ClientDetails client={selected} invoices={clientInvoices(selected)} onClose={() => setModal(null)} onEdit={() => { setModal('edit'); }} onPrintStatement={() => { setPrintStatement(selected); }} />}
      {printStatement && <ClientStatement client={printStatement} invoices={clientInvoices(printStatement)} onClose={() => setPrintStatement(null)} />}
      {deleteTarget && <ConfirmDialog title="Delete this client?" message={`This will permanently remove ${deleteTarget.name} and cannot be undone.`} onClose={() => setDeleteTarget(null)} onConfirm={() => void confirmDelete()} loading={saving} />}
    </main>
  );
}

function ClientFormModal({ mode, form, setForm, onClose, onSubmit, saving }: { mode: 'create' | 'edit'; form: ClientForm; setForm: (form: ClientForm) => void; onClose: () => void; onSubmit: (event: React.FormEvent) => void; saving: boolean }) {
  const field = (key: keyof ClientForm, value: string) => setForm({ ...form, [key]: value });
  return (
    <Modal title={mode === 'edit' ? 'Edit client' : 'Add a client'} subtitle="Keep their details close without the spreadsheet clutter." onClose={onClose}>
      <form onSubmit={onSubmit}>
        <div className="form-grid">
          <label className="form-field"><span className="form-label">Full name <em>*</em></span><input className="form-input" autoFocus required value={form.name} onChange={(e) => field('name', e.target.value)} placeholder="Nora Martinez" /></label>
          <label className="form-field"><span className="form-label">Company</span><input className="form-input" value={form.company} onChange={(e) => field('company', e.target.value)} placeholder="Northstar Studio" /></label>
          <label className="form-field"><span className="form-label">Email</span><input className="form-input" type="email" value={form.email} onChange={(e) => field('email', e.target.value)} placeholder="nora@company.com" /></label>
          <label className="form-field"><span className="form-label">Phone</span><input className="form-input" value={form.phone} onChange={(e) => field('phone', e.target.value)} placeholder="(415) 555-0182" /></label>
          <label className="form-field full"><span className="form-label">Address</span><input className="form-input" value={form.address} onChange={(e) => field('address', e.target.value)} placeholder="City, State" /></label>
          <label className="form-field full"><span className="form-label">Notes</span><textarea className="form-textarea" value={form.notes} onChange={(e) => field('notes', e.target.value)} placeholder="Anything useful to remember…" /></label>
        </div>
        <div className="form-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : mode === 'edit' ? 'Save changes' : 'Add client'}</button></div>
      </form>
    </Modal>
  );
}

function ClientDetails({ client, invoices, onClose, onEdit, onPrintStatement }: { client: Client; invoices: Invoice[]; onClose: () => void; onEdit: () => void; onPrintStatement: () => void }) {
  const { formatCurrency, language } = usePreferences();
  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  const totalInvoiced = invoices.reduce((sum, inv) => sum + Number(inv.amount), 0);
  const totalPaid = invoices.reduce((sum, inv) => sum + Number(inv.amount_paid || 0), 0);
  const outstanding = totalInvoiced - totalPaid;

  return (
    <Modal title={client.name} subtitle={client.company || 'Client details'} onClose={onClose}>
      <div className="table-person" style={{ marginBottom: 20 }}>
        <span className="avatar" style={{ width: 42, height: 42 }}>{initials(client.name)}</span>
        <div><strong style={{ fontSize: 14 }}>{client.name}</strong><span>{client.email || 'No email added'}</span></div>
      </div>
      <div className="settings-list">
        <div className="settings-row"><Mail size={15} color="#98a2b1" /><div className="settings-row-copy"><strong>Email</strong><span>{client.email || 'Not provided'}</span></div></div>
        <div className="settings-row"><Phone size={15} color="#98a2b1" /><div className="settings-row-copy"><strong>Phone</strong><span>{client.phone || 'Not provided'}</span></div></div>
        <div className="settings-row"><UserRound size={15} color="#98a2b1" /><div className="settings-row-copy"><strong>Address</strong><span>{client.address || 'Not provided'}</span></div></div>
      </div>

      <div style={{ marginTop: 20, borderTop: '1px solid #e8ebf1', paddingTop: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 24, marginBottom: 16 }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Total invoiced', 'Total facturé', 'المجموع المفوتر')}</div>
            <div style={{ fontSize: 16, fontWeight: 800 }}>{formatCurrency(totalInvoiced)}</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Total paid', 'Total payé', 'المجموع المدفوع')}</div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#2db47a' }}>{formatCurrency(totalPaid)}</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Outstanding balance', 'Solde impayé', 'الرصيد المستحق')}</div>
            <div style={{ fontSize: 16, fontWeight: 800, color: outstanding > 0 ? '#c53030' : '#2db47a' }}>{formatCurrency(outstanding)}</div>
          </div>
        </div>

        <div style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div style={{ fontSize: 10, color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Invoices', 'Factures', 'الفواتير')}</div>
            <button className="button button-ghost" onClick={onPrintStatement} style={{ fontSize: 11, padding: '4px 10px' }}><Printer size={12} style={{ marginRight: 6 }} />{t('Print statement', 'Imprimer le relevé', 'طباعة البيان')}</button>
          </div>
          {invoices.length === 0 ? (
            <div style={{ color: '#9aa4b2', fontSize: 11, padding: '12px 0', textAlign: 'center' }}>{t('No invoices for this client.', 'Aucune facture pour ce client.', 'لا توجد فواتير لهذا العميل.')}</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #1a202c' }}>
                  <th style={{ textAlign: 'left', padding: '6px 0', color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Invoice #', 'Facture #', 'رقم الفاتورة')}</th>
                  <th style={{ textAlign: 'left', padding: '6px 0', color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Date', 'Date', 'التاريخ')}</th>
                  <th style={{ textAlign: 'right', padding: '6px 0', color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Amount', 'Montant', 'المبلغ')}</th>
                  <th style={{ textAlign: 'right', padding: '6px 0', color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Paid', 'Payé', 'مدفوع')}</th>
                  <th style={{ textAlign: 'right', padding: '6px 0', color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Due', 'Restant', 'المستحق')}</th>
                  <th style={{ textAlign: 'left', padding: '6px 0', color: '#9aa4b2', textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Status', 'Statut', 'الحالة')}</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => {
                  const { ht, tva, ttc } = computeTVA(inv.amount, inv.tva_rate ?? null);
                  const paid = Number(inv.amount_paid || 0);
                  const due = Number(inv.balance_due ?? inv.amount);
                  return (
                    <tr key={inv.id} style={{ borderBottom: '1px solid #e8ebf1' }}>
                      <td style={{ padding: '8px 0', verticalAlign: 'top', fontWeight: 600 }}>{inv.invoice_number}</td>
                      <td style={{ padding: '8px 0', verticalAlign: 'top' }}>{formatDate(inv.issue_date)}</td>
                      <td style={{ textAlign: 'right', padding: '8px 0', verticalAlign: 'top' }}>{formatCurrency(ttc)}</td>
                      <td style={{ textAlign: 'right', padding: '8px 0', verticalAlign: 'top', color: paid > 0 ? '#2db47a' : '#556274' }}>{formatCurrency(paid)}</td>
                      <td style={{ textAlign: 'right', padding: '8px 0', verticalAlign: 'top', color: due > 0 ? '#c53030' : '#2db47a' }}>{formatCurrency(due)}</td>
                      <td style={{ padding: '8px 0', verticalAlign: 'top' }}>{inv.status.charAt(0).toUpperCase() + inv.status.slice(1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="form-actions"><button className="button button-secondary" onClick={onClose}>Close</button><button className="button button-primary" onClick={onEdit}><Pencil size={14} /> Edit client</button></div>
    </Modal>
  );
}

function ClientStatement({ client, invoices, onClose }: { client: Client; invoices: Invoice[]; onClose: () => void }) {
  const { formatCurrency, language } = usePreferences();
  const dir = language === 'ar' ? 'rtl' : 'ltr';

  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  const totalInvoiced = invoices.reduce((sum, inv) => sum + Number(inv.amount), 0);
  const totalPaid = invoices.reduce((sum, inv) => sum + Number(inv.amount_paid || 0), 0);
  const outstanding = totalInvoiced - totalPaid;

  useEffect(() => {
    window.print();
  }, []);

  return (
    <div className="modal-backdrop" style={{ direction: dir }} onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('Client statement', 'Relevé client', 'بيان العميل')}
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 800,
          width: '100%',
          background: '#fff',
          color: '#1a202c',
          padding: '24px 28px',
          borderRadius: 10,
          boxShadow: '0 20px 60px rgba(20,28,40,0.25)',
        }}
      >
        <style>{`
          @media print {
            .modal-backdrop { background: #fff !important; position: static; }
            .no-print { display: none !important; }
            body { visibility: hidden; }
            .statement-print, .statement-print * { visibility: visible; }
            .statement-print { position: absolute; left: 0; top: 0; width: 100%; }
          }
        `}</style>
        <div className="statement-print">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
            <div>
              <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: '-0.02em' }}>{t('Ledgerly', 'Ledgerly', 'Ledgerly')}</div>
              <div style={{ fontSize: 11, color: '#718096' }}>{t('Client balance statement', 'Relevé de solde client', 'بيان رصيد العميل')}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 700 }}>{t('Statement date', 'Date du relevé', 'تاريخ البيان')}</div>
              <div style={{ fontWeight: 700 }}>{formatDate(today())}</div>
            </div>
          </div>

          <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', color: '#9aa4b2', marginBottom: 4 }}>{t('Bill to', 'Facturer à', 'الفاتورة إلى')}</div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{client.name}</div>
              {client.company && <div style={{ fontSize: 11, color: '#718096', marginTop: 2 }}>{client.company}</div>}
              {client.email && <div style={{ fontSize: 11, color: '#718096', marginTop: 2 }}>{client.email}</div>}
              {client.phone && <div style={{ fontSize: 11, color: '#718096', marginTop: 2 }}>{client.phone}</div>}
              {client.address && <div style={{ fontSize: 11, color: '#718096', marginTop: 2 }}>{client.address}</div>}
            </div>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, marginBottom: 20 }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #1a202c' }}>
                <th style={{ textAlign: 'left', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Invoice #', 'Facture #', 'رقم الفاتورة')}</th>
                <th style={{ textAlign: 'left', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Date', 'Date', 'التاريخ')}</th>
                <th style={{ textAlign: 'right', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Amount', 'Montant', 'المبلغ')}</th>
                <th style={{ textAlign: 'right', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Paid', 'Payé', 'مدفوع')}</th>
                <th style={{ textAlign: 'right', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Outstanding', 'Impayé', 'مستحق الدفع')}</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const { ttc } = computeTVA(inv.amount, inv.tva_rate ?? null);
                const paid = Number(inv.amount_paid || 0);
                const due = Number(inv.balance_due ?? inv.amount);
                return (
                  <tr key={inv.id} style={{ borderBottom: '1px solid #e8ebf1' }}>
                    <td style={{ padding: '8px 0', verticalAlign: 'top' }}>{inv.invoice_number}</td>
                    <td style={{ padding: '8px 0', verticalAlign: 'top' }}>{formatDate(inv.issue_date)}</td>
                    <td style={{ textAlign: 'right', padding: '8px 0', verticalAlign: 'top' }}>{formatCurrency(ttc)}</td>
                    <td style={{ textAlign: 'right', padding: '8px 0', verticalAlign: 'top' }}>{formatCurrency(paid)}</td>
                    <td style={{ textAlign: 'right', padding: '8px 0', verticalAlign: 'top' }}>{formatCurrency(due)}</td>
                  </tr>
                );
              })}
              <tr style={{ borderTop: '2px solid #1a202c' }}>
                <td style={{ padding: '10px 0', verticalAlign: 'top' }} colSpan={2} />
                <td style={{ textAlign: 'right', padding: '10px 0', verticalAlign: 'top', fontWeight: 800 }}>{formatCurrency(totalInvoiced)}</td>
                <td style={{ textAlign: 'right', padding: '10px 0', verticalAlign: 'top', fontWeight: 800 }}>{formatCurrency(totalPaid)}</td>
                <td style={{ textAlign: 'right', padding: '10px 0', verticalAlign: 'top', fontWeight: 800 }}>{formatCurrency(outstanding)}</td>
              </tr>
            </tbody>
          </table>

          <div style={{ marginTop: 30, borderTop: '1px solid #e8ebf1', paddingTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, color: '#9aa4b2' }}>
            <div>{t('Thank you for your business.', 'Merci pour votre confiance.', 'شكراً لثقتكم.')}</div>
            <div>{t('Generated by Ledgerly', 'Généré par Ledgerly', 'أنشئ عبر Ledgerly')}</div>
          </div>
        </div>

        <div className="no-print" style={{ marginTop: 18, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="button button-ghost" onClick={onClose}><X size={14} /> {t('Close', 'Fermer', 'إغلاق')}</button>
          <button className="button button-primary" onClick={() => window.print()}><Printer size={14} style={{ marginRight: 6 }} />{t('Print / Save PDF', 'Imprimer / Enregistrer PDF', 'طباعة / حفظ PDF')}</button>
        </div>
      </div>
    </div>
  );
}