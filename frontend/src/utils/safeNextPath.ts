/**
 * Validates a post-login `?next=` value so it can only point to a page inside this app.
 *
 * Rejects anything a browser could resolve to another site: absolute URLs (`https://…`),
 * protocol-relative paths (`//evil.com`), backslash tricks (`/\evil.com`, which browsers treat
 * as `//evil.com`) and control characters (tabs/newlines are stripped by URL parsers). Returns
 * null when the value is missing or unsafe, so callers fall back to the default dashboard.
 */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  if (value.includes('\\')) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(value)) return null;

  // Belt and braces: the resolved URL must stay on the same origin.
  const base = 'https://app.invalid';
  try {
    const url = new URL(value, base);
    if (url.origin !== base) return null;
    const path = `${url.pathname}${url.search}${url.hash}`;
    // Never bounce back to the login page itself.
    if (url.pathname === '/login') return null;
    return path;
  } catch {
    return null;
  }
}
