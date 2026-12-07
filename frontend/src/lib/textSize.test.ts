import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import postcss from 'postcss';
import textScale from '../../scripts/postcss-text-scale.js';
import { applyTextSize, readTextSize, saveTextSize, scaledPx, TEXT_SIZE_KEY, useTextScale } from './textSize';

const run = (css: string) => postcss([textScale()]).process(css, { from: undefined }).css;

describe('CSS build step: text sizes follow the Text size setting', () => {
  it('scales px and rem text sizes (also !important and clamp)', () => {
    expect(run('a{font-size:14px}')).toBe('a{font-size:calc(14px * var(--ts, 1))}');
    expect(run('a{font-size:.875rem}')).toBe('a{font-size:calc(.875rem * var(--ts, 1))}');
    expect(run('a{font-size:12px !important}')).toBe('a{font-size:calc(12px * var(--ts, 1)) !important}');
    expect(run('a{font-size:clamp(2rem, 3vw, 3rem)}')).toBe('a{font-size:calc(clamp(2rem, 3vw, 3rem) * var(--ts, 1))}');
  });

  it('scales the size inside a font shorthand and a px line height', () => {
    expect(run('a{font:500 12px/1.4 var(--f)}')).toBe('a{font:500 calc(12px * var(--ts, 1))/1.4 var(--f)}');
    expect(run('a{font:10px var(--f)}')).toBe('a{font:calc(10px * var(--ts, 1)) var(--f)}');
    expect(run('a{line-height:18px}')).toBe('a{line-height:calc(18px * var(--ts, 1))}');
  });

  it('leaves spacing, relative sizes and inherit alone (so the layout does not stretch)', () => {
    const same = ['a{padding:14px}', 'a{width:20rem}', 'a{font-size:1.2em}', 'a{font-size:90%}', 'a{font:inherit}', 'a{line-height:1.5}', 'a{font-size:inherit}'];
    for (const css of same) expect(run(css)).toBe(css);
  });

  it('never scales twice', () => {
    const once = run('a{font-size:14px}');
    expect(run(once)).toBe(once);
  });
});

describe('Text size setting', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.textSize;
    window.history.replaceState(null, '', '/');
  });

  it('defaults to Normal, remembers the saved choice and ignores junk', () => {
    expect(readTextSize()).toBe('normal');
    saveTextSize('xl');
    expect(localStorage.getItem(TEXT_SIZE_KEY)).toBe('xl');
    expect(readTextSize()).toBe('xl');
    localStorage.setItem(TEXT_SIZE_KEY, 'huge');
    expect(readTextSize()).toBe('normal');
  });

  it('Normal removes the page tag; Large and Extra large set it', () => {
    applyTextSize('large');
    expect(document.documentElement.dataset.textSize).toBe('large');
    applyTextSize('normal');
    expect(document.documentElement.dataset.textSize).toBeUndefined();
  });

  it('gives inline sizes the same multiplier', () => {
    expect(scaledPx(12.5)).toBe('calc(12.5px * var(--ts, 1))');
  });

  it('charts get the current size as a number and update when it changes', async () => {
    const { result } = renderHook(() => useTextScale());
    expect(result.current).toBe(1);
    await act(async () => {
      applyTextSize('xl');
      await Promise.resolve();
    });
    expect(result.current).toBe(1.3);
    await act(async () => {
      applyTextSize('normal');
      await Promise.resolve();
    });
    expect(result.current).toBe(1);
  });
});
