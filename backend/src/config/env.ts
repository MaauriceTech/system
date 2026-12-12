import { z } from 'zod';
import { normalizeSupabaseUrl } from '../lib/supabase.js';

const flag = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  CLIENT_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  SUPABASE_URL: z.string().min(1).transform(normalizeSupabaseUrl).pipe(z.string().url()),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  DATABASE_URL: z.string().min(1),
  DEV_TOOLS: flag,
  /** Reverse proxies in front of the API (Express 'trust proxy'). Default 1; 'false' if none. */
  TRUST_PROXY: z.string().optional(),
  DARAJA_MODE: z.enum(['sandbox', 'mock']).optional(),
  DARAJA_ENV: z.string().optional(),
  DARAJA_CONSUMER_KEY: z.string().optional(),
  DARAJA_CONSUMER_SECRET: z.string().optional(),
  DARAJA_SHORTCODE: z.string().optional(),
  DARAJA_PASSKEY: z.string().optional(),
  DARAJA_CALLBACK_URL: z.string().optional(),
  DARAJA_CALLBACK_TOKEN: z.string().min(1).default('dev-daraja-callback-token'),
  DARAJA_TEST_PHONE: z.string().optional(),
  DARAJA_TEST_PHONE_NUMBER: z.string().optional(),
  /**
   * On-screen M-Pesa prompt simulation (final-year project demo). 'on' lets the provider finish
   * the STK prompt in the browser and shows a successful payment even when the Safaricom sandbox
   * never calls back. Default: on everywhere except tests.
   */
  DARAJA_SIMULATION: z.enum(['on', 'off']).optional(),
  /** Email reminders (Resend). Without a key the queue is kept but nothing is sent. */
  RESEND_API_KEY: z.string().optional(),
  /** Sender shown in the inbox. Resend's shared test sender works until you verify a domain. */
  EMAIL_FROM: z.string().min(3).default('Nyeri Errands Connect <onboarding@resend.dev>'),
  /**
   * Demo mode: send every email to this one address (subject says who it was for). Needed with
   * Resend's test sender, which only delivers to the Resend account's own email address.
   */
  EMAIL_REDIRECT_TO: z.string().email().optional(),
  /** Shared secret that Supabase Cron sends in x-cron-secret to POST /api/internal/send-emails. */
  EMAIL_CRON_SECRET: z.string().min(24).optional(),
});

export type DarajaMode = 'sandbox' | 'mock';

export type Env = Omit<z.infer<typeof schema>, 'DARAJA_MODE'> & {
  DARAJA_MODE: DarajaMode;
  /** True only when DEV_TOOLS=true and NODE_ENV is not production. */
  devToolsEnabled: boolean;
  /** True when the on-screen M-Pesa prompt simulation is enabled. */
  darajaSimulation: boolean;
};

/**
 * Validates environment variables. Throws a message that lists the names of
 * the bad variables, never their values.
 */
export function loadEnv(source: Record<string, string | undefined>): Env {
  // Treat empty `KEY=` entries from .env as undefined so defaults and optionals apply.
  const cleaned: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(source)) {
    const trimmed = v
      ?.trim()
      .replace(/^['"]|['"]$/g, '')
      .trim();
    cleaned[k] = trimmed === '' ? undefined : trimmed;
  }

  const effectiveNodeEnv = cleaned.NODE_ENV ?? 'development';

  // Production guard: fail to start if DEV_TOOLS is set
  if (effectiveNodeEnv === 'production' && source.DEV_TOOLS !== undefined && source.DEV_TOOLS !== '') {
    throw new Error('Production startup failure: DEV_TOOLS cannot be set in production mode.');
  }

  // If SUPABASE_URL is omitted or not a valid http(s) URL, infer from Supabase DATABASE_URL ref if present.
  const candidateUrl = cleaned.SUPABASE_URL ? normalizeSupabaseUrl(cleaned.SUPABASE_URL) : '';
  if (!/^https?:\/\//i.test(candidateUrl) && cleaned.DATABASE_URL) {
    const inferred = normalizeSupabaseUrl(cleaned.DATABASE_URL);
    if (/^https?:\/\//i.test(inferred)) {
      cleaned.SUPABASE_URL = inferred;
    }
  }

  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((i) => i.path.join('.')))];
    throw new Error(`Invalid environment. Check these variables: ${names.join(', ')}`);
  }
  const env = parsed.data;
  const devToolsEnabled = Boolean(env.DEV_TOOLS && env.NODE_ENV !== 'production');

  // Daraja mode: mock is only permitted in tests
  if (env.NODE_ENV === 'production' && env.DARAJA_MODE === 'mock') {
    throw new Error('Production startup failure: DARAJA_MODE=mock is only permitted inside tests.');
  }
  const mode: DarajaMode = env.DARAJA_MODE ?? (env.NODE_ENV === 'test' ? 'mock' : 'sandbox');

  if (mode === 'sandbox') {
    const required = [
      'DARAJA_CONSUMER_KEY',
      'DARAJA_CONSUMER_SECRET',
      'DARAJA_SHORTCODE',
      'DARAJA_PASSKEY',
      'DARAJA_CALLBACK_URL',
    ] as const;
    const missing = required.filter((name) => !env[name]);
    if (missing.length > 0) {
      throw new Error(`Daraja sandbox mode needs these variables: ${missing.join(', ')}`);
    }
  }
  const darajaSimulation = env.DARAJA_SIMULATION
    ? env.DARAJA_SIMULATION === 'on'
    : env.NODE_ENV !== 'test';
  return { ...env, DARAJA_MODE: mode, devToolsEnabled, darajaSimulation };
}
