import { X, Printer, Phone, Mail, MapPin, FileText } from 'lucide-react';
import { useEffect } from 'react';
import { usePreferences } from '../../context/PreferencesContext';
import type { Client, Invoice, InvoiceLineItem, TVARate } from '../../types';
import { formatDate } from '../../lib/utils';
import { computeTVA, formatTVARate, computeLineItemTotals } from '../../lib/tva';

interface SellerTaxInfo {
  name: string | null;
  ice: string | null;
  if: string | null;
  rc: string | null;
}

interface InvoicePrintModalProps {
  invoice: Invoice;
  client: Client | null;
  seller?: SellerTaxInfo | null;
  onClose: () => void;
}

export function InvoicePrintModal({ invoice, client, seller = null, onClose }: InvoicePrintModalProps) {
  const { language, formatCurrency } = usePreferences();
  const dir = language === 'ar' ? 'rtl' : 'ltr';

  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  const clientName = client?.company || client?.name || t('Unassigned client', 'Client non attribué', 'عميل غير محدد');
  const clientEmail = client?.email || '';
  const clientPhone = client?.phone || '';
  const clientAddress = client?.address || '';
  const clientIce = client?.ice || null;
  const clientIf = client?.if || null;
  const clientRc = client?.rc || null;

  const sellerName = seller?.name || t('Ledgerly Business', 'Entreprise Ledgerly', 'مؤسسة Ledgerly');
  const sellerIce = seller?.ice || null;
  const sellerIf = seller?.if || null;
  const sellerRc = seller?.rc || null;

  const lineItems: InvoiceLineItem[] = invoice.line_items || [];
  const hasLineItems = lineItems.length > 0;
  let ht: number, tva: number, ttc: number;
  if (hasLineItems) {
    const calc = computeLineItemTotals(lineItems, invoice.tva_rate ?? null);
    ht = calc.subtotal;
    tva = calc.tva;
    ttc = calc.total;
  } else {
    const result = computeTVA(invoice.amount, invoice.tva_rate ?? null);
    ht = result.ht;
    tva = result.tva;
    ttc = result.ttc;
  }
  const paid = formatCurrency(invoice.amount_paid || 0);
  const due = formatCurrency(invoice.balance_due ?? invoice.amount);
  const tvaRateLabel = formatTVARate(invoice.tva_rate, language);

  // Auto-print on mount, then close on print dialog dismiss.
  useEffect(() => {
    const handleAfterPrint = () => { onClose(); };
    window.print();
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, [onClose]);

  const taxLine = (labelEn: string, labelFr: string, labelAr: string, value: string | null) => {
    if (!value) return null;
    return (
      <div style={{ fontSize: 11, color: '#718096', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
        <span style={{ fontSize: 10, color: '#9aa4b2', marginRight: 2 }}>{t(labelEn, labelFr, labelAr)}</span>
        <span style={{ fontWeight: 600 }}>{value}</span>
      </div>
    );
  };

  return (
    <div
      className="modal-backdrop"
      style={{ direction: dir }}
      onClick={onClose}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('Invoice', 'Facture', 'الفاتورة')}
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 720,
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
            .invoice-print { width: 100%; max-width: none; box-shadow: none; padding: 0; }
            body { visibility: hidden; }
            .invoice-print, .invoice-print * { visibility: visible; }
            .invoice-print { position: absolute; left: 0; top: 0; }
          }
        `}</style>
        <div className="invoice-print">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <FileText size={22} style={{ color: '#725cea' }} />
              <div>
                <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: '-0.02em' }}>{sellerName}</div>
                <div style={{ fontSize: 11, color: '#718096' }}>{t('Business invoicing', 'Facturation', 'الفوترة التجارية')}</div>
                {sellerIce && taxLine('ICE', 'ICE', 'المعرف الضريبي', sellerIce)}
                {sellerIf && taxLine('IF', 'IF', 'المعرف الضريبي', sellerIf)}
                {sellerRc && taxLine('RC', 'RC', 'السجل التجاري', sellerRc)}
              </div>
            </div>
            <div style={{ textAlign: 'right', fontSize: 12, color: '#556274' }}>
              <div style={{ fontWeight: 700 }}>{t('Invoice', 'Facture', 'الفاتورة')}</div>
              <div style={{ fontWeight: 700, color: '#c53030', marginTop: 2 }}>{invoice.invoice_number}</div>
              <div style={{ fontSize: 10, color: '#9aa4b2', marginTop: 4 }}>{t(`TVA rate: ${tvaRateLabel}`, `Taux TVA : ${tvaRateLabel}`, `معدل الضريبة المضافة: ${tvaRateLabel}`)}</div>
            </div>
          </div>

          <div style={{ marginTop: 20, borderBottom: '2px solid #e8ebf1', paddingBottom: 10, display: 'flex', justifyContent: 'space-between', gap: 20 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', color: '#9aa4b2', marginBottom: 4 }}>{t('From', 'De', 'من')}</div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{sellerName}</div>
              <div style={{ fontSize: 11, color: '#718096', marginTop: 2 }}>{t('Invoicing & payments', 'Facturation & paiements', 'الفوترة والمدفوعات')}</div>
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', color: '#9aa4b2', marginBottom: 4 }}>{t('To', 'À', 'إلى')}</div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{clientName}</div>
              {clientEmail && <div style={{ fontSize: 11, color: '#718096', marginTop: 2 }}><Mail size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />{clientEmail}</div>}
              {clientPhone && <div style={{ fontSize: 11, color: '#718096', marginTop: 2 }}><Phone size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />{clientPhone}</div>}
              {clientAddress && <div style={{ fontSize: 11, color: '#718096', marginTop: 2 }}><MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />{clientAddress}</div>}
              {clientIce && taxLine('ICE', 'ICE', 'المعرف الضريبي', clientIce)}
              {clientIf && taxLine('IF', 'IF', 'المعرف الضريبي', clientIf)}
              {clientRc && taxLine('RC', 'RC', 'السجل التجاري', clientRc)}
            </div>
          </div>

          <div style={{ marginTop: 22 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #1a202c' }}>
                  <th style={{ textAlign: 'left', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Description', 'Description', 'وصف')}</th>
                  <th style={{ textAlign: 'right', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', whiteSpace: 'nowrap' }}>{t('Qty', 'Qté', 'الكمية')}</th>
                  <th style={{ textAlign: 'right', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', whiteSpace: 'nowrap' }}>{t('Unit price', 'Prix unitaire', 'سعر الوحدة')}</th>
                  <th style={{ textAlign: 'right', padding: '8px 0', color: '#9aa4b2', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', whiteSpace: 'nowrap' }}>{t('Line total', 'Total de ligne', 'المجموع الفرعي للسطر')}</th>
                </tr>
              </thead>
              <tbody>
                {hasLineItems ? (
                  lineItems.map((item) => (
                    <tr key={item.id} style={{ borderBottom: '1px solid #e8ebf1' }}>
                      <td style={{ padding: '10px 0', verticalAlign: 'top' }}>{item.description}</td>
                      <td style={{ textAlign: 'right', padding: '10px 0', verticalAlign: 'top' }}>{item.quantity}</td>
                      <td style={{ textAlign: 'right', padding: '10px 0', verticalAlign: 'top' }}>{formatCurrency(item.unit_price)}</td>
                      <td style={{ textAlign: 'right', padding: '10px 0', verticalAlign: 'top', fontWeight: 700 }}>{formatCurrency(item.line_total)}</td>
                    </tr>
                  ))
                ) : (
                  <tr style={{ borderBottom: '1px solid #e8ebf1' }}>
                    <td style={{ padding: '10px 0', verticalAlign: 'top' }}>{invoice.invoice_number}</td>
                    <td style={{ textAlign: 'right', padding: '10px 0', verticalAlign: 'top' }}>{1}</td>
                    <td style={{ textAlign: 'right', padding: '10px 0', verticalAlign: 'top' }}>{formatCurrency(ht)}</td>
                    <td style={{ textAlign: 'right', padding: '10px 0', verticalAlign: 'top', fontWeight: 700 }}>{formatCurrency(ht)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 11, color: '#9aa4b2' }}>{t('Subtotal (HT)', 'Sous-total (HT)', 'المجموع الفرعي (ض.أ)')}</div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{formatCurrency(ht)}</div>
            </div>
            {invoice.tva_rate && (
              <div style={{ textAlign: 'right', borderLeft: '1px solid #e8ebf1', paddingLeft: 16, minWidth: 140 }}>
                <div style={{ fontSize: 11, color: '#9aa4b2' }}>{t('TVA', 'TVA', 'الضريبة المضافة')}</div>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{formatCurrency(tva)}</div>
              </div>
            )}
            <div style={{ textAlign: 'right', borderLeft: '1px solid #e8ebf1', paddingLeft: 16, minWidth: 140 }}>
              <div style={{ fontSize: 11, color: '#9aa4b2' }}>{t('Total (TTC)', 'Total (TTC)', 'المجموع (ش.ض)')}</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: invoice.status === 'paid' ? '#2db47a' : '#c53030' }}>{formatCurrency(ttc)}</div>
            </div>
          </div>

          <div style={{ marginTop: 20, display: 'flex', justifyContent: 'space-between', gap: 16, fontSize: 11, color: '#718096' }}>
            <div>
              <div style={{ fontWeight: 700 }}>{t('Status', 'Statut', 'الحالة')}</div>
              <div>{invoice.status.charAt(0).toUpperCase() + invoice.status.slice(1)}</div>
            </div>
            <div>
              <div style={{ fontWeight: 700 }}>{t('Issued', 'Émise', 'تاريخ الإصدار')}</div>
              <div>{formatDate(invoice.issue_date)}</div>
            </div>
            <div>
              <div style={{ fontWeight: 700 }}>{t('Due date', 'Date d’échéance', 'تاريخ الاستحقاق')}</div>
              <div>{formatDate(invoice.due_date || undefined)}</div>
            </div>
            {paid !== '0.00' && (
              <div>
                <div style={{ fontWeight: 700 }}>{t('Amount paid', 'Montant payé', 'المبلغ المدفوع')}</div>
                <div>{paid}</div>
              </div>
            )}
          </div>

          {invoice.notes && (
            <div style={{ marginTop: 16, padding: 10, background: '#fafbfc', borderRadius: 6, fontSize: 11, color: '#556274' }}>
              <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', color: '#9aa4b2', marginBottom: 4 }}>{t('Notes', 'Notes', 'ملاحظات')}</div>
              {invoice.notes}
            </div>
          )}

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
