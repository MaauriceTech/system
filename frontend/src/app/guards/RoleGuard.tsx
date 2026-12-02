import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Role } from '../../types';
import { useAppStore } from '../../store';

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

  // Provider specific check: Without a saved listing, redirect to /provider/listing first
  if (
    currentSession.user.role === 'provider' &&
    location.pathname !== '/provider/listing'
  ) {
    const hasListing =
      Boolean((currentSession.user as { hasListing?: boolean }).hasListing) ||
      profiles.some((p) => p.userId === currentSession.user.id);
    if (!hasListing) {
      return <Navigate to="/provider/listing" replace />;
    }
  }

  return <>{children}</>;
};

