/**
 * Stale-build recovery. After a new deploy the old hashed chunk files (e.g. ServicesPage-AbC123.js)
 * no longer exist, so a tab opened before the deploy fails to load the next page it opens.
 * When that happens we reload the page once so the browser picks up the new build and lands on
 * the page the user clicked. A short time guard in sessionStorage stops a reload loop if the
 * file is missing for another reason (offline, real outage): then the normal error page shows.
 */
const KEY = 'nec-stale-chunk-reload-at';
const GUARD_MS = 10_000;

/** True for the errors browsers / Vite raise when a code-split chunk cannot be fetched. */
export function isStaleChunkError(err: unknown): boolean {
  const msg = String((err as { message?: unknown })?.message ?? err ?? '');
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|ChunkLoadError|Loading chunk [\w-]+ failed/i.test(
    msg,
  );
}

/** Reload once (returns true) unless we already reloaded for this in the last few seconds. */
export function reloadForStaleChunk(now: number = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (last && now - last < GUARD_MS) return false;
    sessionStorage.setItem(KEY, String(now));
  } catch {
    // sessionStorage blocked: still try a single reload (no loop risk beyond the browser's own).
  }
  window.location.reload();
  return true;
}

/** Vite fires `vite:preloadError` when a dynamic import's preload fails; recover the same way. */
export function installStaleChunkReload(): void {
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadForStaleChunk()) event.preventDefault();
  });
}
