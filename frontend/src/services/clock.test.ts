import { describe, it, expect } from 'vitest';
import { clock } from './clock';

describe('RealClock', () => {
  it('returns current real date and ISO string', () => {
    const before = Date.now();
    const now = clock.now().getTime();
    const after = Date.now();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(after);
    expect(typeof clock.nowISO()).toBe('string');
  });

  it('formats dates into Africa/Nairobi EAT timezone', () => {
    // 2026-10-14 06:30:00 UTC is 2026-10-14 09:30:00 EAT (UTC+3)
    const testDate = new Date('2026-10-14T06:30:00Z');
    const formatted = clock.formatEAT(testDate, 'd MMM, h:mm a');
    expect(formatted).toBe('14 Oct, 9:30 AM');
  });

  it('formats currency correctly in whole shillings', () => {
    expect(clock.formatMoney(350)).toBe('KES 350');
    expect(clock.formatMoney(1500)).toBe('KES 1,500');
  });

  it('always maintains 0 offset in real time', () => {
    expect(clock.getOffsetMinutes()).toBe(0);
    clock.resetToRealTime();
    expect(clock.getOffsetMinutes()).toBe(0);
  });
});
