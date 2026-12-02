import React from 'react';
import { ErrandStatus } from '../../types';
import {
  Clock,
  CheckCircle2,
  XCircle,
  PlayCircle,
  CheckCheck,
  AlertTriangle,
} from 'lucide-react';

interface StatusChipProps {
  status: ErrandStatus;
  size?: 'sm' | 'md';
}

export const StatusChip: React.FC<StatusChipProps> = ({
  status,
  size = 'md',
}) => {
  const config: Record<
    ErrandStatus,
    { label: string; bg: string; text: string; icon: React.ReactNode }
  > = {
    pending: {
      label: 'Pending Response',
      bg: 'bg-amber-50 border-amber-200',
      text: 'text-amber-800',
      icon: <Clock className="w-3.5 h-3.5 mr-1 text-amber-600" />,
    },
    accepted: {
      label: 'Accepted',
      bg: 'bg-sky-50 border-sky-200',
      text: 'text-sky-800',
      icon: <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-sky-600" />,
    },
    in_progress: {
      label: 'In Progress',
      bg: 'bg-blue-50 border-blue-200',
      text: 'text-blue-800',
      icon: <PlayCircle className="w-3.5 h-3.5 mr-1 text-blue-600" />,
    },
    completed: {
      label: 'Completed - Awaiting Confirm',
      bg: 'bg-teal-50 border-teal-200',
      text: 'text-teal-800',
      icon: <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-teal-600" />,
    },
    confirmed: {
      label: 'Confirmed & Closed',
      bg: 'bg-[#ECFDF5] border-[#A7F3D0]',
      text: 'text-[#065F46]',
      icon: <CheckCheck className="w-3.5 h-3.5 mr-1 text-[#16A34A]" />,
    },
    rejected: {
      label: 'Declined by Provider',
      bg: 'bg-rose-50 border-rose-200',
      text: 'text-rose-800',
      icon: <XCircle className="w-3.5 h-3.5 mr-1 text-rose-600" />,
    },
    cancelled: {
      label: 'Cancelled',
      bg: 'bg-[#F7F7F8] border-[#DCE0E6]',
      text: 'text-[#1F2937]',
      icon: <AlertTriangle className="w-3.5 h-3.5 mr-1 text-[#374151]" />,
    },
  };

  const item = config[status] || {
    label: status,
    bg: 'bg-gray-100 border-gray-200',
    text: 'text-gray-800',
    icon: null,
  };

  const sizeClass =
    size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-xs font-medium';

  return (
    <span
      className={`inline-flex items-center rounded-full border ${item.bg} ${item.text} ${sizeClass} tracking-wide shadow-xs`}
    >
      {item.icon}
      <span>{item.label}</span>
    </span>
  );
};

