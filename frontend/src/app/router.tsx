/* eslint-disable react-refresh/only-export-components */
import { createBrowserRouter, Navigate, Outlet } from 'react-router';
import { RoleGuard } from './guards/RoleGuard';
import { GuestGuard } from './guards/GuestGuard';
import { ScrollManager } from './ScrollManager';
import { lazy, Suspense, type ComponentType } from 'react';
import { NotFoundPage } from '../pages/NotFoundPage';
import { NotAllowedPage } from '../pages/NotAllowedPage';
import { ErrorPage } from '../pages/ErrorPage';
import { useAppStore } from '../store';
import { isStaleChunkError, reloadForStaleChunk } from '../utils/staleChunkReload';

/**
 * Code splitting: each workspace and public page is its own chunk, downloaded only when that
 * route is opened (a landing-page visitor never downloads the admin console, and so on).
 */
function lazyNamed<M extends Record<string, unknown>, K extends keyof M>(
  load: () => Promise<M>,
  name: K,
) {
  return lazy(async () => {
    try {
      return { default: (await load())[name] as ComponentType };
    } catch (err) {
      // Old build's chunk is gone after a deploy: reload once onto the new build (no error page).
      if (isStaleChunkError(err) && reloadForStaleChunk()) return new Promise<never>(() => {});
      throw err;
    }
  });
}

const LandingPage = lazyNamed(() => import('../pages/LandingPage'), 'LandingPage');
const ServicesPage = lazyNamed(() => import('../pages/ServicesPage'), 'ServicesPage');
const HowItWorksPage = lazyNamed(() => import('../pages/HowItWorksPage'), 'HowItWorksPage');
const ProvidersInfoPage = lazyNamed(
  () => import('../pages/ProvidersInfoPage'),
  'ProvidersInfoPage',
);
const AboutPage = lazyNamed(() => import('../pages/AboutPage'), 'AboutPage');
const RegisterPage = lazyNamed(() => import('../pages/RegisterPage'), 'RegisterPage');
const LoginPage = lazyNamed(() => import('../pages/LoginPage'), 'LoginPage');
const ForgotPasswordPage = lazyNamed(
  () => import('../pages/ForgotPasswordPage'),
  'ForgotPasswordPage',
);
const ResetPasswordPage = lazyNamed(
  () => import('../pages/ResetPasswordPage'),
  'ResetPasswordPage',
);
const VerifyIdPage = lazyNamed(() => import('../pages/VerifyIdPage'), 'VerifyIdPage');
const CustomerWorkspace = lazyNamed(
  () => import('../workspaces/CustomerWorkspace'),
  'CustomerWorkspace',
);
const ProviderWorkspace = lazyNamed(
  () => import('../workspaces/ProviderWorkspace'),
  'ProviderWorkspace',
);
const AdminWorkspace = lazyNamed(() => import('../workspaces/AdminWorkspace'), 'AdminWorkspace');

/** Shown for the moment a route's chunk is downloading. */
function RouteLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      style={{ minHeight: '60vh', display: 'grid', placeItems: 'center', opacity: 0.7 }}
    >
      Loading…
    </div>
  );
}

function SharedWorkspaceRoute() {
  const role = useAppStore((s) => s.currentSession?.user.role);
  if (role === 'admin') return <AdminWorkspace />;
  if (role === 'provider') return <ProviderWorkspace />;
  return <CustomerWorkspace />;
}

function RootLayout() {
  return (
    <>
      <Suspense fallback={<RouteLoading />}>
        <Outlet />
      </Suspense>
      <ScrollManager />
    </>
  );
}

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <ErrorPage />,
    children: [
      // Public & Guest Routes
    {
      path: '/',
      element: (
        <GuestGuard>
          <LandingPage />
        </GuestGuard>
      ),
    },
    {
      path: '/services',
      element: (
        <GuestGuard>
          <ServicesPage />
        </GuestGuard>
      ),
    },
    {
      path: '/how-it-works',
      element: (
        <GuestGuard>
          <HowItWorksPage />
        </GuestGuard>
      ),
    },
    {
      path: '/for-providers',
      element: (
        <GuestGuard>
          <ProvidersInfoPage />
        </GuestGuard>
      ),
    },
    {
      path: '/about',
      element: (
        <GuestGuard>
          <AboutPage />
        </GuestGuard>
      ),
    },
    {
      path: '/register',
      element: (
        <GuestGuard>
          <RegisterPage />
        </GuestGuard>
      ),
    },
    {
      path: '/login',
      element: (
        <GuestGuard>
          <LoginPage />
        </GuestGuard>
      ),
    },
    {
      path: '/forgot-password',
      element: (
        <GuestGuard>
          <ForgotPasswordPage />
        </GuestGuard>
      ),
    },
    {
      path: '/reset-password',
      element: (
        <GuestGuard>
          <ResetPasswordPage />
        </GuestGuard>
      ),
    },

    // Customer Workspace Routes
    {
      path: '/home',
      element: (
        <RoleGuard allowedRoles={['customer']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/providers',
      element: (
        <RoleGuard allowedRoles={['customer']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/providers/:id',
      element: (
        <RoleGuard allowedRoles={['customer']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/errands/new',
      element: (
        <RoleGuard allowedRoles={['customer']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/errands/matches',
      element: (
        <RoleGuard allowedRoles={['customer']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/errands',
      element: (
        <RoleGuard allowedRoles={['customer']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/errands/:id/rate',
      element: (
        <RoleGuard allowedRoles={['customer']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/payments',
      element: (
        <RoleGuard allowedRoles={['customer']}>
          <Navigate to="/home" replace />
        </RoleGuard>
      ),
    },
    {
      path: '/support',
      element: (
        <RoleGuard allowedRoles={['customer']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/support/:id',
      element: (
        <RoleGuard allowedRoles={['customer']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },

    // Shared Protected Workspace Routes
    {
      path: '/errands/:id',
      element: (
        <RoleGuard allowedRoles={['customer', 'provider', 'admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/messages',
      element: (
        <RoleGuard allowedRoles={['customer', 'provider']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/messages/:id',
      element: (
        <RoleGuard allowedRoles={['customer', 'provider']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/notifications',
      element: (
        <RoleGuard allowedRoles={['customer', 'provider', 'admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },

    // New runner: send ID (standalone page between sign-up and the dashboard)
    {
      path: '/provider/verify-id',
      element: (
        <RoleGuard allowedRoles={['provider']}>
          <VerifyIdPage />
        </RoleGuard>
      ),
    },

    // Provider Workspace Routes
    {
      path: '/provider/dashboard',
      element: (
        <RoleGuard allowedRoles={['provider']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/provider/listing',
      element: (
        <RoleGuard allowedRoles={['provider']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/provider/requests',
      element: (
        <RoleGuard allowedRoles={['provider']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/provider/jobs',
      element: (
        <RoleGuard allowedRoles={['provider']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/provider/jobs/:id',
      element: (
        <RoleGuard allowedRoles={['provider']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/provider/commission',
      element: (
        <RoleGuard allowedRoles={['provider']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/provider/performance',
      element: (
        <RoleGuard allowedRoles={['provider']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/provider/support',
      element: (
        <RoleGuard allowedRoles={['provider']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/provider/support/:id',
      element: (
        <RoleGuard allowedRoles={['provider']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },

    // Admin Workspace Routes
    {
      path: '/admin',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/users',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/customers',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/providers',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/providers/:id',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/errands',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/errands/:id',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/insights',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/verification',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/commissions',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/finance',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/support',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/support/:id',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/support/tickets/:id',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/reports',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },
    {
      path: '/admin/reports/:id',
      element: (
        <RoleGuard allowedRoles={['admin']}>
          <SharedWorkspaceRoute />
        </RoleGuard>
      ),
    },

    // System Pages
    {
      path: '/not-allowed',
      element: <NotAllowedPage />,
    },
    {
      path: '/404',
      element: <NotFoundPage />,
    },
      {
        path: '*',
        element: <Navigate to="/404" replace />,
      },
    ].map((route) => ({
      errorElement: <ErrorPage />,
      ...route,
    })),
  },
]);
