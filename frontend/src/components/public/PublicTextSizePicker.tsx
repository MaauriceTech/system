import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { applyTextSize, readTextSize, saveTextSize, TEXT_SIZES, type TextSizeId } from '../../lib/textSize';

/** Text size button for the public pages. Same choices and the same saved setting as the
 *  dashboard's Text size button, so the pick follows the visitor after they sign in. */
export const PublicTextSizePicker: React.FC = () => {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [sizeId, setSizeId] = useState<TextSizeId>(readTextSize);
  const current = TEXT_SIZES.find((t) => t.id === sizeId) || TEXT_SIZES[0];

  useLayoutEffect(() => {
    applyTextSize(sizeId);
  }, [sizeId]);

  useLayoutEffect(
    () => () => {
      // Leaving the public pages (e.g. to sign in): auth pages keep their original text size.
      if (!document.documentElement.dataset.necWorkspace) delete document.documentElement.dataset.textSize;
    },
    [],
  );

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      const el = detailsRef.current;
      if (el?.open && ev.target instanceof Node && !el.contains(ev.target)) el.open = false;
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && detailsRef.current?.open) detailsRef.current.open = false;
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const choose = (id: TextSizeId) => {
    setSizeId(id);
    saveTextSize(id);
  };

  return (
    <details className="pub-theme-picker pub-font-picker pub-text-size-picker" ref={detailsRef}>
      <summary
        className="pub-theme-trigger"
        aria-label={`Choose text size. Current size: ${current.name}`}
        title={`Text size: ${current.name}`}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 19l4.6-12h.8l4.6 12M4.3 14.5h6.4M14 19l3-8h.6l3 8M15.2 16.3h4.2" />
        </svg>
        <span className="hidden sm:inline pub-trigger-label">Text size</span>
      </summary>

      <div className="pub-theme-panel pub-font-panel pub-text-size-panel" role="region" aria-labelledby="pub-text-size-title">
        <h2 id="pub-text-size-title">Text size</h2>
        <p className="pub-theme-note">
          Active: <strong>{current.name}</strong>. Makes the words bigger on these pages and in your dashboard. The layout stays the same.
        </p>
        <div className="pub-font-options pub-text-size-options" role="group" aria-label="Text size">
          {TEXT_SIZES.map((t) => (
            <button
              key={t.id}
              type="button"
              className="pub-font-option"
              data-pub-text-size-choice={t.id}
              aria-pressed={t.id === sizeId}
              onClick={() => choose(t.id)}
            >
              <span className="pub-font-aa" aria-hidden="true" style={{ fontSize: `${Math.round(16 * t.scale)}px` }}>
                Aa
              </span>
              <span className="pub-font-info">
                <b>{t.name}</b>
                <small>{t.note}</small>
              </span>
              <span className="pub-theme-check" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M5 12.5l4.5 4.5L19.5 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </button>
          ))}
        </div>
      </div>
    </details>
  );
};
