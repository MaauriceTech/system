import React from 'react';
import { NavLink } from 'react-router-dom';
import { Role } from '../../types';
import {
  Home,
  Search,
  ClipboardList,
  MessageSquare,
  Bell,
  LayoutDashboard,
  DollarSign,
  Users,
  CheckCircle,
} from 'lucide-react';
import { useAppStore } from '../../store';

interface BottomNavProps {
  role: Role;
}

export const BottomNav: React.FC<BottomNavProps> = ({ role }) => {
  const currentSession = useAppStore((state) => state.currentSession);
  const notifications = useAppStore((state) => state.notifications);
  const unreadCount = currentSession
    ? notifications.filter((n) => n.userId === currentSession.user.id && !n.readAt).length
    : 0;

  const customerNav = [
    { to: '/home', label: 'Home', icon: <Home className="w-5 h-5" /> },
    { to: '/providers', label: 'Browse', icon: <Search className="w-5 h-5" /> },
    { to: '/errands', label: 'Errands', icon: <ClipboardList className="w-5 h-5" /> },
    { to: '/messages', label: 'Messages', icon: <MessageSquare className="w-5 h-5" /> },
    {
      to: '/notifications',
      label: 'Alerts',
      icon: (
        <div className="relative">
          <Bell className="w-5 h-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-600 rounded-full" />
          )}
        </div>
      ),
    },
  ];

  const providerNav = [
    { to: '/provider/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-5 h-5" /> },
    { to: '/provider/requests', label: 'Requests', icon: <ClipboardList className="w-5 h-5" /> },
    { to: '/messages', label: 'Messages', icon: <MessageSquare className="w-5 h-5" /> },
    { to: '/provider/commission', label: 'Commission', icon: <DollarSign className="w-5 h-5" /> },
  ];

  const adminNav = [
    { to: '/admin', label: 'Overview', icon: <LayoutDashboard className="w-5 h-5" /> },
    { to: '/admin/users', label: 'Users', icon: <Users className="w-5 h-5" /> },
    { to: '/admin/errands', label: 'Errands', icon: <ClipboardList className="w-5 h-5" /> },
    { to: '/admin/verification', label: 'Verify', icon: <CheckCircle className="w-5 h-5" /> },
    { to: '/admin/commissions', label: 'Ledger', icon: <DollarSign className="w-5 h-5" /> },
  ];

  const items = role === 'customer' ? customerNav : role === 'provider' ? providerNav : adminNav;

  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-md border-t py-1.5 px-2 shadow-xl bg-black/95 border-white/15"
      aria-label="Mobile Navigation"
    >
      <div className="flex items-center justify-around">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center min-w-[54px] min-h-[48px] py-1 px-2 rounded-xl transition-colors ${
                isActive
                  ? 'text-black bg-white font-extrabold'
                  : 'text-gray-200 hover:text-white font-semibold'
              }`
            }
          >
            {item.icon}
            <span className="text-xs mt-1 tracking-tight">{item.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
};

