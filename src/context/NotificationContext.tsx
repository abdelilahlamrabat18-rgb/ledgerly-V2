import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { useBilling } from './BillingContext';
import { getPlan, type PlanId } from '../config/plans';
import {
  buildNotifications,
  countUnread,
  filterNotifications,
  generateBillingNotifications,
  generateStaticNotifications,
  generateUsageNotifications,
  loadNotificationState,
  loadUsage,
  saveNotificationState,
  incrementUsage,
  type Notification,
  type NotificationCategory,
  type PersistedNotificationState,
} from '../lib/notifications';

export type FilterValue = 'all' | 'alerts' | 'updates-offers' | NotificationCategory;

interface NotificationContextValue {
  notifications: Notification[];
  unreadCount: number;
  open: boolean;
  setOpen: (open: boolean) => void;
  filter: FilterValue;
  setFilter: (filter: FilterValue) => void;
  markAsRead: (id: string) => void;
  dismiss: (id: string) => void;
  markAllAsRead: () => void;
  recordUsage: (rows: number) => void;
  getUsage: () => { monthlyImportedRows: number; month: string };
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user, isDemo } = useAuth();
  const {
    state,
    trialActive,
    trialDaysRemaining,
    entitlement,
    hasCoreAccess,
    loading: billingLoading,
  } = useBilling();

  const userId = user?.id ?? 'demo';
  const isDemoMode = isDemo;

  const planFromBilling: PlanId | string | null = state?.trial?.plan ?? null;

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [persisted, setPersisted] = useState<PersistedNotificationState>({
    dismissedIds: [],
    readIds: [],
    usageAlertsSent: { '80': false, '100': false },
  });
  const [filter, setFilter] = useState<FilterValue>('all');
  const [open, setOpen] = useState(false);

  const initializedRef = useRef(false);

  // Load persisted state on mount
  useEffect(() => {
    const state = loadNotificationState(userId);
    setPersisted(state);
  }, [userId]);

  // Rebuild notifications when billing data, persisted state changes
  useEffect(() => {
    if (isDemoMode) {
      setNotifications([]);
      return;
    }
    const dismissedSet = new Set(persisted.dismissedIds);

    const billing = generateBillingNotifications(
      trialActive,
      trialDaysRemaining,
      entitlement,
      hasCoreAccess,
      dismissedSet,
      userId
    );

    const usage = generateUsageNotifications(
      loadUsage(userId).monthlyImportedRows,
      planFromBilling,
      dismissedSet,
      persisted.usageAlertsSent,
      userId
    );

    const staticItems = generateStaticNotifications(dismissedSet, userId);

    const next = buildNotifications(billing, usage, staticItems, persisted);
    setNotifications(next);
  }, [trialActive, trialDaysRemaining, entitlement, hasCoreAccess, persisted, planFromBilling, userId, isDemoMode]);

  // Persist state whenever dismissed/read/usageAlertsSent changes (skip first mount)
  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      return;
    }
    saveNotificationState(userId, persisted);
  }, [persisted, userId]);

  const markAsRead = useCallback((id: string) => {
    setNotifications((current) =>
      current.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
    setPersisted((p) => {
      if (p.readIds.includes(id)) return p;
      return { ...p, readIds: [...p.readIds, id] };
    });
  }, []);

  const dismiss = useCallback((id: string) => {
    setNotifications((current) => current.filter((n) => n.id !== id));
    setPersisted((p) => {
      if (p.dismissedIds.includes(id)) return p;
      const nextDismissed = [...p.dismissedIds, id];
      let nextAlerts = { ...p.usageAlertsSent };
      if (id === `usage:80:${userId}`) nextAlerts['80'] = true;
      if (id === `usage:100:${userId}`) nextAlerts['100'] = true;
      return { ...p, dismissedIds: nextDismissed, usageAlertsSent: nextAlerts };
    });
  }, [userId]);

  const markAllAsRead = useCallback(() => {
    setNotifications((current) => {
      const allIds = current.map((n) => n.id);
      setPersisted((p) => {
        const newRead = allIds.filter((id) => !p.readIds.includes(id));
        if (newRead.length === 0) return p;
        return { ...p, readIds: [...p.readIds, ...newRead] };
      });
      return current.map((n) => ({ ...n, read: true }));
    });
  }, []);

  const recordUsage = useCallback((rows: number) => {
    const next = incrementUsage(userId, rows);
    const dismissedSet = new Set(persisted.dismissedIds);
    const usage = generateUsageNotifications(
      next.monthlyImportedRows,
      planFromBilling,
      dismissedSet,
      persisted.usageAlertsSent,
      userId
    );
    const billing = generateBillingNotifications(
      trialActive,
      trialDaysRemaining,
      entitlement,
      hasCoreAccess,
      dismissedSet,
      userId
    );
    const staticItems = generateStaticNotifications(dismissedSet, userId);
    setNotifications(buildNotifications(billing, usage, staticItems, persisted));
  }, [userId, persisted, planFromBilling, trialActive, trialDaysRemaining, entitlement, hasCoreAccess]);

  const getUsage = useCallback(() => loadUsage(userId), [userId]);

  const value: NotificationContextValue = useMemo(
    () => ({
      notifications,
      unreadCount: countUnread(notifications),
      open,
      setOpen,
      filter,
      setFilter,
      markAsRead,
      dismiss,
      markAllAsRead,
      recordUsage,
      getUsage,
    }),
    [notifications, open, setOpen, filter, setFilter, markAsRead, dismiss, markAllAsRead, recordUsage, getUsage]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotifications must be used inside NotificationProvider');
  return context;
}

export { NotificationContext };
