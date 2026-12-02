import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { TrendingUp } from 'lucide-react';

export interface LineChartCardProps {
  title: string;
  subtitle?: string;
  data: Array<Record<string, string | number>>;
  xKey: string;
  dataKey: string;
  lineColor?: string;
  valueFormatter?: (value: number) => string;
  emptyMessage?: string;
  height?: number;
  badge?: React.ReactNode;
}

export const LineChartCard: React.FC<LineChartCardProps> = ({
  title,
  subtitle,
  data,
  xKey,
  dataKey,
  lineColor = '#16A34A',
  valueFormatter = (val) => String(val),
  emptyMessage = 'No data recorded for this period yet.',
  height = 220,
  badge,
}) => {
  const hasData =
    data.length > 0 &&
    data.some((item) => {
      const val = item[dataKey];
      return typeof val === 'number' ? val > 0 : Boolean(val);
    });

  return (
    <div className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-xs flex flex-col justify-between">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-heading font-extrabold text-black">{title}</h3>
          {subtitle && <p className="text-xs text-[#1F2937] mt-0.5 font-semibold">{subtitle}</p>}
        </div>
        {badge && <div>{badge}</div>}
      </div>

      {/* Chart or Empty */}
      {!hasData ? (
        <div
          className="flex flex-col items-center justify-center text-center py-8 text-[#1F2937]"
          style={{ minHeight: height }}
        >
          <TrendingUp className="w-8 h-8 text-[#374151] mb-2" />
          <p className="text-xs font-bold text-[#1F2937]">{emptyMessage}</p>
        </div>
      ) : (
        <div style={{ width: '100%', height }} className="pt-2">
          <ResponsiveContainer
            width="100%"
            height={height}
            minWidth={100}
            minHeight={height}
            initialDimension={{ width: 300, height }}
          >
            <LineChart
              data={data}
              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
              <XAxis
                dataKey={xKey}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#1F2937', fontWeight: 600 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#374151', fontWeight: 600 }}
                allowDecimals={false}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const item = payload[0];
                    const numVal = typeof item.value === 'number' ? item.value : 0;
                    return (
                      <div className="bg-black text-white px-3 py-1.5 rounded-xl shadow-lg text-xs font-semibold border border-white/25">
                        <span className="text-gray-200 mr-1.5">{item.payload[xKey]}:</span>
                        <span className="font-bold text-[#86EFAC]">
                          {valueFormatter(numVal)}
                        </span>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Line
                type="monotone"
                dataKey={dataKey}
                stroke={lineColor}
                strokeWidth={2.5}
                dot={{ fill: lineColor, r: 3 }}
                activeDot={{ r: 5, fill: '#F5A524', stroke: '#FFFFFF', strokeWidth: 2 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};

