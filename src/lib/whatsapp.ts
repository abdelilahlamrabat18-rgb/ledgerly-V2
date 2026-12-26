import { formatMoney } from './utils';

export type SupportedLanguage = 'en' | 'fr' | 'ar';

export interface ReminderParams {
  language: SupportedLanguage;
  clientName: string;
  invoiceNumber: string;
  balanceDue: number;
  dueDate: string | null | undefined;
  currency?: string;
  sellerName?: string | null;
}

/**
 * Strip everything except digits so `https://wa.me/<digits>` works cleanly.
 * Also normalizes Moroccan local mobile numbers starting with `0` (10 digits)
 * to `212...`.
 */
export function sanitizeWhatsAppPhone(phone: string | null | undefined): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.length === 10 && (digits.startsWith('06') || digits.startsWith('07') || digits.startsWith('05'))) {
    return `212${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Builds a localized, polite WhatsApp payment reminder message formatted in
 * the workspace currency via `formatMoney`.
 */
export function formatWhatsAppReminderMessage({
  language,
  clientName,
  invoiceNumber,
  balanceDue,
  dueDate,
  currency = 'USD',
  sellerName,
}: ReminderParams): string {
  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  const amount = formatMoney(balanceDue || 0, currency, language);
  const due = dueDate ? new Date(dueDate).toLocaleDateString(language) : t('not specified', 'non spécifié', 'غير محدد');
  const signature = sellerName ? `\n${sellerName}` : '';

  switch (language) {
    case 'fr':
      return `Bonjour ${clientName},\n\nRappel amical : la facture ${invoiceNumber} est toujours en attente de paiement.\nMontant dû : ${amount}\nDate d'échéance : ${due}\n\nMerci de régler ce montant dès que possible.\nCordialement,${signature}`;
    case 'ar':
      return `مرحباً ${clientName},\n\nتذكير لطيف: الفاتورة ${invoiceNumber} لا تزال بانتظار الدفع.\nالمبلغ المستحق: ${amount}\nتاريخ الاستحقاق: ${due}\n\nنرجو سداد هذا المبلغ في أقرب وقت.\nشكراً،${signature}`;
    default:
      return `Hi ${clientName},\n\nFriendly reminder: invoice ${invoiceNumber} is still awaiting payment.\nAmount due: ${amount}\nDue date: ${due}\n\nPlease settle this amount at your earliest convenience.\nThank you,${signature}`;
  }
}

export function buildWhatsAppReminderUrl(params: ReminderParams & { phone?: string | null }): string {
  const message = formatWhatsAppReminderMessage(params);
  const sanitized = sanitizeWhatsAppPhone(params.phone);
  return sanitized
    ? `https://wa.me/${sanitized}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildEmailReminderUrl(params: ReminderParams & { email?: string | null }): string {
  const body = formatWhatsAppReminderMessage(params);
  const amount = formatMoney(params.balanceDue || 0, params.currency || 'USD', params.language);
  const subject = params.language === 'fr'
    ? `Rappel de paiement – Facture ${params.invoiceNumber} (${amount})`
    : params.language === 'ar'
      ? `تذكير بالدفع – الفاتورة ${params.invoiceNumber} (${amount})`
      : `Payment reminder – Invoice ${params.invoiceNumber} (${amount})`;
  const recipient = String(params.email || '').trim();
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
