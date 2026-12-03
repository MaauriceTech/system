import React from 'react';

/**
 * Tiny dependency-free SVG sparkline. Used on the Live overview so the page stays light:
 * the full Recharts dashboards only load on the Insights page.
 */
export const Sparkline: React.FC<{
  values: readonly number[];
  width?: number;
  height?: number;
  label: string;
}> = ({ values, width = 132, height = 36, label }) => {
  if (values.length < 2) return null;
  const pad = 3;
  const max = Math.max(...values, 1);
  const step = (width - pad * 2) / (values.length - 1);
  const pts = values.map(
    (v, i) => [pad + i * step, height - pad - (v / max) * (height - pad * 2)] as const,
  );
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1]![0].toFixed(1)},${height - pad} L${pad},${height - pad} Z`;
  const [lx, ly] = pts[pts.length - 1]!;
  return (
    <svg
      className="an-sparkline"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
    >
      <path d={area} className="an-sparkline-area" />
      <path d={line} className="an-sparkline-line" />
      <circle cx={lx} cy={ly} r={3} className="an-sparkline-dot" />
    </svg>
  );
};
