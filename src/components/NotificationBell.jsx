import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Check, CheckCheck, RefreshCw } from 'lucide-react';
import {
  ApiError,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../lib/api';

function formatRelativeTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function NotificationBell({ refreshTrigger = 0 }) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef(null);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listNotifications({ limit: 25 });
      setNotifications(Array.isArray(res?.notifications) ? res.notifications : []);
      setUnreadCount(Number(res?.unreadCount) || 0);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to load notifications.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications, refreshTrigger]);

  useEffect(() => {
    if (!open) return undefined;
    function handleOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  async function handleMarkRead(id) {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await markNotificationRead(id);
      const updated = res?.notification;
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === id ? updated || { ...item, is_read: true } : item
        )
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to mark as read.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      setNotifications((prev) => prev.map((item) => ({ ...item, is_read: true })));
      setUnreadCount(0);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to mark all as read.'
      );
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          const nextOpen = !open;
          setOpen(nextOpen);
          if (nextOpen) fetchNotifications();
        }}
        aria-label="Open notifications"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#d6e4c7] bg-white text-[#1b3214] transition-colors hover:bg-[#edf5e3]"
      >
        <Bell className="h-4 w-4 text-[#2d5d1a]" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-[17px] h-[17px] items-center justify-center rounded-full bg-[#173611] px-1 text-[10px] font-bold text-[#ccf44a]">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[310px] sm:w-[340px] z-50 rounded-2xl border border-[#dfe9d4] bg-white shadow-[0_20px_50px_-15px_rgba(9,24,6,0.3)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#eff3ea] bg-[#fafcf8] px-3.5 py-2.5">
            <div>
              <p className="text-[12.5px] font-bold text-[#14270f]">
                Notifications
              </p>
              <p className="text-[10.5px] text-[#5c6c56]">
                {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={markingAll}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#d6e4c7] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#1b3214] hover:bg-[#edf5e3] disabled:opacity-50"
                >
                  <CheckCheck className="h-3 w-3 text-[#2d5d1a]" />
                  <span>{markingAll ? 'Saving...' : 'Mark all'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={fetchNotifications}
                disabled={loading}
                aria-label="Refresh notifications"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#d6e4c7] bg-white text-[#1b3214] hover:bg-[#edf5e3]"
              >
                <RefreshCw
                  className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
          </div>

          <div className="max-h-[320px] overflow-y-auto divide-y divide-[#f1f4ec]">
            {error ? (
              <div className="p-4 text-[11.5px] text-[#8f2420]">{error}</div>
            ) : loading && notifications.length === 0 ? (
              <div className="p-4 text-center text-[11.5px] text-[#5c6c56]">
                Loading notifications...
              </div>
            ) : notifications.length === 0 ? (
              <div className="p-5 text-center text-[11.5px] text-[#5c6c56]">
                No notifications yet. Activity updates for reservations, pickups,
                and certificates appear here.
              </div>
            ) : (
              notifications.map((item) => (
                <div
                  key={item.id}
                  className={`px-3.5 py-2.5 text-[11.5px] transition-colors ${
                    item.is_read ? 'bg-white' : 'bg-[#f4f8ee]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#182912]">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#4d5d48]">
                        {item.message}
                      </p>
                      <p className="mt-1 text-[10px] text-[#7c8777]">
                        {formatRelativeTime(item.created_at)}
                      </p>
                    </div>
                    {!item.is_read && (
                      <button
                        type="button"
                        onClick={() => handleMarkRead(item.id)}
                        disabled={busyId === item.id}
                        title="Mark as read"
                        className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#cfe0be] bg-white text-[#2d5d1a] hover:bg-[#e5f6cb] disabled:opacity-50"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
