import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  mockListEntity: vi.fn(),
  mockCreateEntitiesBatch: vi.fn(),
  mockSheetToJson: vi.fn(),
  mockXlsxRead: vi.fn(),
}));

vi.mock('../../services/dataService', () => ({
  listEntity: mocks.mockListEntity,
  createEntitiesBatch: mocks.mockCreateEntitiesBatch,
  entityFields: {
    clients: ['name', 'email', 'phone', 'company', 'address', 'notes'],
    invoices: ['invoice_number', 'amount', 'amount_paid', 'balance_due', 'status', 'issue_date', 'due_date', 'notes', 'client_id', 'client_name'],
    expenses: ['description', 'category', 'amount', 'date', 'notes'],
    orders: ['product', 'quantity', 'total', 'status', 'order_date', 'notes', 'client_id', 'client_name'],
    payments: ['invoice_id', 'amount', 'payment_date', 'payment_method', 'reference', 'notes'],
  },
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, isDemo: false }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('../../context/PreferencesContext', () => ({
  usePreferences: () => ({
    getVendorCategory: vi.fn(),
    setVendorCategory: vi.fn(),
    language: 'en',
    formatCurrency: (v: number | null | undefined) => `$${Number(v || 0)}`,
    formatDate: (d?: string) => d ?? '—',
  }),
}));

vi.mock('xlsx', () => ({
  __esModule: true,
  default: {
    read: mocks.mockXlsxRead,
    utils: {
      sheet_to_json: mocks.mockSheetToJson,
      encode_cell: vi.fn(),
      encode_range: vi.fn(),
    },
    write: vi.fn(),
  },
}));

import {
  detectEntityFromSheetName,
  isSummaryReport,
} from './GoogleSheetsPage';

describe('detectEntityFromSheetName', () => {
  it('maps sheet names to entities', () => {
    expect(detectEntityFromSheetName('Clients')).toBe('clients');
    expect(detectEntityFromSheetName('Invoices')).toBe('invoices');
    expect(detectEntityFromSheetName('Expenses')).toBe('expenses');
    expect(detectEntityFromSheetName('Orders')).toBe('orders');
    // 'payments' is not in ENTITY_OPTIONS, so it returns null
    expect(detectEntityFromSheetName('Payments')).toBeNull();
  });

  it('matches singular forms', () => {
    expect(detectEntityFromSheetName('Invoice')).toBe('invoices');
    expect(detectEntityFromSheetName('Client')).toBe('clients');
    expect(detectEntityFromSheetName('Expense')).toBe('expenses');
    expect(detectEntityFromSheetName('Order')).toBe('orders');
  });

  it('is case-insensitive', () => {
    expect(detectEntityFromSheetName('CLIENTS')).toBe('clients');
    expect(detectEntityFromSheetName('invoices')).toBe('invoices');
  });

  it('returns null for helper/reference sheets', () => {
    expect(detectEntityFromSheetName('Guide')).toBeNull();
    expect(detectEntityFromSheetName('Dashboard')).toBeNull();
    expect(detectEntityFromSheetName('Lists')).toBeNull();
    expect(detectEntityFromSheetName('Summary')).toBeNull();
    expect(detectEntityFromSheetName('Read Me')).toBeNull();
    expect(detectEntityFromSheetName('Instructions')).toBeNull();
    expect(detectEntityFromSheetName('Overview')).toBeNull();
  });

  it('returns null for unknown sheet names', () => {
    expect(detectEntityFromSheetName('Random Sheet')).toBeNull();
    expect(detectEntityFromSheetName('')).toBeNull();
    expect(detectEntityFromSheetName(' ')).toBeNull();
  });
});

describe('isSummaryReport', () => {
  it('detects summary reports by header', () => {
    expect(isSummaryReport(['LedgerlyDemoWorkspace'], [])).toBe(true);
    expect(isSummaryReport(['summary'], [])).toBe(true);
    expect(isSummaryReport(['report'], [])).toBe(true);
  });

  it('detects sparse reports', () => {
    const headers = ['A', 'B', 'C'];
    const rows = [['x', '', ''], ['y', '', ''], ['z', '', ''], ['', '', '']];
    expect(isSummaryReport(headers, rows)).toBe(true);
  });

  it('returns false for normal data tables', () => {
    const headers = ['name', 'email', 'amount'];
    const rows = [['Acme', 'a@b.com', '100'], ['Globex', 'g@b.com', '200']];
    expect(isSummaryReport(headers, rows)).toBe(false);
  });

  it('returns false for empty rows', () => {
    expect(isSummaryReport(['name'], [])).toBe(false);
  });
});

describe('multi-sheet workbook entity routing', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.mockListEntity.mockResolvedValue([]);
    mocks.mockCreateEntitiesBatch.mockResolvedValue([]);
  });

  it('routes recognized sheet names to matching entities', () => {
    const routing: Record<string, string | null> = {
      Clients: 'clients',
      Invoices: 'invoices',
      Expenses: 'expenses',
      Orders: 'orders',
      Payments: null, // not in ENTITY_OPTIONS
      Guide: null,
      Dashboard: null,
      Lists: null,
      'Random Sheet': null,
    };
    Object.entries(routing).forEach(([sheet, expected]) => {
      expect(detectEntityFromSheetName(sheet)).toBe(expected);
    });
  });
});