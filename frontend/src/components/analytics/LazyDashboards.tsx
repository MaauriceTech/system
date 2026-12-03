import React, { Suspense, lazy } from 'react';
// Imported eagerly (it is small) so the skeleton below is styled before the chart chunk arrives.
import './analytics.css';

/*
 * Recharts adds roughly 120 kB (gzip) to the bundle. Customers never see these dashboards,
 * so the chart code is split into its own chunk that is fetched only when an admin opens
 * Insights / Finance or a provider opens Performance.
 */
const AdminDashboardChunk = lazy(() =>
  import('./AdminAnalyticsDashboard').then((m) => ({
    default: m.AdminAnalyticsDashboard,
  })),
);
const ProviderDashboardChunk = lazy(() =>
  import('./ProviderAnalyticsDashboard').then((m) => ({
    default: m.ProviderAnalyticsDashboard,
  })),
);
const ProviderEarningsChunk = lazy(() =>
  import('./DashboardCharts').then((m) => ({ default: m.ProviderEarningsOverviewChart })),
);
const CommissionTrendChunk = lazy(() =>
  import('./DashboardCharts').then((m) => ({
    default: m.CommissionTrendChart,
  })),
);

const DashboardSkeleton: React.FC<{
  label: string;
  tiles?: number;
  panels?: number;
}> = ({ label, tiles = 4, panels = 2 }) => (
  <div className="an-dashboard" aria-busy="true" aria-label={label}>
    {tiles > 0 && (
      <div className="kpi-strip">
        {Array.from({ length: tiles }, (_, i) => (
          <div key={i} className="card an-skeleton" style={{ height: 104 }} />
        ))}
      </div>
    )}
    <div className="an-grid an-grid-2">
      {Array.from({ length: panels }, (_, i) => (
        <div key={i} className="card an-skeleton" style={{ height: 320 }} />
      ))}
    </div>
  </div>
);

export const LazyAdminAnalyticsDashboard: React.FC<
  React.ComponentProps<typeof AdminDashboardChunk>
> = (props) => (
  <Suspense fallback={<DashboardSkeleton label="Loading marketplace analytics" />}>
    <AdminDashboardChunk {...props} />
  </Suspense>
);

export const LazyProviderAnalyticsDashboard: React.FC<
  React.ComponentProps<typeof ProviderDashboardChunk>
> = (props) => (
  <Suspense fallback={<DashboardSkeleton label="Loading your analytics" />}>
    <ProviderDashboardChunk {...props} />
  </Suspense>
);

export const LazyCommissionTrendChart: React.FC<
  React.ComponentProps<typeof CommissionTrendChunk>
> = (props) => (
  <Suspense
    fallback={
      <div
        className="card an-skeleton"
        style={{ height: 340 }}
        aria-busy="true"
        aria-label="Loading chart"
      />
    }
  >
    <CommissionTrendChunk {...props} />
  </Suspense>
);

export const LazyProviderEarningsOverviewChart: React.FC<
  React.ComponentProps<typeof ProviderEarningsChunk>
> = (props) => (
  <Suspense
    fallback={
      <div
        className="card an-skeleton"
        style={{ height: 330 }}
        aria-busy="true"
        aria-label="Loading earnings"
      />
    }
  >
    <ProviderEarningsChunk {...props} />
  </Suspense>
);
