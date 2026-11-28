import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Auto tax calculation in Invoice modal', () => {
  const invoicesPath = path.resolve('src/pages/app/InvoicesPage.tsx');
  const invoices = fs.readFileSync(invoicesPath, 'utf8');

  it('InvoiceForm includes tva_amount field', () => {
    expect(invoices).toMatch(/tva_amount: number \| null/);
  });

  it('InvoiceModal computes HT/TVA/TTC using computeTVA', () => {
    expect(invoices).toMatch(/computeTVA\(amount, rate\)/);
    expect(invoices).toMatch(/Subtotal \(HT\)/);
    expect(invoices).toMatch(/Total \(TTC\)/);
  });

  it('InvoiceModal syncs tva_amount into form via useEffect', () => {
    expect(invoices).toMatch(/tva_amount: tva/);
  });

  it('InvoiceModal save payload includes tva_amount', () => {
    expect(invoices).toMatch(/tva_amount: form\.tva_amount/);
  });

  it('openEdit initializes tva_amount from invoice', () => {
    expect(invoices).toMatch(/tva_amount: invoice\.tva_amount \?\? null/);
  });
});

describe('Auto tax calculation in Expense modal', () => {
  const expensesPath = path.resolve('src/pages/app/ExpensesPage.tsx');
  const expenses = fs.readFileSync(expensesPath, 'utf8');

  it('ExpenseForm includes tva_rate and tva_amount fields', () => {
    expect(expenses).toMatch(/tva_rate: TVARate \| null/);
    expect(expenses).toMatch(/tva_amount: number \| null/);
  });

  it('ExpenseModal computes HT/TVA/TTC using computeTVA', () => {
    expect(expenses).toMatch(/computeTVA\(amount, rate\)/);
    expect(expenses).toMatch(/Subtotal \(HT\)/);
    expect(expenses).toMatch(/Total \(TTC\)/);
  });

  it('ExpenseModal syncs tva_amount into form via useEffect', () => {
    expect(expenses).toMatch(/tva_amount: tva/);
  });

  it('ExpenseModal save payload includes tva_amount and tva_rate', () => {
    expect(expenses).toMatch(/tva_amount: form\.tva_amount/);
    expect(expenses).toMatch(/tva_rate: form\.tva_rate/);
  });

  it('openEdit initializes tva_amount from expense', () => {
    expect(expenses).toMatch(/tva_amount: expense\.tva_amount \?\? null/);
  });
});
