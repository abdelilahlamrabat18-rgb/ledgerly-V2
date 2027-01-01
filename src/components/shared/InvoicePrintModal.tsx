import { X, Printer, Phone, Mail, MapPin, FileText, Download } from 'lucide-react';
import { useState } from 'react';
import { usePreferences } from '../../context/PreferencesContext';
import { StatusPill } from './StatusPill';
import type { Client, Invoice, InvoiceLineItem } from '../../types';
import { formatDate, formatMoney } from '../../lib/utils';
import { computeTVA, formatTVARate, computeLineItemTotals } from '../../lib/tva';

export interface SellerProfileInfo {
  name: string | null;
  logo_url?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  ice: string | null;
  if: string | null;
  rc: string | null;
}

type DocumentType = 'invoice' | 'quote';

interface InvoicePrintModalProps {
  invoice: Invoice;
  client: Client | null;
  seller?: SellerProfileInfo | null;
  initialDocType?: DocumentType;
  onClose: () => void;
}

export function InvoicePrintModal({
  invoice,
  client,
  seller = null,
  initialDocType = 'invoice',
  onClose,
}: InvoicePrintModalProps) {
  const { language, currency = 'USD' } = usePreferences();
  const [docType, setDocType] = useState<DocumentType>(initialDocType);
  const dir = language === 'ar' ? 'rtl' : 'ltr';
  const money = (v: number | null | undefined) => formatMoney(v, currency, language);

  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  const isQuote = docType === 'quote';
  const docTitle = isQuote
    ? t('Quote / Devis', 'Devis', 'عرض سعر')
    : t('Invoice / Facture', 'Facture', 'فاتورة');
  const displayNumber = isQuote
    ? invoice.invoice_number.replace(/^(INV|FA)-/i, 'DEV-')
    : invoice.invoice_number;

  const clientName = client?.company || client?.name || invoice.client?.company || invoice.client?.name || t('Unassigned client', 'Client non attribué', 'عميل غير محدد');
  const clientEmail = client?.email || '';
  const clientPhone = client?.phone || '';
  const clientAddress = client?.address || '';
  const clientIce = client?.ice || invoice.client?.ice || null;
  const clientIf = client?.if || invoice.client?.if || null;
  const clientRc = client?.rc || invoice.client?.rc || null;

  const sellerName = seller?.name || t('Ledgerly Business', 'Entreprise Ledgerly', 'مؤسسة Ledgerly');
  const sellerLogo = seller?.logo_url || null;
  const sellerAddress = seller?.address || null;
  const sellerPhone = seller?.phone || null;
  const sellerEmail = seller?.email || null;
  const sellerIce = seller?.ice || null;
  const sellerIf = seller?.if || null;
  const sellerRc = seller?.rc || null;

  const lineItems: InvoiceLineItem[] = invoice.line_items || [];
  const hasLineItems = lineItems.length > 0;
  let ht: number;
  let tva: number;
  let ttc: number;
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
  const amountPaidNum = Number(invoice.amount_paid || 0);
  const balanceDueNum = Math.max(0, invoice.balance_due ?? (ttc - amountPaidNum));
  const tvaRateLabel = formatTVARate(invoice.tva_rate, language);

  const taxLine = (label: string, value: string | null) => {
    if (!value) return null;
    return (
      <div style={{ fontSize: 11, color: '#556274', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
        <span style={{ fontSize: 10, color: '#9aa4b2', fontWeight: 700, minWidth: 26 }}>{label}</span>
        <span style={{ fontWeight: 600 }}>{value}</span>
      </div>
    );
  };

  return (
    <div
      className="modal-backdrop"
      style={{ direction: dir, overflowY: 'auto', padding: '24px 12px' }}
      onClick={onClose}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={docTitle}
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 780,
          width: '100%',
          background: '#fff',
          color: '#1a202c',
          padding: '24px 28px',
          borderRadius: 12,
          boxShadow: '0 20px 60px rgba(20,28,40,0.25)',
        }}
      >
        <style>{`
          @page {
            size: A4;
            margin: 14mm;
          }
          @media print {
            body * { visibility: hidden !important; }
            .invoice-print, .invoice-print * { visibility: visible !important; }
            .modal-backdrop { background: #fff !important; position: static !important; padding: 0 !important; }
            .modal { box-shadow: none !important; border-radius: 0 !important; max-width: none !important; padding: 0 !important; }
            .no-print { display: none !important; }
            .invoice-print {
              position: absolute !important;
              left: 0 !important;
              top: 0 !important;
              width: 100% !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
          }
        `}</style>

        {/* Preview toolbar (hidden on print) */}
        <div
          className="no-print"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            paddingBottom: 14,
            marginBottom: 18,
            borderBottom: '1px solid #e8ebf1',
          }}
        >
          <div style={{ display: 'inline-flex', background: '#f1f5f9', padding: 3, borderRadius: 8, gap: 2 }}>
            <button
              type="button"
              onClick={() => setDocType('invoice')}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                border: 'none',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                background: !isQuote ? '#fff' : 'transparent',
                color: !isQuote ? '#1a202c' : '#64748b',
                boxShadow: !isQuote ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              {t('Invoice / Facture', 'Facture', 'فاتورة')}
            </button>
            <button
              type="button"
              onClick={() => setDocType('quote')}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                border: 'none',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                background: isQuote ? '#fff' : 'transparent',
                color: isQuote ? '#1a202c' : '#64748b',
                boxShadow: isQuote ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              {t('Quote / Devis', 'Devis', 'عرض سعر')}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="button button-ghost" onClick={onClose}>
              <X size={14} /> {t('Close', 'Fermer', 'إغلاق')}
            </button>
            <button type="button" className="button button-primary" onClick={() => window.print()} style={{ fontWeight: 700 }}>
              <Download size={14} /> {t('Download PDF / Print', 'Télécharger PDF / Imprimer', 'تحميل PDF / طباعة')}
            </button>
          </div>
        </div>

        {/* Printable Document */}
        <div className="invoice-print">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 20, paddingBottom: 18, borderBottom: '2px solid #1a202c' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, minWidth: 0 }}>
              {sellerLogo ? (
                <img
                  src={sellerLogo}
                  alt={sellerName}
                  style={{ width: 56, height: 56, objectFit: 'contain', borderRadius: 8, border: '1px solid #e8ebf1', background: '#fff', flexShrink: 0 }}
                />
              ) : (
                <div style={{ width: 48, height: 48, borderRadius: 10, background: '#f0edff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <FileText size={22} style={{ color: '#725cea' }} />
                </div>
              )}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: '-0.02em', color: '#1a202c' }}>{sellerName}</div>
                {sellerAddress && <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}><MapPin size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />{sellerAddress}</div>}
                {sellerPhone && <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}><Phone size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />{sellerPhone}</div>}
                {sellerEmail && <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}><Mail size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />{sellerEmail}</div>}
              </div>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.1em', color: isQuote ? '#5b3bd6' : '#F2652F' }}>
                {docTitle}
              </div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#1a202c', marginTop: 2 }}>{displayNumber}</div>
              <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
                {isQuote ? (
                  <span style={{ display: 'inline-block', padding: '4px 10px', borderRadius: 999, fontSize: 10, fontWeight: 700, background: '#f0edff', color: '#5b3bd6' }}>
                    {t('Quote / Devis', 'Devis', 'عرض سعر')}
                  </span>
                ) : (
                  <StatusPill status={invoice.status} />
                )}
              </div>
              <div style={{ fontSize: 10, color: '#9aa4b2', marginTop: 6 }}>
                {t('Currency', 'Devise', 'العملة')}: <strong>{currency}</strong>
              </div>
            </div>
          </div>

          {/* Seller & Client blocks with Tax IDs */}
          <div style={{ marginTop: 20, paddingBottom: 16, borderBottom: '1px solid #e8ebf1', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', color: '#9aa4b2', fontWeight: 700, marginBottom: 6 }}>
                {t('From (Seller)', 'Émetteur', 'المصدر')}
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#1a202c' }}>{sellerName}</div>
              {taxLine('ICE', sellerIce)}
              {taxLine('IF', sellerIf)}
              {taxLine('RC', sellerRc)}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', color: '#9aa4b2', fontWeight: 700, marginBottom: 6 }}>
                {t('Bill to (Client)', 'Client', 'العميل')}
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#1a202c' }}>{clientName}</div>
              {clientEmail && <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}><Mail size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />{clientEmail}</div>}
              {clientPhone && <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}><Phone size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />{clientPhone}</div>}
              {clientAddress && <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}><MapPin size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />{clientAddress}</div>}
              {taxLine('ICE', clientIce)}
              {taxLine('IF', clientIf)}
              {taxLine('RC', clientRc)}
            </div>
          </div>

          {/* Dates row */}
          <div style={{ marginTop: 14, display: 'flex', gap: 24, flexWrap: 'wrap', fontSize: 11, color: '#556274' }}>
            <div>
              <span style={{ color: '#9aa4b2', textTransform: 'uppercase', fontSize: 9, fontWeight: 700, letterSpacing: '.06em', display: 'block' }}>
                {isQuote ? t('Quote date', 'Date du devis', 'تاريخ العرض') : t('Issue date', 'Date d’émission', 'تاريخ الإصدار')}
              </span>
              <strong>{formatDate(invoice.issue_date, true)}</strong>
            </div>
            <div>
              <span style={{ color: '#9aa4b2', textTransform: 'uppercase', fontSize: 9, fontWeight: 700, letterSpacing: '.06em', display: 'block' }}>
                {isQuote ? t('Valid until', 'Valable jusqu’au', 'صالح حتى') : t('Due date', 'Date d’échéance', 'تاريخ الاستحقاق')}
              </span>
              <strong>{formatDate(invoice.due_date || undefined, true)}</strong>
            </div>
            <div>
              <span style={{ color: '#9aa4b2', textTransform: 'uppercase', fontSize: 9, fontWeight: 700, letterSpacing: '.06em', display: 'block' }}>
                {t('TVA rate', 'Taux TVA', 'نسبة الضريبة')}
              </span>
              <strong>{tvaRateLabel}</strong>
            </div>
          </div>

          {/* Line items */}
          <div style={{ marginTop: 20 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderTop: '1px solid #e8ebf1', borderBottom: '2px solid #1a202c' }}>
                  <th style={{ textAlign: 'left', padding: '10px 8px', color: '#64748b', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em' }}>{t('Description / Prestation', 'Désignation / Prestation', 'الوصف / الخدمة')}</th>
                  <th style={{ textAlign: 'right', padding: '10px 8px', color: '#64748b', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', whiteSpace: 'nowrap' }}>{t('Qty', 'Qté', 'الكمية')}</th>
                  <th style={{ textAlign: 'right', padding: '10px 8px', color: '#64748b', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', whiteSpace: 'nowrap' }}>{t('Unit price', 'Prix unitaire HT', 'سعر الوحدة')}</th>
                  <th style={{ textAlign: 'right', padding: '10px 8px', color: '#64748b', fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', whiteSpace: 'nowrap' }}>{t('Line total', 'Total HT', 'المجموع الفرعي')}</th>
                </tr>
              </thead>
              <tbody>
                {hasLineItems ? (
                  lineItems.map((item) => (
                    <tr key={item.id} style={{ borderBottom: '1px solid #e8ebf1' }}>
                      <td style={{ padding: '11px 8px', verticalAlign: 'top' }}>{item.description || '—'}</td>
                      <td style={{ textAlign: 'right', padding: '11px 8px', verticalAlign: 'top' }}>{item.quantity}</td>
                      <td style={{ textAlign: 'right', padding: '11px 8px', verticalAlign: 'top' }}>{money(item.unit_price)}</td>
                      <td style={{ textAlign: 'right', padding: '11px 8px', verticalAlign: 'top', fontWeight: 700 }}>{money(item.line_total)}</td>
                    </tr>
                  ))
                ) : (
                  <tr style={{ borderBottom: '1px solid #e8ebf1' }}>
                    <td style={{ padding: '11px 8px', verticalAlign: 'top' }}>{invoice.notes || invoice.invoice_number}</td>
                    <td style={{ textAlign: 'right', padding: '11px 8px', verticalAlign: 'top' }}>1</td>
                    <td style={{ textAlign: 'right', padding: '11px 8px', verticalAlign: 'top' }}>{money(ht)}</td>
                    <td style={{ textAlign: 'right', padding: '11px 8px', verticalAlign: 'top', fontWeight: 700 }}>{money(ht)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Totals breakdown */}
          <div style={{ marginTop: 20, display: 'flex', justifyContent: 'flex-end' }}>
            <div style={{ width: '100%', maxWidth: 300, border: '1px solid #e8ebf1', borderRadius: 8, overflow: 'hidden' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 14px', fontSize: 12, borderBottom: '1px solid #f1f5f9' }}>
                <span style={{ color: '#64748b' }}>{t('Subtotal (HT)', 'Sous-total HT', 'المجموع الفرعي (HT)')}</span>
                <strong>{money(ht)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 14px', fontSize: 12, borderBottom: '1px solid #f1f5f9' }}>
                <span style={{ color: '#64748b' }}>{t('TVA', 'TVA', 'الضريبة المضافة')} ({tvaRateLabel})</span>
                <strong>{money(tva)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '11px 14px', fontSize: 14, background: '#f8fafc', fontWeight: 800, color: '#1a202c' }}>
                <span>{t('Total (TTC)', 'Total TTC', 'المجموع (TTC)')}</span>
                <span style={{ color: isQuote ? '#5b3bd6' : invoice.status === 'paid' ? '#1e4d36' : '#c53030' }}>{money(ttc)}</span>
              </div>
              {!isQuote && amountPaidNum > 0 && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 14px', fontSize: 11, borderTop: '1px solid #e8ebf1', color: '#1e4d36' }}>
                    <span>{t('Amount paid', 'Montant payé', 'المبلغ المدفوع')}</span>
                    <strong>{money(amountPaidNum)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 14px', fontSize: 12, borderTop: '1px solid #f1f5f9', fontWeight: 700, color: balanceDueNum > 0 ? '#c53030' : '#1e4d36' }}>
                    <span>{t('Balance due', 'Reste à payer', 'المتبقي للدفع')}</span>
                    <strong>{money(balanceDueNum)}</strong>
                  </div>
                </>
              )}
            </div>
          </div>

          {invoice.notes && (
            <div style={{ marginTop: 18, padding: 12, background: '#fafbfc', border: '1px solid #e8ebf1', borderRadius: 6, fontSize: 11, color: '#556274' }}>
              <div style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '.08em', color: '#9aa4b2', fontWeight: 700, marginBottom: 4 }}>
                {isQuote ? t('Validity & conditions', 'Validité & conditions', 'الصلاحية والشروط') : t('Notes & payment terms', 'Notes & conditions de paiement', 'ملاحظات وشروط الدفع')}
              </div>
              {invoice.notes}
            </div>
          )}

          <div style={{ marginTop: 28, borderTop: '1px solid #e8ebf1', paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, color: '#9aa4b2' }}>
            <div>{isQuote ? t('This quote is valid for 30 days from issue date.', 'Ce devis est valable 30 jours à compter de la date d’émission.', 'هذا العرض صالح لمدة 30 يوماً من تاريخ الإصدار.') : t('Thank you for your business.', 'Merci pour votre confiance.', 'شكراً لثقتكم.')}</div>
            <div>{t('Generated by Ledgerly', 'Généré par Ledgerly', 'أنشئ عبر Ledgerly')}</div>
          </div>
        </div>

        {/* Footer action (hidden on print) */}
        <div className="no-print" style={{ marginTop: 18, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="button button-ghost" onClick={onClose}><X size={14} /> {t('Close', 'Fermer', 'إغلاق')}</button>
          <button type="button" className="button button-primary" onClick={() => window.print()}><Printer size={14} /> {t('Print / Save PDF', 'Imprimer / Enregistrer PDF', 'طباعة / حفظ PDF')}</button>
        </div>
      </div>
    </div>
  );
}
