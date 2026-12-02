import React from 'react';
import { PackageOpen } from 'lucide-react';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionText?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionText,
  onAction,
  className = '',
}) => {
  return (
    <div
      className={`text-center py-12 px-4 rounded-2xl bg-white border border-dashed border-[#DCE0E6] flex flex-col items-center justify-center ${className}`}
    >
      <div className="w-14 h-14 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center text-[#047857] mb-4">
        {icon || <PackageOpen className="w-7 h-7" />}
      </div>
      <h3 className="text-base sm:text-lg font-heading font-bold text-[#000000]">
        {title}
      </h3>
      <p className="mt-1 text-sm text-[#1F2937] max-w-md mx-auto">
        {description}
      </p>
      {actionText && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center justify-center px-5 py-2.5 rounded-full text-sm font-semibold bg-[#000000] text-white hover:bg-[#1F1F1F] transition-colors focus:ring-2 focus:ring-[#22C55E] focus:ring-offset-2 min-h-[44px]"
        >
          {actionText}
        </button>
      )}
    </div>
  );
};

