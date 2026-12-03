import { describe, expect, it } from 'vitest';
import { safeNextPath } from './safeNextPath';

describe('safeNextPath', () => {
  it('keeps normal in-app paths, including query strings', () => {
    expect(safeNextPath('/provider/performance')).toBe('/provider/performance');
    expect(safeNextPath('/messages/err_1?tab=chat')).toBe('/messages/err_1?tab=chat');
  });

  it('returns null for missing values and the login page itself', () => {
    expect(safeNextPath(null)).toBeNull();
    expect(safeNextPath('')).toBeNull();
    expect(safeNextPath('/login?next=/home')).toBeNull();
  });

  it('rejects anything that could leave the site', () => {
    for (const bad of [
      'https://evil.example.com',
      'javascript:alert(1)',
      '//evil.example.com',
      '/\\evil.example.com',
      '\\\\evil.example.com',
      '/\t/evil.example.com',
      '/\n/evil.example.com',
      'evil.example.com',
      '%2F%2Fevil.example.com',
    ]) {
      expect(safeNextPath(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});
