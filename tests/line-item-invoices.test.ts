import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import type { InvoiceLineItem, TVARate } from '../src/types';
import { computeLineItemTotals, computeTVA } from '../src/lib/tva';

describe('computeLineItemTotals', () => {
  const lineItems: InvoiceLineItem[] = [
    { id: 'li-1', description: 'Consulting', quantity: 2, unit_price: 500, line_total: 1000 },
    { id: 'li-2', description: 'Design', quantity: 1, unit_price: 300, line_total: 300 },
  ];

  it('computes subtotal from line items', () => {
    const result = computeLineItemTotals(lineItems, null);
    expect(result.subtotal).toBe(1300);
  });

  it('computes TVA on subtotal', () => {
    const result = computeLineItemTotals(lineItems, '20%');
    expect(result.tva).toBe(260);
    expect(result.total).toBe(1560);
  });

  it('computes line totals correctly', () => {
    const result = computeLineItemTotals(lineItems, null);
    expect(result.lineItemsWithTotals[0].line_total).toBe(1000);
    expect(result.lineItemsWithTotals[1].line_total).toBe(300);
  });

  it('handles empty line items', () => {
    const result = computeLineItemTotals([], '20%');
    expect(result.subtotal).toBe(0);
    expect(result.tva).toBe(0);
    expect(result.total).toBe(0);
    expect(result.lineItemsWithTotals).toEqual([]);
  });

  it('rounds line totals to 2 decimals', () => {
    const items: InvoiceLineItem[] = [{ id: 'li-1', description: 'Item', quantity: 3, unit_price: 33.333, line_total: 0 }];
    const result = computeLineItemTotals(items, '0%');
    expect(result.lineItemsWithTotals[0].line_total).toBe(100);
    expect(result.subtotal).toBe(100);
  });

  it('applies TVA rate correctly on line item subtotal', () => {
    const items: InvoiceLineItem[] = [
      { id: 'li-1', description: 'A', quantity: 1, unit_price: 100, line_total: 100 },
      { id: 'li-2', description: 'B', quantity: 1, unit_price: 200, line_total: 200 },
    ];
    const result = computeLineItemTotals(items, '10%');
    expect(result.subtotal).toBe(300);
    expect(result.tva).toBe(30);
    expect(result.total).toBe(330);
  });
});

describe('Line item invoice backward compatibility', () => {
  const invoicesPath = path.resolve('src/pages/app/InvoicesPage.tsx');
  const invoices = fs.readFileSync(invoicesPath, 'utf8');

  it('InvoiceForm includes line_items field', () => {
    expect(invoices).toMatch(/line_items: InvoiceLineItem\[\]/);
  });

  it('emptyForm initializes line_items as empty array', () => {
    expect(invoices).toMatch(/line_items: \[\]/);
  });

  it('openEdit loads line_items from invoice', () => {
    expect(invoices).toMatch(/line_items: invoice\.line_items \|\| \[\]/);
  });

  it('save payload includes line_items', () => {
    expect(invoices).toMatch(/line_items: form\.line_items/);
  });

  it('InvoiceModal renders line items table', () => {
    expect(invoices).toMatch(/Line items/);
    expect(invoices).toMatch(/addLineItem/);
    expect(invoices).toMatch(/removeLineItem/);
    expect(invoices).toMatch(/updateLineItemField/);
  });

  it('InvoiceModal computes from line items when present', () => {
    expect(invoices).toMatch(/computeLineItemTotals/);
    expect(invoices).toMatch(/hasLineItems/);
  });

  it('clears line items when amount field is edited directly', () => {
    expect(invoices).toMatch(/setLineItems\(\[\]\)/);
    expect(invoices).toMatch(/line_items: \[\]/);
  });
});

describe('InvoicePrintModal line item rendering', () => {
  const printPath = path.resolve('src/components/shared/InvoicePrintModal.tsx');
  const print = fs.readFileSync(printPath, 'utf8');

  it('imports computeLineItemTotals', () => {
    expect(print).toMatch(/computeLineItemTotals/);
  });

  it('imports InvoiceLineItem type', () => {
    expect(print).toMatch(/InvoiceLineItem/);
  });

  it('renders itemized line rows when line_items present', () => {
    expect(print).toMatch(/hasLineItems/);
    expect(print).toMatch(/lineItems\.map/);
    expect(print).toMatch(/item\.description/);
    expect(print).toMatch(/item\.quantity/);
    expect(print).toMatch(/item\.unit_price/);
    expect(print).toMatch(/item\.line_total/);
  });

  it('falls back to single row when no line items', () => {
    expect(print).toMatch(/invoice\.invoice_number/);
  });

  it('includes qty, unit price, line total columns', () => {
    expect(print).toMatch(/Qty/);
    expect(print).toMatch(/Unit price/);
    expect(print).toMatch(/Line total/);
  });
});
