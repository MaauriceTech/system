import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isStaleChunkError, reloadForStaleChunk } from './staleChunkReload';

describe('stale chunk reload', () => {
  const reload = vi.fn();
  beforeEach(() => {
    sessionStorage.clear();
    reload.mockReset();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
  });
  afterEach(() => sessionStorage.clear());

  it('recognises missing-chunk errors from Chrome, Firefox, Safari and Vite only', () => {
    expect(
      isStaleChunkError(
        new TypeError(
          'Failed to fetch dynamically imported module: https://x.vercel.app/assets/ServicesPage-BdW9dkhJ.js',
        ),
      ),
    ).toBe(true);
    expect(isStaleChunkError(new TypeError('error loading dynamically imported module'))).toBe(true);
    expect(isStaleChunkError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isStaleChunkError(new Error('Unable to preload CSS for /assets/a.css'))).toBe(true);
    expect(isStaleChunkError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isStaleChunkError(null)).toBe(false);
  });

  it('reloads once, then lets the error page show if it fails again within 10 s', () => {
    expect(reloadForStaleChunk(1_000_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(reloadForStaleChunk(1_005_000)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    // A later deploy (guard expired) may reload again.
    expect(reloadForStaleChunk(1_020_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
