import React from 'react';

interface FormFieldProps {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}

export const FormField: React.FC<FormFieldProps> = ({
  id,
  label,
  error,
  hint,
  required = false,
  children,
  className = '',
}) => {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-center justify-between">
        <label
          htmlFor={id}
          className="block text-[15px] font-semibold text-brand-ink"
        >
          {label} {required && <span className="text-rose-600" aria-hidden="true">*</span>}
        </label>
        {required && (
          <span className="text-xs text-gray-700 sr-only">required</span>
        )}
      </div>

      <div>{children}</div>

      {hint && !error && (
        <p id={`${id}-hint`} className="text-sm text-gray-700 leading-relaxed">
          {hint}
        </p>
      )}

      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="text-sm font-medium text-rose-700 flex items-center gap-1.5 mt-1.5"
        >
          <span aria-hidden="true">•</span>
          {error}
        </p>
      )}
    </div>
  );
};

