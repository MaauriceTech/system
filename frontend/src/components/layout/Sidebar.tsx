import React from 'react';
import { NavLink } from 'react-router-dom';
import { Role } from '../../types';
import {
  LayoutDashboard,
  ClipboardList,
  FileText,
  DollarSign,
  MessageSquare,
  Users,
  ShieldCheck,
  Shield,
  CheckCircle,
  Home,
  Search,
  PlusCircle,
  LogOut,
} from 'lucide-react';

interface SidebarProps {
  role: Role;
  onLogout?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ role, onLogout }) => {
  const customerNav = [
    { to: '/home', label: 'Home', icon: <Home className="w-5 h-5" /> },
    { to: '/providers', label: 'Browse Providers', icon: <Search className="w-5 h-5" /> },
    { to: '/errands', label: 'My Errands', icon: <ClipboardList className="w-5 h-5" /> },
    { to: '/messages', label: 'Messages', icon: <MessageSquare className="w-5 h-5" /> },
    { to: '/errands/new', label: '+ Post Errand', icon: <PlusCircle className="w-5 h-5" /> },
  ];

  const providerNav = [
    { to: '/provider/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-5 h-5" /> },
    { to: '/provider/listing', label: 'My Listing', icon: <FileText className="w-5 h-5" /> },
    { to: '/provider/requests', label: 'Requests & Active', icon: <ClipboardList className="w-5 h-5" /> },
    { to: '/provider/commission', label: 'Commission Ledger', icon: <DollarSign className="w-5 h-5" /> },
    { to: '/messages', label: 'Messages', icon: <MessageSquare className="w-5 h-5" /> },
  ];

  const adminNav = [
    { to: '/admin', label: 'Overview', icon: <LayoutDashboard className="w-5 h-5" /> },
    { to: '/admin/users', label: 'Users & Reports', icon: <Users className="w-5 h-5" /> },
    { to: '/admin/errands', label: 'All Errands', icon: <ClipboardList className="w-5 h-5" /> },
    { to: '/admin/verification', label: 'Verification Queue', icon: <CheckCircle className="w-5 h-5" /> },
    { to: '/admin/commissions', label: 'Commission Payments', icon: <DollarSign className="w-5 h-5" /> },
  ];

  const navItems =
    role === 'admin' ? adminNav : role === 'provider' ? providerNav : customerNav;

  return (
    <aside className="hidden lg:flex lg:flex-col w-64 sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto p-4 shrink-0 shadow-xs border-r bg-black border-white/15 text-white">
      <div className="space-y-1.5">
        <div className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-gray-300">
          {role === 'admin'
            ? 'Administration'
            : role === 'provider'
            ? 'Provider Portal'
            : 'Customer Portal'}
        </div>
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={
              item.to === '/admin' ||
              item.to === '/provider/dashboard' ||
              item.to === '/home' ||
              item.to === '/errands'
            }
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors min-h-[44px] border ${
                isActive
                  ? 'bg-white border-white text-black font-bold shadow-sm'
                  : 'border-transparent text-gray-200 hover:text-white hover:bg-white/15 font-semibold'
              }`
            }
          >
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}
      </div>

      <div className="mt-auto space-y-3 pt-3 border-t border-white/15">
        {role === 'customer' && (
          <div className="p-3.5 bg-[#0D0D0D] border border-white/20 rounded-2xl">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
              <span>Nyeri Verified</span>
            </div>
            <p className="mt-1 text-[11px] text-gray-200 font-medium leading-relaxed">
              Verified local runners and boda riders for errands across Nyeri County.
            </p>
          </div>
        )}
        {role === 'provider' && (
          <div className="p-3.5 bg-[#0D0D0D] border border-white/20 rounded-2xl">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
              <span>Nyeri County Verified</span>
            </div>
            <p className="mt-1 text-[11px] text-gray-200 font-medium leading-relaxed">
              Maintaining 4.0+ rating and prompt service unlocks Express requests.
            </p>
          </div>
        )}

        {role === 'admin' && (
          <div className="p-3.5 bg-[#0D0D0D] border border-white/20 rounded-2xl">
            <div className="flex items-center gap-2 text-xs font-bold text-[#FCD34D]">
              <Shield className="w-4 h-4 text-[#F59E0B]" />
              <span>Platform Authority</span>
            </div>
            <p className="mt-1 text-[11px] text-gray-200 font-medium leading-relaxed">
              Nyeri County governance: live escrow, verification, and dispute resolution.
            </p>
          </div>
        )}

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors w-full text-left min-h-[44px] text-gray-200 hover:text-rose-300 hover:bg-rose-500/15"
          >
            <LogOut className="w-5 h-5 text-gray-200" />
            <span>Log Out</span>
          </button>
        )}
      </div>
    </aside>
  );
};
