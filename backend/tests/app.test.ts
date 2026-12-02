import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('app', () => {
  it('answers 404 for an unknown path', async () => {
    const res = await request(createApp()).get('/nothing');
    expect(res.status).toBe(404);
  });
});
