import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mockApi } from '../../services/mockApi';
import { realtime } from '../../services/realtime';
import * as analytics from '../../services/rules/analytics';
import type { AppError, ProviderStats, WeeklyCommissionPoint } from '../../types';
import {
  CommissionTrendChart,
  CountTrendChart,
  EarningsTrendChart,
  OutcomeBarChart,
  RatingDistributionChart,
  RatingTrendChart,
  StatusDonutChart,
} from './DashboardCharts';
import { KpiTile, RangePicker, SectionHeading } from './DashboardParts';
import { downloadCsv, rangeBadge, usePersistentWeeks } from './dashboardUtils';
import { formatInt, formatKes, formatRating, plural } from './chartTheme';
import './analytics.css';

export interface ProviderAnalyticsDashboardProps {
  /** Live rating from the provider's listing (falls back to the stats payload). */
  rating?: number;
  ratingCount?: number;
  /** Running commission balance owed right now. */
  commissionOwed?: number;
}

/**
 * Provider dashboard: the provider's own errand volume by status and area,
 * customer ratings, and earnings vs. commission over a selectable trend window.
 */
export const ProviderAnalyticsDashboard: React.FC<ProviderAnalyticsDashboardProps> = ({
  rating,
  ratingCount,
  commissionOwed,
}) => {
  const [weeks, setWeeks] = usePersistentWeeks(
    'nyeri-analytics-weeks-provider',
    analytics.DEFAULT_STATS_WEEKS,
  );
  const [stats, setStats] = useState<ProviderStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const data = await mockApi.getProviderStats({ weeks });
      if (id !== requestId.current) return;
      setStats(data);
      setError(null);
    } catch (err) {
      if (id !== requestId.current) return;
      setError((err as AppError)?.message || 'Could not load your analytics.');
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
    const earnings =
      stats.weeklyEarningsBreakdown ??
      stats.weeklyEarnings.map((w) => {
        // Older API: only net is known. Gross = net / 0.9 (10% commission), rounded.
        const gross = w.earnings ? Math.round(w.earnings / 0.9) : 0;
        return {
          weekLabel: w.weekLabel,
          weekStart: w.weekStart,
          gross,
          commission: gross - w.earnings,
          net: w.earnings,
        };
      });
    const commission: WeeklyCommissionPoint[] =
      stats.weeklyCommission ??
      earnings.map((w) => ({
        weekLabel: w.weekLabel,
        weekStart: w.weekStart,
        amount: w.commission,
      }));
    const kept = earnings.reduce((s, w) => s + w.net, 0);
    const accrued = commission.reduce((s, w) => s + w.amount, 0);
    const paid = commission.reduce((s, w) => s + (w.settled ?? 0), 0);
    const accepted = stats.weeklyErrands.reduce((s, w) => s + w.count, 0);
    const liveRating = rating ?? stats.rating;
    const liveRatingCount = ratingCount ?? stats.ratingCount;
    return {
      earnings,
      commission,
      kept,
      accrued,
      paid,
      accepted,
      liveRating,
      liveRatingCount,
      // Rolling last 7 days vs the 7 before, so Monday never shows a fake -100%.
      keptWoW: analytics.rollingChange(stats.rolling7?.kept),
      acceptedWoW: analytics.rollingChange(stats.rolling7?.accepted),
      perErrand: accepted ? Math.round(kept / accepted) : 0,
    };
  }, [stats, rating, ratingCount]);

  const exportCsv = () => {
    if (!stats || !view) return;
    const rows: Array<Array<string | number>> = [
      [
        'Week starting',
        'Errands accepted',
        'Gross fees (KES)',
        'Commission accrued (KES)',
        'Commission paid (KES)',
        'You kept (KES)',
        'Average rating',
        'Ratings',
      ],
    ];
    view.earnings.forEach((w, i) => {
      rows.push([
        w.weekStart || w.weekLabel,
        stats.weeklyErrands[i]?.count ?? 0,
        w.gross,
        w.commission,
        view.commission[i]?.settled ?? 0,
        w.net,
        stats.weeklyRatings?.[i]?.average ?? '',
        stats.weeklyRatings?.[i]?.count ?? 0,
      ]);
    });
    downloadCsv(`nyeri-my-performance-${weeks}w.csv`, rows);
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
      <div className="an-dashboard" aria-busy="true" aria-label="Loading your analytics">
        <div className="kpi-strip">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="card an-skeleton" style={{ height: 104 }} />
          ))}
        </div>
        <div className="card an-skeleton" style={{ height: 300 }} />
      </div>
    );
  }

  const badge = rangeBadge(weeks);
  const lowerBadge = badge.toLowerCase();

  return (
    <div className="an-dashboard" aria-busy={loading}>
      <div className="an-toolbar">
        <RangePicker value={weeks} onChange={setWeeks} />
        <div className="an-toolbar-meta">
          {loading && <span className="an-updating">Updating…</span>}
          {error && <span className="an-inline-error">{error}</span>}
          <button type="button" className="btn btn-sm" onClick={exportCsv}>
            Download CSV
          </button>
        </div>
      </div>

      <div className="kpi-strip" role="group" aria-label="Your figures">
        <KpiTile
          label="Current rating"
          icon="star"
          value={view.liveRatingCount ? `${formatRating(view.liveRating)} / 5` : '–'}
          note={view.liveRatingCount ? plural(view.liveRatingCount, 'rating') : 'No ratings yet'}
        />
        <KpiTile
          label={`Errands accepted · ${lowerBadge}`}
          icon="jobs"
          value={formatInt(view.accepted)}
          delta={view.acceptedWoW}
          note={view.acceptedWoW == null ? undefined : 'last 7 days vs 7 before'}
        />
        <KpiTile
          label={`You kept · ${lowerBadge}`}
          icon="money"
          value={formatKes(view.kept)}
          delta={view.keptWoW}
          note={`${formatKes(view.perErrand)} per errand`}
        />
        <KpiTile
          label={`Commission · ${lowerBadge}`}
          icon="receipt"
          value={formatKes(view.accrued)}
          note={`${formatKes(view.paid)} paid · ${formatKes(commissionOwed ?? stats.commissionOwed)} due now`}
        />
      </div>

      <SectionHeading title="Earnings and commission" badge={badge} />
      <EarningsTrendChart data={view.earnings} />
      <CommissionTrendChart
        data={view.commission}
        title="Commission over time"
        subtitle="10% accrued on your confirmed errands vs. what you paid via M-Pesa"
        accruedLabel="Accrued"
        settledLabel="Paid (M-Pesa)"
      />

      <SectionHeading title="Errand volume" badge="Your errands by status and area" />
      <div className="an-grid an-grid-2">
        {stats.errandsByStatus ? (
          <StatusDonutChart
            data={stats.errandsByStatus}
            title="Your errands by status"
            subtitle="Every request you have received · all time"
          />
        ) : null}
        <CountTrendChart
          data={stats.weeklyErrands}
          title="Errands accepted per week"
          subtitle={`Accepted, in progress, completed or confirmed · ${lowerBadge}`}
          unit="errand"
          emptyMessage="No errands accepted in this window."
        />
      </div>
      {stats.errandsByArea && (
        <OutcomeBarChart
          title="Where your errands come from"
          subtitle="Errands by area, coloured by outcome · all time"
          dimension="Area"
          data={stats.errandsByArea.map((a) => ({ label: a.area, ...a }))}
          emptyMessage="No errands received yet."
        />
      )}

      <SectionHeading title="Customer ratings" badge={plural(view.liveRatingCount, 'rating')} />
      <div className="an-grid an-grid-2">
        <RatingDistributionChart
          data={stats.ratingDistribution}
          average={view.liveRatingCount ? view.liveRating : null}
          title="Your rating distribution"
          subtitle="How customers scored you · all time"
        />
        {stats.weeklyRatings && (
          <RatingTrendChart
            data={stats.weeklyRatings}
            title="Your rating trend"
            subtitle={`Average stars customers gave you each week · ${lowerBadge}`}
          />
        )}
      </div>
    </div>
  );
};
