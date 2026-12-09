import React from 'react';
import { Navigate, useLocation } from 'react-router';
import { Role } from '../../types';
import { useAppStore } from '../../store';
import { idCheckOf, isIdLocked, pathOpenWhileIdLocked, providerHomePath } from '../providerAccess';

interface RoleGuardProps {
  allowedRoles: Role[];
  children: React.ReactNode;
}

export const RoleGuard: React.FC<RoleGuardProps> = ({ allowedRoles, children }) => {
  const currentSession = useAppStore((state) => state.currentSession);
  const profiles = useAppStore((state) => state.profiles);
  const location = useLocation();

  if (!currentSession) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }

  if (!allowedRoles.includes(currentSession.user.role)) {
    return <Navigate to="/not-allowed" replace />;
  }

  if (currentSession.user.role === 'provider') {
    const hasListing =
      Boolean((currentSession.user as { hasListing?: boolean }).hasListing) ||
      profiles.some((p) => p.userId === currentSession.user.id);
    const idCheck = idCheckOf(currentSession.user);

    // ID not approved yet: only the upload page, the waiting dashboard and Support.
    if (isIdLocked(idCheck)) {
      if (!pathOpenWhileIdLocked(idCheck, location.pathname)) {
        return <Navigate to={providerHomePath(idCheck, hasListing)} replace />;
      }
      return <>{children}</>;
    }

    // Approved: without a saved listing, set that up first.
    if (location.pathname !== '/provider/listing' && !hasListing) {
      return <Navigate to="/provider/listing" replace />;
    }
  }

  return <>{children}</>;
};

