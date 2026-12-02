import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { clock } from '../src/lib/clock.js';
import * as c from '../src/config/constants.js';

const base = {
  CLIENT_ORIGIN: 'http://localhost:5173',
  SUPABASE_URL: 'http://localhost:54321',
  SUPABASE_ANON_KEY: 'a',
  SUPABASE_SERVICE_ROLE_KEY: 'b',
  DATABASE_URL: 'postgres://x',
  DARAJA_CALLBACK_TOKEN: 't',
  DARAJA_CONSUMER_KEY: 'ck',
  DARAJA_CONSUMER_SECRET: 'cs',
  DARAJA_SHORTCODE: '174379',
  DARAJA_PASSKEY: 'pk',
  DARAJA_CALLBACK_URL: 'https://example.com/callback',
};

describe('loadEnv', () => {
  it('permits mock Daraja only in test environment (NODE_ENV=test)', () => {
    const env = loadEnv({ ...base, NODE_ENV: 'test', DARAJA_MODE: 'mock' });
    expect(env.DARAJA_MODE).toBe('mock');
  });

  it('rejects mock Daraja in production environment', () => {
    expect(() =>
      loadEnv({
        ...base,
        NODE_ENV: 'production',
        DARAJA_MODE: 'mock',
      }),
    ).toThrow(/DARAJA_MODE=mock is only permitted inside tests/i);
  });

  it('fails startup in production if DEV_TOOLS is set', () => {
    expect(() =>
      loadEnv({
        ...base,
        NODE_ENV: 'production',
        DEV_TOOLS: 'true',
      }),
    ).toThrow(/DEV_TOOLS cannot be set in production mode/i);
  });

  it('names missing variables without values', () => {
    expect(() => loadEnv({ ...base, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });

  it('requires Daraja keys in sandbox mode', () => {
    const missingKey = { ...base };
    delete (missingKey as Record<string, unknown>).DARAJA_CONSUMER_KEY;
    expect(() => loadEnv({ ...missingKey, DARAJA_MODE: 'sandbox' })).toThrow(/DARAJA_CONSUMER_KEY/);
  });

  it('normalizes empty .env entries and bare Supabase project refs in development', () => {
    const env = loadEnv({
      ...base,
      NODE_ENV: '',
      PORT: '',
      SUPABASE_URL: 'rikarmktchectfcbtmtq',
      DEV_TOOLS: '',
      DARAJA_MODE: '',
      DARAJA_CALLBACK_TOKEN: '',
    });
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.SUPABASE_URL).toBe('https://rikarmktchectfcbtmtq.supabase.co');
  });
});

describe('constants', () => {
  it('match the frontend values', () => {
    expect(c.COMMISSION_RATE).toBe(0.1);
    expect(c.COMMISSION_BLOCK_THRESHOLD).toBe(500);
    expect(c.REMINDER_HOURS).toEqual([24, 1]);
    expect(c.AREAS).toHaveLength(6);
    expect(c.SERVICE_TYPES).toHaveLength(4);
  });
});

describe('clock', () => {
  it('returns current real system time', () => {
    const before = Date.now();
    const now = clock.now().getTime();
    const after = Date.now();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(after);
  });
});
