import { Bell, BellMinus, ChevronRight, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useNotifications, type FilterValue } from '../context/NotificationContext';
import type { Notification } from '../lib/notifications';
import { filterNotifications } from '../lib/notifications';

const categoryLabels: Record<string, string> = {
  billing: 'Billing',
  usage: 'Usage',
  updates: 'Updates',
  offers: 'Offers',
};

const categoryColors: Record<string, string> = {
  billing: '#c53030',
  usage: '#b45309',
  updates: '#1e4d36',
  offers: '#6b7280',
};

const FILTER_TABS: { key: FilterValue; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'alerts', label: 'Alerts' },
  { key: 'updates-offers', label: 'Updates & Offers' },
];

function priorityDot(priority: string): ReactNode {
  const color = priority === 'high' ? '#c53030' : priority === 'standard' ? '#b45309' : '#9aa4b2';
  return (
    <span
      style={{
        display: 'inline-block',
        width: 8,
        height: 8,
        borderRadius: '50%',
        background: color,
        flexShrink: 0,
      }}
    />
  );
}

export function NotificationCenter() {
  const {
    notifications,
    unreadCount,
    open,
    setOpen,
    filter,
    setFilter,
    markAsRead,
    dismiss,
    markAllAsRead,
  } = useNotifications();
  const navigate = useNavigate();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  const filtered = filterNotifications(notifications, filter);
  const alertCount = notifications.filter((n) => n.category === 'billing' || n.category === 'usage').length;

  const handleDismiss = (id: string) => {
    dismiss(id);
  };

  const handleMarkRead = (id: string) => {
    markAsRead(id);
  };

  const handleAction = (url?: string) => {
    if (!url) return;
    setOpen(false);
    setAnchorEl(null);
    navigate(url);
  };

  const close = () => {
    setOpen(false);
    setAnchorEl(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };

  return (
    <div style={{ position: 'relative', display: 'inline-block' }}>
      <button
        className="icon-button"
        aria-label="Notifications"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? 'notification-panel' : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
          setAnchorEl(e.currentTarget as HTMLElement);
        }}
        style={{ position: 'relative', padding: 7, display: 'grid', placeItems: 'center' }}
      >
        <Bell size={17} style={{ color: unreadCount > 0 ? '#c53030' : '#8390a0' }} />
        {unreadCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: 2,
              right: 2,
              width: 18,
              height: 18,
              borderRadius: '50%',
              background: '#c53030',
              color: '#fff',
              fontSize: 10,
              fontWeight: 800,
              display: 'grid',
              placeItems: 'center',
              lineHeight: 1,
            }}
            aria-label={`${unreadCount} unread notifications`}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && anchorEl && (
        <div
          id="notification-panel"
          role="dialog"
          aria-modal="true"
          aria-label="Notifications"
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: 8,
            width: 380,
            background: '#fff',
            border: '1px solid var(--border)',
            borderRadius: 11,
            boxShadow: '0 24px 70px rgba(26,23,20,0.2)',
            zIndex: 60,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          }}
          onKeyDown={handleKeyDown}
        >
          <div style={{ padding: 16, borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#1A1714', letterSpacing: '-0.04em' }}>Notifications</h2>
              <p style={{ margin: 2, color: '#718096', fontSize: 11 }}>{unreadCount} unread</p>
            </div>
            {notifications.length > 0 && (
              <button
                onClick={() => { markAllAsRead(); }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#F2652F',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                Mark all as read
              </button>
            )}
          </div>

          {/* Filter tabs */}
          <div style={{ display: 'flex', borderBottom: '1px solid #f1f3f6' }}>
            {FILTER_TABS.map((item) => (
              <button
                key={item.key}
                onClick={() => setFilter(item.key)}
                style={{
                  flex: 1,
                  padding: '10px 8px',
                  background: filter === item.key ? '#F2652F/10' : 'transparent',
                  color: filter === item.key ? '#c53030' : '#9aa4b2',
                  fontSize: 11,
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                  borderBottom: filter === item.key ? '2px solid #c53030' : 'none',
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Empty state */}
          {filtered.length === 0 && (
            <div style={{ padding: 24, color: '#9aa4b2', fontSize: 12, textAlign: 'center' }}>
              {filter === 'all' ? 'No notifications.' : 'No notifications in this category.'}
            </div>
          )}

          {/* Notification list */}
          <div style={{ overflowY: 'auto', maxHeight: 420 }}>
            {filtered.map((n: Notification) => (
              <div
                key={n.id}
                style={{
                  padding: '12px 16px',
                  borderBottom: '1px solid #f1f3f6',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  cursor: 'pointer',
                  background: n.read ? '#fff' : '#fdfcfb',
                  transition: 'background 0.15s',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = n.read ? '#FBF6EF' : '#f0ede6'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = n.read ? '#fff' : '#fdfcfb'; }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleMarkRead(n.id);
                  handleAction(n.actionUrl);
                }}
                role="button"
                tabIndex={0}
                aria-label={n.title}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleMarkRead(n.id);
                    handleAction(n.actionUrl);
                  }
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ color: categoryColors[n.category], flexShrink: 0 }}>{priorityDot(n.priority)}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                      <span style={{ fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.06em', color: categoryColors[n.category] }}>
                        {categoryLabels[n.category]}
                      </span>
                      {n.threshold && (
                        <span style={{ fontSize: 9, fontWeight: 700, color: '#c53030' }}>
                          {n.threshold === '100' ? 'Limit reached' : 'Usage warning'}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#1A1714', lineHeight: 1.4, marginBottom: 4 }}>{n.title}</div>
                    <div style={{ fontSize: 11, color: '#718096', lineHeight: 1.5 }}>{n.message}</div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDismiss(n.id);
                    }}
                    aria-label={`Dismiss ${n.title}`}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#c5cfdb',
                      cursor: 'pointer',
                      padding: 4,
                      fontSize: 14,
                      lineHeight: 1,
                      flexShrink: 0,
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
                {n.actionUrl && n.actionLabel && (
                  <div style={{ marginTop: 8 }}>
                    <Link
                      to={n.actionUrl}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMarkRead(n.id);
                        setOpen(false);
                        setAnchorEl(null);
                      }}
                      style={{
                        display: 'inline-block',
                        color: '#F2652F',
                        fontSize: 11,
                        fontWeight: 700,
                        textDecoration: 'underline',
                        textDecorationStyle: 'solid',
                      }}
                    >
                      {n.actionLabel}
                    </Link>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Close button (mobile fallback) */}
          <button
            onClick={close}
            style={{
              padding: 10,
              border: 'none',
              background: 'none',
              color: '#9aa4b2',
              cursor: 'pointer',
              fontSize: 11,
              marginTop: 4,
            }}
          >
            <X size={16} style={{ marginRight: 6 }} /> Close
          </button>
        </div>
      )}

      {/* Click outside to close */}
      {open && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 55,
          }}
          onClick={close}
        />
      )}
    </div>
  );
}
