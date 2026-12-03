import express from 'express';
import type pg from 'pg';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { requireAuth, type AuthDeps } from '../src/middleware/auth.js';
import { createAuthRateLimiters, parseTrustProxy } from '../src/middleware/rateLimits.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createDarajaCallbackRootRouter } from '../src/routes/commissions.js';
import type { DarajaService } from '../src/services/darajaService.js';

const authDeps: AuthDeps = {
  verifyToken: async (token) => (token.startsWith('good-') ? token : null),
  loadUser: async (id) => ({
    id,
    name: 'Test User',
    email: `${id}@example.com`,
    role: 'customer',
    status: 'active',
  }),
};

function appWithLimits(limits: {
  rateLimitMax?: number;
  rateLimitAuthenticatedMax?: number;
  rateLimitAuthFailureMax?: number;
}) {
  return createApp({
    ...limits,
    mountRoutes(a) {
      a.get('/api/me', requireAuth(authDeps), (req, res) => {
        res.json({ id: req.user?.id });
      });
    },
  });
}

describe('API rate limits (per session, not per shared IP)', () => {
  it('counts signed-in users per session, so one busy user never blocks others on the same IP', async () => {
    const app = appWithLimits({ rateLimitAuthenticatedMax: 3, rateLimitMax: 2 });

    for (let i = 0; i < 3; i += 1) {
      const ok = await request(app).get('/api/me').set('Authorization', 'Bearer good-alice');
      expect(ok.status).toBe(200);
    }
    const blocked = await request(app).get('/api/me').set('Authorization', 'Bearer good-alice');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');

    // Same IP, different user: unaffected.
    const bob = await request(app).get('/api/me').set('Authorization', 'Bearer good-bob');
    expect(bob.status).toBe(200);

    // Anonymous traffic keeps its own (per-IP) bucket.
    expect((await request(app).get('/api/health')).status).toBe(200);
    expect((await request(app).get('/api/health')).status).toBe(200);
    expect((await request(app).get('/api/health')).status).toBe(429);
  });

  it('caps failed authentications per IP, so made-up tokens cannot be used to dodge the limit', async () => {
    const app = appWithLimits({ rateLimitAuthFailureMax: 3 });

    for (let i = 0; i < 3; i += 1) {
      const res = await request(app).get('/api/me').set('Authorization', `Bearer fake-${i}`);
      expect(res.status).toBe(401);
    }
    const blocked = await request(app).get('/api/me').set('Authorization', 'Bearer fake-new');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });

  it('does not count successful signed-in requests as failures', async () => {
    const app = appWithLimits({ rateLimitAuthFailureMax: 2 });
    for (let i = 0; i < 6; i += 1) {
      const res = await request(app).get('/api/me').set('Authorization', 'Bearer good-carol');
      expect(res.status).toBe(200);
    }
  });
});

describe('Auth endpoint limits', () => {
  function authApp() {
    const app = express();
    app.use(express.json());
    const limits = createAuthRateLimiters({ attemptMax: 2, ipMax: 5, refreshMax: 3 });
    app.post('/login', ...limits.attempt, (_req, res) => {
      res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'no' } });
    });
    app.post('/refresh', limits.refresh, (_req, res) => {
      res.json({ ok: true });
    });
    return app;
  }

  it('limits attempts per account, without locking out other accounts behind the same IP', async () => {
    const app = authApp();
    const login = (email: string) => request(app).post('/login').send({ email, password: 'x' });

    expect((await login('a@example.com')).status).toBe(401);
    expect((await login('A@Example.com ')).status).toBe(401); // same account, normalised
    const blocked = await login('a@example.com');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');

    expect((await login('b@example.com')).status).toBe(401); // different account still allowed
  });

  it('caps attempts per IP across many accounts', async () => {
    const app = authApp();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      statuses.push(
        (
          await request(app)
            .post('/login')
            .send({ email: `u${i}@example.com` })
        ).status,
      );
    }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);
  });

  it('gives token refresh its own bucket, untouched by failed logins', async () => {
    const app = authApp();
    for (let i = 0; i < 5; i += 1)
      await request(app)
        .post('/login')
        .send({ email: `x${i}@e.com` });
    expect((await request(app).post('/refresh')).status).toBe(200);
  });
});

describe('Root-level routes', () => {
  it('serves only the Daraja callback at the root; the rest of the commission API is /api-only', async () => {
    const app = express();
    app.use(express.json());
    app.use(
      '/',
      createDarajaCallbackRootRouter({} as pg.Pool, {} as DarajaService, 'secret-token'),
    );
    app.use(errorHandler);

    const cb = await request(app).post('/daraja/callback').send({});
    expect(cb.status).toBe(200);
    expect(cb.body).toEqual({ ResultCode: 0, ResultDesc: 'Accepted' });

    const cbToken = await request(app).post('/daraja/callback/secret-token').send({});
    expect(cbToken.status).toBe(200);

    for (const [method, path] of [
      ['get', '/provider/commission'],
      ['post', '/provider/commission/pay'],
      ['post', '/providers/abc/pay-commission'],
      ['get', '/admin/commission-payments'],
    ] as const) {
      const res = await request(app)[method](path);
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(404);
    }
  });
});

describe('TRUST_PROXY parsing', () => {
  it('defaults to one proxy and accepts booleans, hop counts and named values', () => {
    expect(parseTrustProxy(undefined)).toBe(1);
    expect(parseTrustProxy('')).toBe(1);
    expect(parseTrustProxy('false')).toBe(false);
    expect(parseTrustProxy('true')).toBe(true);
    expect(parseTrustProxy('2')).toBe(2);
    expect(parseTrustProxy('loopback')).toBe('loopback');
  });
});
