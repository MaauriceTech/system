import React from 'react';

interface StatCardProps {
  title: string;
  value: string | number;
  icon?: React.ReactNode;
  subtitle?: string;
  trend?: {
    value: string;
    positive: boolean;
  };
  className?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  icon,
  subtitle,
  trend,
  className = '',
}) => {
  return (
    <div
      className={`bg-white rounded-2xl p-6 border border-[#E6E7EB] shadow-xs hover:shadow-md transition-shadow ${className}`}
    >
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold text-[#1F2937]">{title}</p>
        {icon && (
          <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center text-[#047857]">
            {icon}
          </div>
        )}
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <p className="text-2xl sm:text-3xl font-heading font-extrabold text-black">
          {value}
        </p>
        {trend && (
          <span
            className={`text-xs font-bold px-2 py-0.5 rounded-full ${
              trend.positive
                ? 'bg-[#ECFDF5] text-[#065F46]'
                : 'bg-rose-100 text-rose-900'
            }`}
          >
            {trend.positive ? '+' : ''}
            {trend.value}
          </span>
        )}
      </div>

      {subtitle && (
        <p className="mt-1 text-xs text-[#374151] font-semibold">{subtitle}</p>
      )}
    </div>
  );
};

