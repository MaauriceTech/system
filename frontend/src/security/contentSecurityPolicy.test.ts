import { describe, expect, it } from 'vitest';
import { apiOrigin, buildContentSecurityPolicy } from './contentSecurityPolicy';

const directive = (csp: string, name: string) =>
  csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';

describe('production Content Security Policy', () => {
  it('only allows scripts from this site (no inline scripts, no eval)', () => {
    const csp = buildContentSecurityPolicy();
    expect(directive(csp, 'script-src')).toBe("script-src 'self'");
    expect(csp).not.toContain('unsafe-eval');
    expect(directive(csp, 'script-src')).not.toContain('unsafe-inline');
    expect(directive(csp, 'object-src')).toBe("object-src 'none'");
  });

  it('lets the app reach its API on another origin, and nothing else', () => {
    const csp = buildContentSecurityPolicy('https://api.nyerierrands.co.ke/api');
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self' https://api.nyerierrands.co.ke");
  });

  it('treats relative or missing API URLs as same-site', () => {
    expect(apiOrigin('/api')).toBeNull();
    expect(apiOrigin(undefined)).toBeNull();
    expect(apiOrigin('http://localhost:3000/api')).toBe('http://localhost:3000');
    expect(directive(buildContentSecurityPolicy('/api'), 'connect-src')).toBe("connect-src 'self'");
  });
});
