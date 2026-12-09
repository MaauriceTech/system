import React from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAppStore } from '../../store';
import { idCheckOf, providerHomePath } from '../providerAccess';

interface GuestGuardProps {
  children: React.ReactNode;
}

export const GuestGuard: React.FC<GuestGuardProps> = ({ children }) => {
  const location = useLocation();
  const currentSession = useAppStore((state) => state.currentSession);
  const profiles = useAppStore((state) => state.profiles);

  // Forward Supabase email activation or recovery hash redirects arriving on other guest routes (e.g. Site URL "/")
  if (
    typeof window !== 'undefined' &&
    window.location.hash &&
    location.pathname !== '/login' &&
    location.pathname !== '/reset-password'
  ) {
    const rawHash = window.location.hash.replace(/^#/, '');
    if (
      rawHash.includes('type=recovery') ||
      rawHash.includes('type=signup') ||
      rawHash.includes('access_token=') ||
      rawHash.includes('error_description=')
    ) {
      const params = new URLSearchParams(rawHash);
      const errDesc = params.get('error_description');
      const linkType = params.get('type');
      const accessToken = params.get('access_token');
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      if (linkType === 'recovery') {
        return (
          <Navigate
            to="/reset-password"
            state={{
              recoveryAccessToken: accessToken || undefined,
              recoveryError: errDesc || undefined,
            }}
            replace
          />
        );
      }
      if (errDesc) {
        return <Navigate to={`/login?activationError=${encodeURIComponent(errDesc)}`} replace />;
      }
      return <Navigate to="/login?verified=1" replace />;
    }
  }

  if (currentSession) {
    const role = currentSession.user.role;
    if (role === 'customer') {
      return <Navigate to="/home" replace />;
    }
    if (role === 'admin') {
      return <Navigate to="/admin" replace />;
    }
    if (role === 'provider') {
      const hasListing =
        Boolean((currentSession.user as { hasListing?: boolean }).hasListing) ||
        profiles.some((p) => p.userId === currentSession.user.id);
      return <Navigate to={providerHomePath(idCheckOf(currentSession.user), hasListing)} replace />;
    }
  }

  return <>{children}</>;
};

