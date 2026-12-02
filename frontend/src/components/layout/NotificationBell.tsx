import React, { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppStore } from '../../store';
import { mockApi } from '../../services/mockApi';

export const NotificationBell: React.FC = () => {
  const currentSession = useAppStore((state) => state.currentSession);
  const notifications = useAppStore((state) => state.notifications);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!currentSession) {
      setUnreadCount(0);
      return;
    }
    const refresh = () => {
      mockApi.listNotifications().catch(() => {});
    };
    refresh();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', handleVisibility);
    const interval = setInterval(refresh, 15000);

    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(interval);
    };
  }, [currentSession]);

  useEffect(() => {
    if (!currentSession) {
      setUnreadCount(0);
      return;
    }
    const count = notifications.filter(
      (n) => n.userId === currentSession.user.id && !n.readAt,
    ).length;
    setUnreadCount(count);
  }, [currentSession, notifications]);

  if (!currentSession) return null;

  return (
    <Link
      to="/notifications"
      className="relative p-2.5 rounded-full transition-colors focus:outline-hidden focus:ring-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/85 hover:text-[#86EFAC] hover:bg-white/10 focus:ring-[#22C55E]"
      aria-label={`Notifications, ${unreadCount} unread`}
    >
      <Bell className="w-5 h-5" />
      {unreadCount > 0 && (
        <span
          className="absolute top-1.5 right-1.5 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white shadow-xs"
          aria-hidden="true"
        >
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </Link>
  );
};

