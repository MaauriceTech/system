import React from 'react';
import { ErrandStatus } from '../../types';
import { Check, X } from 'lucide-react';

interface ErrandStatusBarProps {
  status: ErrandStatus;
  autoConfirmed?: boolean;
}

export const ErrandStatusBar: React.FC<ErrandStatusBarProps> = ({
  status,
  autoConfirmed = false,
}) => {
  const steps: { key: ErrandStatus; label: string }[] = [
    { key: 'pending', label: 'Requested' },
    { key: 'accepted', label: 'Accepted' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'completed', label: 'Completed' },
    { key: 'confirmed', label: 'Confirmed' },
  ];

  const getStepIndex = (s: ErrandStatus): number => {
    switch (s) {
      case 'pending':
        return 0;
      case 'accepted':
        return 1;
      case 'in_progress':
        return 2;
      case 'completed':
        return 3;
      case 'confirmed':
        return 4;
      default:
        return -1;
    }
  };

  const currentIndex = getStepIndex(status);
  const isTerminalFailure = status === 'rejected' || status === 'cancelled';

  if (isTerminalFailure) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-rose-100 flex items-center justify-center shrink-0">
          <X className="w-5 h-5 text-rose-600" />
        </div>
        <div>
          <h4 className="text-sm font-bold text-rose-900 capitalize">
            Errand {status}
          </h4>
          <p className="text-xs text-rose-700">
            {status === 'rejected'
              ? 'The provider declined this errand request.'
              : 'This errand was cancelled before completion.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-[#E6E7EB] rounded-2xl p-4 sm:p-6 shadow-xs">
      <div className="flex items-center justify-between relative">
        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-full h-1 bg-[#E6E7EB] -z-0" />
        <div
          className="absolute left-0 top-1/2 -translate-y-1/2 h-1 bg-[#16A34A] transition-all duration-500 -z-0"
          style={{
            width: `${Math.max(0, (currentIndex / (steps.length - 1)) * 100)}%`,
          }}
        />

        {steps.map((step, idx) => {
          const isPassed = idx <= currentIndex;
          const isCurrent = idx === currentIndex;

          return (
            <div
              key={step.key}
              className="flex flex-col items-center relative z-10"
            >
              <div
                className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-bold text-xs sm:text-sm border-2 transition-colors ${
                  isPassed
                    ? 'bg-[#000000] border-[#000000] text-[#86EFAC]'
                    : 'bg-white border-[#DCE0E6] text-[#374151]'
                } ${isCurrent ? 'ring-4 ring-[#ECFDF5]' : ''}`}
                aria-current={isCurrent ? 'step' : undefined}
              >
                {isPassed && idx < currentIndex ? (
                  <Check className="w-4 h-4 sm:w-5 sm:h-5 text-[#86EFAC]" />
                ) : (
                  idx + 1
                )}
              </div>
              <span
                className={`mt-2 text-[10px] sm:text-xs text-center font-medium ${
                  isCurrent
                    ? 'text-[#047857] font-bold'
                    : isPassed
                    ? 'text-[#000000]'
                    : 'text-[#1F2937]'
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>

      {autoConfirmed && status === 'confirmed' && (
        <p className="mt-4 text-center text-xs text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] py-1.5 px-3 rounded-lg">
          Errand automatically confirmed after the 48-hour inspection period.
        </p>
      )}
    </div>
  );
};

