// SPDX-License-Identifier: AGPL-3.0-only
// Anonymous usage counts: what is taken, what is stored (totals only), the limits, and the owner's page.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const gh = require('./github-stub.js');

const sql = (file) => fs.readFileSync(__dirname + '/../' + file, 'utf8');
function d1(db) {
  const ops = (q, args) => ({
    run: async () => { const r = db.prepare(q).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    all: async () => ({ results: db.prepare(q).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(q).get(...args); return r ? { ...r } : null; } });
  return { raw: db, prepare: (q) => ({ ...ops(q, []), bind: (...args) => ops(q, args) }),
    batch: async (list) => { db.exec('BEGIN'); try { for (const s of list) await s.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
function fresh() {
  const db = new DatabaseSync(':memory:');
  db.exec(sql('schema.sql'));
  for (const f of fs.readdirSync(__dirname + '/../migrations/').filter((n) => n.endsWith('.sql')).sort()) db.exec(sql('migrations/' + f));
  return d1(db);
}
const ORIGIN = 'https://pool.test';
const env = (over = {}) => ({ DB: fresh(), SALT: 'a-test-salt-of-24-chars!', ADMIN_TOKEN: 'admin-secret', GSB_ITERATIONS: '10000', ...gh.GH, ...over });
const call = async (e, method, path, body, headers = {}) => (await import('../src/worker.mjs')).default.fetch(new Request(ORIGIN + path, {
  method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), e, {});
const ONE = { client: 'guardiantube', version: '1.1.0', tizen: '9.0' };
const send = (e, body, ip = '1.1.1.1', headers = {}) => call(e, 'POST', '/api/v1/count', body, { 'cf-connecting-ip': ip, ...headers });
const rows = (e) => Object.fromEntries(e.DB.raw.prepare('SELECT day, metric, n FROM usage_counts').all().map((r) => [(r.day === 'all' ? 'all ' : '') + r.metric, r.n]));
const F = { share: true, words: false, backup: true, shorts: false, blocks: '1-9' };
test.after(() => gh.restore());

test('a count adds to totals, by first time, week and month, and nothing else is stored', async () => {
  const e = env();
  assert.deepEqual(await (await send(e, { ...ONE, first: true, week: true, month: true, features: F })).json(), { ok: true });
  assert.deepEqual(rows(e), { day: 1, first: 1, month: 1, week: 1, 'v:1.1.0': 1, 'os:9.0': 1, 'f:any': 1, 'b:1-9': 1, 'f:share': 1, 'f:backup': 1, 'all first': 1 });
  assert.equal((await send(e, { ...ONE, first: false, week: false, month: false }, '2.2.2.2')).status, 200);
  assert.equal(rows(e).day, 2);
  assert.equal(rows(e).week, 1, 'a second day in the week adds to the day only');
  assert.equal(rows(e)['v:1.1.0'], 1, 'a TV is counted by version once a week');
  const columns = e.DB.raw.prepare('PRAGMA table_info(usage_counts)').all().map((c) => c.name);
  assert.deepEqual(columns, ['day', 'metric', 'n']);
  const others = ['concerns', 'word_hits', 'audit'].map((t) => e.DB.raw.prepare('SELECT COUNT(*) AS n FROM ' + t).get().n);
  assert.deepEqual(others, [0, 0, 0]);
  const keys = e.DB.raw.prepare('SELECT key FROM rate').all().map((r) => r.key);
  assert.ok(keys.every((k) => /^(uc|uc48):[0-9a-f]{64}$|^w:count$/.test(k)), 'network addresses only as salted hashes, in the limit counters');
});

test('a body that is not a count is refused and stores nothing', async () => {
  const e = env();
  for (const [bad, error] of [[{ ...ONE, client: 'other' }, 'bad client'], [{ ...ONE, version: '1.1.0<b>' }, 'bad version'], [{ client: 'guardiantube' }, 'bad version'], [{ ...ONE, tizen: 'nine' }, 'bad tizen'],
    [{ ...ONE, first: 1 }, 'bad flag'], [{ ...ONE, features: { ...F, blocks: '7' } }, 'bad features'], [{ ...ONE, features: { blocks: '0' } }, 'bad features'], [{ ...ONE, features: null }, 'bad features'], [{ ...ONE, features: [] }, 'bad features']]) {
    const res = await send(e, bad);
    assert.equal(res.status, 400, error);
    assert.equal((await res.json()).error, error);
  }
  assert.equal((await send(e, { ...ONE, x: 'y'.repeat(2000) })).status, 413);
  assert.equal((await send(e, ONE, '1.1.1.1', { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await send(e, ONE, '1.1.1.1', { origin: 'https://evil.test' })).status, 403);
  assert.equal((await send(e, ONE, '1.1.1.1', { origin: 'https://www.youtube.com' })).status, 200);
  assert.deepEqual(rows(e), { day: 1 });
  assert.equal((await send(env({ SALT: '' }), ONE)).status, 503, 'no salt: public writes are closed');
});

test('limits: per network, for the service, and never out of the reports budget', async () => {
  const e = env({ COUNT_DAILY: '2' });
  const got = [];
  for (let i = 0; i < 3; i++) got.push((await send(e, ONE)).status);
  assert.deepEqual(got, [200, 200, 429]);
  assert.equal((await (await send(e, ONE)).json()).limit, 'counts_network');
  assert.equal(rows(e).day, 2);
  const small = env({ COUNT_BUDGET_DAILY: '10' });
  assert.equal((await send(small, ONE)).status, 200);
  assert.equal((await (await send(small, ONE, '9.9.9.9')).json()).limit, 'counts_service');
  assert.equal(small.DB.raw.prepare("SELECT COUNT(*) AS n FROM rate WHERE key = 'w:all'").get().n, 0);
});

test('made-up app and TV software versions pile up as "other"', async () => {
  const e = env({ COUNT_DAILY: '100' });
  for (let i = 0; i < 33; i++) assert.equal((await send(e, { ...ONE, version: '9.0.' + i, tizen: i + '.1', week: true })).status, 200);
  const v = Object.keys(rows(e)).filter((k) => k.startsWith('v:'));
  assert.equal(v.length, 31);
  assert.equal(rows(e)['v:other'], 3);
  assert.equal(Object.keys(rows(e)).filter((k) => k.startsWith('os:')).length, 31);
  assert.equal(rows(e)['os:other'], 3);
});

test('days are UTC days, as on the TV; old ones go, the running total stays', async () => {
  const { count, tidyUsage, utcDay, mondayOf } = await import('../src/usage.mjs');
  assert.equal(utcDay(Date.parse('2026-07-01T23:30:00Z')), '2026-07-01');
  assert.equal(mondayOf('2026-12-27'), '2026-12-21');
  assert.equal(mondayOf('2026-12-28'), '2026-12-28');
  const e = env(), now = Date.parse('2026-12-27T12:00:00Z');
  const req = () => new Request(ORIGIN + '/api/v1/count', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...ONE, first: true }) });
  await count(req(), e, now - 401 * 86400000);
  await count(req(), e, now);
  await e.DB.batch(tidyUsage(e, now));
  assert.deepEqual(rows(e), { day: 1, first: 1, 'all first': 2 });
});

test('the figures add up by day, week and month', async () => {
  const { usageData } = await import('../src/usage.mjs');
  const e = env(), now = Date.parse('2026-12-27T12:00:00Z');
  const put = (d, m, n) => e.DB.raw.prepare('INSERT INTO usage_counts VALUES (?, ?, ?)').run(d, m, n);
  put('2026-12-27', 'day', 5); put('2026-12-26', 'day', 7); put('2026-12-21', 'week', 9); put('2026-12-27', 'week', 1); put('2026-12-20', 'week', 4);
  put('2026-12-02', 'month', 11); put('2026-11-30', 'month', 3); put('2026-12-22', 'first', 2); put('all', 'first', 20);
  put('2026-12-21', 'v:1.1.0', 6); put('2026-12-22', 'v:1.1.0', 2); put('2026-12-14', 'v:1.0.0', 50); put('2026-12-02', 'f:any', 4); put('2026-12-02', 'f:share', 3);
  const u = await usageData(e, now), last = (l) => l[l.length - 1];
  assert.deepEqual([last(u.days).n, u.days[28].n, last(u.weeks).n, u.weeks[10].n, last(u.months).n, u.months[10].n, u.total], [5, 7, 10, 4, 11, 3, 20]);
  assert.deepEqual([last(u.weeks).first, last(u.months).first, u.days.length, u.weeks.length, u.months.length], [2, 2, 30, 12, 12]);
  assert.deepEqual(u.versions, { '1.1.0': 8 });
  assert.deepEqual(u.features, { any: 4, share: 3 });
  assert.deepEqual((await usageData(e, Date.parse('2026-12-22T12:00:00Z'))).versions, { '1.0.0': 50 }, 'early in a week: the week before');
});

test('the App usage page and its menu row are for the owner only', async () => {
  const e = env(), page = (cookie) => call(e, 'GET', '/moderate/usage', undefined, { accept: 'text/html', ...(cookie ? { cookie } : {}) });
  await send(e, { ...ONE, first: true, week: true, month: true });
  // Early in a week the page splits by version for the week before, so that week has the same TV too: true on any day of the week.
  e.DB.raw.exec("INSERT INTO usage_counts SELECT date(day, '-7 days'), metric, n FROM usage_counts WHERE metric LIKE 'v:%' OR metric LIKE 'os:%'");
  const out = await page();
  assert.equal(out.headers.get('cache-control'), 'no-store');
  const closed = await out.text();
  assert.match(closed, /This page is for the owner/);
  assert.doesNotMatch(closed, /TVs active/);
  const owner = (await gh.signIn(call, e, { id: 1001, login: 'Owner-Test' }, { ip: '31.0.0.1' })).session;
  const made = await (await call(e, 'POST', '/admin/moderators/create', { username: 'Sam-B' }, { authorization: 'Bearer admin-secret' })).json();
  const sam = (await gh.signIn(call, e, { id: 2001, login: 'Sam-B' }, { query: new URL(made.link).search, ip: '31.0.0.2' })).session;
  const reviewer = await (await page(sam)).text();
  assert.match(reviewer, /This page is for the owner/);
  assert.doesNotMatch(reviewer, /\/moderate\/usage" role|TVs active/);
  const own = await (await page(owner)).text();
  assert.match(own, /TVs active today so far/);
  assert.match(own, /href="\/moderate\/usage"/);
  assert.match(own, /1\.1\.0/);
  assert.match(own, /Tizen 9\.0/);
  e.DB.raw.exec('DROP TABLE usage_counts');
  const bare = await page(owner), said = await bare.text();
  assert.equal(bare.status, 200, 'no counts table: the page says so and still shows the rest');
  assert.match(said, /migration 0012/);
  assert.match(said, /Entries on the shared list/);
  assert.match(own, /noindex/);
  assert.doesNotMatch(own.slice(own.indexOf('<main'), own.indexOf('</main>')), /<script|style=/);
});

test('the privacy page says what is counted, for how long and how to stop it', async () => {
  const html = await (await call(env(), 'GET', '/privacy', undefined, { accept: 'text/html' })).text();
  const { KEEP } = await import('../src/worker.mjs'), { KEEP_USAGE_DAYS } = await import('../src/usage.mjs');
  assert.equal(KEEP.usageCountsDays, KEEP_USAGE_DAYS);
  for (const say of ['id="counts"', 'at most once a day', 'Share usage anonymously', 'Send anonymous counts', 'Share feature counts', 'kept for ' + KEEP_USAGE_DAYS + ' days', 'No install code', 'sends the first count the day after']) assert.ok(html.includes(say), say);
});
