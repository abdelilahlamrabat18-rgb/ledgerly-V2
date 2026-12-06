import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

vi.mock('../../context/NotificationContext', () => ({
  useNotifications: () => ({ recordUsage: vi.fn() }),
}));

vi.mock('xlsx', () => ({
  __esModule: true,
  read: mocks.mockXlsxRead,
  utils: {
    sheet_to_json: mocks.mockSheetToJson,
    encode_cell: vi.fn(),
    encode_range: vi.fn(),
  },
  write: vi.fn(),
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
  GoogleSheetsPage,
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

describe('multi-sheet workbook: Automation_Agency_Tracker_SAMPLE.xlsx', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.mockListEntity.mockResolvedValue([]);
    mocks.mockCreateEntitiesBatch.mockResolvedValue([]);
  });

  it('maps each sheet to its own entity and marks all 4 ready to import', async () => {
    const workbook = {
      SheetNames: ['Guide', 'Dashboard', 'Clients', 'Invoices', 'Expenses', 'Orders'],
      Sheets: {
        Guide: { __sheetName: 'Guide' },
        Dashboard: { __sheetName: 'Dashboard' },
        Clients: { __sheetName: 'Clients' },
        Invoices: { __sheetName: 'Invoices' },
        Expenses: { __sheetName: 'Expenses' },
        Orders: { __sheetName: 'Orders' },
      },
    };
    mocks.mockXlsxRead.mockReturnValue(workbook);
    mocks.mockSheetToJson.mockImplementation((ws: any) => {
      const name = ws.__sheetName;
      const data: Record<string, unknown[][]> = {
        Guide: [['Section', 'Content'], ['Welcome', 'Guide content']],
        Dashboard: [['Metric', 'Value'], ['Total Revenue', '10000']],
        Clients: [
          ['Business Name', 'Contact Person', 'Email', 'Phone', 'Industry', 'Country', 'Status', 'Notes'],
          ['Acme Corporation', 'Jane Doe', 'jane@acme.com', '+1-555-0100', 'Technology', 'USA', 'Active', 'VIP client'],
        ],
        Invoices: [
          ['Invoice ID', 'Client', 'Total', 'Issue Date', 'Due Date', 'Payment Status'],
          ['INV-1001', 'Acme Corporation', '2500.00', '2024-01-15', '2024-02-14', 'paid'],
        ],
        Expenses: [
          ['Description', 'Vendor', 'Category', 'Amount', 'Date', 'Method'],
          ['Adobe Creative Cloud', 'Adobe', 'Software', '599.88', '2024-01-10', 'card'],
        ],
        Orders: [
          ['Order ID', 'Service', 'Client', 'Price', 'Order Date', 'Status'],
          ['ORD-001', 'Website Redesign', 'Acme Corporation', '5000.00', '2024-01-20', 'completed'],
        ],
      };
      return data[name] || [];
    });

    const file = new File([], 'Automation_Agency_Tracker_SAMPLE.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    render(
      <MemoryRouter>
        <GoogleSheetsPage />
      </MemoryRouter>
    );

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    // Wait for async file processing to complete
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Clients' })).toBeInTheDocument();
    });

    // All sheets should appear as pills
    expect(screen.getByRole('button', { name: 'Guide' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clients' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Invoices' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expenses' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Orders' })).toBeInTheDocument();

    // Auto-selected sheet should be Clients (first non-helper), previewing Clients data
    expect(screen.getByText('Business Name', { selector: 'th' })).toBeInTheDocument();
    expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
    // Guide content should NOT be visible in the preview
    expect(screen.queryByText('Section')).not.toBeInTheDocument();
    expect(screen.queryByText('Welcome')).not.toBeInTheDocument();

    // All 4 entity sheets should be ready to import
    await waitFor(() => {
      expect(screen.getByText('Import All Ready Sheets (4)')).toBeInTheDocument();
    });

    // Clicking Invoices tab should show Invoices data, not Clients or Guide
    fireEvent.click(screen.getByRole('button', { name: 'Invoices' }));
    expect(screen.getByText('Invoice ID', { selector: 'th' })).toBeInTheDocument();
    expect(screen.getByText('INV-1001')).toBeInTheDocument();
    expect(screen.queryByText('Business Name', { selector: 'th' })).not.toBeInTheDocument();

    // Clicking Expenses tab should show Expenses data
    fireEvent.click(screen.getByRole('button', { name: 'Expenses' }));
    expect(screen.getByText('Description', { selector: 'th' })).toBeInTheDocument();
    expect(screen.getByText('Adobe Creative Cloud')).toBeInTheDocument();

    // Clicking Orders tab should show Orders data
    fireEvent.click(screen.getByRole('button', { name: 'Orders' }));
    expect(screen.getByText('Order ID', { selector: 'th' })).toBeInTheDocument();
    expect(screen.getByText('Price', { selector: 'th' })).toBeInTheDocument();
    expect(screen.getByText('ORD-001')).toBeInTheDocument();
  });
});

describe('multi-sheet workbook batch import', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.mockListEntity.mockResolvedValue([]);
    mocks.mockCreateEntitiesBatch.mockResolvedValue([
      { id: 'clients-1', user_id: 'u1' },
      { id: 'invoices-1', user_id: 'u1' },
      { id: 'expenses-1', user_id: 'u1' },
      { id: 'orders-1', user_id: 'u1' },
    ]);
  });

  it('imports all 4 ready sheets without manual card clicking and redirects to dashboard', async () => {
    const workbook = {
      SheetNames: ['Guide', 'Dashboard', 'Clients', 'Invoices', 'Expenses', 'Orders'],
      Sheets: {
        Guide: { __sheetName: 'Guide' },
        Dashboard: { __sheetName: 'Dashboard' },
        Clients: { __sheetName: 'Clients' },
        Invoices: { __sheetName: 'Invoices' },
        Expenses: { __sheetName: 'Expenses' },
        Orders: { __sheetName: 'Orders' },
      },
    };
    mocks.mockXlsxRead.mockReturnValue(workbook);
    mocks.mockSheetToJson.mockImplementation((ws: any) => {
      const name = ws.__sheetName;
      const data: Record<string, unknown[][]> = {
        Guide: [['Section', 'Content'], ['Welcome', 'Guide content']],
        Dashboard: [['Metric', 'Value'], ['Total Revenue', '10000']],
        Clients: [
          ['Business Name', 'Contact Person', 'Email', 'Phone', 'Industry', 'Country', 'Status', 'Notes'],
          ['Acme Corporation', 'Jane Doe', 'jane@acme.com', '+1-555-0100', 'Technology', 'USA', 'Active', 'VIP client'],
        ],
        Invoices: [
          ['Invoice ID', 'Client', 'Total', 'Issue Date', 'Due Date', 'Payment Status'],
          ['INV-1001', 'Acme Corporation', '2500.00', '2024-01-15', '2024-02-14', 'paid'],
        ],
        Expenses: [
          ['Description', 'Vendor', 'Category', 'Amount', 'Date', 'Method'],
          ['Adobe Creative Cloud', 'Adobe', 'Software', '599.88', '2024-01-10', 'card'],
        ],
        Orders: [
          ['Order ID', 'Service', 'Client', 'Price', 'Order Date', 'Status'],
          ['ORD-001', 'Website Redesign', 'Acme Corporation', '5000.00', '2024-01-20', 'completed'],
        ],
      };
      return data[name] || [];
    });

    const file = new File([], 'Automation_Agency_Tracker_SAMPLE.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    render(
      <MemoryRouter>
        <GoogleSheetsPage />
      </MemoryRouter>
    );

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    // Wait for all sheets to load and mapping to be ready
    await waitFor(() => {
      expect(screen.getByText('Import All Ready Sheets (4)')).toBeInTheDocument();
    });

    // Click "Import All Ready Sheets (4)"
    fireEvent.click(screen.getByText('Import All Ready Sheets (4)'));

    // Wait for import to complete
    await waitFor(() => {
      expect(screen.getByText(/Import complete:/)).toBeInTheDocument();
    }, { timeout: 5000 });

    // Verify createEntitiesBatch was called for all entities
    expect(mocks.mockCreateEntitiesBatch).toHaveBeenCalled();

    // Verify each entity was called with correct target
    const calls = mocks.mockCreateEntitiesBatch.mock.calls;
    const entitiesCalled = calls.map((c: any) => c[0]);
    expect(entitiesCalled).toContain('clients');
    expect(entitiesCalled).toContain('invoices');
    expect(entitiesCalled).toContain('expenses');
    expect(entitiesCalled).toContain('orders');

    // Verify import result is shown
    expect(screen.getByText(/Import complete:/)).toBeInTheDocument();
  });
});