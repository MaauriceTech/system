import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

type PasswordInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { id: string };

/**
 * Password field with an eye button that shows / hides what is typed.
 * The button sits inside the field on the right; it never submits the form, keeps the cursor in
 * place, and announces its state ("Show password" / "Hide password", aria-pressed).
 */
export const PasswordInput: React.FC<PasswordInputProps> = ({ className = '', disabled, ...rest }) => {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="pw-field">
      <input
        {...rest}
        type={visible ? 'text' : 'password'}
        disabled={disabled}
        className={`${className} pw-field-input`}
      />
      <button
        type="button"
        className="pw-field-eye"
        aria-pressed={visible}
        aria-controls={rest.id}
        title={visible ? 'Hide password' : 'Show password'}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setVisible((v) => !v)}
      >
        <Icon className="w-5 h-5" aria-hidden="true" />
        {/* Name via hidden text (not aria-label) so label lookups for the field stay unique. */}
        <span className="sr-only">{visible ? 'Hide password' : 'Show password'}</span>
      </button>
    </div>
  );
};
