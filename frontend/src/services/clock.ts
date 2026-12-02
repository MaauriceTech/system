import { formatInTimeZone } from 'date-fns-tz';
import { TIMEZONE } from '../data/constants';

class RealClock {
  public now(): Date {
    return new Date();
  }

  public nowISO(): string {
    return new Date().toISOString();
  }

  public getOffsetMinutes(): number {
    return 0;
  }

  public resetToRealTime(): void {
    // Real-time clock always runs in actual time
  }

  public subscribe(_listener: () => void): () => void {
    return () => {};
  }

  public formatEAT(date: string | Date | number, formatStr: string = 'd MMM, h:mm a'): string {
    const d = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date;
    if (isNaN(d.getTime())) return 'Invalid date';
    return formatInTimeZone(d, TIMEZONE, formatStr);
  }

  public formatMoney(amount: number): string {
    return `KES ${Math.round(amount).toLocaleString('en-KE')}`;
  }
}

export const clock = new RealClock();
