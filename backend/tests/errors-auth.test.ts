import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { z } from 'zod';
import { createApp } from '../src/app.js';
import { AppError, ERROR_STATUS, parseInput } from '../src/lib/errors.js';
import { requireAuth, requireRole, type AuthUser } from '../src/middleware/auth.js';

const users: Record<string, AuthUser> = {
  c1: { id: 'c1', name: 'Cust', email: 'c@x.test', role: 'customer', status: 'active' },
  a1: { id: 'a1', name: 'Admin', email: 'a@x.test', role: 'admin', status: 'active' },
  s1: { id: 's1', name: 'Sus', email: 's@x.test', role: 'customer', status: 'suspended' },
};

const auth = requireAuth({
  verifyToken: async (t) => (t in users || t === 'orphan' ? t : null),
  loadUser: async (id) => users[id] ?? null,
});

const app = createApp({
  mountRoutes(a) {
    a.get('/api/me', auth, (req, res) => res.json({ id: req.user?.id }));
    a.get('/api/admin-only', auth, requireRole('admin'), (_req, res) => res.json({ ok: true }));
    a.post('/api/echo', (req, res) => {
      const body = parseInput(z.object({ name: z.string().min(2, 'Too short') }), req.body);
      res.json(body);
    });
    a.get('/api/app-error', () => {
      throw new AppError('DUPLICATE_REQUEST', 'You already asked.');
    });
    a.get('/api/boom', () => {
      throw new Error('secret internal detail');
    });
  },
});

describe('error shape', () => {
  it('maps every code to its documented status', () => {
    expect(ERROR_STATUS.UNAUTHENTICATED).toBe(401);
    expect(ERROR_STATUS.ACCOUNT_SUSPENDED).toBe(403);
    expect(ERROR_STATUS.PAYMENT_EXCEEDS_BALANCE).toBe(400);
    expect(ERROR_STATUS.NOT_ELIGIBLE_FOR_EXPRESS).toBe(409);
  });

  it('returns AppError as { error: { code, message } } without fields', async () => {
    const res = await request(app).get('/api/app-error');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: { code: 'DUPLICATE_REQUEST', message: 'You already asked.' },
    });
  });

  it('returns VALIDATION_FAILED with a fields map and strips unknown fields', async () => {
    const bad = await request(app).post('/api/echo').send({ name: 'a' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_FAILED');
    expect(bad.body.error.fields).toEqual({ name: 'Too short' });
    const ok = await request(app).post('/api/echo').send({ name: 'Wanjiru', extra: 1 });
    expect(ok.body).toEqual({ name: 'Wanjiru' });
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/echo')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('returns 413 PAYLOAD_TOO_LARGE for a body over the 100 KB limit', async () => {
    const res = await request(app)
      .post('/api/echo')
      .send({ name: 'x'.repeat(200 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(res.body.error.message).toMatch(/too large/i);
  });

  it('hides internals on unexpected errors', async () => {
    const res = await request(app).get('/api/boom');
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });

  it('returns NOT_FOUND for unknown paths', async () => {
    const res = await request(app).get('/api/nothing');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('auth middleware', () => {
  it('rejects a missing, malformed or unknown token with UNAUTHENTICATED', async () => {
    for (const header of [undefined, 'Basic abc', 'Bearer nope', 'Bearer orphan']) {
      const req = request(app).get('/api/me');
      const res = header ? await req.set('Authorization', header) : await req;
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('blocks a suspended user on every call', async () => {
    const res = await request(app).get('/api/me').set('Authorization', 'Bearer s1');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('lets a valid user through', async () => {
    const res = await request(app).get('/api/me').set('Authorization', 'Bearer c1');
    expect(res.body).toEqual({ id: 'c1' });
  });

  it('checks the role: FORBIDDEN for the wrong role, OK for the right one', async () => {
    const no = await request(app).get('/api/admin-only').set('Authorization', 'Bearer c1');
    expect(no.status).toBe(403);
    expect(no.body.error.code).toBe('FORBIDDEN');
    const yes = await request(app).get('/api/admin-only').set('Authorization', 'Bearer a1');
    expect(yes.status).toBe(200);
  });
});
