import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastProps {
  toast: ToastMessage;
  onDismiss: (id: string) => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onDismiss }) => {
  const styles = {
    success: 'bg-[#000000] text-white border-emerald-400/40',
    error: 'bg-rose-800 text-white border-rose-900',
    info: 'bg-[#000000] text-white border-white/15',
  }[toast.type];

  const icons = {
    success: <CheckCircle2 className="w-5 h-5 text-[#22C55E] shrink-0" />,
    error: <AlertCircle className="w-5 h-5 text-rose-300 shrink-0" />,
    info: <Info className="w-5 h-5 text-[#86EFAC] shrink-0" />,
  }[toast.type];

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center gap-3 p-4 rounded-xl shadow-lg border text-sm font-medium ${styles} transition-all max-w-md w-full`}
    >
      {icons}
      <span className="flex-1">{toast.message}</span>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss message"
        className="p-1 rounded-lg hover:bg-white/20 transition-colors"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

