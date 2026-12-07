import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { applyFont, FONTS, readFont, saveFont, type FontId } from '../../lib/fonts';

/** Fonts button for the public pages. Same choices and the same saved setting as the
 *  dashboard's Fonts button, so the pick follows the visitor after they sign in. */
export const PublicFontPicker: React.FC = () => {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [fontId, setFontId] = useState<FontId>(readFont);
  const current = FONTS.find((f) => f.id === fontId) || FONTS[0];

  useLayoutEffect(() => {
    applyFont(fontId);
  }, [fontId]);

  useLayoutEffect(
    () => () => {
      // Leaving the public pages (e.g. to sign in): auth pages keep their original font.
      if (!document.documentElement.dataset.necWorkspace) delete document.documentElement.dataset.font;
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

  const choose = (id: FontId) => {
    setFontId(id);
    saveFont(id);
  };

  return (
    <details className="pub-theme-picker pub-font-picker" ref={detailsRef}>
      <summary
        className="pub-theme-trigger"
        aria-label={`Choose font. Current font: ${current.name}`}
        title={`Font: ${current.name}`}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 19L8.5 5h1L15 19M5.3 14h7.4" />
          <circle cx="18.2" cy="16.2" r="2.6" />
          <path d="M20.8 13v6" />
        </svg>
        <span className="hidden sm:inline pub-trigger-label">Fonts</span>
      </summary>

      <div className="pub-theme-panel pub-font-panel" role="region" aria-labelledby="pub-font-title">
        <h2 id="pub-font-title">Fonts</h2>
        <p className="pub-theme-note">
          Active: <strong>{current.name}</strong>. Changes the text on these pages and in your dashboard.
        </p>
        <div className="pub-font-options" role="group" aria-label="Fonts">
          {FONTS.map((f) => (
            <button
              key={f.id}
              type="button"
              className="pub-font-option"
              data-pub-font-choice={f.id}
              aria-pressed={f.id === fontId}
              onClick={() => choose(f.id)}
              style={{ fontFamily: `'${f.family}', ui-sans-serif, system-ui, sans-serif` }}
            >
              <span className="pub-font-aa" aria-hidden="true">
                Aa
              </span>
              <span className="pub-font-info">
                <b>{f.name}</b>
                <small>{f.note}</small>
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
