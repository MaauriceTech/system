import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** Normalizes a Supabase URL (adds https:// if a bare *.supabase.co host or project ref was given). */
export function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();

  // 1. If username has postgres.<project_ref> (common in Supabase connection poolers), extract it first
  const poolerMatch = trimmed.match(/postgres\.([a-z0-9]{15,30})/i);
  if (poolerMatch?.[1]) {
    return `https://${poolerMatch[1]}.supabase.co`;
  }

  // 2. If it's already an HTTP/HTTPS URL
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        !parsed.hostname.includes('pooler.supabase')
      ) {
        return trimmed.replace(/\/$/, '');
      }
    } catch {
      // fall through
    }
  }

  // 3. Match <project_ref>.supabase.co (ignoring pooler.supabase.com)
  const hostMatch = trimmed.match(/([a-z0-9-]+)\.supabase\.(?:co|com)/i);
  if (hostMatch?.[1] && hostMatch[1] !== 'pooler') {
    return `https://${hostMatch[1]}.supabase.co`;
  }

  if (/^[a-z0-9-]{15,30}$/i.test(trimmed)) {
    return `https://${trimmed}.supabase.co`;
  }
  return trimmed;
}

/**
 * Service-role Supabase client for admin Auth operations and private Storage signed URLs.
 * Never persists sessions in memory so the service role key is never replaced by a user token.
 */
export function createSupabaseAdmin(url: string, serviceRoleKey: string): SupabaseClient {
  return createClient(normalizeSupabaseUrl(url), serviceRoleKey.trim(), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Stateless anon Supabase client for user-facing signInWithPassword and refreshSession calls.
 */
export function createSupabaseAnon(url: string, anonKey: string): SupabaseClient {
  return createClient(normalizeSupabaseUrl(url), anonKey.trim(), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
