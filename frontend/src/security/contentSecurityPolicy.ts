/**
 * Content Security Policy for production builds (injected into index.html by vite.config.ts).
 *
 * Main purpose: stop injected scripts from running, which is what would let an attacker read
 * the session token kept in localStorage. Only scripts served by this site may run, with no
 * inline scripts and no eval.
 *
 * - style-src allows 'unsafe-inline' because the workspace charts render style="" attributes;
 *   inline styles cannot read storage or make requests, so this keeps the script protection.
 * - img-src allows https:, data: and blob: for Supabase-hosted avatars/proofs, generated
 *   favicons and local photo previews before upload.
 * - connect-src allows this site plus the API origin from VITE_API_BASE_URL.
 *
 * frame-ancestors is ignored inside <meta>; clickjacking protection for the page itself must
 * come from the host's response headers (the API already sends helmet's headers).
 */
export function buildContentSecurityPolicy(apiBaseUrl?: string): string {
  const connect = new Set(["'self'"]);
  const origin = apiOrigin(apiBaseUrl);
  if (origin) connect.add(origin);

  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src ${[...connect].join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

/** Origin of an absolute http(s) API URL; null for relative URLs (already covered by 'self'). */
export function apiOrigin(apiBaseUrl?: string): string | null {
  if (!apiBaseUrl || !/^https?:\/\//i.test(apiBaseUrl.trim())) return null;
  try {
    return new URL(apiBaseUrl.trim()).origin;
  } catch {
    return null;
  }
}
