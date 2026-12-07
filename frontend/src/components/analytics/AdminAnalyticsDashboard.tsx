import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mockApi } from '../../services/mockApi';
import { realtime } from '../../services/realtime';
import * as analytics from '../../services/rules/analytics';
import type { AdminStats, AppError, Errand } from '../../types';
import {
  CommissionTrendChart,
  OutcomeBarChart,
  RatingDistributionChart,
  RatingTrendChart,
  StatusDonutChart,
  TopProvidersChart,
  VolumeTrendChart,
} from './DashboardCharts';
import { KpiTile, RangePicker, SectionHeading } from './DashboardParts';
import { downloadCsv, rangeBadge, usePersistentWeeks } from './dashboardUtils';
import { formatInt, formatKes, formatRating, pct, plural } from './chartTheme';
import './analytics.css';

export interface AdminAnalyticsDashboardProps {
  /** Errands already loaded by the workspace; used to fill trends if the API predates them. */
  fallbackErrands?: Errand[];
}

/**
 * Administrator dashboard: errand volume by status, service type and area,
 * provider ratings, and commission revenue over a selectable trend window.
 */
export const AdminAnalyticsDashboard: React.FC<AdminAnalyticsDashboardProps> = ({
  fallbackErrands = [],
}) => {
  const [weeks, setWeeks] = usePersistentWeeks(
    'nyeri-analytics-weeks-admin',
    analytics.DEFAULT_STATS_WEEKS,
  );
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const data = await mockApi.getAdminStats({ weeks });
      if (id !== requestId.current) return; // a newer request superseded this one
      setStats(data);
      setError(null);
      setUpdatedAt(new Date());
    } catch (err) {
      if (id !== requestId.current) return;
      setError((err as AppError)?.message || 'Could not load marketplace analytics.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [weeks]);

  useEffect(() => {
    void load();
    const offErrand = realtime.subscribe('errand:updated', () => void load());
    const offPayment = realtime.subscribe('payment:updated', () => void load());
    return () => {
      offErrand();
      offPayment();
    };
  }, [load]);

  const view = useMemo(() => {
    if (!stats) return null;
    const weekStarts = analytics.lastNWeekStarts(new Date(), weeks);
    const weeklyErrands = stats.weeklyErrands?.length
      ? stats.weeklyErrands
      : analytics.weeklyVolume(weekStarts, fallbackErrands);
    const weeklyCommission = stats.weeklyCommission?.length
      ? stats.weeklyCommission
      : analytics.weeklyCommission(weekStarts, {
          confirmedErrands: fallbackErrands.filter((e) => e.status === 'confirmed'),
        });
    const weeklyRatings = stats.weeklyRatings ?? [];
    const ratingAverage = analytics.averageFromDistribution(stats.providerRatingDistribution || []);
    const ratingTotal = (stats.providerRatingDistribution || []).reduce((s, d) => s + d.count, 0);
    const confirmed = stats.errandsByStatus.find((s) => s.status === 'confirmed')?.count ?? 0;
    const statusTotal = stats.errandsByStatus.reduce((s, d) => s + d.count, 0);
    const accrued = weeklyCommission.reduce((s, w) => s + w.amount, 0);
    const settled = weeklyCommission.reduce((s, w) => s + (w.settled ?? 0), 0);
    const postedInWindow = weeklyErrands.reduce((s, w) => s + w.count, 0);
    return {
      weeklyErrands,
      weeklyCommission,
      weeklyRatings,
      ratingAverage,
      ratingTotal,
      confirmed,
      statusTotal,
      accrued,
      settled,
      postedInWindow,
      providers: analytics.rankProviders(stats.providerRatings || [], Number.MAX_SAFE_INTEGER),
      // Rolling last 7 days vs the 7 before, so Monday never shows a fake -100%.
      errandsWoW: analytics.rollingChange(stats.rolling7?.errands),
      commissionWoW: analytics.rollingChange(stats.rolling7?.commission),
    };
  }, [stats, weeks, fallbackErrands]);

  const exportCsv = () => {
    if (!stats || !view) return;
    const rows: Array<Array<string | number>> = [
      [
        'Week starting',
        'Errands posted',
        'Confirmed',
        'Open',
        'Declined/cancelled',
        'Commission accrued (KES)',
        'Commission settled (KES)',
        'Average rating',
        'Ratings',
      ],
    ];
    view.weeklyErrands.forEach((w, i) => {
      const c = view.weeklyCommission[i];
      const r = view.weeklyRatings[i];
      rows.push([
        w.weekStart || w.weekLabel,
        w.count,
        w.done,
        w.open,
        w.closed,
        c?.amount ?? 0,
        c?.settled ?? 0,
        r?.average ?? '',
        r?.count ?? 0,
      ]);
    });
    downloadCsv(`nyeri-marketplace-analytics-${weeks}w.csv`, rows);
  };

  if (!stats || !view) {
    if (error) {
      return (
        <div className="card an-error" role="alert">
          <p>{error}</p>
          <button type="button" className="btn" onClick={() => void load()}>
            Try again
          </button>
        </div>
      );
    }
    return (
      <div className="an-dashboard" aria-busy="true" aria-label="Loading marketplace analytics">
        <div className="kpi-strip">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="card an-skeleton" style={{ height: 104 }} />
          ))}
        </div>
        <div className="an-grid an-grid-2">
          <div className="card an-skeleton" style={{ height: 320 }} />
          <div className="card an-skeleton" style={{ height: 320 }} />
        </div>
      </div>
    );
  }

  const badge = rangeBadge(weeks);

  return (
    <div className="an-dashboard" aria-busy={loading}>
      <div className="an-toolbar">
        <RangePicker value={weeks} onChange={setWeeks} />
        <div className="an-toolbar-meta">
          {loading ? (
            <span className="an-updating">Updating…</span>
          ) : updatedAt ? (
            <span>
              Updated{' '}
              {updatedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
            </span>
          ) : null}
          {error && <span className="an-inline-error">{error}</span>}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void load()}
            disabled={loading}
          >
            Refresh
          </button>
          <button type="button" className="btn btn-sm" onClick={exportCsv}>
            Download CSV
          </button>
        </div>
      </div>

      <div className="kpi-strip" role="group" aria-label="Marketplace figures">
        <KpiTile
          label="Total errands"
          icon="jobs"
          value={formatInt(stats.totalErrands)}
          note={`${pct(view.confirmed, view.statusTotal)}% confirmed · all time`}
        />
        <KpiTile
          label={`Errands posted · ${badge.toLowerCase()}`}
          icon="trend"
          value={formatInt(view.postedInWindow)}
          delta={view.errandsWoW}
          note={view.errandsWoW == null ? undefined : 'last 7 days vs 7 before'}
        />
        <KpiTile
          label="Average provider rating"
          icon="star"
          value={view.ratingAverage != null ? `${formatRating(view.ratingAverage)} / 5` : '–'}
          note={`${plural(view.ratingTotal, 'rating')} · ${plural(view.providers.length, 'rated provider')}`}
        />
        <KpiTile
          label={`Commission accrued · ${badge.toLowerCase()}`}
          icon="receipt"
          value={formatKes(view.accrued)}
          delta={view.commissionWoW}
          note={`${formatKes(stats.commissionOwed)} outstanding`}
        />
      </div>

      <SectionHeading title="Errand volume" badge="By status, service type and area" />
      <div className="an-grid an-grid-2">
        <StatusDonutChart
          data={stats.errandsByStatus}
          subtitle="All errands by lifecycle stage · all time"
        />
        <VolumeTrendChart
          data={view.weeklyErrands}
          subtitle={`Errands posted per week, coloured by outcome · ${badge.toLowerCase()}`}
        />
      </div>
      <div className="an-grid an-grid-2">
        <OutcomeBarChart
          title="Errands by service type"
          subtitle="Shopping, delivery, documents and queueing · all time"
          dimension="Service type"
          data={stats.errandsByService.map((s) => ({ label: s.serviceType, ...s }))}
          emptyMessage="No errands posted yet."
        />
        <OutcomeBarChart
          title="Errands by area"
          subtitle="Nyeri County coverage zones · all time"
          dimension="Area"
          data={stats.errandsByArea.map((a) => ({ label: a.area, ...a }))}
          emptyMessage="No errands posted yet."
        />
      </div>

      <SectionHeading
        title="Provider ratings"
        badge={`${plural(view.ratingTotal, 'rating')} received`}
      />
      <div className="an-grid an-grid-2">
        <TopProvidersChart data={view.providers} />
        <RatingDistributionChart
          data={stats.providerRatingDistribution}
          average={view.ratingAverage}
          subtitle="Every customer rating across all providers · all time"
        />
      </div>
      {view.weeklyRatings.length > 0 && (
        <RatingTrendChart
          data={view.weeklyRatings}
          subtitle={`Average stars customers gave each week, across all providers · ${badge.toLowerCase()}`}
        />
      )}

      <SectionHeading title="Commission revenue" badge={badge} />
      <CommissionTrendChart
        data={view.weeklyCommission}
        footer={
          <>
            <span>
              Accrued in window <b>{formatKes(view.accrued)}</b>
            </span>
            <span>
              Settled in window <b>{formatKes(view.settled)}</b>
            </span>
            <span>
              Collected all time <b>{formatKes(stats.commissionCollected)}</b>
            </span>
            <span>
              Outstanding now <b>{formatKes(stats.commissionOwed)}</b>
            </span>
            <span>
              Average week{' '}
              <b>
                {formatKes(
                  view.weeklyCommission.length
                    ? Math.round(view.accrued / view.weeklyCommission.length)
                    : 0,
                )}
              </b>
            </span>
          </>
        }
      />
    </div>
  );
};
