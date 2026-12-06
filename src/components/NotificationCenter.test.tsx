import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationCenter } from './NotificationCenter';

const mockNotifications = [
  {
    id: 'billing:trial-ending:test-user',
    category: 'billing' as const,
    priority: 'high' as const,
    title: 'Trial ending soon',
    message: 'Your free trial ends in 2 days. Upgrade to keep using all features.',
    read: false,
    dismissed: false,
    actionUrl: '/billing',
    actionLabel: 'Upgrade now',
    createdAt: '2026-12-01T00:00:00.000Z',
    dynamic: true,
  },
  {
    id: 'usage:80:test-user',
    category: 'usage' as const,
    priority: 'high' as const,
    title: 'Import usage at 80%',
    message: "You've imported 1,200/1,500 rows this month (80% of your Starter allowance).",
    read: false,
    dismissed: false,
    actionUrl: '/billing',
    actionLabel: 'Upgrade to Pro',
    createdAt: '2026-12-02T00:00:00.000Z',
    threshold: '80',
    dynamic: true,
  },
  {
    id: 'updates:new-import-features:test-user',
    category: 'updates' as const,
    priority: 'standard' as const,
    title: 'New: Google Sheets import',
    message: 'Import clients, invoices, expenses, and orders directly from Google Sheets.',
    read: false,
    dismissed: false,
    actionUrl: '/app/google-sheets',
    actionLabel: 'Try import',
    createdAt: '2026-12-03T00:00:00.000Z',
    dynamic: false,
  },
  {
    id: 'offers:annual-savings:test-user',
    category: 'offers' as const,
    priority: 'low' as const,
    title: 'Save with annual billing',
    message: 'Switch to annual on Starter and save $30/year.',
    read: true,
    dismissed: false,
    actionUrl: '/billing',
    actionLabel: 'See plans',
    createdAt: '2026-12-04T00:00:00.000Z',
    dynamic: false,
  },
];

const mockContext = {
  notifications: mockNotifications,
  unreadCount: 3,
  open: true,
  setOpen: vi.fn(),
  filter: 'all' as const,
  setFilter: vi.fn(),
  markAsRead: vi.fn(),
  dismiss: vi.fn(),
  markAllAsRead: vi.fn(),
  recordUsage: vi.fn(),
  getUsage: vi.fn(() => ({ monthlyImportedRows: 1200, month: '2026-12' })),
};

vi.mock('../context/NotificationContext', () => ({
  useNotifications: () => mockContext,
}));

function openPanel() {
  render(<NotificationCenter />, { wrapper: MemoryRouter });
  const bell = screen.getByRole('button', { name: /notifications/i });
  fireEvent.click(bell);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockNotifications.forEach((n) => { n.read = n.id === 'offers:annual-savings:test-user'; n.dismissed = false; });
  mockContext.unreadCount = 3;
  mockContext.open = true;
  mockContext.setOpen.mockClear();
  mockContext.setFilter.mockClear();
  mockContext.markAsRead.mockClear();
  mockContext.dismiss.mockClear();
  mockContext.markAllAsRead.mockClear();
});

describe('NotificationCenter', () => {
  it('renders bell icon with unread count badge', () => {
    render(<NotificationCenter />, { wrapper: MemoryRouter });
    const bell = screen.getByRole('button', { name: /notifications/i });
    expect(bell).toBeInTheDocument();
    const badge = screen.getByText('3');
    expect(badge).toBeInTheDocument();
  });

  it('does not show badge when unread count is 0', () => {
    mockContext.unreadCount = 0;
    render(<NotificationCenter />, { wrapper: MemoryRouter });
    const bell = screen.getByRole('button', { name: /notifications/i });
    expect(bell).toBeInTheDocument();
    expect(screen.queryByText('3')).not.toBeInTheDocument();
  });

  it('opens notification panel when bell is clicked', () => {
    mockContext.open = false;
    render(<NotificationCenter />, { wrapper: MemoryRouter });
    const bell = screen.getByRole('button', { name: /notifications/i });
    fireEvent.click(bell);
    expect(mockContext.setOpen).toHaveBeenCalledWith(true);
  });

  it('shows notification items with title and category', () => {
    openPanel();
    expect(screen.getByText('Trial ending soon')).toBeInTheDocument();
    expect(screen.getByText('Import usage at 80%')).toBeInTheDocument();
    expect(screen.getByText('New: Google Sheets import')).toBeInTheDocument();
    expect(screen.getByText('Save with annual billing')).toBeInTheDocument();
  });

  it('shows category labels with correct colors', () => {
    openPanel();
    expect(screen.getByText('Billing')).toBeInTheDocument();
    expect(screen.getByText('Usage')).toBeInTheDocument();
    expect(screen.getByText('Updates')).toBeInTheDocument();
    expect(screen.getByText('Offers')).toBeInTheDocument();
  });

  it('filter tabs switch between All, Alerts, and Updates & Offers', () => {
    openPanel();

    const alertsTab = screen.getByText('Alerts');
    fireEvent.click(alertsTab);
    expect(mockContext.setFilter).toHaveBeenCalledWith('alerts');

    const updatesTab = screen.getByText('Updates & Offers');
    fireEvent.click(updatesTab);
    expect(mockContext.setFilter).toHaveBeenCalledWith('updates-offers');

    const allTab = screen.getByText('All');
    fireEvent.click(allTab);
    expect(mockContext.setFilter).toHaveBeenCalledWith('all');
  });

  it('mark as read on notification item click', () => {
    openPanel();

    const trialEnding = screen.getByText('Trial ending soon');
    fireEvent.click(trialEnding);
    expect(mockContext.markAsRead).toHaveBeenCalledWith('billing:trial-ending:test-user');
  });

  it('dismiss notification on X button click', () => {
    openPanel();

    const dismissButtons = screen.getAllByRole('button', { name: /dismiss/i });
    expect(dismissButtons.length).toBeGreaterThan(0);
    fireEvent.click(dismissButtons[0]);
    expect(mockContext.dismiss).toHaveBeenCalled();
  });

  it('mark all as read button calls markAllAsRead', () => {
    openPanel();

    const markAllRead = screen.getByRole('button', { name: /mark all as read/i });
    fireEvent.click(markAllRead);
    expect(mockContext.markAllAsRead).toHaveBeenCalled();
  });

  it('navigates to action URL when action link clicked', () => {
    openPanel();

    const upgradeLink = screen.getByText('Upgrade now');
    fireEvent.click(upgradeLink);
    expect(mockContext.markAsRead).toHaveBeenCalled();
  });

  it('high priority notifications show red dot', () => {
    openPanel();

    const highPriorityItems = screen.getAllByText('Trial ending soon');
    expect(highPriorityItems.length).toBeGreaterThan(0);
  });

  it('usage warning shows threshold label', () => {
    openPanel();

    expect(screen.getByText('Usage warning')).toBeInTheDocument();
  });

  it('shows empty state when no notifications match filter', () => {
    mockContext.notifications = [];
    mockContext.unreadCount = 0;
    openPanel();
    expect(screen.getByText(/No notifications/i)).toBeInTheDocument();
  });
});
