import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, Home } from 'lucide-react';
import { STRINGS } from '../data/strings';
import { useAppStore } from '../store';

export const NotAllowedPage: React.FC = () => {
  const currentSession = useAppStore((state) => state.currentSession);
  const homePath = !currentSession
    ? '/'
    : currentSession.user.role === 'admin'
    ? '/admin'
    : currentSession.user.role === 'provider'
    ? '/provider/dashboard'
    : '/home';

  return (
    <div className="min-h-screen bg-brand-surface flex flex-col items-center justify-center p-4 text-center">
      <div className="w-16 h-16 rounded-3xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 mb-6 shadow-sm">
        <ShieldAlert className="w-8 h-8" />
      </div>

      <h1 className="text-3xl sm:text-4xl font-heading font-extrabold text-brand-deep tracking-tight">
        {STRINGS.common.notAllowedTitle}
      </h1>

      <p className="mt-3 text-base text-gray-600 max-w-md">
        {STRINGS.common.notAllowedDesc}
      </p>

      <Link
        to={homePath}
        className="mt-8 inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-bold bg-brand-primary text-white hover:bg-brand-deep shadow-sm transition-all focus:ring-2 focus:ring-brand-primary min-h-[44px]"
      >
        <Home className="w-4 h-4" />
        <span>{STRINGS.common.goToHome}</span>
      </Link>
    </div>
  );
};

