/**
 * Ledgerly in-app notification system.
 *
 * Pure, testable logic for generating tiered notifications (billing, usage,
 * updates, offers) and persisting read/dismiss state in localStorage scoped
 * by user ID.
 *
 * Dynamic alerts (billing thresholds, usage thresholds) regenerate from live
 * context data on each render. Static items (updates, offers) are curated.
 * Dismissed items stay dismissed; threshold alerts re-trigger when usage
 * crosses a new tier (80% -> 100%).
 */

import { getPlan, type PlanId } from '../config/plans';
import { isAtWarningThreshold } from './entitlements';

export type NotificationCategory = 'billing' | 'usage' | 'updates' | 'offers';
export type NotificationPriority = 'high' | 'standard' | 'low';

export interface Notification {
  id: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  message: string;
  read: boolean;
  dismissed: boolean;
  actionUrl?: string;
  actionLabel?: string;
  createdAt: string;
  threshold?: '80' | '100';
  dynamic: boolean;
}

export interface UsageSnapshot {
  monthlyImportedRows: number;
  month: string; // YYYY-MM
}

export interface PersistedNotificationState {
  dismissedIds: string[];
  readIds: string[];
  usageAlertsSent: Record<'80' | '100', boolean>;
}

const STORAGE_PREFIX = 'ledgerly:notifications:';
const USAGE_STORAGE_PREFIX = 'ledgerly:usage:';

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

function usageStorageKey(userId: string): string {
  return `${USAGE_STORAGE_PREFIX}${userId}`;
}

const CURRENT_MONTH = (): string => new Date().toISOString().slice(0, 7);

/**
 * Load persisted notification state for a user. Returns empty defaults when
 * localStorage is unavailable or no data exists.
 */
export function loadNotificationState(userId: string): PersistedNotificationState {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedNotificationState;
      return {
        dismissedIds: Array.isArray(parsed.dismissedIds) ? parsed.dismissedIds : [],
        readIds: Array.isArray(parsed.readIds) ? parsed.readIds : [],
        usageAlertsSent: parsed.usageAlertsSent || { '80': false, '100': false },
      };
    }
  } catch {}
  return { dismissedIds: [], readIds: [], usageAlertsSent: { '80': false, '100': false } };
}

/**
 * Persist notification state for a user. Safe to call when localStorage is
 * unavailable (silently no-ops).
 */
export function saveNotificationState(userId: string, state: PersistedNotificationState): void {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(state));
  } catch {}
}

/**
 * Load monthly row usage for a user. Resets automatically at month boundaries.
 */
export function loadUsage(userId: string): UsageSnapshot {
  try {
    const raw = window.localStorage.getItem(usageStorageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw) as UsageSnapshot;
      if (parsed.month !== CURRENT_MONTH()) {
        return { monthlyImportedRows: 0, month: CURRENT_MONTH() };
      }
      return parsed;
    }
  } catch {}
  return { monthlyImportedRows: 0, month: CURRENT_MONTH() };
}

/**
 * Persist monthly row usage for a user.
 */
export function saveUsage(userId: string, usage: UsageSnapshot): void {
  try {
    window.localStorage.setItem(usageStorageKey(userId), JSON.stringify(usage));
  } catch {}
}

/**
 * Increment monthly imported row usage by the given count. Returns the new
 * snapshot. Call this after a successful import.
 */
export function incrementUsage(userId: string, rows: number): UsageSnapshot {
  const current = loadUsage(userId);
  const next: UsageSnapshot = {
    monthlyImportedRows: current.monthlyImportedRows + rows,
    month: current.month,
  };
  saveUsage(userId, next);
  return next;
}

/**
 * Generate billing notifications from live BillingContext data. Only emits
 * alerts that are not already dismissed.
 */
export function generateBillingNotifications(
  trialActive: boolean,
  trialDaysRemaining: number | null,
  entitlement: string,
  hasCoreAccess: boolean,
  dismissedIds: Set<string>,
  userId: string
): Notification[] {
  const notifications: Notification[] = [];
  const now = new Date().toISOString();

  // Trial ending soon (<= 2 days remaining, still active) — 2-day pre-expiration notification
  if (trialActive && trialDaysRemaining !== null && trialDaysRemaining <= 2 && trialDaysRemaining >= 0) {
    const daySuffix = trialDaysRemaining === 0
      ? 'today'
      : trialDaysRemaining === 1
        ? 'tomorrow'
        : `${trialDaysRemaining} days`;
    if (!dismissedIds.has(`billing:trial-ending-2d:${userId}`)) {
      notifications.push({
        id: `billing:trial-ending-2d:${userId}`,
        category: 'billing',
        priority: 'high',
        title: 'Trial ending soon',
        message: `Your 14-day free trial ends in ${daySuffix} — complete payment to avoid workspace interruption.`,
        read: false,
        dismissed: false,
        actionUrl: '/billing',
        actionLabel: 'Complete payment',
        createdAt: now,
        dynamic: true,
      });
    }
  }

  // Trial expired (0 days remaining or trial_expired entitlement)
  if ((trialActive && trialDaysRemaining === 0) || entitlement === 'trial_expired') {
    if (!dismissedIds.has(`billing:trial-expired:${userId}`)) {
      notifications.push({
        id: `billing:trial-expired:${userId}`,
        category: 'billing',
        priority: 'high',
        title: 'Trial expired',
        message: 'Your free trial has ended. Choose a plan to continue using Ledgerly.',
        read: false,
        dismissed: false,
        actionUrl: '/billing',
        actionLabel: 'Choose a plan',
        createdAt: now,
        dynamic: true,
      });
    }
  }

  // Payment past due
  if (entitlement === 'past_due') {
    if (!dismissedIds.has(`billing:past-due:${userId}`)) {
      notifications.push({
        id: `billing:past-due:${userId}`,
        category: 'billing',
        priority: 'high',
        title: 'Payment past due',
        message: 'Your payment is past due. Please update your billing to restore full access.',
        read: false,
        dismissed: false,
        actionUrl: '/billing',
        actionLabel: 'Update billing',
        createdAt: now,
        dynamic: true,
      });
    }
  }

  // No billing record (not trialing, not paid, no core access)
  if (!trialActive && entitlement !== 'active' && entitlement !== 'past_due' && !hasCoreAccess) {
    if (!dismissedIds.has(`billing:no-record:${userId}`)) {
      notifications.push({
        id: `billing:no-record:${userId}`,
        category: 'billing',
        priority: 'high',
        title: 'No billing record found',
        message: 'Start a free 14-day trial to unlock core features.',
        read: false,
        dismissed: false,
        actionUrl: '/billing',
        actionLabel: 'Start trial',
        createdAt: now,
        dynamic: true,
      });
    }
  }

  return notifications;
}

/**
 * Generate usage notifications from current row import usage vs plan limit.
 * Tracks which thresholds have been alerted so dismissed alerts stay dismissed
 * while new threshold crossings (80% -> 100%) still surface.
 */
export function generateUsageNotifications(
  currentUsage: number,
  planId: PlanId | string | null,
  dismissedIds: Set<string>,
  usageAlertsSent: Record<'80' | '100', boolean>,
  userId: string
): Notification[] {
  const notifications: Notification[] = [];
  const plan = getPlan(planId);
  const limit = plan.maxMonthlyImportedRows;
  const now = new Date().toISOString();

  if (limit <= 0 || currentUsage <= 0) return notifications;

  const usagePercent = (currentUsage / limit) * 100;

  // Hard limit reached (100%)
  if (usagePercent >= 100) {
    if (!usageAlertsSent['100'] && !dismissedIds.has(`usage:100:${userId}`)) {
      notifications.push({
        id: `usage:100:${userId}`,
        category: 'usage',
        priority: 'high',
        title: 'Monthly import limit reached',
        message: `You've imported ${currentUsage.toLocaleString()}/${limit.toLocaleString()} rows this month. Upgrade to Pro for ${getPlan('pro').maxMonthlyImportedRows.toLocaleString()} rows/month.`,
        read: false,
        dismissed: false,
        actionUrl: '/billing',
        actionLabel: 'Upgrade to Pro',
        createdAt: now,
        threshold: '100',
        dynamic: true,
      });
    }
  }
  // Warning threshold (80% - 99%)
  else if (isAtWarningThreshold(currentUsage, limit)) {
    if (!usageAlertsSent['80'] && !dismissedIds.has(`usage:80:${userId}`)) {
      notifications.push({
        id: `usage:80:${userId}`,
        category: 'usage',
        priority: 'high',
        title: 'Import usage at 80%',
        message: `You've imported ${currentUsage.toLocaleString()}/${limit.toLocaleString()} rows this month (80% of your Starter allowance). Upgrade to Pro for ${getPlan('pro').maxMonthlyImportedRows.toLocaleString()} rows/month.`,
        read: false,
        dismissed: false,
        actionUrl: '/billing',
        actionLabel: 'Upgrade to Pro',
        createdAt: now,
        threshold: '80',
        dynamic: true,
      });
    }
  }

  return notifications;
}

/**
 * Curated static notifications (product updates, policy notices, offers).
 * These are not dynamic - they appear once and can be dismissed.
 */
export function generateStaticNotifications(
  dismissedIds: Set<string>,
  userId: string
): Notification[] {
  const now = new Date().toISOString();
  const notifications: Notification[] = [];

  const staticItems: Array<{
    id: string;
    category: NotificationCategory;
    priority: NotificationPriority;
    title: string;
    message: string;
    actionUrl?: string;
    actionLabel?: string;
  }> = [
    {
      id: `updates:new-import-features:${userId}`,
      category: 'updates',
      priority: 'standard',
      title: 'New: Google Sheets import',
      message: 'Import clients, invoices, expenses, and orders directly from Google Sheets. Multi-sheet workbooks are supported.',
      actionUrl: '/app/google-sheets',
      actionLabel: 'Try import',
    },
    {
      id: `updates:analytics-update:${userId}`,
      category: 'updates',
      priority: 'standard',
      title: 'Analytics refresh',
      message: 'New cash flow comparisons and profit margin breakdowns are now available on the Analytics page.',
      actionUrl: '/app/analytics',
      actionLabel: 'View analytics',
    },
    {
      id: `offers:annual-savings:${userId}`,
      category: 'offers',
      priority: 'low',
      title: 'Save with annual billing',
      message: 'Switch to annual on Starter and save $30/year, or on Pro and save $99/year.',
      actionUrl: '/billing',
      actionLabel: 'See plans',
    },
    {
      id: `offers:founding-member:${userId}`,
      category: 'offers',
      priority: 'low',
      title: 'Founding Member pricing',
      message: 'Locked-in founding member rates available for a limited time. Upgrade now to keep your rate.',
      actionUrl: '/billing',
      actionLabel: 'Upgrade now',
    },
  ];

  for (const item of staticItems) {
    if (!dismissedIds.has(item.id)) {
      notifications.push({
        ...item,
        read: false,
        dismissed: false,
        createdAt: now,
        dynamic: false,
      });
    }
  }

  return notifications;
}

/**
 * Merge all notification sources into a single sorted list. Dynamic alerts
 * are regenerated each call; static items are curated. Read/dismiss state is
 * applied from persisted storage.
 */
export function buildNotifications(
  billing: Notification[],
  usage: Notification[],
  staticItems: Notification[],
  persisted: PersistedNotificationState
): Notification[] {
  const all = [...billing, ...usage, ...staticItems];
  const dismissedSet = new Set(persisted.dismissedIds);
  const readSet = new Set(persisted.readIds);

  return all
    .filter((n) => !dismissedSet.has(n.id))
    .map((n) => ({
      ...n,
      read: readSet.has(n.id),
    }))
    .sort((a, b) => {
      // High priority first, then by createdAt descending
      const priorityOrder: Record<NotificationPriority, number> = { high: 0, standard: 1, low: 2 };
      const pa = priorityOrder[a.priority];
      const pb = priorityOrder[b.priority];
      if (pa !== pb) return pa - pb;
      return b.createdAt.localeCompare(a.createdAt);
    });
}

/**
 * Count unread (not read, not dismissed) notifications.
 */
export function countUnread(notifications: Notification[]): number {
  return notifications.filter((n) => !n.read && !n.dismissed).length;
}

/**
 * Filter notifications by category group.
 */
export function filterNotifications(
  notifications: Notification[],
  filter: 'all' | 'alerts' | 'updates-offers' | NotificationCategory
): Notification[] {
  if (filter === 'all') return notifications;
  if (filter === 'alerts') return notifications.filter((n) => n.category === 'billing' || n.category === 'usage');
  if (filter === 'updates-offers') return notifications.filter((n) => n.category === 'updates' || n.category === 'offers');
  return notifications.filter((n) => n.category === filter);
}
