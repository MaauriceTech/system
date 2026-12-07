import React, { useMemo } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Label,
  LabelList,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ErrandStatus,
  ProviderRatingRow,
  StatusGroup,
  WeeklyCommissionPoint,
  WeeklyEarningsPoint,
  WeeklyRatingPoint,
  WeeklyVolumePoint,
} from '../../types';
import { ChartCard, ChartTooltip } from './ChartCard';
import { SERIES_MOTION } from '../common/motion';
import {
  useChartText,
  CHART_COLORS,
  formatInt,
  formatKes,
  formatKesCompact,
  formatRating,
  GROUP_META,
  GROUP_ORDER,
  pct,
  plural,
  STATUS_META,
} from './chartTheme';

const GRID = <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />;
const LEGEND_PROPS = {
  iconType: 'circle' as const,
  iconSize: 8,
  wrapperStyle: { fontSize: 11.5, color: 'var(--muted)', paddingTop: 6 },
};

/* ------------------------------------------------------------------ */
/* Errands by status: donut with centre total and a counted legend     */
/* ------------------------------------------------------------------ */

export const StatusDonutChart: React.FC<{
  data: { status: ErrandStatus; count: number }[];
  title?: string;
  subtitle?: string;
}> = ({
  data,
  title = 'Errands by status',
  subtitle = 'Every errand by where it is in its lifecycle',
}) => {
  const total = data.reduce((s, d) => s + d.count, 0);
  const rows = data.map((d) => ({
    ...d,
    label: STATUS_META[d.status]?.label ?? d.status,
    color: STATUS_META[d.status]?.color ?? CHART_COLORS.muted,
  }));
  const visible = rows.filter((r) => r.count > 0);

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      aside={plural(total, 'errand')}
      isEmpty={total === 0}
      emptyMessage="No errands yet. Status counts appear as soon as the first errand is posted."
      height={260}
      className="an-status"
      table={{
        columns: ['Status', 'Errands', 'Share'],
        rows: rows.map((r) => [r.label, formatInt(r.count), `${pct(r.count, total)}%`]),
      }}
    >
      <div className="an-donut-layout">
        <div className="an-donut">
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie
                data={visible}
                dataKey="count"
                nameKey="label"
                innerRadius="62%"
                outerRadius="92%"
                paddingAngle={visible.length > 1 ? 2 : 0}
                stroke={CHART_COLORS.surface}
                strokeWidth={2}
                {...SERIES_MOTION}
              >
                {visible.map((r) => (
                  <Cell key={r.status} fill={r.color} />
                ))}
                <Label
                  position="center"
                  content={({ viewBox }) => {
                    const vb = viewBox as { cx?: number; cy?: number };
                    if (vb?.cx == null || vb?.cy == null) return null;
                    return (
                      <g>
                        <text
                          x={vb.cx}
                          y={vb.cy - 4}
                          textAnchor="middle"
                          className="an-donut-total"
                        >
                          {formatInt(total)}
                        </text>
                        <text
                          x={vb.cx}
                          y={vb.cy + 16}
                          textAnchor="middle"
                          className="an-donut-caption"
                        >
                          errands
                        </text>
                      </g>
                    );
                  }}
                />
              </Pie>
              <Tooltip
                content={<ChartTooltip formatter={(v) => `${formatInt(v)} (${pct(v, total)}%)`} />}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="an-legend-list">
          {rows.map((r) => (
            <li key={r.status} data-zero={r.count === 0 || undefined}>
              <i style={{ background: r.color }} />
              <span>{r.label}</span>
              <b>{formatInt(r.count)}</b>
              <small>{pct(r.count, total)}%</small>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
};

/* ------------------------------------------------------------------ */
/* Errands by service type / area: horizontal bars stacked by outcome  */
/* ------------------------------------------------------------------ */

export interface OutcomeRow {
  label: string;
  count: number;
  open?: number;
  done?: number;
  closed?: number;
}

export const OutcomeBarChart: React.FC<{
  title: string;
  subtitle?: string;
  dimension: string;
  data: OutcomeRow[];
  emptyMessage?: string;
  sort?: boolean;
}> = ({ title, subtitle, dimension, data, emptyMessage, sort = true }) => {
  const T = useChartText();
  const hasSplit = data.some((d) => d.open != null || d.done != null || d.closed != null);
  const rows = useMemo(() => {
    const normalised = data.map((d) => ({
      label: d.label,
      count: d.count,
      done: hasSplit ? (d.done ?? 0) : d.count,
      open: hasSplit ? (d.open ?? 0) : 0,
      closed: hasSplit ? (d.closed ?? 0) : 0,
      countLabel: d.count ? formatInt(d.count) : '',
    }));
    return sort ? normalised.sort((a, b) => b.count - a.count) : normalised;
  }, [data, hasSplit, sort]);
  const total = rows.reduce((s, r) => s + r.count, 0);
  const height = Math.max(150, rows.length * 38 + (hasSplit ? 48 : 20));

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      aside={plural(total, 'errand')}
      isEmpty={total === 0}
      emptyMessage={emptyMessage}
      height={height}
      table={{
        columns: hasSplit
          ? [
              dimension,
              'Total',
              GROUP_META.done.label,
              GROUP_META.open.label,
              GROUP_META.closed.label,
            ]
          : [dimension, 'Errands'],
        rows: rows.map((r) =>
          hasSplit
            ? [
                r.label,
                formatInt(r.count),
                formatInt(r.done),
                formatInt(r.open),
                formatInt(r.closed),
              ]
            : [r.label, formatInt(r.count)],
        ),
      }}
    >
      <ResponsiveContainer width="100%" height={height}>
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 0, right: 34, left: 4, bottom: 0 }}
          barCategoryGap="28%"
        >
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={CHART_COLORS.grid} />
          <XAxis
            type="number"
            allowDecimals={false}
            axisLine={false}
            tickLine={false}
            tick={T.tick}
          />
          <YAxis
            type="category"
            dataKey="label"
            width={118}
            axisLine={false}
            tickLine={false}
            tick={{ ...T.tick, fill: 'var(--ink-soft)' }}
          />
          <Tooltip
            cursor={{ fill: 'var(--line-soft)' }}
            content={
              <ChartTooltip
                formatter={(v) => formatInt(v)}
                labelFormatter={(l, p) => `${l} · ${plural(Number(p?.count) || 0, 'errand')}`}
              />
            }
          />
          {hasSplit && <Legend {...LEGEND_PROPS} wrapperStyle={{ ...LEGEND_PROPS.wrapperStyle, fontSize: T.fs(11.5) }} />}
          {(hasSplit ? GROUP_ORDER : (['done'] as StatusGroup[])).map((g, i, arr) => (
            <Bar
              key={g}
              dataKey={g}
              name={hasSplit ? GROUP_META[g].label : 'Errands'}
              stackId="outcome"
              fill={GROUP_META[g].color}
              radius={i === arr.length - 1 ? [0, 4, 4, 0] : 0}
              {...SERIES_MOTION}
            >
              {i === arr.length - 1 && (
                <LabelList
                  dataKey="countLabel"
                  position="right"
                  fill="var(--ink-soft)"
                  fontSize={T.fs(11)}
                  fontWeight={600}
                />
              )}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

/* ------------------------------------------------------------------ */
/* Weekly errand volume: stacked columns by outcome                     */
/* ------------------------------------------------------------------ */

export const VolumeTrendChart: React.FC<{
  data: WeeklyVolumePoint[];
  title?: string;
  subtitle?: string;
}> = ({
  data,
  title = 'Errand volume per week',
  subtitle = 'New errands by the week they were posted, coloured by outcome',
}) => {
  const T = useChartText();
  const total = data.reduce((s, d) => s + d.count, 0);
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      aside={plural(total, 'errand')}
      isEmpty={total === 0}
      emptyMessage="No errands were posted in this window."
      height={250}
      table={{
        columns: [
          'Week starting',
          'Posted',
          GROUP_META.done.label,
          GROUP_META.open.label,
          GROUP_META.closed.label,
        ],
        rows: data.map((d) => [
          d.weekLabel,
          formatInt(d.count),
          formatInt(d.done),
          formatInt(d.open),
          formatInt(d.closed),
        ]),
      }}
    >
      <ResponsiveContainer width="100%" height={250}>
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
          barCategoryGap="24%"
        >
          {GRID}
          <XAxis
            dataKey="weekLabel"
            axisLine={false}
            tickLine={false}
            tick={T.tick}
            interval="preserveStartEnd"
            minTickGap={10}
          />
          <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={T.tick} />
          <Tooltip
            cursor={{ fill: 'var(--line-soft)' }}
            content={
              <ChartTooltip
                formatter={(v) => formatInt(v)}
                labelFormatter={(l) => `Week of ${l}`}
              />
            }
          />
          <Legend {...LEGEND_PROPS} wrapperStyle={{ ...LEGEND_PROPS.wrapperStyle, fontSize: T.fs(11.5) }} />
          {GROUP_ORDER.map((g, i) => (
            <Bar
              key={g}
              dataKey={g}
              name={GROUP_META[g].label}
              stackId="v"
              fill={GROUP_META[g].color}
              radius={i === GROUP_ORDER.length - 1 ? [4, 4, 0, 0] : 0}
              maxBarSize={34}
              {...SERIES_MOTION}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

/* ------------------------------------------------------------------ */
/* Commission over time: accrued area + settled line                    */
/* ------------------------------------------------------------------ */

export const CommissionTrendChart: React.FC<{
  data: WeeklyCommissionPoint[];
  title?: string;
  subtitle?: string;
  accruedLabel?: string;
  settledLabel?: string;
  footer?: React.ReactNode;
}> = ({
  data,
  title = 'Commission revenue over time',
  subtitle = '10% accrued on confirmed errands vs. M-Pesa settlements received',
  accruedLabel = 'Accrued',
  settledLabel = 'Settled (M-Pesa)',
  footer,
}) => {
  const T = useChartText();
  const hasSettled = data.some((d) => typeof d.settled === 'number');
  const accrued = data.reduce((s, d) => s + d.amount, 0);
  const settled = data.reduce((s, d) => s + (d.settled ?? 0), 0);
  const isEmpty = accrued === 0 && settled === 0;
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      aside={formatKes(accrued)}
      isEmpty={isEmpty}
      emptyMessage="No commission has accrued in this window yet."
      height={260}
      footer={footer}
      table={{
        columns: hasSettled
          ? ['Week starting', accruedLabel, settledLabel]
          : ['Week starting', accruedLabel],
        rows: data.map((d) =>
          hasSettled
            ? [d.weekLabel, formatKes(d.amount), formatKes(d.settled ?? 0)]
            : [d.weekLabel, formatKes(d.amount)],
        ),
      }}
    >
      <ResponsiveContainer width="100%" height={260}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
          <defs>
            <linearGradient id="an-comm-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART_COLORS.accent} stopOpacity={0.38} />
              <stop offset="100%" stopColor={CHART_COLORS.accent} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          {GRID}
          <XAxis
            dataKey="weekLabel"
            axisLine={false}
            tickLine={false}
            tick={T.tick}
            interval="preserveStartEnd"
            minTickGap={10}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={T.tick}
            tickFormatter={formatKesCompact}
            width={52}
          />
          <Tooltip
            content={
              <ChartTooltip
                formatter={(v) => formatKes(v)}
                labelFormatter={(l) => `Week of ${l}`}
              />
            }
          />
          <Legend {...LEGEND_PROPS} wrapperStyle={{ ...LEGEND_PROPS.wrapperStyle, fontSize: T.fs(11.5) }} />
          <Area
            type="monotone"
            dataKey="amount"
            name={accruedLabel}
            stroke={CHART_COLORS.accent}
            strokeWidth={2.25}
            fill="url(#an-comm-fill)"
            dot={{ r: 2.5, fill: CHART_COLORS.accent, strokeWidth: 0 }}
            activeDot={{ r: 5, stroke: CHART_COLORS.surface, strokeWidth: 2 }}
            {...SERIES_MOTION}
          />
          {hasSettled && (
            <Line
              type="monotone"
              dataKey="settled"
              name={settledLabel}
              stroke={CHART_COLORS.accentDeep}
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={{ r: 2.5, fill: CHART_COLORS.accentDeep, strokeWidth: 0 }}
              {...SERIES_MOTION}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

/* ------------------------------------------------------------------ */
/* Provider earnings: net kept + commission stacked = gross             */
/* ------------------------------------------------------------------ */

export const EarningsTrendChart: React.FC<{
  data: WeeklyEarningsPoint[];
  footer?: React.ReactNode;
}> = ({ data, footer }) => {
  const T = useChartText();
  const gross = data.reduce((s, d) => s + d.gross, 0);
  const net = data.reduce((s, d) => s + d.net, 0);
  return (
    <ChartCard
      title="Earnings and commission per week"
      subtitle="Each column is the fees you earned; the top slice is the 10% platform commission"
      aside={`${formatKes(net)} kept`}
      isEmpty={gross === 0}
      emptyMessage="No confirmed errands in this window yet. Earnings appear once customers confirm."
      height={260}
      footer={footer}
      table={{
        columns: ['Week starting', 'Gross fees', 'Commission', 'You kept'],
        rows: data.map((d) => [
          d.weekLabel,
          formatKes(d.gross),
          formatKes(d.commission),
          formatKes(d.net),
        ]),
      }}
    >
      <ResponsiveContainer width="100%" height={260}>
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, left: -6, bottom: 0 }}
          barCategoryGap="24%"
        >
          {GRID}
          <XAxis
            dataKey="weekLabel"
            axisLine={false}
            tickLine={false}
            tick={T.tick}
            interval="preserveStartEnd"
            minTickGap={10}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={T.tick}
            tickFormatter={formatKesCompact}
            width={52}
          />
          <Tooltip
            cursor={{ fill: 'var(--line-soft)' }}
            content={
              <ChartTooltip
                formatter={(v) => formatKes(v)}
                labelFormatter={(l, p) =>
                  `Week of ${l} · gross ${formatKes(Number(p?.gross) || 0)}`
                }
              />
            }
          />
          <Legend {...LEGEND_PROPS} wrapperStyle={{ ...LEGEND_PROPS.wrapperStyle, fontSize: T.fs(11.5) }} />
          <Bar
            dataKey="net"
            name="You kept"
            stackId="e"
            fill={CHART_COLORS.accent}
            maxBarSize={34}
            {...SERIES_MOTION}
          />
          <Bar
            dataKey="commission"
            name="Commission (10%)"
            stackId="e"
            fill={CHART_COLORS.accentDeep}
            radius={[4, 4, 0, 0]}
            maxBarSize={34}
            {...SERIES_MOTION}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

/* ------------------------------------------------------------------ */
/* Ratings                                                              */
/* ------------------------------------------------------------------ */

export const RatingDistributionChart: React.FC<{
  data: { score: number; count: number }[];
  title?: string;
  subtitle?: string;
  average?: number | null;
}> = ({
  data,
  title = 'Rating distribution',
  subtitle = 'Customer ratings from 5 stars to 1 star',
  average,
}) => {
  const T = useChartText();
  const rows = [5, 4, 3, 2, 1].map((score) => ({
    label: `${score} ★`,
    score,
    count: data.find((d) => d.score === score)?.count ?? 0,
  }));
  const total = rows.reduce((s, r) => s + r.count, 0);
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      aside={
        average != null
          ? `${formatRating(average)} avg · ${plural(total, 'rating')}`
          : plural(total, 'rating')
      }
      isEmpty={total === 0}
      emptyMessage="No ratings yet. Customers rate after confirming an errand."
      height={210}
      table={{
        columns: ['Stars', 'Ratings', 'Share'],
        rows: rows.map((r) => [
          `${r.score} star${r.score === 1 ? '' : 's'}`,
          formatInt(r.count),
          `${pct(r.count, total)}%`,
        ]),
      }}
    >
      <ResponsiveContainer width="100%" height={210}>
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 0, right: 44, left: -8, bottom: 0 }}
          barCategoryGap="22%"
        >
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="label"
            width={44}
            axisLine={false}
            tickLine={false}
            tick={{ ...T.tick, fill: 'var(--ink-soft)' }}
          />
          <Tooltip
            cursor={{ fill: 'var(--line-soft)' }}
            content={<ChartTooltip formatter={(v) => `${formatInt(v)} (${pct(v, total)}%)`} />}
          />
          <Bar
            dataKey="count"
            name="Ratings"
            fill={CHART_COLORS.accent}
            background={{ fill: 'var(--line-soft)', radius: 4 }}
            radius={4}
            {...SERIES_MOTION}
            label={{
              position: 'right',
              fill: 'var(--ink-soft)',
              fontSize: T.fs(11),
              fontWeight: 600,
              formatter: (v: number) => `${pct(v, total)}%`,
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const TopProvidersChart: React.FC<{ data: ProviderRatingRow[]; limit?: number }> = ({
  data,
  limit = 8,
}) => {
  const T = useChartText();
  const rows = data.slice(0, limit).map((r) => ({
    ...r,
    label: r.name.length > 18 ? `${r.name.slice(0, 17)}…` : r.name,
    valueLabel: `${formatRating(r.rating)} (${r.ratingCount})`,
  }));
  const height = Math.max(150, rows.length * 34 + 16);
  return (
    <ChartCard
      title="Ratings by provider"
      subtitle={`Average rating per provider · top ${Math.min(limit, data.length) || limit} by score`}
      aside={plural(data.length, 'rated provider')}
      isEmpty={rows.length === 0}
      emptyMessage="No provider has been rated yet."
      height={height}
      table={{
        columns: ['Provider', 'Average', 'Ratings', 'Service', 'Area'],
        rows: rows.map((r) => [
          r.name,
          formatRating(r.rating),
          formatInt(r.ratingCount),
          r.serviceType ?? '–',
          r.area ?? '–',
        ]),
      }}
    >
      <ResponsiveContainer width="100%" height={height}>
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 0, right: 64, left: 4, bottom: 0 }}
          barCategoryGap="26%"
        >
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={CHART_COLORS.grid} />
          <XAxis
            type="number"
            domain={[0, 5]}
            ticks={[0, 1, 2, 3, 4, 5]}
            axisLine={false}
            tickLine={false}
            tick={T.tick}
          />
          <YAxis
            type="category"
            dataKey="label"
            width={120}
            axisLine={false}
            tickLine={false}
            tick={{ ...T.tick, fill: 'var(--ink-soft)' }}
          />
          <Tooltip
            cursor={{ fill: 'var(--line-soft)' }}
            content={
              <ChartTooltip
                formatter={(v) => `${formatRating(v)} / 5`}
                labelFormatter={(_l, p) =>
                  [
                    p?.name,
                    p?.serviceType,
                    p?.area,
                    p ? plural(Number(p.ratingCount) || 0, 'rating') : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                }
              />
            }
          />
          <Bar
            dataKey="rating"
            name="Average rating"
            radius={[0, 4, 4, 0]}
            {...SERIES_MOTION}
          >
            <LabelList
              dataKey="valueLabel"
              position="right"
              fill="var(--ink-soft)"
              fontSize={T.fs(11)}
              fontWeight={600}
            />
            {rows.map((r) => (
              <Cell
                key={r.userId}
                fill={
                  r.rating >= 4
                    ? CHART_COLORS.accent
                    : r.rating >= 3
                      ? CHART_COLORS.tone2
                      : CHART_COLORS.tone1
                }
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const RatingTrendChart: React.FC<{
  data: WeeklyRatingPoint[];
  title?: string;
  subtitle?: string;
}> = ({
  data,
  title = 'Rating trend',
  subtitle = 'Average stars customers gave each week, and how many ratings came in',
}) => {
  const T = useChartText();
  const total = data.reduce((s, d) => s + d.count, 0);
  const maxCount = Math.max(1, ...data.map((d) => d.count));
  const latest = [...data].reverse().find((d) => d.count > 0 && d.average != null);
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      aside={plural(total, 'rating')}
      isEmpty={total === 0}
      emptyMessage="No ratings were submitted in this window."
      height={230}
      table={{
        columns: ['Week starting', 'Average stars (out of 5)', 'Number of ratings'],
        rows: data.map((d) => [d.weekLabel, formatRating(d.average), formatInt(d.count)]),
      }}
      footer={
        <>
          <p className="an-rating-key">
            <span>
              <i aria-hidden="true" className="line" /> <b>Line</b> = average stars that week
              (scale on the left)
            </span>
            <span>
              <i aria-hidden="true" className="bar" /> <b>Grey bar</b> = how many ratings came in
              (number above the bar)
            </span>
          </p>
          {latest && (
            <p className="an-rating-latest">
              Latest week with ratings ({latest.weekLabel}):{' '}
              <b>{formatRating(latest.average)} out of 5</b> from{' '}
              {plural(latest.count, 'rating')}
            </p>
          )}
        </>
      }
    >
      <ResponsiveContainer width="100%" height={230}>
        <ComposedChart data={data} margin={{ top: 22, right: 4, left: -12, bottom: 0 }}>
          {GRID}
          <XAxis
            dataKey="weekLabel"
            axisLine={false}
            tickLine={false}
            tick={T.tick}
            interval="preserveStartEnd"
            minTickGap={10}
          />
          <YAxis
            yAxisId="avg"
            domain={[0, 5]}
            ticks={[1, 2, 3, 4, 5]}
            tickFormatter={(v: number) => `${v}★`}
            axisLine={false}
            tickLine={false}
            tick={T.tick}
          />
          <YAxis yAxisId="n" orientation="right" hide domain={[0, maxCount * 3]} />
          <Tooltip
            content={
              <ChartTooltip
                formatter={(v, name) =>
                  name === 'Number of ratings' ? formatInt(v) : `${formatRating(v)} out of 5`
                }
                labelFormatter={(l) => `Week of ${l}`}
              />
            }
          />
          <Bar
            yAxisId="n"
            dataKey="count"
            name="Number of ratings"
            fill="var(--line)"
            maxBarSize={26}
            radius={[3, 3, 0, 0]}
            {...SERIES_MOTION}
          >
            <LabelList
              dataKey="count"
              position="top"
              formatter={(v: number) => (v > 0 ? formatInt(v) : '')}
              style={{ fontSize: T.fs(10.5), fontWeight: 600, fill: 'var(--muted)' }}
            />
          </Bar>
          <Line
            yAxisId="avg"
            type="monotone"
            dataKey="average"
            name="Average stars"
            stroke={CHART_COLORS.accent}
            strokeWidth={2.25}
            connectNulls
            dot={{ r: 3, fill: CHART_COLORS.accent, strokeWidth: 0 }}
            {...SERIES_MOTION}
          >
            <LabelList
              dataKey="average"
              position="top"
              offset={9}
              formatter={(v: number | null) => (v == null ? '' : `${formatRating(v)}★`)}
              style={{ fontSize: T.fs(11), fontWeight: 700, fill: 'var(--ink)' }}
            />
          </Line>
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

/* ------------------------------------------------------------------ */
/* Simple weekly counts (e.g. errands a provider accepted)             */
/* ------------------------------------------------------------------ */

export const CountTrendChart: React.FC<{
  data: { weekLabel: string; count: number }[];
  title: string;
  subtitle?: string;
  unit: string;
  emptyMessage?: string;
}> = ({ data, title, subtitle, unit, emptyMessage }) => {
  const T = useChartText();
  const total = data.reduce((s, d) => s + d.count, 0);
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      aside={plural(total, unit)}
      isEmpty={total === 0}
      emptyMessage={emptyMessage}
      height={230}
      table={{
        columns: ['Week starting', `${unit[0]!.toUpperCase()}${unit.slice(1)}s`],
        rows: data.map((d) => [d.weekLabel, formatInt(d.count)]),
      }}
    >
      <ResponsiveContainer width="100%" height={230}>
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
          barCategoryGap="24%"
        >
          {GRID}
          <XAxis
            dataKey="weekLabel"
            axisLine={false}
            tickLine={false}
            tick={T.tick}
            interval="preserveStartEnd"
            minTickGap={10}
          />
          <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={T.tick} />
          <Tooltip
            cursor={{ fill: 'var(--line-soft)' }}
            content={
              <ChartTooltip
                formatter={(v) => plural(v, unit)}
                labelFormatter={(l) => `Week of ${l}`}
              />
            }
          />
          <Bar
            dataKey="count"
            name={`${unit[0]!.toUpperCase()}${unit.slice(1)}s`}
            fill={CHART_COLORS.accent}
            radius={[4, 4, 0, 0]}
            maxBarSize={34}
            {...SERIES_MOTION}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

/* ------------------------------------------------------------------ */
/* Provider overview: weekly earnings with headline stats               */
/* ------------------------------------------------------------------ */

export interface OverviewEarningsWeek {
  weekLabel: string;
  weekStart?: string;
  net: number;
  errands: number;
}

/**
 * The provider's home-page earnings card: what they kept each week after commission,
 * with the running (unfinished) week drawn lighter so it never reads as a slump.
 */
const errandCount = (n: number): string => `${n} ${n === 1 ? 'errand' : 'errands'}`;

export const ProviderEarningsOverviewChart: React.FC<{
  data: OverviewEarningsWeek[];
  actions?: React.ReactNode;
}> = ({ data, actions }) => {
  const T = useChartText();
  const rows = data.map((d, i) => ({ ...d, partial: i === data.length - 1 }));
  const total = rows.reduce((s, d) => s + d.net, 0);
  const errands = rows.reduce((s, d) => s + d.errands, 0);
  const complete = rows.filter((d) => !d.partial);
  const best = complete.reduce<(typeof rows)[number] | null>(
    (b, d) => (!b || d.net > b.net ? d : b),
    null,
  );
  const current = rows[rows.length - 1];
  const weeks = rows.length;
  return (
    <ChartCard
      title="Your earnings"
      subtitle={`What you kept after the 10% commission · last ${weeks} weeks`}
      headingLevel={2}
      actions={actions}
      isEmpty={total === 0}
      emptyMessage="No confirmed errands in the last few weeks yet. Earnings appear here once customers confirm."
      height={230}
      fitContent
      className="an-earnings-overview"
      table={{
        columns: ['Week starting', 'You kept', 'Errands'],
        rows: rows.map((d) => [
          d.partial ? `${d.weekLabel} (so far)` : d.weekLabel,
          formatKes(d.net),
          d.errands,
        ]),
      }}
    >
      <div className="trend-grid">
        <div className="trend-chart">
          <ResponsiveContainer width="100%" height={230}>
            <BarChart
              data={rows}
              margin={{ top: 22, right: 6, left: -6, bottom: 0 }}
              barCategoryGap="22%"
            >
              {GRID}
              <XAxis
                dataKey="weekLabel"
                axisLine={false}
                tickLine={false}
                tick={T.tick}
                interval={0}
                minTickGap={4}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={T.tick}
                tickFormatter={formatKesCompact}
                width={52}
              />
              <Tooltip
                cursor={{ fill: 'var(--line-soft)' }}
                content={
                  <ChartTooltip
                    formatter={(v) => formatKes(v)}
                    labelFormatter={(l, p) =>
                      `${p?.partial ? 'This week so far' : `Week of ${l}`} · ${errandCount(Number(p?.errands) || 0)}`
                    }
                  />
                }
              />
              <Bar
                dataKey="net"
                name="You kept"
                radius={[5, 5, 0, 0]}
                maxBarSize={44}
                {...SERIES_MOTION}
              >
                {rows.map((d) => (
                  <Cell
                    key={d.weekStart ?? d.weekLabel}
                    fill={CHART_COLORS.accent}
                    fillOpacity={d.partial ? 0.38 : 1}
                    stroke={d.partial ? CHART_COLORS.accent : undefined}
                    strokeDasharray={d.partial ? '4 3' : undefined}
                  />
                ))}
                <LabelList
                  dataKey="net"
                  position="top"
                  formatter={(v: number) => (v > 0 ? formatKesCompact(v) : '')}
                  style={{ fontSize: T.fs(10.5), fontWeight: 600, fill: 'var(--ink-soft)' }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <p className="an-earnings-legend">
            <i aria-hidden="true" /> Completed weeks <i aria-hidden="true" className="partial" />{' '}
            This week so far
          </p>
        </div>
        <div className="trend-stats">
          <div>
            <span>Total kept</span>
            <b className="num">{formatKes(total)}</b>
            <small>{errandCount(errands)}</small>
          </div>
          <div>
            <span>This week so far</span>
            <b className="num">{formatKes(current?.net ?? 0)}</b>
            <small>{errandCount(current?.errands ?? 0)}</small>
          </div>
          <div>
            <span>Best week</span>
            <b className="num">{formatKes(best?.net ?? 0)}</b>
            <small>{best ? `Week of ${best.weekLabel}` : 'No full week yet'}</small>
          </div>
          <div>
            <span>Per errand</span>
            <b className="num">{formatKes(errands ? total / errands : 0)}</b>
            <small>average kept</small>
          </div>
        </div>
      </div>
    </ChartCard>
  );
};
