import React, { useEffect, useRef, useState } from 'react';

/**
 * Dependency-free SVG line chart of weekly counts (oldest first, last = current week).
 * Used on the admin Live overview so the page stays light: the full Recharts dashboards
 * only load on the Insights page. Not interactive on purpose.
 *
 * The SVG is drawn in real pixels (width measured with ResizeObserver) so text and dots
 * never stretch, and the week labels shorten on narrow screens.
 */
export const WeeklyTrendChart: React.FC<{
  values: readonly number[];
  label: string;
  height?: number;
}> = ({ values, label, height = 170 }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 0) setWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (values.length < 2) return null;

  const narrow = width < 560;
  const padLeft = narrow ? 28 : 36;
  // Room on the right so the last week's label can sit centred under its point.
  const padRight = narrow ? 16 : 50;
  const padTop = 22;
  const padBottom = 24;
  const plotH = height - padTop - padBottom;
  const max = Math.max(...values);
  // Even top value so the middle gridline is a whole number; at least 4 so a quiet week isn't a wall.
  const top = Math.max(4, Math.ceil(max / 2) * 2);
  const step = (width - padLeft - padRight) / (values.length - 1);
  const pts = values.map((v, i) => [padLeft + i * step, padTop + plotH - (v / top) * plotH] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const baseY = padTop + plotH;
  const area = `${line} L${pts[pts.length - 1]![0].toFixed(1)},${baseY} L${padLeft},${baseY} Z`;
  const last = values.length - 1;
  const weekText = (i: number) => {
    const ago = last - i;
    if (narrow) return ago === 0 ? 'Now' : `${ago}w`;
    return ago === 0 ? 'This week so far' : `${ago} wk ago`;
  };

  return (
    <div ref={ref} className="an-trend-chart">
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        {[0, 0.5, 1].map((f) => {
          const y = padTop + plotH * (1 - f);
          return (
            <g key={f}>
              <line x1={padLeft} x2={width - padRight} y1={y} y2={y} className="an-trend-grid" />
              <text x={0} y={y + 4} className="an-trend-axis">
                {Math.round(top * f)}
              </text>
            </g>
          );
        })}
        <path d={area} className="an-trend-area" />
        <path d={line} className="an-trend-line" />
        {pts.map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r={i === last ? 5 : 3} className="an-trend-dot" />
            <text x={x} y={y - 10} textAnchor="middle" className="an-trend-value">
              {values[i]}
            </text>
            <text
              x={x}
              y={height - 4}
              textAnchor={narrow && i === 0 ? 'start' : 'middle'}
              className="an-trend-axis"
            >
              {weekText(i)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};
