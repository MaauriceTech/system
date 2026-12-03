import { useCallback, useState } from 'react';
import { STATS_RANGE_OPTIONS } from '../../services/rules/analytics';

export function rangeBadge(weeks: number): string {
  return weeks === 52 ? 'Last 12 months' : `Last ${weeks} weeks`;
}

/** Persists a numeric preference per dashboard (trend window) in localStorage. */
export function usePersistentWeeks(key: string, fallback: number): [number, (w: number) => void] {
  const [weeks, setWeeks] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem(key));
      return (STATS_RANGE_OPTIONS as readonly number[]).includes(raw) ? raw : fallback;
    } catch {
      return fallback;
    }
  });
  const update = useCallback(
    (w: number) => {
      setWeeks(w);
      try {
        localStorage.setItem(key, String(w));
      } catch {
        // storage unavailable: keep the in-memory value
      }
    },
    [key],
  );
  return [weeks, update];
}

/** Triggers a browser download of a CSV built from rows of cells. */
export function downloadCsv(filename: string, rows: Array<Array<string | number>>): void {
  const cell = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
