import React, { useState, useRef } from 'react';
import { Camera, X, Image as ImageIcon, AlertCircle } from 'lucide-react';
import { processAndShrinkImage } from '../../utils/image';

interface ProofUploadProps {
  value?: string | null;
  onChange: (dataUrl: string | null) => void;
  label?: string;
  helperText?: string;
  disabled?: boolean;
}

export const ProofUpload: React.FC<ProofUploadProps> = ({
  value,
  onChange,
  label = 'Completion Proof (Optional)',
  helperText = 'Upload receipt, delivery photo, or completed errand confirmation (JPG/PNG, max 2MB).',
  disabled = false,
}) => {
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setIsProcessing(true);

    try {
      const processedUrl = await processAndShrinkImage(file);
      onChange(processedUrl);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to process image.';
      setError(message);
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemove = () => {
    setError(null);
    onChange(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="w-full">
      {label && (
        <label className="block text-sm font-semibold text-slate-800 mb-1">
          {label}
        </label>
      )}

      {value ? (
        <div className="relative rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center gap-4">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
              <img
                src={value}
                alt="Uploaded proof preview"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-medium text-emerald-800">
                <ImageIcon className="h-4 w-4" />
                <span>Proof photo ready</span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Saved locally. Click remove to replace.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRemove}
              disabled={disabled}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100 focus:outline-none focus:ring-2 focus:ring-rose-500/20 disabled:opacity-50"
              aria-label="Remove proof photo"
            >
              <X className="h-3.5 w-3.5" />
              Remove
            </button>
          </div>
        </div>
      ) : (
        <div
          onClick={() => !disabled && fileInputRef.current?.click()}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
            disabled
              ? 'border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed'
              : 'border-slate-300 bg-slate-50/50 hover:bg-emerald-50/40 hover:border-emerald-500'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png"
            onChange={handleFileChange}
            disabled={disabled || isProcessing}
            className="hidden"
            aria-label="Upload proof file"
          />

          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-800">
            <Camera className="h-6 w-6" />
          </div>

          <p className="text-sm font-medium text-slate-800">
            {isProcessing ? 'Processing image...' : 'Click or tap to upload photo'}
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-xs">
            {helperText}
          </p>
        </div>
      )}

      {error && (
        <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-rose-600">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
