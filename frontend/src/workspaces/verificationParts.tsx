/* Small pieces shared by the two Verification tabs (ID checks, Express requests). */
import React from 'react';
import { CountUp } from '../components/common/CountUp';
import { Icon } from './workspaceCore';

export const VF_PAGE_SIZE = 20;
export const DAY_MS = 24 * 3600_000;

export const ageMs = (iso?: string | null): number => (iso ? Date.now() - Date.parse(iso) : 0);
export const isOverADay = (iso?: string | null): boolean => ageMs(iso) > DAY_MS;

/** "12 min", "5 h", "2 d 3 h". */
export function waitLabel(iso?: string | null): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return '-';
  const m = Math.max(0, Math.round(ageMs(iso) / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h` : `${Math.floor(h / 24)} d ${h % 24} h`;
}

export const idTypeLabel = (t: string): string => (t === 'passport' ? 'Passport' : 'National ID');

type IconName = React.ComponentProps<typeof Icon>['name'];

export const Kpi: React.FC<{ label: string; icon: IconName; value: number; note: string; warn?: boolean }> = ({
  label,
  icon,
  value,
  note,
  warn,
}) => (
  <div data-w="">
    <section className={warn ? 'card kpi-card vf-kpi-warn' : 'card kpi-card'}>
      <div className="kpi-head">
        <span className="kpi-label">{label}</span>
        <span className="kpi-icon">
          <Icon name={icon} />
        </span>
      </div>
      <div className="kpi-value">
        <CountUp text={String(value)} />
      </div>
      <div className="kpi-foot">
        <span className="kpi-note">{note}</span>
      </div>
    </section>
  </div>
);

/** "21-40 of 126 runners · Previous · Page 2 of 7 · Next". `page` is 1-based. */
export const Pager: React.FC<{
  page: number;
  pageSize: number;
  total: number;
  setPage: (n: number) => void;
  noun: string;
}> = ({ page, pageSize, total, setPage, noun }) => {
  if (total <= pageSize) return null;
  const pages = Math.ceil(total / pageSize);
  return (
    <nav className="vf-pager" aria-label={`Pages of ${noun}`}>
      <span aria-live="polite">
        {(page - 1) * pageSize + 1}-{Math.min(total, page * pageSize)} of {total} {noun}
      </span>
      <div>
        <button type="button" className="btn vf-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        <span className="vf-pageno">
          Page {page} of {pages}
        </span>
        <button type="button" className="btn vf-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
          Next
        </button>
      </div>
    </nav>
  );
};

export const SearchBox: React.FC<{ value: string; onChange: (v: string) => void; placeholder: string }> = ({
  value,
  onChange,
  placeholder,
}) => (
  <label className="vf-search">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
    <input
      type="search"
      value={value}
      maxLength={80}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
    />
    {value && (
      <button type="button" onClick={() => onChange('')} aria-label="Clear search">
        <Icon name="x" />
      </button>
    )}
  </label>
);

export const EmptyState: React.FC<{ title: string; children: React.ReactNode; loading?: boolean }> = ({
  title,
  children,
  loading = false,
}) => (
  <div className="page-empty">
    <div className="state" role={loading ? 'status' : undefined} aria-busy={loading || undefined}>
      <span className={loading ? 'state-icon state-icon-loading' : 'state-icon'}>
        {loading ? <span className="state-spinner" aria-hidden="true" /> : <Icon name="check" />}
      </span>
      <div>
        <strong>{title}</strong>
        <p>{children}</p>
      </div>
    </div>
  </div>
);
