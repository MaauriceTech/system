import { describe, expect, it } from 'vitest';
import type { Errand } from '../../types';
import { cancelIsFree, endedLine, handbackIsFree, helpState, isFreeCancel, startDueAt, startState } from './conduct';

const MIN = 60_000;
const acc = Date.parse('2026-12-02T09:00:00Z');
const iso = (m: number) => new Date(acc + m * MIN).toISOString();

const base = {
  id: 'e1',
  status: 'accepted',
  urgency: 'standard',
  acceptedAt: iso(0),
  scheduledFor: null,
  provider: { id: 'p', name: 'Peter Mwangi' },
} as unknown as Errand;

describe('conduct rules (A, C, G)', () => {
  it('start deadline: Express 20 min, Standard 30 min, Scheduled 30 min after start', () => {
    expect(startDueAt('express', iso(0))?.toISOString()).toBe(iso(20));
    expect(startDueAt('standard', iso(0))?.toISOString()).toBe(iso(30));
    expect(startDueAt('scheduled', iso(0), iso(300))?.toISOString()).toBe(iso(330));
  });

  it('late start makes cancelling free', () => {
    expect(startState(base, acc + 29 * MIN).overdue).toBe(false);
    expect(startState(base, acc + 30 * MIN).overdue).toBe(true);
    expect(cancelIsFree(base, acc + 20 * MIN)).toBe(false);
    expect(cancelIsFree(base, acc + 31 * MIN)).toBe(true);
  });

  it('free windows: cancel 10 min Standard / 5 min Express, hand-back 10 min', () => {
    expect(isFreeCancel(base, acc + 10 * MIN)).toBe(true);
    expect(isFreeCancel({ ...base, urgency: 'express' }, acc + 6 * MIN)).toBe(false);
    expect(handbackIsFree(base, acc + 10 * MIN)).toBe(true);
    expect(handbackIsFree(base, acc + 11 * MIN)).toBe(false);
  });

  it('explains a hand-back to the customer', () => {
    expect(
      endedLine({ ...base, status: 'cancelled', endedBy: 'provider', endedReason: 'emergency' }),
    ).toBe('Peter had an emergency and handed this errand back.');
  });

  it('B: Get help opens 3 h after Start', () => {
    const e = { ...base, status: 'in_progress', startedAt: iso(0) } as Errand;
    expect(helpState(e, acc + 179 * MIN).open).toBe(false);
    expect(helpState(e, acc + 180 * MIN).open).toBe(true);
    expect(helpState(base).at).toBeNull();
  });
});
