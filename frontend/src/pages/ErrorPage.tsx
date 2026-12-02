import React from 'react';
import { Link, useRouteError } from 'react-router-dom';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import { useAppStore } from '../store';

export const ErrorPage: React.FC = () => {
  const error = useRouteError() as { message?: string; statusText?: string } | null;
  const currentSession = useAppStore((state) => state.currentSession);
  const homePath = !currentSession
    ? '/'
    : currentSession.user.role === 'admin'
    ? '/admin'
    : currentSession.user.role === 'provider'
    ? '/provider/dashboard'
    : '/home';

  const errorMessage =
    error?.message || error?.statusText || 'An unexpected error occurred while loading this page.';

  return (
    <div className="min-h-screen bg-brand-surface flex flex-col items-center justify-center p-4 text-center">
      <div className="w-16 h-16 rounded-3xl bg-amber-50 flex items-center justify-center text-amber-600 mb-6 shadow-sm border border-amber-200">
        <AlertTriangle className="w-8 h-8" />
      </div>

      <h1 className="text-3xl sm:text-4xl font-heading font-extrabold text-brand-deep tracking-tight">
        Something went wrong
      </h1>

      <p className="mt-3 text-base text-gray-600 max-w-md">
        {errorMessage}
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-bold border border-slate-300 text-slate-700 hover:bg-slate-50 transition-all min-h-[44px]"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Reload Page</span>
        </button>

        <Link
          to={homePath}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-sm font-bold bg-brand-primary text-white hover:bg-brand-deep shadow-sm transition-all focus:ring-2 focus:ring-brand-primary min-h-[44px]"
        >
          <Home className="w-4 h-4" />
          <span>Go to Home</span>
        </Link>
      </div>
    </div>
  );
};
