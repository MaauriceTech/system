/**
 * Data testing script: runs realistic and unrealistic data through the real API code.
 * It copies the local fresh_real database to a temporary "datatest" database, runs every case
 * with supertest, prints a summary, saves the results as JSON and drops the copy.
 *
 * Run from backend/:  DARAJA_MODE=mock DARAJA_SIMULATION=off npx tsx scripts/data-test.ts /tmp/results.json
 * Results are written up in docs/testing/.
 */
/* eslint-disable @typescript-eslint/no-explicit-any, no-console -- test script: loose response typing and console summary are intended */
import { writeFileSync } from 'node:fs';
import { randomUUID, randomBytes } from 'node:crypto';
import request from 'supertest';
import sharp from 'sharp';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { createProviderRouter } from '../src/routes/providers.js';
import { createErrandRouter } from '../src/routes/errands.js';
import { createNotificationRouter } from '../src/routes/notifications.js';
import { createSupportRouter } from '../src/routes/support.js';
import { createTrustRouter } from '../src/routes/trust.js';
import { createAdminUserRouter } from '../src/routes/adminUsers.js';
import { createCommissionRouter } from '../src/routes/commissions.js';
import { createDarajaService } from '../src/services/darajaService.js';
import { processDarajaCallback } from '../src/services/commissionService.js';
import { validateRegisterInput, validateLoginInput } from '../src/services/validation.js';

const ADMIN_URL = 'postgres://postgres:postgres@127.0.0.1:54329/postgres';
const DB_URL = 'postgres://postgres:postgres@127.0.0.1:54329/datatest';

type Row = {
  id: string; data: 'Realistic' | 'Unrealistic'; kind: string; module: string; test: string;
  input: string; expected: string; actual: string; result: 'Pass' | 'Fail';
};
const rows: Row[] = [];
const counters: Record<string, number> = {};
function nextId(module: string): string {
  const prefix = ({ 'Registration & login': 'AU', 'Provider listing': 'PL', 'Matching': 'MA', 'Errand posting': 'EP',
    'Errand workflow': 'EW', 'Proof photo': 'PP', 'Chat': 'CH', 'Rating': 'RA', 'Reports': 'RP', 'Support': 'SU',
    'Commission & M-Pesa': 'CM', 'Security & access': 'SE' } as Record<string, string>)[module] ?? 'XX';
  counters[prefix] = (counters[prefix] ?? 0) + 1;
  return `${prefix}-${String(counters[prefix]).padStart(2, '0')}`;
}
function rec(module: string, data: Row['data'], kind: string, test: string, input: string, expected: string,
  actual: string, pass: boolean) {
  rows.push({ id: nextId(module), data, kind, module, test, input, expected, actual, result: pass ? 'Pass' : 'Fail' });
}
function short(s: string, n = 70) { return s.length > n ? s.slice(0, n) + `… (${s.length} chars)` : s; }
function desc(res: request.Response) {
  const code = res.body?.error?.code;
  const fields = res.body?.error?.fields ? Object.values(res.body.error.fields)[0] : undefined;
  const msg = (fields as string) || res.body?.error?.message;
  return code ? `${res.status} ${code}${msg ? ' – ' + msg : ''}` : `${res.status} OK`;
}

async function main() {
  const admin = new pg.Client(ADMIN_URL); await admin.connect();
  await admin.query('drop database if exists datatest');
  await admin.query('create database datatest template fresh_real');
  await admin.end();
  const pool = createPool(DB_URL);
  const q = (s: string, p: unknown[] = []) => pool.query(s, p);

  async function user(role: string, name: string, phone: string | null) {
    const id = randomUUID();
    const email = `${name.toLowerCase().replace(/[^a-z]/g, '.')}.${id.slice(0, 6)}@datatest.ke`;
    await q('insert into auth.users (id, email) values ($1, $2)', [id, email]);
    await q('insert into public.users (id, name, email, phone, role, status) values ($1,$2,$3,$4,$5,\'active\')', [id, name, email, phone, role]);
    return id;
  }
  const C1 = await user('customer', 'Wanjiru Muthoni', '+254712345678');
  const C2 = await user('customer', "Kamau Ng'ang'a", null);
  const P1 = await user('provider', 'Otieno Kariuki', '+254722111222');
  const P2 = await user('provider', 'Njeri Wambui', '+254733444555');
  const P3 = await user('provider', 'Mwangi Gitau', '+254711999888');
  const A1 = await user('admin', 'County Operations', null);
  // Runners need an approved ID check before they can save a listing (migration 0015). The ID
  // check itself is covered by tests/id-checks.test.ts, so here an administrator has approved it.
  for (const [pid, num] of [[P1, '12345678'], [P2, '23456789'], [P3, '34567890']]) {
    await q(
      `insert into public.provider_id_checks
         (user_id, status, id_type, id_number, front_path, back_path, selfie_path, submitted_at, reviewed_at, reviewed_by)
       values ($1::uuid, 'approved', 'national_id', $2, $1::text || '/front.jpg', $1::text || '/back.jpg', $1::text || '/selfie.jpg', now(), now(), $3::uuid)`,
      [pid, num, A1],
    );
  }

  const authDeps = {
    verifyToken: async (t: string) => (/^[0-9a-f-]{36}$/.test(t) ? t : null),
    loadUser: async (id: string) => (await q('select id, name, email, role, status from public.users where id = $1', [id])).rows[0] ?? null,
  };
  const uploaded: string[] = [];
  const storage = {
    uploadProof: async (p: string) => { uploaded.push(p); },
    createSignedProofUrl: async (p: string) => `https://example.test/${p}`,
  };
  const daraja = createDarajaService({ mode: 'mock', pool, initialMockDelayMs: 50, onCallback: async (body: unknown) => { await processDarajaCallback(pool, body as never, daraja); } } as never);
  const app = createApp({ rateLimitMax: 1e9, rateLimitAuthenticatedMax: 1e9, rateLimitAuthFailureMax: 1e9, mountRoutes(a) {
    a.use('/api', createProviderRouter(pool, authDeps as never));
    a.use('/api', createErrandRouter(pool, authDeps as never, storage as never));
    a.use('/api', createNotificationRouter(pool, authDeps as never));
    a.use('/api', createSupportRouter(pool, authDeps as never));
    a.use('/api', createTrustRouter(pool, authDeps as never));
    a.use('/api', createAdminUserRouter(pool, authDeps as never));
    a.use('/api', createCommissionRouter(pool, authDeps as never, daraja, ''));
  } });
  const as = (uid: string) => ({
    get: (u: string) => request(app).get(u).set('Authorization', `Bearer ${uid}`),
    post: (u: string, b?: object) => request(app).post(u).set('Authorization', `Bearer ${uid}`).send(b ?? {}),
    put: (u: string, b?: object) => request(app).put(u).set('Authorization', `Bearer ${uid}`).send(b ?? {}),
    patch: (u: string, b?: object) => request(app).patch(u).set('Authorization', `Bearer ${uid}`).send(b ?? {}),
  });

  // ------------------------------------------------------------------ Registration & login (validation layer)
  const M0 = 'Registration & login';
  const reg = (b: object) => { try { const v = validateRegisterInput(b); return { ok: true, txt: `Accepted (phone stored as ${v.phone ?? 'none'}, email ${v.email})` }; } catch (e: any) { return { ok: false, txt: 'Rejected – ' + (Object.values(e.fields ?? {})[0] ?? e.message) }; } };
  const regCases: [Row['data'], string, string, object, boolean][] = [
    ['Realistic', 'Normal', 'Customer with Kenyan name and 07… phone', { name: 'Wanjiru Muthoni', email: 'Wanjiru.Muthoni@gmail.com', phone: '0712345678', password: 'Nyeri2026!', role: 'customer' }, true],
    ['Realistic', 'Normal', 'Name with apostrophe, phone with spaces', { name: "Kamau Ng'ang'a", email: 'kamau@yahoo.com', phone: '0712 345 678', password: 'karatina-2026', role: 'customer' }, true],
    ['Realistic', 'Normal', 'Provider with +254 and Safaricom 011 number', { name: 'Otieno Kariuki', email: 'otieno@outlook.com', phone: '+254112345678', password: 'bodaboda123', role: 'provider' }, true],
    ['Realistic', 'Boundary', 'Name of exactly 2 characters, password of exactly 8', { name: 'Wa', email: 'wa@dkut.ac.ke', password: '12345678', role: 'customer' }, true],
    ['Unrealistic', 'Boundary', 'Name of 1 character', { name: 'W', email: 'w@gmail.com', password: 'Nyeri2026!', role: 'customer' }, false],
    ['Unrealistic', 'Extreme', 'Name of 61 characters', { name: 'A'.repeat(61), email: 'long@gmail.com', password: 'Nyeri2026!', role: 'customer' }, false],
    ['Unrealistic', 'Erroneous', 'Name made only of spaces', { name: '      ', email: 'space@gmail.com', password: 'Nyeri2026!', role: 'customer' }, false],
    ['Unrealistic', 'Erroneous', 'Email without domain', { name: 'Wanjiru', email: 'wanjiru@', password: 'Nyeri2026!', role: 'customer' }, false],
    ['Unrealistic', 'Boundary', 'Password of 7 characters', { name: 'Wanjiru', email: 'w7@gmail.com', password: '1234567', role: 'customer' }, false],
    ['Unrealistic', 'Erroneous', 'Phone too short (5 digits)', { name: 'Wanjiru', email: 'p5@gmail.com', phone: '12345', password: 'Nyeri2026!', role: 'customer' }, false],
    ['Unrealistic', 'Erroneous', 'Non-mobile Kenyan number (+2548…)', { name: 'Wanjiru', email: 'p8@gmail.com', phone: '+254812345678', password: 'Nyeri2026!', role: 'customer' }, false],
    ['Unrealistic', 'Erroneous', 'Foreign number (UK +44…)', { name: 'Wanjiru', email: 'uk@gmail.com', phone: '+447911123456', password: 'Nyeri2026!', role: 'customer' }, false],
    ['Unrealistic', 'Erroneous', 'Provider with no phone number', { name: 'Otieno', email: 'np@gmail.com', password: 'Nyeri2026!', role: 'provider' }, false],
    ['Unrealistic', 'Security', 'Self-registration as admin', { name: 'Hacker', email: 'h@gmail.com', password: 'Nyeri2026!', role: 'admin' }, false],
    ['Unrealistic', 'Erroneous', 'All fields missing', {}, false],
  ];
  for (const [d, k, t, b, want] of regCases) {
    const r = reg(b); const shown = JSON.stringify(b).replace(/"password":"[^"]*"/, '"password":"•••"');
    rec(M0, d, k, t, short(shown, 90), want ? 'Accepted' : 'Rejected with a clear field message', r.txt, r.ok === want);
  }
  const login = (b: object) => { try { validateLoginInput(b); return true; } catch { return false; } };
  rec(M0, 'Realistic', 'Normal', 'Sign-in with email and password', 'wanjiru.muthoni@gmail.com / ••••••••', 'Accepted for checking by Supabase Auth', login({ email: 'wanjiru.muthoni@gmail.com', password: 'Nyeri2026!' }) ? 'Accepted' : 'Rejected', login({ email: 'wanjiru.muthoni@gmail.com', password: 'Nyeri2026!' }));
  rec(M0, 'Unrealistic', 'Erroneous', 'Sign-in with empty password', 'wanjiru@gmail.com / (empty)', 'Rejected', login({ email: 'wanjiru@gmail.com', password: '' }) ? 'Accepted' : 'Rejected', !login({ email: 'wanjiru@gmail.com', password: '' }));

  // ------------------------------------------------------------------ Provider listing
  const M1 = 'Provider listing';
  const listing = async (d: Row['data'], k: string, t: string, uid: string, body: object, want: number, expected: string) => {
    const r = await as(uid).put('/api/provider/listing', body);
    rec(M1, d, k, t, JSON.stringify(body), expected, desc(r), r.status === want);
    return r;
  };
  await listing('Realistic', 'Normal', 'Shopping runner in Nyeri CBD, KES 250, Express KES 400', P1, { serviceType: 'Shopping', area: 'Nyeri CBD', price: 250, expressFee: 400 }, 200, 'Saved (200)');
  await listing('Realistic', 'Normal', 'Document collection in Karatina, no Express fee', P2, { serviceType: 'Document collection', area: 'Karatina', price: 300, expressFee: null }, 200, 'Saved (200)');
  await listing('Realistic', 'Boundary', 'Lowest allowed fee KES 50', P3, { serviceType: 'Shopping', area: 'Nyeri CBD', price: 50 }, 200, 'Saved (200)');
  await listing('Realistic', 'Boundary', 'Highest allowed fee KES 5,000 with Express KES 10,000', P3, { serviceType: 'Shopping', area: 'Nyeri CBD', price: 5000, expressFee: 10000 }, 200, 'Saved (200)');
  await listing('Unrealistic', 'Boundary', 'Fee KES 49 (just below minimum)', P3, { serviceType: 'Shopping', area: 'Nyeri CBD', price: 49 }, 400, 'Rejected (400)');
  await listing('Unrealistic', 'Boundary', 'Fee KES 5,001 (just above maximum)', P3, { serviceType: 'Shopping', area: 'Nyeri CBD', price: 5001 }, 400, 'Rejected (400)');
  await listing('Unrealistic', 'Erroneous', 'Fee of zero', P3, { serviceType: 'Shopping', area: 'Nyeri CBD', price: 0 }, 400, 'Rejected (400)');
  await listing('Unrealistic', 'Erroneous', 'Negative fee', P3, { serviceType: 'Shopping', area: 'Nyeri CBD', price: -250 }, 400, 'Rejected (400)');
  await listing('Unrealistic', 'Erroneous', 'Fee with cents (KES 250.50)', P3, { serviceType: 'Shopping', area: 'Nyeri CBD', price: 250.5 }, 400, 'Rejected (400)');
  await listing('Unrealistic', 'Erroneous', 'Fee sent as text ("250")', P3, { serviceType: 'Shopping', area: 'Nyeri CBD', price: '250' }, 400, 'Rejected (400)');
  await listing('Unrealistic', 'Extreme', 'Fee of one trillion', P3, { serviceType: 'Shopping', area: 'Nyeri CBD', price: 1e12 }, 400, 'Rejected (400)');
  await listing('Unrealistic', 'Erroneous', 'Express fee lower than the normal fee', P3, { serviceType: 'Shopping', area: 'Nyeri CBD', price: 300, expressFee: 200 }, 400, 'Rejected (400)');
  await listing('Unrealistic', 'Boundary', 'Express fee KES 10,001', P3, { serviceType: 'Shopping', area: 'Nyeri CBD', price: 300, expressFee: 10001 }, 400, 'Rejected (400)');
  await listing('Unrealistic', 'Erroneous', 'Service not offered ("Plumbing")', P3, { serviceType: 'Plumbing', area: 'Nyeri CBD', price: 300 }, 400, 'Rejected (400)');
  await listing('Unrealistic', 'Erroneous', 'Area outside Nyeri ("Mombasa")', P3, { serviceType: 'Shopping', area: 'Mombasa', price: 300 }, 400, 'Rejected (400)');
  {
    const r = await as(P3).put('/api/provider/listing', { serviceType: 'Shopping', area: 'Nyeri CBD', price: 300, adminVerified: true, expressEligible: true, rating: 5 });
    const row = (await q('select admin_verified, express_eligible, rating from provider_profiles where user_id=$1', [P3])).rows[0];
    rec(M1, 'Unrealistic', 'Security', 'Provider tries to make themselves verified and 5-star', '{price:300, adminVerified:true, expressEligible:true, rating:5}', 'Extra fields ignored; badge and rating unchanged',
      `${desc(r)}; stored: verified=${row.admin_verified}, express=${row.express_eligible}, rating=${row.rating}`, r.status === 200 && row.admin_verified === false && row.express_eligible === false && Number(row.rating) === 0);
  }
  { const r = await as(C1).put('/api/provider/listing', { serviceType: 'Shopping', area: 'Nyeri CBD', price: 300 });
    rec(M1, 'Unrealistic', 'Security', 'Customer tries to create a provider listing', '{Shopping, Nyeri CBD, 300} as customer', 'Refused (403)', desc(r), r.status === 403); }
  await as(P3).put('/api/provider/listing', { serviceType: 'Delivery', area: 'Othaya', price: 200 });

  // ------------------------------------------------------------------ Matching
  const M2 = 'Matching';
  { const r = await as(C1).post('/api/matches', { serviceType: 'Shopping', area: 'Nyeri CBD', urgency: 'standard' });
    const names = (r.body as any[]).map?.((p) => p.name) ?? [];
    rec(M2, 'Realistic', 'Normal', 'Find Shopping runners in Nyeri CBD', '{Shopping, Nyeri CBD, standard}', 'Only matching, available runners listed', `${desc(r)}; ${names.length} runner(s): ${names.join(', ')}`, r.status === 200 && names.includes('Otieno Kariuki') && !names.includes('Njeri Wambui')); }
  { const r = await as(C1).post('/api/matches', { serviceType: 'Queueing', area: 'Mukurweini', urgency: 'standard' });
    rec(M2, 'Realistic', 'Boundary', 'Service and area with no runners', '{Queueing, Mukurweini}', 'Empty list, no error', `${desc(r)}; ${(r.body as any[]).length} runner(s)`, r.status === 200 && (r.body as any[]).length === 0); }
  { const r = await as(C1).post('/api/matches', { serviceType: 'Shopping', area: 'Nyeri CBD', urgency: 'express' });
    rec(M2, 'Realistic', 'Normal', 'Express search when no runner qualifies (rating < 4.0 or < 5 ratings)', '{Shopping, Nyeri CBD, express}', 'New runners not offered for Express', `${desc(r)}; ${(r.body as any[]).length} runner(s)`, r.status === 200 && (r.body as any[]).length === 0); }
  { const r = await as(C1).post('/api/matches', { serviceType: 'Shopping', area: 'Nyeri CBD', urgency: 'scheduled', scheduledFor: new Date(Date.now() - 3600e3).toISOString() });
    rec(M2, 'Unrealistic', 'Erroneous', 'Scheduled search for a time in the past', 'scheduledFor = 1 hour ago', 'Rejected (400)', desc(r), r.status === 400); }
  { const r = await as(C1).post('/api/matches', { serviceType: 'Shopping', area: 'Nyeri CBD', urgency: 'urgent' });
    rec(M2, 'Unrealistic', 'Erroneous', 'Unknown urgency value', 'urgency = "urgent"', 'Rejected (400)', desc(r), r.status === 400); }

  // ------------------------------------------------------------------ Errand posting
  const M3 = 'Errand posting';
  const base = { providerId: P1, serviceType: 'Shopping', area: 'Nyeri CBD', urgency: 'standard' };
  const post = async (d: Row['data'], k: string, t: string, body: object, want: number, expected: string, shown?: string, uid = C1) => {
    const r = await as(uid).post('/api/errands', body);
    rec(M3, d, k, t, shown ?? short(JSON.stringify((body as any).description ?? body)), expected, desc(r), r.status === want);
    return r;
  };
  const e1 = await post('Realistic', 'Normal', 'Typical shopping errand', { ...base, description: 'Buy 2kg sugar, 1 packet of Jogoo maize flour and 3 bunches of sukuma wiki at Nyeri Municipal Market, deliver to Ruring\'u.' }, 201, 'Created as Pending (201)');
  const E1 = e1.body.id as string;
  const fee = (await q('select service_fee, status from errands where id=$1', [E1])).rows[0];
  rec(M3, 'Realistic', 'Normal', 'Fee copied from the runner\'s listing, not from the customer', 'listing fee KES 250', 'Errand fee = KES 250, status pending', `fee=${fee?.service_fee}, status=${fee?.status}`, fee?.service_fee === 250 && fee?.status === 'pending');
  await post('Unrealistic', 'Erroneous', 'Same errand sent twice while still pending', { ...base, description: 'Buy 2kg sugar, 1 packet of Jogoo maize flour and 3 bunches of sukuma wiki at Nyeri Municipal Market, deliver to Ruring\'u.' }, 409, 'Rejected as duplicate (409)', 'identical description, same runner');
  const e2 = await post('Realistic', 'Normal', 'Swahili text and emoji', { ...base, providerId: P2, serviceType: 'Document collection', area: 'Karatina', description: 'Tafadhali chukua kitambulisho changu Huduma Centre Karatina 🙏 asante sana' }, 201, 'Created; text stored exactly');
  const sw = (await q('select description from errands where id=$1', [e2.body.id])).rows[0]?.description;
  rec(M3, 'Realistic', 'Normal', 'Swahili and emoji stored without corruption', 'read back from database', 'Identical text', sw === 'Tafadhali chukua kitambulisho changu Huduma Centre Karatina 🙏 asante sana' ? 'Identical' : `Changed: ${sw}`, sw === 'Tafadhali chukua kitambulisho changu Huduma Centre Karatina 🙏 asante sana');
  await post('Realistic', 'Boundary', 'Description of exactly 10 characters', { ...base, providerId: P3, serviceType: 'Delivery', area: 'Othaya', description: 'Parcel now' }, 201, 'Created (201)');
  await post('Realistic', 'Boundary', 'Description of exactly 500 characters', { ...base, providerId: P3, serviceType: 'Delivery', area: 'Othaya', description: 'D'.repeat(500) }, 201, 'Created (201)', '500 × "D"', C2);
  await post('Unrealistic', 'Boundary', 'Description of 9 characters', { ...base, description: 'Buy sugar' }, 400, 'Rejected (400)');
  await post('Unrealistic', 'Boundary', 'Description of 501 characters', { ...base, description: 'x'.repeat(501) }, 400, 'Rejected (400)', '501 × "x"');
  await post('Unrealistic', 'Erroneous', 'Description of only spaces', { ...base, description: '               ' }, 400, 'Rejected (400)', '15 spaces');
  await post('Unrealistic', 'Erroneous', 'Description missing', { ...base }, 400, 'Rejected (400)', '(no description field)');
  await post('Unrealistic', 'Erroneous', 'Description is a number', { ...base, description: 12345678901 }, 400, 'Rejected (400)');
  {
    const r = await as(C2).post('/api/errands', { ...base, description: "Robert'); DROP TABLE errands; -- buy bread at Naivas" });
    const still = (await q('select count(*)::int n from errands')).rows[0].n;
    const stored = (await q('select description from errands where id=$1', [r.body.id])).rows[0]?.description;
    rec(M3, 'Unrealistic', 'Security', 'SQL injection in the description', "Robert'); DROP TABLE errands; -- …", 'Saved as plain text; errands table unharmed', `${desc(r)}; table has ${still} rows; stored literally: ${stored?.startsWith("Robert');")}`, r.status === 201 && still > 0 && stored?.startsWith("Robert');"));
    await as(C2).post(`/api/errands/${r.body.id}/status`, { action: 'cancel' });
  }
  {
    const xss = '<script>alert("hacked")</script> deliver to Kamakwa';
    const r = await as(C2).post('/api/errands', { ...base, providerId: P2, serviceType: 'Document collection', area: 'Karatina', description: xss });
    const stored = (await q('select description from errands where id=$1', [r.body.id])).rows[0]?.description;
    rec(M3, 'Unrealistic', 'Security', 'Script (XSS) in the description', short(xss), 'Stored as plain text; shown as text by React, never run', `${desc(r)}; stored unchanged: ${stored === xss}`, r.status === 201 && stored === xss);
    await as(C2).post(`/api/errands/${r.body.id}/status`, { action: 'cancel' });
  }
  await post('Unrealistic', 'Erroneous', 'Runner ID that is not a valid ID', { ...base, providerId: '12345', description: 'Buy bread and milk at Naivas Nyeri' }, 400, 'Rejected (400)', 'providerId = "12345"');
  await post('Unrealistic', 'Erroneous', 'Runner who does not exist', { ...base, providerId: randomUUID(), description: 'Buy bread and milk at Naivas Nyeri' }, 409, 'Rejected – runner not available', 'random valid ID');
  await post('Unrealistic', 'Erroneous', 'Service does not match the runner\'s listing', { ...base, serviceType: 'Queueing', description: 'Hold a place in the KRA queue for me' }, 409, 'Rejected – runner not available', 'Queueing sent to a Shopping runner');
  await post('Unrealistic', 'Boundary', 'Scheduled 3 hours ahead (rule is 4 hours)', { ...base, urgency: 'scheduled', scheduledFor: new Date(Date.now() + 3 * 3600e3).toISOString(), description: 'Buy groceries for Saturday lunch at Naivas' }, 400, 'Rejected – book at least 4 hours ahead', 'now + 3 h');
  await post('Unrealistic', 'Erroneous', 'Scheduled date that is not a date', { ...base, urgency: 'scheduled', scheduledFor: '31/02/2026 25:61', description: 'Buy groceries for Saturday lunch at Naivas' }, 400, 'Rejected (400)', '"31/02/2026 25:61"');
  await post('Unrealistic', 'Erroneous', 'Scheduled with no date', { ...base, urgency: 'scheduled', description: 'Buy groceries for Saturday lunch at Naivas' }, 400, 'Rejected (400)', 'urgency scheduled, no date');
  await post('Unrealistic', 'Erroneous', 'Date given for a Standard errand', { ...base, scheduledFor: new Date(Date.now() + 8 * 3600e3).toISOString(), description: 'Buy groceries for Saturday lunch at Naivas' }, 400, 'Rejected (400)', 'standard + scheduledFor');
  await post('Realistic', 'Normal', 'Scheduled errand 6 hours ahead', { ...base, providerId: P3, serviceType: 'Delivery', area: 'Othaya', urgency: 'scheduled', scheduledFor: new Date(Date.now() + 6 * 3600e3).toISOString(), description: 'Deliver a parcel from Othaya stage to the county offices' }, 201, 'Created (201)', 'now + 6 h');
  await post('Unrealistic', 'Erroneous', 'Express errand to a runner who is not Express-eligible', { ...base, urgency: 'express', description: 'Urgent: buy medicine at Nyeri pharmacy now' }, 409, 'Rejected – not eligible for Express', 'urgency express');
  { const r = await as(P1).post('/api/errands', { ...base, description: 'Provider posting an errand' });
    rec(M3, 'Unrealistic', 'Security', 'Runner tries to post an errand', 'POST /errands as provider', 'Refused (403)', desc(r), r.status === 403); }

  // ------------------------------------------------------------------ Errand workflow
  const M4 = 'Errand workflow';
  const act = async (d: Row['data'], k: string, t: string, uid: string, eid: string, body: object, want: number, expected: string) => {
    const r = await as(uid).post(`/api/errands/${eid}/status`, body);
    rec(M4, d, k, t, JSON.stringify(body), expected, desc(r) + (r.body?.status ? ` (now ${r.body.status})` : ''), r.status === want);
    return r;
  };
  await act('Unrealistic', 'Erroneous', 'Runner tries to complete before accepting', P1, E1, { action: 'complete' }, 409, 'Refused – invalid step (409)');
  await act('Unrealistic', 'Security', 'Another runner tries to accept someone else\'s request', P2, E1, { action: 'accept' }, 404, 'Refused; errand hidden from them (404)');
  await act('Unrealistic', 'Security', 'Customer tries to accept their own request', C1, E1, { action: 'accept' }, 403, 'Refused (403)');
  await act('Unrealistic', 'Erroneous', 'Unknown action', P1, E1, { action: 'teleport' }, 400, 'Rejected (400)');
  await act('Realistic', 'Normal', 'Runner accepts the request', P1, E1, { action: 'accept' }, 200, 'Accepted (200)');
  await act('Unrealistic', 'Erroneous', 'Runner accepts the same request twice', P1, E1, { action: 'accept' }, 409, 'Refused – already accepted (409)');
  await act('Unrealistic', 'Erroneous', 'Customer confirms before the work is done', C1, E1, { action: 'confirm' }, 409, 'Refused (409)');
  await act('Realistic', 'Normal', 'Runner starts the errand', P1, E1, { action: 'start' }, 200, 'In progress (200)');
  await act('Unrealistic', 'Erroneous', 'Customer cancels after work has started', C1, E1, { action: 'cancel' }, 409, 'Refused (409)');

  // ------------------------------------------------------------------ Proof photo
  const M5 = 'Proof photo';
  const proof = async (d: Row['data'], k: string, t: string, buf: Buffer, name: string, type: string, want: number, expected: string, shown: string) => {
    const r = await request(app).post(`/api/errands/${E1}/proof`).set('Authorization', `Bearer ${P1}`).attach('file', buf, { filename: name, contentType: type });
    rec(M5, d, k, t, shown, expected, desc(r), r.status === want);
    return r;
  };
  const photo = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: { r: 30, g: 120, b: 60 } } }).jpeg({ quality: 80 }).toBuffer();
  const bigJpeg = await sharp(randomBytes(1600 * 1200 * 3), { raw: { width: 1600, height: 1200, channels: 3 } }).jpeg({ quality: 100 }).toBuffer();
  await proof('Unrealistic', 'Erroneous', 'Text file renamed as a photo', Buffer.from('this is not an image'), 'receipt.jpg', 'image/jpeg', 400, 'Rejected (400)', 'receipt.jpg containing text');
  await proof('Unrealistic', 'Erroneous', 'PDF document instead of a photo', Buffer.from('%PDF-1.4 fake'), 'receipt.pdf', 'application/pdf', 400, 'Rejected (400)', 'receipt.pdf');
  await proof('Unrealistic', 'Extreme', 'Photo larger than 2 MB', bigJpeg, 'big.jpg', 'image/jpeg', 400, 'Rejected – too large (400)', `${(bigJpeg.length / 1048576).toFixed(1)} MB JPEG`);
  { const r = await request(app).post(`/api/errands/${E1}/proof`).set('Authorization', `Bearer ${P1}`);
    rec(M5, 'Unrealistic', 'Erroneous', 'Upload with no file', '(empty form)', 'Rejected (400)', desc(r), r.status === 400); }
  { const r = await request(app).post(`/api/errands/${E1}/proof`).set('Authorization', `Bearer ${P2}`).attach('file', photo, { filename: 'p.jpg', contentType: 'image/jpeg' });
    rec(M5, 'Unrealistic', 'Security', 'A different runner uploads proof', 'valid photo, wrong runner', 'Refused; errand hidden from them (404)', desc(r), r.status === 404); }
  await proof('Realistic', 'Normal', 'Phone camera photo (3000 × 2000 px)', photo, 'IMG_2026.jpg', 'image/jpeg', 200, 'Accepted and resized (200)', `${(photo.length / 1024).toFixed(0)} KB JPEG, 3000 × 2000`);

  await act('Realistic', 'Normal', 'Runner marks the errand completed', P1, E1, { action: 'complete' }, 200, 'Completed (200)');
  await act('Unrealistic', 'Security', 'Runner confirms their own work', P1, E1, { action: 'confirm' }, 403, 'Refused (403)');
  await act('Realistic', 'Normal', 'Customer confirms handover', C1, E1, { action: 'confirm' }, 200, 'Confirmed (200)');
  {
    const t = (await q('select service_fee, commission_amount, provider_earnings from transactions where errand_id=$1', [E1])).rows[0];
    const p = (await q('select commission_owed, completed_count from provider_profiles where user_id=$1', [P1])).rows[0];
    rec(M4, 'Realistic', 'Normal', 'Money split after confirmation', 'fee KES 250', 'Commission KES 25 (10%), runner KES 225, owed KES 25', `commission=${t?.commission_amount}, earnings=${t?.provider_earnings}, owed=${p?.commission_owed}, completed=${p?.completed_count}`, t?.commission_amount === 25 && t?.provider_earnings === 225 && p?.commission_owed === 25);
  }
  await act('Unrealistic', 'Erroneous', 'Customer confirms the same errand twice', C1, E1, { action: 'confirm' }, 409, 'Refused (409)');
  { const n = (await q('select count(*)::int n from transactions where errand_id=$1', [E1])).rows[0].n;
    rec(M4, 'Unrealistic', 'Erroneous', 'Double confirmation does not double-charge', 'count transactions', 'Exactly 1 transaction', `${n} transaction(s)`, n === 1); }
  await act('Realistic', 'Normal', 'Runner declines a request', P2, e2.body.id, { action: 'reject' }, 200, 'Rejected (200)');

  // ------------------------------------------------------------------ Chat
  const M6 = 'Chat';
  const e3 = await as(C1).post('/api/errands', { ...base, description: 'Pick up my dry cleaning at Classic Cleaners, Kimathi Way' });
  const E3 = e3.body.id; await as(P1).post(`/api/errands/${E3}/status`, { action: 'accept' });
  const msg = async (d: Row['data'], k: string, t: string, uid: string, text: unknown, want: number, expected: string, shown?: string) => {
    const r = await as(uid).post(`/api/errands/${E3}/messages`, { text });
    rec(M6, d, k, t, shown ?? short(String(text)), expected, desc(r), r.status === want);
  };
  await msg('Realistic', 'Normal', 'Customer sends directions', C1, 'Niko gate ya Kamakwa estate, nyumba namba 14. Call when you arrive.', 201, 'Sent (201)');
  await msg('Realistic', 'Boundary', 'Message of exactly 1,000 characters', P1, 'm'.repeat(1000), 201, 'Sent (201)', '1,000 × "m"');
  await msg('Unrealistic', 'Boundary', 'Message of 1,001 characters', C1, 'm'.repeat(1001), 400, 'Rejected (400)', '1,001 × "m"');
  await msg('Unrealistic', 'Erroneous', 'Empty message', C1, '', 400, 'Rejected (400)', '""');
  await msg('Unrealistic', 'Erroneous', 'Message of only spaces', C1, '      ', 400, 'Rejected (400)', '6 spaces');
  await msg('Unrealistic', 'Security', 'Outsider writes in someone else\'s chat', C2, 'Hello, can I join?', 403, 'Refused (403)');

  // ------------------------------------------------------------------ Rating
  const M7 = 'Rating';
  const rate = async (d: Row['data'], k: string, t: string, uid: string, eid: string, body: object, want: number, expected: string) => {
    const r = await as(uid).post(`/api/errands/${eid}/rating`, body);
    rec(M7, d, k, t, JSON.stringify(body).slice(0, 80), expected, desc(r), r.status === want);
  };
  await rate('Unrealistic', 'Erroneous', 'Rating an errand that is not confirmed', C1, E3, { score: 5 }, 409, 'Refused (409)');
  await rate('Unrealistic', 'Boundary', 'Score 0', C1, E1, { score: 0 }, 400, 'Rejected (400)');
  await rate('Unrealistic', 'Boundary', 'Score 6', C1, E1, { score: 6 }, 400, 'Rejected (400)');
  await rate('Unrealistic', 'Erroneous', 'Half star (4.5)', C1, E1, { score: 4.5 }, 400, 'Rejected (400)');
  await rate('Unrealistic', 'Boundary', 'Comment of 301 characters', C1, E1, { score: 5, comment: 'c'.repeat(301) }, 400, 'Rejected (400)');
  await rate('Unrealistic', 'Security', 'Another customer rates the errand', C2, E1, { score: 1 }, 403, 'Refused (403)');
  await rate('Realistic', 'Normal', '5 stars with a comment', C1, E1, { score: 5, comment: 'Fast and honest, brought the change and the receipt. Asante!' }, 201, 'Saved (201)');
  await rate('Unrealistic', 'Erroneous', 'Rating the same errand twice', C1, E1, { score: 1 }, 409, 'Refused (409)');
  { const p = (await q('select rating, rating_count from provider_profiles where user_id=$1', [P1])).rows[0];
    rec(M7, 'Realistic', 'Normal', 'Runner\'s average updated', 'one 5-star rating', 'rating 5.0 from 1 rating', `rating=${p.rating}, count=${p.rating_count}`, Number(p.rating) === 5 && p.rating_count === 1); }

  // ------------------------------------------------------------------ Reports
  const M8 = 'Reports';
  const rep = async (d: Row['data'], k: string, t: string, uid: string, eid: string, body: object, want: number, expected: string) => {
    const r = await as(uid).post(`/api/errands/${eid}/report`, body);
    rec(M8, d, k, t, short(JSON.stringify(body), 80), expected, desc(r), r.status === want);
    return r;
  };
  await rep('Unrealistic', 'Boundary', 'Reason of 9 characters', C1, E1, { reason: 'Too slow.' }, 400, 'Rejected (400)');
  await rep('Unrealistic', 'Boundary', 'Reason of 501 characters', C1, E1, { reason: 'r'.repeat(501) }, 400, 'Rejected (400)');
  const rp = await rep('Realistic', 'Normal', 'Customer reports a missing item', C1, E1, { reason: 'One packet of maize flour was missing from the shopping and the runner did not refund it.' }, 201, 'Saved for admin review (201)');
  { const e4 = await as(C1).post('/api/errands', { ...base, description: 'Buy airtime and bread at the Nyeri bus stage kiosk' });
    await as(P1).post(`/api/errands/${e4.body.id}/status`, { action: 'accept' }); await as(P1).post(`/api/errands/${e4.body.id}/status`, { action: 'start' });
    await request(app).post(`/api/errands/${e4.body.id}/proof`).set('Authorization', `Bearer ${P1}`).attach('file', photo, { filename: 'p.jpg', contentType: 'image/jpeg' });
    await as(P1).post(`/api/errands/${e4.body.id}/status`, { action: 'complete' }); await as(C1).post(`/api/errands/${e4.body.id}/status`, { action: 'confirm' });
    { const cl = await pool.connect(); try { await cl.query('begin'); await cl.query("set local session_replication_role = replica");
      await cl.query("update errands set completed_at = now() - interval '8 days', updated_at = now() - interval '8 days' where id=$1", [e4.body.id]);
      await cl.query('commit'); } finally { cl.release(); } }
    await rep('Unrealistic', 'Boundary', 'Report 8 days after the errand (window is 7 days)', C1, e4.body.id, { reason: 'I want to complain about this errand from last week.' }, 409, 'Refused – report window closed (409)'); }
  { const r = await as(C1).post(`/api/admin/reports/${rp.body.id}/review`, { decision: 'upheld', severity: 'standard' });
    rec(M8, 'Unrealistic', 'Security', 'Customer tries to decide their own report', 'POST /admin/reports/:id/review as customer', 'Refused (403)', desc(r), r.status === 403); }

  // ------------------------------------------------------------------ Support
  const M9 = 'Support';
  const tk = async (d: Row['data'], k: string, t: string, body: object, want: number, expected: string) => {
    const r = await as(C1).post('/api/support/tickets', body);
    rec(M9, d, k, t, short(JSON.stringify(body), 90), expected, desc(r), r.status === want);
  };
  await tk('Realistic', 'Normal', 'Ticket about a payment problem', { category: 'payment_commission', subject: 'Runner asked for extra cash', description: 'The runner asked me for KES 100 more than the fee shown in the app. Is this allowed?' }, 201, 'Created (201)');
  await tk('Unrealistic', 'Boundary', 'Subject of 3 characters', { category: 'errand_issue', subject: 'Hi!', description: 'My errand has not started yet, please help.' }, 400, 'Rejected (400)');
  await tk('Unrealistic', 'Boundary', 'Subject of 121 characters', { category: 'errand_issue', subject: 's'.repeat(121), description: 'My errand has not started yet, please help.' }, 400, 'Rejected (400)');
  await tk('Unrealistic', 'Boundary', 'Description of 1,001 characters', { category: 'errand_issue', subject: 'Long story', description: 'd'.repeat(1001) }, 400, 'Rejected (400)');
  await tk('Unrealistic', 'Erroneous', 'Category that does not exist', { category: 'refund_now', subject: 'Refund', description: 'Please refund my money immediately.' }, 400, 'Rejected (400)');

  // ------------------------------------------------------------------ Commission & M-Pesa
  const M10 = 'Commission & M-Pesa';
  const pay = async (d: Row['data'], k: string, t: string, uid: string, body: object, want: number, expected: string) => {
    const r = await as(uid).post('/api/provider/commission/pay', body);
    rec(M10, d, k, t, JSON.stringify(body), expected, desc(r) + (r.body?.payment ? ` (payment ${r.body.payment.status})` : ''), r.status === want);
    return r;
  };
  await pay('Unrealistic', 'Erroneous', 'Pay with a landline-style number', P1, { phone: '0201234567' }, 400, 'Rejected (400)');
  await pay('Unrealistic', 'Erroneous', 'Runner with nothing owed tries to pay', P2, {}, 400, 'Refused – nothing to pay');
  await pay('Unrealistic', 'Security', 'Customer tries to pay commission', C1, {}, 403, 'Refused (403)');
  const pr = await pay('Realistic', 'Normal', 'Runner pays the KES 50 owed with M-Pesa STK Push (mock mode)', P1, { phone: '0722111222' }, 202, 'STK Push sent; payment pending (202)');
  {
    const chk0 = (await q('select checkout_request_id, amount from commission_payments where provider_id=$1 order by created_at desc limit 1', [P1])).rows[0];
    await request(app).post('/api/daraja/callback').send({ Body: { stkCallback: { MerchantRequestID: 'm-1', CheckoutRequestID: chk0.checkout_request_id, ResultCode: 0, ResultDesc: 'The service request is processed successfully.',
      CallbackMetadata: { Item: [{ Name: 'Amount', Value: chk0.amount }, { Name: 'MpesaReceiptNumber', Value: 'TKA1B2C3D4' }, { Name: 'PhoneNumber', Value: 254722111222 }] } } } });
  }
  { const p = (await q('select commission_owed from provider_profiles where user_id=$1', [P1])).rows[0];
    const pm = (await q('select status, mpesa_receipt, amount from commission_payments where provider_id=$1 order by created_at desc limit 1', [P1])).rows[0];
    rec(M10, 'Realistic', 'Normal', 'M-Pesa callback clears the balance', 'Safaricom success callback (receipt TKA1B2C3D4)', 'Payment success with receipt; owed KES 0', `status=${pm?.status}, receipt=${pm?.mpesa_receipt ?? 'none'}, owed=${p.commission_owed}`, pm?.status === 'success' && p.commission_owed === 0); }
  {
    const before = (await q('select status from commission_payments where provider_id=$1 order by created_at desc limit 1', [P1])).rows[0];
    const chk = (await q('select checkout_request_id from commission_payments where provider_id=$1 order by created_at desc limit 1', [P1])).rows[0]?.checkout_request_id;
    const cb = { Body: { stkCallback: { MerchantRequestID: 'x', CheckoutRequestID: chk, ResultCode: 0, ResultDesc: 'ok', CallbackMetadata: { Item: [{ Name: 'Amount', Value: 25 }, { Name: 'MpesaReceiptNumber', Value: 'DUPLICATE1' }] } } } };
    await request(app).post('/api/daraja/callback').send(cb);
    const p = (await q('select commission_owed from provider_profiles where user_id=$1', [P1])).rows[0];
    rec(M10, 'Unrealistic', 'Erroneous', 'Safaricom sends the same success callback twice', 'repeat callback for the same CheckoutRequestID', 'Ignored; balance not reduced twice', `owed=${p.commission_owed} (was ${before?.status}); never below 0`, p.commission_owed === 0);
    void pr;
  }
  {
    await q('update provider_profiles set commission_owed = 500, commission_blocked = true where user_id=$1', [P1]);
    const m = await as(C2).post('/api/matches', { serviceType: 'Shopping', area: 'Nyeri CBD', urgency: 'standard' });
    const listed = (m.body as any[]).some((p) => p.name === 'Otieno Kariuki');
    rec(M10, 'Realistic', 'Boundary', 'Runner who owes KES 500 is hidden from new customers', 'commission_owed = 500', 'Not in matching results', listed ? 'Still listed' : 'Hidden', !listed);
    const e5 = await as(C2).post('/api/errands', { ...base, description: 'Buy a gas refill at the Total station on Kanisa Road' });
    rec(M10, 'Realistic', 'Boundary', 'Customer tries to send a request to the blocked runner', 'POST /errands to blocked runner', 'Refused (409)', desc(e5), e5.status === 409);
  }

  // ------------------------------------------------------------------ Security & access
  const M11 = 'Security & access';
  { const r = await request(app).get('/api/errands'); rec(M11, 'Unrealistic', 'Security', 'Request with no sign-in token', 'GET /errands without token', 'Refused (401)', desc(r), r.status === 401); }
  { const r = await request(app).get('/api/errands').set('Authorization', 'Bearer not-a-real-token'); rec(M11, 'Unrealistic', 'Security', 'Forged sign-in token', 'Bearer not-a-real-token', 'Refused (401)', desc(r), r.status === 401); }
  { const r = await as(C1).get('/api/admin/users'); rec(M11, 'Unrealistic', 'Security', 'Customer opens the admin user list', 'GET /admin/users as customer', 'Refused (403)', desc(r), r.status === 403); }
  { const r = await as(P1).patch(`/api/admin/users/${C1}/status`, { status: 'suspended' }); rec(M11, 'Unrealistic', 'Security', 'Runner tries to suspend a customer', 'PATCH /admin/users/:id/status as provider', 'Refused (403)', desc(r), r.status === 403); }
  { const r = await as(C2).get(`/api/errands/${E1}`); rec(M11, 'Unrealistic', 'Security', 'Customer opens another customer\'s errand', 'GET /errands/:id (not theirs)', 'Refused (403/404)', desc(r), r.status === 403 || r.status === 404); }
  { const r = await request(app).post('/api/errands').set('Authorization', `Bearer ${C1}`).set('Content-Type', 'application/json').send('{"description": "broken json'); rec(M11, 'Unrealistic', 'Erroneous', 'Broken JSON body', '{"description": "broken json', 'Rejected (400)', desc(r), r.status === 400); }
  { const r = await as(C1).post('/api/errands', { ...base, description: 'x'.repeat(200 * 1024) }); rec(M11, 'Unrealistic', 'Extreme', 'Request body of 200 KB (limit 100 KB)', '200 KB description', 'Refused (413)', `${r.status}${r.body?.error?.code ? ' ' + r.body.error.code : ''}`, r.status === 413); }
  {
    await q("update users set status='suspended' where id=$1", [C2]);
    const r = await as(C2).get('/api/errands');
    rec(M11, 'Unrealistic', 'Security', 'Suspended user keeps using the app', 'GET /errands as suspended customer', 'Refused (403)', desc(r), r.status === 403);
  }
  { const r = await as(A1).get('/api/admin/users'); rec(M11, 'Realistic', 'Normal', 'Administrator opens the user list', 'GET /admin/users as admin', 'Allowed (200)', desc(r) + `; ${(r.body?.users ?? r.body)?.length ?? '?'} users`, r.status === 200); }

  await pool.end();
  const a2 = new pg.Client(ADMIN_URL); await a2.connect(); await a2.query('drop database if exists datatest'); await a2.end();
  writeFileSync(process.argv[2] ?? 'data-test-results.json', JSON.stringify(rows, null, 1));
  const fails = rows.filter((r) => r.result === 'Fail');
  console.log(`total ${rows.length}, realistic ${rows.filter((r) => r.data === 'Realistic').length}, unrealistic ${rows.filter((r) => r.data === 'Unrealistic').length}, fails ${fails.length}`);
  for (const f of fails) console.log('FAIL', f.id, f.test, '| expected:', f.expected, '| actual:', f.actual);
}
main().catch((e) => { console.error(e); process.exit(1); });
