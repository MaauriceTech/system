import React, { useId, useState } from 'react';
import './analytics.css';
import { useRevealOnScroll } from '../common/motion';

export interface ChartTable {
  columns: string[];
  rows: Array<Array<string | number>>;
}

export interface ChartCardProps {
  title: string;
  subtitle?: string;
  /** Short figure shown top-right, e.g. a total. */
  aside?: React.ReactNode;
  /** Data behind the chart. Rendered for screen readers and in the "Table" view. */
  table: ChartTable;
  isEmpty?: boolean;
  emptyMessage?: string;
  height?: number;
  footer?: React.ReactNode;
  className?: string;
  /** Extra controls in the card header, e.g. a link to the full report. */
  actions?: React.ReactNode;
  /** Let the chart area grow with its content (min height = `height`) instead of a fixed height. */
  fitContent?: boolean;
  /** Heading level; 2 when the card sits directly under a page title. */
  headingLevel?: 2 | 3;
  children: React.ReactNode;
}

/**
 * Card shell for every dashboard chart: heading, chart/table toggle, empty state,
 * and an accessible data table so the figures are never locked inside an SVG.
 */
export const ChartCard: React.FC<ChartCardProps> = ({
  title,
  subtitle,
  aside,
  table,
  isEmpty = false,
  emptyMessage = 'Nothing recorded yet.',
  height = 240,
  footer,
  className = '',
  actions,
  fitContent = false,
  headingLevel = 3,
  children,
}) => {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const headingId = useId();
  // The chart mounts when the card scrolls into view, so its grow-in animation plays then.
  const [revealRef, revealed] = useRevealOnScroll<HTMLDivElement>(0.2);

  const dataTable = (
    <table className="an-table">
      <caption className="sr-only">{title}</caption>
      <thead>
        <tr>
          {table.columns.map((c) => (
            <th key={c} scope="col">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, i) => (
          <tr key={i}>
            {row.map((cell, j) =>
              j === 0 ? (
                <th key={j} scope="row">
                  {cell}
                </th>
              ) : (
                <td key={j}>{cell}</td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <section className={`card an-card ${className}`} aria-labelledby={headingId}>
      <div className="an-card-head">
        <div className="an-card-titles">
          <Heading id={headingId} className="an-card-title">
            {title}
          </Heading>
          {subtitle && <p className="an-card-sub">{subtitle}</p>}
        </div>
        <div className="an-card-tools">
          {aside != null && <span className="an-card-aside">{aside}</span>}
          {actions}
          {!isEmpty && (
            <div className="seg an-view-toggle" role="group" aria-label={`${title} view`}>
              <button
                type="button"
                aria-pressed={view === 'chart'}
                onClick={() => setView('chart')}
              >
                Chart
              </button>
              <button
                type="button"
                aria-pressed={view === 'table'}
                onClick={() => setView('table')}
              >
                Table
              </button>
            </div>
          )}
        </div>
      </div>

      {isEmpty ? (
        <div className="an-empty" style={{ minHeight: Math.min(height, 180) }}>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="an-empty-icon">
            <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
          </svg>
          <p>{emptyMessage}</p>
        </div>
      ) : view === 'chart' ? (
        <>
          <div
            ref={revealRef}
            className={`an-chart${revealed ? ' is-revealed' : ''}`}
            style={fitContent ? { minHeight: height } : { height }}
            aria-hidden="true"
          >
            {revealed ? children : null}
          </div>
          <div className="sr-only">{dataTable}</div>
        </>
      ) : (
        <div className="an-table-wrap" style={{ minHeight: Math.min(height, 200) }}>
          {dataTable}
        </div>
      )}

      {footer && !isEmpty && <div className="an-card-foot">{footer}</div>}
    </section>
  );
};

/** Themed tooltip body for Recharts' <Tooltip content={...} />. */
export const ChartTooltip: React.FC<{
  active?: boolean;
  label?: string | number;
  payload?: Array<{
    name?: string | number;
    value?: number | string | null;
    color?: string;
    dataKey?: string | number;
    payload?: Record<string, unknown>;
  }>;
  formatter?: (value: number, name: string) => string;
  labelFormatter?: (label: string | number, payload?: Record<string, unknown>) => string;
}> = ({ active, label, payload, formatter, labelFormatter }) => {
  if (!active || !payload || payload.length === 0) return null;
  const heading = labelFormatter ? labelFormatter(label ?? '', payload[0]?.payload) : label;
  return (
    <div className="an-tip" role="status">
      {heading != null && heading !== '' && <div className="an-tip-label">{heading}</div>}
      <ul>
        {payload.map((p) => {
          const n = typeof p.value === 'number' ? p.value : Number(p.value);
          const name = String(p.name ?? p.dataKey ?? '');
          return (
            <li key={`${name}-${String(p.dataKey)}`}>
              <i style={{ background: p.color }} aria-hidden="true" />
              <span>{name}</span>
              <b>{p.value == null ? '–' : formatter ? formatter(n, name) : String(p.value)}</b>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
