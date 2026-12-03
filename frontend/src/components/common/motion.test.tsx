import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CountUp } from './CountUp';
import { formatCountable, parseCountable } from './motion';

describe('count-up number parsing', () => {
  it('keeps the text around the number and its formatting', () => {
    expect(parseCountable('2,384')).toMatchObject({ prefix: '', value: 2384, grouped: true });
    expect(parseCountable('4.8')).toMatchObject({ value: 4.8, decimals: 1 });
    expect(parseCountable('92%')).toMatchObject({ value: 92, suffix: '%' });
    expect(parseCountable('–')).toBeNull();
    expect(formatCountable(1284, { decimals: 0, grouped: true })).toBe('1,284');
    expect(formatCountable(4.8, { decimals: 1, grouped: false })).toBe('4.8');
  });
});

describe('CountUp', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the final value straight away when scroll animation is unavailable', () => {
    render(<CountUp text="1,284" />);
    expect(screen.getByText('1,284')).toBeInTheDocument();
  });

  it('starts at 0 and counts up to the value once scrolled into view', async () => {
    let reveal: (() => void) | null = null;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (e: Array<{ isIntersecting: boolean }>) => void) {
          reveal = () => cb([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    let now = 0;
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(performance, 'now').mockImplementation(() => now);

    render(<CountUp text="1,284" />);
    expect(screen.getByLabelText('1,284')).toHaveTextContent('0');

    act(() => reveal?.());
    act(() => {
      now = 550;
      frames.shift()?.(now);
    });
    const mid = Number(screen.getByLabelText('1,284').textContent?.replace(/,/g, ''));
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1284);

    act(() => {
      now = 2000;
      frames.shift()?.(now);
    });
    expect(screen.getByText('1,284')).toBeInTheDocument();
  });
});

describe('CountUp when the number changes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('counts from the old value to the new one after data arrives', () => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (e: Array<{ isIntersecting: boolean }>) => void) {
          queueMicrotask(() => cb([{ isIntersecting: true }]));
        }
        observe() {}
        disconnect() {}
      },
    );
    let now = 0;
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(performance, 'now').mockImplementation(() => now);

    const { rerender } = render(<CountUp text="0" />);
    return Promise.resolve().then(() => {
      rerender(<CountUp text="40" />);
      act(() => {
        now = 550;
        frames.splice(0).forEach((f) => f(now));
      });
      const mid = Number(screen.getByLabelText('40').textContent);
      expect(mid).toBeGreaterThan(0);
      expect(mid).toBeLessThan(40);
      act(() => {
        now = 3000;
        frames.splice(0).forEach((f) => f(now));
      });
      expect(screen.getByText('40')).toBeInTheDocument();
    });
  });
});
