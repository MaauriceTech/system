import { Icon, I } from '../../workspaces/workspaceCore';
import React from 'react';
import { STATS_RANGE_OPTIONS } from '../../services/rules/analytics';
import { CountUp } from '../common/CountUp';

/** Segmented control for the trend window (4 / 8 / 12 / 26 / 52 weeks). */
export const RangePicker: React.FC<{
  value: number;
  onChange: (weeks: number) => void;
  disabled?: boolean;
}> = ({ value, onChange, disabled }) => (
  <div className="an-range">
    <span className="an-range-label" id="an-range-label">
      Trend window
    </span>
    <div className="seg" role="group" aria-labelledby="an-range-label">
      {STATS_RANGE_OPTIONS.map((w) => (
        <button
          key={w}
          type="button"
          aria-pressed={value === w}
          disabled={disabled}
          onClick={() => onChange(w)}
          title={w === 52 ? 'Last 12 months' : `Last ${w} weeks`}
        >
          {w === 52 ? '12m' : `${w}w`}
        </button>
      ))}
    </div>
  </div>
);

export const KpiTile: React.FC<{
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  /** Workspace icon shown top-right, matching the other KPI strips. */
  icon?: keyof typeof I;
  /** Percent change vs the previous week; positive is shown as an increase. */
  delta?: number | null;
  /** Set when a rise is bad news (e.g. outstanding balance). */
  invertDelta?: boolean;
}> = ({ label, value, note, icon, delta, invertDelta }) => {
  const tone =
    delta == null || delta === 0 ? 'flat' : delta > 0 !== Boolean(invertDelta) ? 'up' : 'down';
  // "KES 2,384" → small currency prefix, exactly like the Overview / Finance strips.
  const kes = typeof value === 'string' && value.startsWith('KES ') ? value.slice(4) : null;
  return (
    <div data-w="">
      <section className="card kpi-card">
        <div className="kpi-head">
          <span className="kpi-label">{label}</span>
          {icon && (
            <span className="kpi-icon">
              <Icon name={icon} />
            </span>
          )}
        </div>
        <div className="kpi-value">
          {kes != null ? (
            <>
              <span className="cur">KES</span>
              <CountUp text={kes} />
            </>
          ) : typeof value === 'string' || typeof value === 'number' ? (
            <CountUp text={String(value)} />
          ) : (
            value
          )}
        </div>
        <div className="kpi-foot">
          {delta != null && (
            <span className={`an-delta an-delta-${tone}`} title="Last 7 days compared with the 7 days before">
              {delta > 0 ? '▲' : delta < 0 ? '▼' : '■'} {Math.abs(delta)}%
            </span>
          )}
          {note && <span className="kpi-note">{note}</span>}
        </div>
      </section>
    </div>
  );
};

export const SectionHeading: React.FC<{
  title: string;
  badge?: string;
  children?: React.ReactNode;
}> = ({ title, badge, children }) => (
  <div className="an-section-head">
    <h2>{title}</h2>
    {badge && <span className="an-badge">{badge}</span>}
    {children && <div className="an-section-extra">{children}</div>}
  </div>
);
