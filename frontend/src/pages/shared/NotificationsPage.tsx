import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Calendar,
  Clock,
  XCircle,
  CheckCheck,
  Check,
  ArrowRight,
  RefreshCw,
  AlertCircle,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { clock } from '../../services/clock';
import { realtime } from '../../services/realtime';
import { useAppStore } from '../../store';
import { Notification, NotificationKind, AppError } from '../../types';
import { EmptyState } from '../../components/common/EmptyState';
import { Skeleton } from '../../components/common/Skeleton';

export const NotificationsPage: React.FC = () => {
  const currentSession = useAppStore((state) => state.currentSession);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'unread'>('all');
  const [isMarkingAll, setIsMarkingAll] = useState<boolean>(false);

  const loadNotifications = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const list = await mockApi.listNotifications();
      // Sort newest first
      const sorted = [...list].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      setNotifications(sorted);
    } catch (err) {
      const appErr = err as AppError;
      setError(appErr.message || 'Failed to load notifications.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  // Realtime subscriber for new notifications
  useEffect(() => {
    const unsub = realtime.subscribe('notification:created', (payload) => {
      if (currentSession && payload.notification.userId === currentSession.user.id) {
        setNotifications((prev) => {
          const exists = prev.some((n) => n.id === payload.notification.id);
          if (exists) return prev;
          return [payload.notification, ...prev];
        });
      }
    });

    return () => {
      unsub();
    };
  }, [currentSession]);

  const handleMarkAsRead = async (id: string) => {
    try {
      await mockApi.markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, readAt: clock.nowISO() } : n)),
      );
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      setIsMarkingAll(true);
      await mockApi.markAllNotificationsRead();
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, readAt: n.readAt || clock.nowISO() })),
      );
    } catch (err) {
      console.error('Failed to mark all as read:', err);
    } finally {
      setIsMarkingAll(false);
    }
  };

  const unreadCount = notifications.filter((n) => !n.readAt).length;

  const filteredNotifications = notifications.filter((n) => {
    if (activeTab === 'unread') {
      return !n.readAt;
    }
    return true;
  });

  const getNotificationIcon = (kind: NotificationKind) => {
    switch (kind) {
      case 'scheduled_reminder_24h':
        return (
          <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
        );
      case 'scheduled_reminder_1h':
        return (
          <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 animate-pulse">
            <Clock className="w-5 h-5" />
          </div>
        );
      case 'request_rejected':
        return (
          <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <XCircle className="w-5 h-5" />
          </div>
        );
      case 'verification_requested':
        return (
          <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
        );
      case 'errand_reported':
        return (
          <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
        );
      case 'payment_settled':
        return (
          <div className="w-10 h-10 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        );
      default:
        return (
          <div className="w-10 h-10 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
        );
    }
  };

  return (
    <div className="w-full max-w-5xl 2xl:max-w-6xl mx-auto py-2 sm:py-4 font-sans">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-extrabold text-[#000000]">
              Notifications & Alerts
            </h1>
            {unreadCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#000000] text-[#86EFAC] shadow-2xs">
                {unreadCount} unread
              </span>
            )}
          </div>
          <p className="text-sm text-[#1F2937] mt-1">
            Stay updated with errand schedule reminders and requests.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={isMarkingAll || isLoading}
              className="px-4 py-2 rounded-xl border border-[#E6E7EB] bg-white hover:bg-[#F7F7F8] text-[#047857] text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs min-h-[40px]"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Mark all as read</span>
            </button>
          )}

          <button
            type="button"
            onClick={loadNotifications}
            disabled={isLoading}
            className="p-2.5 rounded-xl border border-[#E6E7EB] bg-white hover:bg-[#F7F7F8] text-[#1F2937] transition-colors flex items-center justify-center min-w-[40px] min-h-[40px]"
            title="Refresh notifications"
            aria-label="Refresh notifications"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#047857]' : ''}`} />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[#E6E7EB] mb-6 gap-6">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`pb-3 font-heading font-bold text-sm sm:text-base transition-colors relative flex items-center gap-2 ${activeTab === 'all'
              ? 'text-[#000000]'
              : 'text-[#1F2937] hover:text-[#000000]'
            }`}
        >
          <span>All Notifications</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-[#E6E7EB] text-[#000000]">
            {notifications.length}
          </span>
          {activeTab === 'all' && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#000000] rounded-full" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('unread')}
          className={`pb-3 font-heading font-bold text-sm sm:text-base transition-colors relative flex items-center gap-2 ${activeTab === 'unread'
              ? 'text-[#000000]'
              : 'text-[#1F2937] hover:text-[#000000]'
            }`}
        >
          <span>Unread Only</span>
          {unreadCount > 0 && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] font-bold">
              {unreadCount}
            </span>
          )}
          {activeTab === 'unread' && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#000000] rounded-full" />
          )}
        </button>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            <p className="text-xs font-semibold">{error}</p>
          </div>
          <button
            type="button"
            onClick={loadNotifications}
            className="px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold transition-colors shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Notifications List / Loading / Empty */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="p-5 rounded-2xl border border-[#ECEEF2] bg-white space-y-3 shadow-xs"
            >
              <div className="flex items-center gap-3">
                <Skeleton variant="rectangular" className="w-10 h-10 rounded-2xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-3 w-3/4" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : filteredNotifications.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E6E7EB] p-8 shadow-xs">
          <EmptyState
            title={activeTab === 'unread' ? "You're All Caught Up!" : 'No Notifications Yet'}
            description={
              activeTab === 'unread'
                ? 'You have read all received alerts and errand reminders.'
                : 'Reminders for scheduled errands and updates on requests will be listed here.'
            }
            actionText={activeTab === 'unread' ? 'View All Notifications' : undefined}
            onAction={activeTab === 'unread' ? () => setActiveTab('all') : undefined}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {filteredNotifications.map((notif) => {
            const isUnread = !notif.readAt;

            return (
              <div
                key={notif.id}
                className={`p-4 sm:p-5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${isUnread
                    ? 'bg-white border-[#16A34A]/40 shadow-xs'
                    : 'bg-[#F7F7F8] border-[#E6E7EB] opacity-90'
                  }`}
              >
                <div className="flex items-start gap-3.5">
                  {getNotificationIcon(notif.kind)}

                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-[#1F2937] uppercase tracking-wider">
                        {notif.kind === 'scheduled_reminder_24h' && '24-Hour Reminder'}
                        {notif.kind === 'scheduled_reminder_1h' && '1-Hour Urgent Reminder'}
                        {notif.kind === 'request_rejected' && 'Errand Request Update'}
                        {notif.kind === 'verification_requested' && 'Verification Request'}
                        {notif.kind === 'errand_reported' && 'Dispute Report'}
                        {notif.kind === 'payment_settled' && 'Payment Settled'}
                      </span>
                      {isUnread && (
                        <span className="w-2 h-2 rounded-full bg-[#16A34A] shrink-0" title="Unread" />
                      )}
                    </div>

                    <p className={`text-sm ${isUnread ? 'font-semibold text-[#000000]' : 'text-[#1F2937]'}`}>
                      {notif.message}
                    </p>

                    <div className="flex items-center gap-2 text-xs text-[#374151]">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{clock.formatEAT(notif.createdAt, 'd MMM yyyy, h:mm a')}</span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 self-end sm:self-center shrink-0 pt-2 sm:pt-0">
                  {isUnread && (
                    <button
                      type="button"
                      onClick={() => handleMarkAsRead(notif.id)}
                      className="px-3 py-1.5 rounded-lg border border-[#E6E7EB] bg-white hover:bg-[#F7F7F8] text-[#000000] text-xs font-semibold flex items-center gap-1 transition-colors min-h-[36px]"
                      title="Mark as read"
                    >
                      <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                      <span>Mark Read</span>
                    </button>
                  )}

                  {notif.kind === 'verification_requested' ? (
                    <Link
                      to="/admin/verification"
                      className="px-3.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-900 text-xs font-bold flex items-center gap-1 transition-colors min-h-[36px]"
                    >
                      <span>Review Queue</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  ) : notif.kind === 'errand_reported' ? (
                    <Link
                      to="/admin/users?tab=reports"
                      className="px-3.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-900 text-xs font-bold flex items-center gap-1 transition-colors min-h-[36px]"
                    >
                      <span>Review Report</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  ) : notif.kind === 'payment_settled' ? (
                    <Link
                      to="/provider/commission"
                      className="px-3.5 py-1.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] hover:bg-[#000000] hover:border-[#000000] hover:text-white text-[#065F46] text-xs font-bold flex items-center gap-1 transition-colors min-h-[36px]"
                    >
                      <span>View Ledger</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  ) : notif.errandId ? (
                    <Link
                      to={
                        currentSession?.user.role === 'provider'
                          ? '/provider/requests'
                          : `/errands/${notif.errandId}`
                      }
                      className="px-3.5 py-1.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] hover:bg-[#000000] hover:border-[#000000] hover:text-white text-[#065F46] text-xs font-bold flex items-center gap-1 transition-colors min-h-[36px]"
                    >
                      <span>View Errand</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

