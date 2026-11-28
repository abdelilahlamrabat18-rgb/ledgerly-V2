import type { Invoice } from '../types';

export type SupportedLanguage = 'en' | 'fr' | 'ar';

/**
 * Builds a localized, polite WhatsApp payment reminder message.
 * Never includes sensitive data beyond what's already on the invoice.
 */
export function formatWhatsAppReminderMessage({
  language,
  clientName,
  invoiceNumber,
  balanceDue,
  dueDate,
}: {
  language: SupportedLanguage;
  clientName: string;
  invoiceNumber: string;
  balanceDue: number;
  dueDate: string | null | undefined;
}): string {
  const t = (en: string, fr: string, ar: string): string => {
    switch (language) {
      case 'fr': return fr;
      case 'ar': return ar;
      default: return en;
    }
  };

  const amount = new Intl.NumberFormat(language, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(balanceDue || 0);

  const due = dueDate ? new Date(dueDate).toLocaleDateString(language) : t('not specified', 'non spécifié', 'غير محدد');

  switch (language) {
    case 'fr':
      return `Bonjour ${clientName},\n\nRappel amical : la facture ${invoiceNumber} est toujours en attente de paiement.\nMontant dû : ${amount}\nDate d'échéance : ${due}\n\nMerci de régler ce montant dès que possible.\nCordialement,`;
    case 'ar':
      return `مرحباً ${clientName},\n\nتذكير لطيف: الفاتورة ${invoiceNumber} لا تزال بانتظار الدفع.\nالمبلغ المستحق: ${amount}\nتاريخ الاستحقاق: ${due}\n\nنرجو سداد هذا المبلغ في أقرب وقت.\nشكراً،`;
    default:
      return `Hi ${clientName},\n\nFriendly reminder: invoice ${invoiceNumber} is still awaiting payment.\nAmount due: ${amount}\nDue date: ${due}\n\nPlease settle this amount at your earliest convenience.\nThank you,`;
  }
}
