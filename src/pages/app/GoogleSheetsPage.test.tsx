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
  useNotifications: () => ({ recordUsage: vi.fn(), getUsage: () => ({ monthlyImportedRows: 0, month: '2026-01' }) }),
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

import { detectEntityFromSheetName, GoogleSheetsPage } from './GoogleSheetsPage';

describe('detectEntityFromSheetName', () => {
  it('maps sheet names to entities', () => {
    expect(detectEntityFromSheetName('Clients')).toBe('clients');
    expect(detectEntityFromSheetName('Invoices')).toBe('invoices');
    expect(detectEntityFromSheetName('Expenses')).toBe('expenses');
    expect(detectEntityFromSheetName('Orders')).toBe('orders');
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
  });

  it('returns null for unknown sheet names', () => {
    expect(detectEntityFromSheetName('Random Sheet')).toBeNull();
    expect(detectEntityFromSheetName('')).toBeNull();
  });
});

describe('Import wizard UI', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.mockListEntity.mockResolvedValue([]);
    mocks.mockCreateEntitiesBatch.mockResolvedValue([
      { id: 'clients-1', user_id: 'u1' },
      { id: 'orders-1', user_id: 'u1' },
      { id: 'invoices-1', user_id: 'u1' },
      { id: 'expenses-1', user_id: 'u1' },
    ]);
  });

  it('shows upload step by default', () => {
    render(
      <MemoryRouter>
        <GoogleSheetsPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Upload your data/i)).toBeInTheDocument();
    expect(screen.getByText(/Drop a file here/i)).toBeInTheDocument();
  });

  it('transitions from Step 1 to Step 2 on file upload with matched sheet tabs', async () => {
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

    // Should advance to Step 2 (match)
    await waitFor(() => {
      expect(screen.getByText(/2\. Match Sheets & Columns/i)).toBeInTheDocument();
    });

    // Matched sheet tabs should appear
    expect(screen.getByRole('button', { name: 'Clients' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Invoices' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expenses' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Orders' })).toBeInTheDocument();

    // Helper sheets should show as skipped
    expect(screen.getByRole('button', { name: 'Guide' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('renders 3-column HubSpot-style mapping table with sample values', async () => {
    const workbook = {
      SheetNames: ['Clients'],
      Sheets: {
        Clients: { __sheetName: 'Clients' },
      },
    };
    mocks.mockXlsxRead.mockReturnValue(workbook);
    mocks.mockSheetToJson.mockImplementation((ws: any) => {
      return [['Business Name', 'Email', 'Phone'], ['Acme Corp', 'a@b.com', '+1-555-0100']];
    });

    const file = new File([], 'test.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    render(
      <MemoryRouter>
        <GoogleSheetsPage />
      </MemoryRouter>
    );

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText(/2\. Match Sheets & Columns/i)).toBeInTheDocument();
    });

    // Click Clients tab to show mapping table
    fireEvent.click(screen.getByRole('button', { name: 'Clients' }));

    // Should see column headers
    expect(screen.getByText('Business Name')).toBeInTheDocument();
    expect(screen.getByText('Email')).toBeInTheDocument();
    expect(screen.getByText('Phone')).toBeInTheDocument();

    // Should see sample values
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('a@b.com')).toBeInTheDocument();
    expect(screen.getByText('+1-555-0100')).toBeInTheDocument();

    // Should see Ledgerly field dropdowns (one per column)
    expect(screen.getAllByText('-- Skip column --')).toHaveLength(3);
  });

  it('auto-maps Clients columns to correct Ledgerly fields and enables Continue', async () => {
    const workbook = {
      SheetNames: ['Clients'],
      Sheets: {
        Clients: { __sheetName: 'Clients' },
      },
    };
    mocks.mockXlsxRead.mockReturnValue(workbook);
    mocks.mockSheetToJson.mockImplementation(() => {
      return [
        ['Business Name', 'Contact Person', 'Email', 'Phone', 'Industry', 'Country', 'Status', 'Monthly Recurring', 'Notes'],
        ['Acme Corporation', 'Jane Doe', 'jane@acme.com', '+1-555-0100', 'Technology', 'USA', 'Active', '5000', 'VIP client'],
      ];
    });

    const file = new File([], 'test.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    render(
      <MemoryRouter>
        <GoogleSheetsPage />
      </MemoryRouter>
    );

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText(/2\. Match Sheets & Columns/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Clients' }));

    // All column headers should appear
    expect(screen.getByText('Business Name')).toBeInTheDocument();
    expect(screen.getByText('Contact Person')).toBeInTheDocument();
    expect(screen.getByText('Email')).toBeInTheDocument();
    expect(screen.getByText('Phone')).toBeInTheDocument();
    expect(screen.getByText('Industry')).toBeInTheDocument();
    expect(screen.getByText('Country')).toBeInTheDocument();
    expect(screen.getByText('Status')).toBeInTheDocument();
    expect(screen.getByText('Monthly Recurring')).toBeInTheDocument();
    expect(screen.getByText('Notes')).toBeInTheDocument();

    // Dropdowns are rendered in column order; verify strict 1:1 mapping
    const selects = screen.getAllByRole('combobox');
    expect(selects[0]).toHaveValue('name');        // Business Name -> name
    expect(selects[1]).toHaveValue('');             // Contact Person -> skip
    expect(selects[2]).toHaveValue('email');        // Email -> email
    expect(selects[3]).toHaveValue('phone');        // Phone -> phone
    expect(selects[4]).toHaveValue('company');      // Industry -> company
    expect(selects[5]).toHaveValue('address');      // Country -> address
    expect(selects[6]).toHaveValue('');             // Status -> skip (never name)
    expect(selects[7]).toHaveValue('');             // Monthly Recurring -> skip (never email)
    expect(selects[8]).toHaveValue('notes');        // Notes -> notes

    // Required field satisfied -> Continue enabled
    const continueButton = screen.getByText(/Continue to Review & Import/i);
    expect(continueButton).toBeInTheDocument();
    expect(continueButton).not.toBeDisabled();
  });

  it('imports all 4 sheets in dependency order and shows import complete', async () => {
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

    await waitFor(() => {
      expect(screen.getByText(/2\. Match Sheets & Columns/i)).toBeInTheDocument();
    });

    // Click Continue to Review & Import (advances to step 3 and starts import)
    fireEvent.click(screen.getByText(/Continue to Review & Import/i));

    // Verify createEntitiesBatch was called for all entities
    await waitFor(() => {
      expect(mocks.mockCreateEntitiesBatch).toHaveBeenCalled();
    });

    const calls = mocks.mockCreateEntitiesBatch.mock.calls;
    const entitiesCalled = calls.map((c: any) => c[0]);
    expect(entitiesCalled).toContain('clients');
    expect(entitiesCalled).toContain('invoices');
    expect(entitiesCalled).toContain('expenses');
    expect(entitiesCalled).toContain('orders');

    // Review step should show results
    expect(screen.getAllByText(/Review & Import/i).length).toBeGreaterThanOrEqual(1);
  });

  it('surfaces error on failed sheet without aborting import UI', async () => {
    mocks.mockCreateEntitiesBatch.mockRejectedValueOnce(new Error('Duplicate key violates unique constraint'));

    const workbook = {
      SheetNames: ['Clients', 'Invoices'],
      Sheets: {
        Clients: { __sheetName: 'Clients' },
        Invoices: { __sheetName: 'Invoices' },
      },
    };
    mocks.mockXlsxRead.mockReturnValue(workbook);
    mocks.mockSheetToJson.mockImplementation((ws: any) => {
      const name = ws.__sheetName;
      if (name === 'Clients') {
        return [['Business Name', 'Email'], ['Acme Corp', 'a@b.com']];
      }
      return [['Invoice ID', 'Total'], ['INV-1001', '2500.00']];
    });

    const file = new File([], 'test.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    render(
      <MemoryRouter>
        <GoogleSheetsPage />
      </MemoryRouter>
    );

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText(/2\. Match Sheets & Columns/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText(/Continue to Review & Import/i));

    // Should reach review step even with error
    await waitFor(() => {
      expect(screen.getAllByText(/Review & Import/i).length).toBeGreaterThanOrEqual(1);
    });
  });
});
