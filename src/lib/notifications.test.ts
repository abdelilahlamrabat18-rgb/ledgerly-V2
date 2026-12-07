import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  generateBillingNotifications,
  generateUsageNotifications,
  generateStaticNotifications,
  buildNotifications,
  countUnread,
  filterNotifications,
  loadNotificationState,
  saveNotificationState,
  loadUsage,
  saveUsage,
  incrementUsage,
  type Notification,
  type PersistedNotificationState,
} from './notifications';

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] ?? null),
    setItem: vi.fn((key: string, value: string) => { store[key] = value; }),
    clear: vi.fn(() => { store = {}; }),
    removeItem: vi.fn((key: string) => { delete store[key]; }),
  };
})();

Object.defineProperty(window, 'localStorage', { value: localStorageMock });

beforeEach(() => {
  localStorageMock.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.clearAllMocks();
});

const userId = 'test-user-1';
const dismissedSet = new Set<string>();

describe('generateBillingNotifications', () => {
  it('generates trial ending soon alert (<= 2 days)', () => {
    const notifications = generateBillingNotifications(
      true, // trialActive
      2, // trialDaysRemaining
      'trialing', // entitlement
      true, // hasCoreAccess
      dismissedSet,
      userId
    );
    const trialEnding = notifications.find((n) => n.id === `billing:trial-ending-2d:${userId}`);
    expect(trialEnding).toBeDefined();
    expect(trialEnding?.category).toBe('billing');
    expect(trialEnding?.priority).toBe('high');
    expect(trialEnding?.title).toBe('Trial ending soon');
    expect(trialEnding?.actionUrl).toBe('/billing');
  });

  it('does not generate trial ending alert when more than 3 days remain', () => {
    const notifications = generateBillingNotifications(
      true,
      5,
      'trialing',
      true,
      dismissedSet,
      userId
    );
    expect(notifications.find((n) => n.id === `billing:trial-ending:${userId}`)).toBeUndefined();
  });

  it('generates trial expired alert (0 days)', () => {
    const notifications = generateBillingNotifications(
      true,
      0,
      'trialing',
      true,
      dismissedSet,
      userId
    );
    const expired = notifications.find((n) => n.id === `billing:trial-expired:${userId}`);
    expect(expired).toBeDefined();
    expect(expired?.title).toBe('Trial expired');
    expect(expired?.priority).toBe('high');
  });

  it('generates payment past due alert', () => {
    const notifications = generateBillingNotifications(
      false,
      null,
      'past_due',
      true,
      dismissedSet,
      userId
    );
    const pastDue = notifications.find((n) => n.id === `billing:past-due:${userId}`);
    expect(pastDue).toBeDefined();
    expect(pastDue?.title).toBe('Payment past due');
    expect(pastDue?.priority).toBe('high');
  });

  it('generates no billing record alert', () => {
    const notifications = generateBillingNotifications(
      false,
      null,
      'no_provider',
      false,
      dismissedSet,
      userId
    );
    const noRecord = notifications.find((n) => n.id === `billing:no-record:${userId}`);
    expect(noRecord).toBeDefined();
    expect(noRecord?.title).toBe('No billing record found');
    expect(noRecord?.priority).toBe('high');
  });

  it('returns empty array when everything is fine (active, paid)', () => {
    const notifications = generateBillingNotifications(
      false,
      null,
      'active',
      true,
      dismissedSet,
      userId
    );
    expect(notifications).toEqual([]);
  });

  it('skips dismissed billing notifications', () => {
    const dismissed = new Set([`billing:trial-ending:${userId}`]);
    const notifications = generateBillingNotifications(
      true,
      2,
      'trialing',
      true,
      dismissed,
      userId
    );
    expect(notifications.find((n) => n.id === `billing:trial-ending:${userId}`)).toBeUndefined();
  });
});

describe('generateUsageNotifications', () => {
  it('generates 80% usage warning', () => {
    const notifications = generateUsageNotifications(
      1200, // current usage
      'starter', // plan (1500 limit)
      dismissedSet,
      { '80': false, '100': false },
      userId
    );
    const warning = notifications.find((n) => n.id === `usage:80:${userId}`);
    expect(warning).toBeDefined();
    expect(warning?.category).toBe('usage');
    expect(warning?.priority).toBe('high');
    expect(warning?.threshold).toBe('80');
    expect(warning?.actionUrl).toBe('/billing');
  });

  it('generates 100% limit reached alert', () => {
    const notifications = generateUsageNotifications(
      1500, // current usage
      'starter', // plan (1500 limit)
      dismissedSet,
      { '80': false, '100': false },
      userId
    );
    const limit = notifications.find((n) => n.id === `usage:100:${userId}`);
    expect(limit).toBeDefined();
    expect(limit?.category).toBe('usage');
    expect(limit?.priority).toBe('high');
    expect(limit?.threshold).toBe('100');
    expect(limit?.title).toBe('Monthly import limit reached');
  });

  it('does not generate usage notification below 80%', () => {
    const notifications = generateUsageNotifications(
      1199,
      'starter',
      dismissedSet,
      { '80': false, '100': false },
      userId
    );
    expect(notifications.length).toBe(0);
  });

  it('does not generate usage notification when usage is 0', () => {
    const notifications = generateUsageNotifications(
      0,
      'starter',
      dismissedSet,
      { '80': false, '100': false },
      userId
    );
    expect(notifications.length).toBe(0);
  });

  it('skips dismissed usage notifications', () => {
    const dismissed = new Set([`usage:80:${userId}`]);
    const notifications = generateUsageNotifications(
      1200,
      'starter',
      dismissed,
      { '80': false, '100': false },
      userId
    );
    expect(notifications.find((n) => n.id === `usage:80:${userId}`)).toBeUndefined();
  });

  it('respects usageAlertsSent - does not re-notify 80% after already sent', () => {
    const notifications = generateUsageNotifications(
      1200,
      'starter',
      dismissedSet,
      { '80': true, '100': false },
      userId
    );
    expect(notifications.find((n) => n.id === `usage:80:${userId}`)).toBeUndefined();
  });

  it('still generates 100% alert even if 80% was already sent', () => {
    const notifications = generateUsageNotifications(
      1500,
      'starter',
      dismissedSet,
      { '80': true, '100': false },
      userId
    );
    expect(notifications.find((n) => n.id === `usage:100:${userId}`)).toBeDefined();
  });
});

describe('generateStaticNotifications', () => {
  it('returns curated update and offer notifications', () => {
    const notifications = generateStaticNotifications(dismissedSet, userId);
    const updates = notifications.filter((n) => n.category === 'updates');
    const offers = notifications.filter((n) => n.category === 'offers');
    expect(updates.length).toBeGreaterThan(0);
    expect(offers.length).toBeGreaterThan(0);
    expect(updates.some((n) => n.priority === 'standard')).toBe(true);
    expect(offers.some((n) => n.priority === 'low')).toBe(true);
  });

  it('skips dismissed static notifications', () => {
    const dismissed = new Set([`updates:new-import-features:${userId}`]);
    const notifications = generateStaticNotifications(dismissed, userId);
    expect(notifications.find((n) => n.id === `updates:new-import-features:${userId}`)).toBeUndefined();
  });
});

describe('buildNotifications', () => {
  it('merges billing, usage, and static notifications', () => {
    const billing: Notification[] = [{
      id: 'billing:test',
      category: 'billing',
      priority: 'high',
      title: 'Test billing',
      message: 'Test',
      read: false,
      dismissed: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      dynamic: true,
    }];
    const usage: Notification[] = [];
    const staticItems: Notification[] = [{
      id: 'updates:test',
      category: 'updates',
      priority: 'standard',
      title: 'Test update',
      message: 'Test',
      read: false,
      dismissed: false,
      createdAt: '2026-01-02T00:00:00.000Z',
      dynamic: false,
    }];

    const result = buildNotifications(billing, usage, staticItems, {
      dismissedIds: [],
      readIds: [],
      usageAlertsSent: { '80': false, '100': false },
    });

    expect(result.length).toBe(2);
    // High priority first
    expect(result[0].id).toBe('billing:test');
    expect(result[1].id).toBe('updates:test');
  });

  it('applies read state from persisted storage', () => {
    const billing: Notification[] = [{
      id: 'billing:read-test',
      category: 'billing',
      priority: 'high',
      title: 'Read test',
      message: 'Test',
      read: false,
      dismissed: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      dynamic: true,
    }];

    const result = buildNotifications(billing, [], [], {
      dismissedIds: [],
      readIds: ['billing:read-test'],
      usageAlertsSent: { '80': false, '100': false },
    });

    expect(result[0].read).toBe(true);
  });

  it('filters out dismissed notifications', () => {
    const billing: Notification[] = [{
      id: 'billing:dismissed',
      category: 'billing',
      priority: 'high',
      title: 'Dismissed',
      message: 'Test',
      read: false,
      dismissed: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      dynamic: true,
    }];

    const result = buildNotifications(billing, [], [], {
      dismissedIds: ['billing:dismissed'],
      readIds: [],
      usageAlertsSent: { '80': false, '100': false },
    });

    expect(result.length).toBe(0);
  });
});

describe('countUnread', () => {
  it('counts unread, non-dismissed notifications', () => {
    const notifications: Notification[] = [
      { id: '1', category: 'billing', priority: 'high', title: 'A', message: 'B', read: false, dismissed: false, createdAt: '2026-01-01T00:00:00.000Z', dynamic: true },
      { id: '2', category: 'usage', priority: 'high', title: 'C', message: 'D', read: true, dismissed: false, createdAt: '2026-01-01T00:00:00.000Z', dynamic: true },
      { id: '3', category: 'offers', priority: 'low', title: 'E', message: 'F', read: false, dismissed: true, createdAt: '2026-01-01T00:00:00.000Z', dynamic: false },
    ];
    expect(countUnread(notifications)).toBe(1);
  });
});

describe('filterNotifications', () => {
  const notifications: Notification[] = [
    { id: 'b1', category: 'billing', priority: 'high', title: 'Billing 1', message: 'm', read: false, dismissed: false, createdAt: '2026-01-01T00:00:00.000Z', dynamic: true },
    { id: 'u1', category: 'usage', priority: 'high', title: 'Usage 1', message: 'm', read: false, dismissed: false, createdAt: '2026-01-01T00:00:00.000Z', dynamic: true },
    { id: 'up1', category: 'updates', priority: 'standard', title: 'Update 1', message: 'm', read: false, dismissed: false, createdAt: '2026-01-01T00:00:00.000Z', dynamic: false },
    { id: 'o1', category: 'offers', priority: 'low', title: 'Offer 1', message: 'm', read: false, dismissed: false, createdAt: '2026-01-01T00:00:00.000Z', dynamic: false },
  ];

  it('returns all when filter is "all"', () => {
    expect(filterNotifications(notifications, 'all').length).toBe(4);
  });

  it('returns billing + usage when filter is "alerts"', () => {
    const filtered = filterNotifications(notifications, 'alerts');
    expect(filtered.length).toBe(2);
    expect(filtered.every((n) => n.category === 'billing' || n.category === 'usage')).toBe(true);
  });

  it('returns updates + offers when filter is "updates-offers"', () => {
    const filtered = filterNotifications(notifications, 'updates-offers');
    expect(filtered.length).toBe(2);
    expect(filtered.every((n) => n.category === 'updates' || n.category === 'offers')).toBe(true);
  });

  it('returns only billing when filter is "billing"', () => {
    const filtered = filterNotifications(notifications, 'billing');
    expect(filtered.length).toBe(1);
    expect(filtered[0].category).toBe('billing');
  });
});

describe('loadNotificationState / saveNotificationState', () => {
  it('persists and loads state correctly', () => {
    const state: PersistedNotificationState = {
      dismissedIds: ['id-1'],
      readIds: ['id-2'],
      usageAlertsSent: { '80': true, '100': false },
    };
    saveNotificationState(userId, state);
    const loaded = loadNotificationState(userId);
    expect(loaded.dismissedIds).toEqual(['id-1']);
    expect(loaded.readIds).toEqual(['id-2']);
    expect(loaded.usageAlertsSent).toEqual({ '80': true, '100': false });
  });

  it('returns empty defaults when no data exists', () => {
    const loaded = loadNotificationState('nonexistent-user');
    expect(loaded.dismissedIds).toEqual([]);
    expect(loaded.readIds).toEqual([]);
    expect(loaded.usageAlertsSent).toEqual({ '80': false, '100': false });
  });

  it('handles corrupt localStorage data gracefully', () => {
    localStorageMock.setItem(`ledgerly:notifications:${userId}`, 'not-valid-json');
    const loaded = loadNotificationState(userId);
    expect(loaded.dismissedIds).toEqual([]);
    expect(loaded.readIds).toEqual([]);
  });
});

describe('loadUsage / saveUsage / incrementUsage', () => {
  it('loads and saves usage snapshot', () => {
    const usage = { monthlyImportedRows: 500, month: '2026-12' };
    saveUsage(userId, usage);
    const loaded = loadUsage(userId);
    expect(loaded.monthlyImportedRows).toBe(500);
    expect(loaded.month).toBe('2026-12');
  });

  it('increments usage correctly', () => {
    const first = incrementUsage(userId, 300);
    expect(first.monthlyImportedRows).toBe(300);
    const second = incrementUsage(userId, 200);
    expect(second.monthlyImportedRows).toBe(500);
  });

  it('resets usage at month boundary', () => {
    const oldUsage = { monthlyImportedRows: 1400, month: '2026-11' };
    saveUsage(userId, oldUsage);
    const loaded = loadUsage(userId);
    expect(loaded.monthlyImportedRows).toBe(0);
    expect(loaded.month).not.toBe('2026-11');
  });

  it('returns zero usage when no data exists', () => {
    const loaded = loadUsage('nonexistent-user');
    expect(loaded.monthlyImportedRows).toBe(0);
    expect(loaded.month).toBeDefined();
  });
});
