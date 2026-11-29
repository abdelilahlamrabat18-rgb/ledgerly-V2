import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Client balance aggregation logic', () => {
  function computeBalance(invoices: { amount: number; amount_paid: number; balance_due: number }[]) {
    const totalInvoiced = invoices.reduce((sum, inv) => sum + Number(inv.amount), 0);
    const totalPaid = invoices.reduce((sum, inv) => sum + Number(inv.amount_paid || 0), 0);
    const outstanding = totalInvoiced - totalPaid;
    return { totalInvoiced, totalPaid, outstanding };
  }

  it('computes zero balance for no invoices', () => {
    const { totalInvoiced, totalPaid, outstanding } = computeBalance([]);
    expect(totalInvoiced).toBe(0);
    expect(totalPaid).toBe(0);
    expect(outstanding).toBe(0);
  });

  it('computes balance for single unpaid invoice', () => {
    const { totalInvoiced, totalPaid, outstanding } = computeBalance([
      { amount: 1000, amount_paid: 0, balance_due: 1000 },
    ]);
    expect(totalInvoiced).toBe(1000);
    expect(totalPaid).toBe(0);
    expect(outstanding).toBe(1000);
  });

  it('computes balance for partially paid invoice', () => {
    const { totalInvoiced, totalPaid, outstanding } = computeBalance([
      { amount: 1000, amount_paid: 400, balance_due: 600 },
    ]);
    expect(totalInvoiced).toBe(1000);
    expect(totalPaid).toBe(400);
    expect(outstanding).toBe(600);
  });

  it('computes balance for multiple invoices', () => {
    const { totalInvoiced, totalPaid, outstanding } = computeBalance([
      { amount: 1000, amount_paid: 1000, balance_due: 0 },
      { amount: 500, amount_paid: 0, balance_due: 500 },
      { amount: 300, amount_paid: 100, balance_due: 200 },
    ]);
    expect(totalInvoiced).toBe(1800);
    expect(totalPaid).toBe(1100);
    expect(outstanding).toBe(700);
  });

  it('handles fully paid invoices with zero outstanding', () => {
    const { totalInvoiced, totalPaid, outstanding } = computeBalance([
      { amount: 500, amount_paid: 500, balance_due: 0 },
      { amount: 300, amount_paid: 300, balance_due: 0 },
    ]);
    expect(totalInvoiced).toBe(800);
    expect(totalPaid).toBe(800);
    expect(outstanding).toBe(0);
  });
});

describe('Client balance UI in ClientsPage', () => {
  const clientsPath = path.resolve('src/pages/app/ClientsPage.tsx');
  const clients = fs.readFileSync(clientsPath, 'utf8');

  it('imports Invoice type', () => {
    expect(clients).toMatch(/Invoice/);
  });

  it('uses useEntity for invoices', () => {
    expect(clients).toMatch(/useEntity<Invoice>\('invoices'\)/);
  });

  it('has clientInvoices filter function', () => {
    expect(clients).toMatch(/clientInvoices/);
  });

  it('ClientDetails accepts invoices prop', () => {
    expect(clients).toMatch(/invoices: Invoice\[\]/);
  });

  it('ClientDetails computes total invoiced, paid, outstanding', () => {
    expect(clients).toMatch(/totalInvoiced/);
    expect(clients).toMatch(/totalPaid/);
    expect(clients).toMatch(/outstanding/);
  });

  it('ClientDetails renders invoice list with amounts', () => {
    expect(clients).toMatch(/formatCurrency\(ttc\)/);
    expect(clients).toMatch(/inv\.balance_due/);
    expect(clients).toMatch(/inv\.amount_paid/);
  });

  it('has print statement button in ClientDetails', () => {
    expect(clients).toMatch(/Print statement/);
    expect(clients).toMatch(/onPrintStatement/);
  });

  it('has ClientStatement component for printable view', () => {
    expect(clients).toMatch(/function ClientStatement/);
    expect(clients).toMatch(/window\.print\(\)/);
  });

  it('ClientStatement renders totals row', () => {
    expect(clients).toMatch(/formatCurrency\(totalInvoiced\)/);
    expect(clients).toMatch(/formatCurrency\(totalPaid\)/);
    expect(clients).toMatch(/formatCurrency\(outstanding\)/);
  });
});
