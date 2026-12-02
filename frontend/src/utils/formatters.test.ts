import { describe, it, expect } from 'vitest';
import { formatDisplayName } from './formatters';

describe('formatDisplayName', () => {
  it('returns empty string for null, undefined, or empty/whitespace string', () => {
    expect(formatDisplayName()).toBe('');
    expect(formatDisplayName(null)).toBe('');
    expect(formatDisplayName('')).toBe('');
    expect(formatDisplayName('   ')).toBe('');
  });

  it('returns single name unchanged', () => {
    expect(formatDisplayName('Wangari')).toBe('Wangari');
    expect(formatDisplayName('  Grace  ')).toBe('Grace');
  });

  it('formats two-word name as First Name + Last Initial with period', () => {
    expect(formatDisplayName('Grace Maina')).toBe('Grace M.');
    expect(formatDisplayName('John Njoroge')).toBe('John N.');
    expect(formatDisplayName('Samuel Kariuki')).toBe('Samuel K.');
    expect(formatDisplayName('peter mwangi')).toBe('peter M.');
  });

  it('formats multi-word names using first name and final word initial', () => {
    expect(formatDisplayName('John Peter Kamau')).toBe('John K.');
    expect(formatDisplayName('Mary Jane Watson Parker')).toBe('Mary P.');
  });

  it('handles multiple irregular spaces correctly', () => {
    expect(formatDisplayName('  Grace   Maina  ')).toBe('Grace M.');
  });
});
