// SPDX-License-Identifier: AGPL-3.0-only
// The Sponsor page, the docs pages, service status with incidents, and the richer stats.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const gh = require('./github-stub.js');

const sql = (file) => fs.readFileSync(__dirname + '/../' + file, 'utf8');
function d1(db) {
  const ops = (q, args) => ({
    run: async () => { const r = db.prepare(q).run(...args); return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
    all: async () => ({ results: db.prepare(q).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(q).get(...args); return r ? { ...r } : null; } });
  return { raw: db, prepare: (q) => ({ ...ops(q, []), bind: (...args) => ops(q, args) }),
    batch: async (list) => { db.exec('BEGIN'); try { for (const s of list) await s.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
function fresh() {
  const db = new DatabaseSync(':memory:');
  db.exec(sql('schema.sql'));
  const dir = __dirname + '/../migrations/';
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) db.exec(sql('migrations/' + f));
  if (fs.existsSync(dir + 'after')) for (const f of fs.readdirSync(dir + 'after').filter((n) => n.endsWith('.sql')).sort()) db.exec(sql('migrations/after/' + f));
  return d1(db);
}
const ORIGIN = 'https://pool.test';
const base = { SALT: 'a-test-salt-of-24-chars!', ADMIN_TOKEN: 'admin-secret', GSB_ITERATIONS: '10000' };
const env = (over = {}) => ({ DB: fresh(), ...base, ...gh.GH, ...over });
const load = () => import('../src/worker.mjs');
const call = async (e, method, path, body, headers = {}) => (await load()).default.fetch(new Request(ORIGIN + path, {
  method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), e, {});
const get = (e, path, headers = { accept: 'text/html' }) => call(e, 'GET', path, undefined, headers);
const text = async (e, path) => (await get(e, path)).text();
const mine = { 'x-gsb': '1' };
const api = (e, cookie, method, path, body, extra = {}) => call(e, method, path, body, { ...mine, ...(cookie ? { cookie } : {}), ...extra });
const auth = { authorization: 'Bearer admin-secret' };
const OWNER = { id: 1001, login: 'Owner-Test' }, SAM = { id: 2001, login: 'Sam-B' };
let ips = 0;
const fromIp = () => '31.' + Math.floor(++ips / 250) + '.' + (ips % 250) + '.1';
async function ownerCookie(e) { const r = await gh.signIn(call, e, OWNER, { ip: fromIp() }); assert.ok(r.session); return r.session; }
async function reviewerCookie(e) {
  const made = await (await call(e, 'POST', '/admin/moderators/create', { username: SAM.login }, auth)).json();
  const r = await gh.signIn(call, e, SAM, { query: new URL(made.link).search, ip: fromIp() });
  assert.ok(r.session); return r.session;
}
const count = (e, q, ...a) => e.DB.raw.prepare(q).get(...a).n;
const plain = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
const foot = (html) => html.match(/<footer class="bottom">[\s\S]*<\/footer>/)[0];

test.after(() => gh.restore());

// ---------- 1. Sponsor ----------
test('/sponsor with no funding address says there is nothing to give yet, shows no link out and is in the sitemap', async () => {
  const e = env();
  const res = await get(e, '/sponsor');
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.match(body, /Cloudflare's free tier|Cloudflare&#39;s free tier/);
  assert.match(plain(body), /nothing to donate to/i);
  assert.match(plain(body), /not paid/);
  assert.doesNotMatch(foot(body), /Sponsor/, 'the footer link appears only when an address is set');
  assert.doesNotMatch(body, /<script[^>]*src="(?!\/assets\/)/);
  const outbound = [...body.matchAll(/href="(https?:[^"]+)"/g)].map((m) => m[1]);
  for (const u of outbound.filter((x) => !x.startsWith(ORIGIN))) assert.match(u, /^https:\/\/(github\.com\/neil-bh\/guardiansupportblock|guardiantube\.onedev-uk\.workers\.dev)/, u);
  assert.match(await text(e, '/sitemap.xml'), /<loc>https:\/\/pool\.test\/sponsor<\/loc>/);
  assert.equal((await call(e, 'POST', '/sponsor', {})).status, 405);
  assert.equal((await call(e, 'POST', '/sponsor', {})).headers.get('allow'), 'GET, HEAD, OPTIONS');
  assert.equal((await call(e, 'OPTIONS', '/sponsor')).status, 204);
});

test('/sponsor design: classes, no script, decorative art hidden, motion respected', async () => {
  const body = await text(env({ FUNDING_URL: 'https://github.com/sponsors/neil-bh' }), '/sponsor');
  for (const c of ['sp-hero', 'sp-art', 'sp-cards', 'sp-card', 'sp-know', 'sp-eyebrow']) assert.match(body, new RegExp('class="[^"]*' + c), c);
  assert.doesNotMatch(body.slice(body.indexOf('<main'), body.indexOf('</main>')), /<script/i, 'no script in the page body');
  assert.doesNotMatch(body, /<script(?![^>]*src="\/assets\/)/i, 'only our own site script');
  assert.match(body, /<svg class="sp-art"[^>]*aria-hidden="true"/);
  assert.equal((body.match(/<h1[ >]/g) || []).length, 1);
  assert.match(plain(body), /Sponsor on GitHub/);
  const css = await text(env(), '/assets/style.css');
  assert.match(css, /SPONSOR-PAGE START[\s\S]*prefers-reduced-motion: reduce[\s\S]*SPONSOR-PAGE END/);
});

test('/sponsor shows the button and the footer link only for a valid https FUNDING_URL', async () => {
  const good = env({ FUNDING_URL: 'https://github.com/sponsors/neil-bh' });
  const body = await text(good, '/sponsor');
  assert.match(body, /<a class="btn" href="https:\/\/github\.com\/sponsors\/neil-bh" rel="noopener noreferrer"><svg[^>]*aria-hidden="true"[^>]*>.*?<span>Sponsor on GitHub<\/span>.*?<\/a>/s);
  assert.match(foot(body), /<a href="\/sponsor">Sponsor<\/a>/);
  assert.match(foot(await text(good, '/')), /<a href="\/sponsor">Sponsor<\/a>/);
  assert.ok(plain(foot(body).replace(/<p class="foot-small foot-credit">[\s\S]*?<\/p>/, '')).length < 400);
  assert.doesNotMatch(body, /<form|<iframe|<script[^>]*src="https?:/);
  for (const bad of ['http://github.com/sponsors/x', 'javascript:alert(1)', 'https://user:pw@github.com/x', 'https://github.com/"x', 'https://github.com/a b', 'github.com/sponsors', 'https://localhost/x', '//evil.test']) {
    const e = env({ FUNDING_URL: bad });
    const html = await text(e, '/sponsor');
    assert.doesNotMatch(html, /class="btn"/, bad);
    assert.doesNotMatch(foot(html), /Sponsor/, bad);
    assert.match(plain(html), /nothing to donate to/i, bad);
  }
});

test('/sponsor shows COFFEE_URL first and FUNDING_URL second, and each works alone', async () => {
  const COFFEE_URL = 'https://buymeacoffee.com/one.development', FUNDING_URL = 'https://github.com/sponsors/neil-bh';
  const STAR = ['btn ghost', 'https://github.com/neil-bh/guardiansupportblock', 'Star it on GitHub'];
  const buttons = (html) => [...html.matchAll(/<a class="(btn(?: ghost)?)" href="([^"]+)" rel="noopener noreferrer">(?:<svg class="sp-bmc"[^>]*role="img" aria-label="([^"]+)"|(?:(?!<\/a>).)*?<span>([^<]+)<\/span>)/gs)].map((m) => [m[1], m[2], m[3] || m[4]]);
  const both = await text(env({ COFFEE_URL, FUNDING_URL }), '/sponsor');
  assert.deepEqual(buttons(both), [['btn', COFFEE_URL, 'Buy me a coffee'], ['btn ghost', FUNDING_URL, 'Sponsor on GitHub'], STAR]);
  assert.match(plain(both), /These open buymeacoffee\.com and github\.com in your browser\. Payment is handled there, never on this site\./);
  assert.match(plain(both), /Payments are handled by buymeacoffee\.com or github\.com, separate sites/);
  assert.doesNotMatch(both, /<form|<iframe|<script[^>]*src="https?:|<img[^>]*src="https?:/);

  const alone = env({ COFFEE_URL });
  const one = await text(alone, '/sponsor');
  assert.deepEqual(buttons(one), [['btn', COFFEE_URL, 'Buy me a coffee'], STAR]);
  assert.match(plain(one), /This opens buymeacoffee\.com in your browser/);
  assert.match(foot(await text(alone, '/')), /<a href="\/sponsor">Sponsor<\/a>/);

  const same = await text(env({ COFFEE_URL: FUNDING_URL, FUNDING_URL }), '/sponsor');
  assert.deepEqual(buttons(same), [['btn', FUNDING_URL, 'Sponsor on GitHub'], STAR], 'one address in both settings is one button');
  assert.match(await text(env({ COFFEE_URL: 'https://www.buymeacoffee.com/x' }), '/sponsor'), /class="sp-bmc"/);
  assert.doesNotMatch(await text(env({ COFFEE_URL: 'https://ko-fi.com/x' }), '/sponsor'), /sp-bmc/, 'another platform gets a plain button');
  assert.doesNotMatch(both, /img\.buymeacoffee/, 'the picture is drawn in the page, not fetched');

  const bad = await text(env({ COFFEE_URL: 'javascript:alert(1)', FUNDING_URL }), '/sponsor');
  assert.deepEqual(buttons(bad), [['btn', FUNDING_URL, 'Sponsor on GitHub'], STAR]);
  const none = await text(env({ COFFEE_URL: 'http://buymeacoffee.com/x' }), '/sponsor');
  assert.deepEqual(buttons(none), [STAR], 'the star needs no funding address');
  assert.deepEqual(buttons(await text(env({ SOURCE_URL: 'https://git.example.org/copy' }), '/sponsor')), [], 'no star for source kept elsewhere');
});

// ---------- 2 and 3. Docs pages, reference, status fields ----------
const DOCS = ['/api-docs', '/api-docs/reference', '/api-docs/types', '/api-docs/self-host', '/api-docs/changelog'];
test('the developer pages exist, share one nav, are in the sitemap, and refuse other methods', async () => {
  const e = env();
  const map = await text(e, '/sitemap.xml');
  for (const path of DOCS) {
    const res = await get(e, path);
    assert.equal(res.status, 200, path);
    const body = await res.text();
    assert.match(body, /<nav class="docs-nav"/, path);
    for (const link of ['/api-docs/reference', '/api-docs/types', '/api-docs/self-host', '/api-docs/changelog', '/status']) assert.ok(body.includes('href="' + link + '"'), path + ' links ' + link);
    assert.match(body, /<h1>/, path);
    assert.doesNotMatch(body, /<script[^>]*src="(?!\/assets\/)/, path);
    assert.ok(map.includes('<loc>' + ORIGIN + path + '</loc>'), path + ' in the sitemap');
    assert.equal((await call(e, 'POST', path, {})).status, 405, path);
  }
  const guide = await text(e, '/api-docs');
  for (const who of ['Families', 'Reviewers', 'App developers', 'Running a copy', 'Contributors']) assert.ok(guide.includes('<strong>' + who + '</strong>'), who);
});

test('the reference lists every path and method of the OpenAPI description, and the types list every category and reason', async () => {
  const e = env();
  const doc = await (await get(e, '/api/v1/openapi.json', { accept: 'application/json' })).json();
  const body = await text(e, '/api-docs/reference');
  for (const [path, methods] of Object.entries(doc.paths)) for (const verb of Object.keys(methods)) {
    assert.ok(body.includes('<span class="verb' + (verb === 'post' ? ' post' : '') + '">' + verb.toUpperCase() + '</span><code>' + path + '</code>'), verb + ' ' + path);
  }
  for (const name of Object.keys(doc.components.schemas)) assert.ok(body.includes('id="schema-' + name + '"'), name);
  assert.match(body, /<code>[a-z]+\?<\/code>/, 'optional fields are marked');
  const types = await text(e, '/api-docs/types');
  const { CATEGORIES } = await import('../src/common.mjs');
  const { REASONS } = await import('../src/public.mjs');
  for (const k of [...CATEGORIES, ...Object.keys(REASONS)]) assert.ok(types.includes('<code>' + k + '</code>'), k);
});

test('the changelog page and CHANGELOG.md carry the same released version headings', async () => {
  const e = env();
  const heads = [...sql('CHANGELOG.md').matchAll(/^## \[([^\]]+)\]/gm)].map((m) => m[1]).filter((v) => v !== 'Unreleased');
  const { CHANGELOG } = await import('../src/changelog.mjs');
  assert.deepEqual(CHANGELOG.map((r) => r.version), heads);
  const body = await text(e, '/api-docs/changelog');
  for (const v of heads) assert.ok(body.includes('>' + v + '</h2>'), v);
});

test('the run-your-own page gives rules, advises downloading the list and keeps no list of copies', async () => {
  const body = plain(await text(env(), '/api-docs/self-host'));
  assert.match(body, /Download the list, or run a copy/);
  assert.match(body, /No tracking and no advertising/);
  assert.match(body, /keeps no list of other copies/);
});

// ---------- 4. Service status ----------
const vm = require('node:vm');
const DAY = 86400000, NOWMS = Date.now();
const cron = async (e, expr, now) => {
  const jobs = [];
  const realNow = Date.now;
  if (now) Date.now = () => now;
  try { await (await load()).default.scheduled({ cron: expr }, e, { waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs); } finally { Date.now = realNow; }
};
const CHECKS = '*/5 * * * *';
const rowsOf = (e, q, ...a) => e.DB.raw.prepare(q).all(...a);

test('migration 0011 names the owner\'s earlier decisions by their login, only once one is linked', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(sql('schema.sql'));
  for (const f of fs.readdirSync(__dirname + '/../migrations').filter((n) => /^00(0[2-9]|10)_.*\.sql$/.test(n)).sort()) db.exec(sql('migrations/' + f));
  const act = (a) => db.prepare("INSERT INTO audit (ts, actor, action) VALUES (1, ?, 'approve')").run(a);
  act('owner'); act('owner (token)'); act('someone');
  db.exec(sql('migrations/0011_owner_name.sql'));
  assert.deepEqual(db.prepare('SELECT actor FROM audit ORDER BY n').all().map((r) => r.actor), ['owner', 'owner (token)', 'someone'], 'no linked login: nothing changes');
  db.prepare("INSERT INTO owner_link (id, github_id, github_login, linked) VALUES (1, 7, 'owner-test', 1)").run();
  db.exec(sql('migrations/0011_owner_name.sql')); db.exec(sql('migrations/0011_owner_name.sql'));
  assert.deepEqual(db.prepare('SELECT actor FROM audit ORDER BY n').all().map((r) => r.actor), ['owner-test', 'owner (token)', 'someone']);
});

test('migration 0010 can be run twice, and schema.sql makes the same tables', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(sql('schema.sql')); db.exec(sql('schema.sql'));
  db.exec(sql('migrations/0010_status_stats.sql')); db.exec(sql('migrations/0010_status_stats.sql'));
  for (const t of ['probes', 'probe_days', 'incidents', 'daily_counts']) assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = ?").get(t), t);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM migrations WHERE name = '0010_status_stats'").get().n, 1);
  assert.doesNotMatch(sql('schema.sql'), /ALTER TABLE/i);
  assert.match(sql('wrangler.example.toml'), /crons = \["17 3 \* \* \*", "\*\/5 \* \* \* \*"\]/);
});

test('the five-minute check records one row per component, once per slot, and the page, history and feed read it', async () => {
  const e = env();
  await cron(e, CHECKS); await cron(e, CHECKS);
  const rows = rowsOf(e, 'SELECT component, state FROM probes ORDER BY component');
  assert.deepEqual(rows.map((r) => r.component), ['api', 'list', 'reports', 'website']);
  assert.ok(rows.every((r) => r.state === 'up'), JSON.stringify(rows));
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM audit'), 0, 'the checks write nothing to the log and no list entries');
  const page = await text(e, '/status');
  assert.match(page, /All services are operating\./);
  for (const name of ['Website', 'API', 'Shared list', 'Report intake']) assert.ok(page.includes('>' + name + '</h3>'), name);
  assert.match(page, /role="img" aria-label="Website, last 90 days/);
  assert.equal((page.match(/<span class="cell st-[a-z]+" title="/g) || []).length, 4 * 90);
  const h = await (await get(e, '/api/v1/status/history', { accept: 'application/json' })).json();
  assert.equal(h.ok, true); assert.equal(h.days, 90); assert.equal(h.status, 'up');
  assert.deepEqual(Object.keys(h.components).sort(), ['api', 'list', 'reports', 'website']);
  assert.equal(h.components.api.days.length, 90);
  assert.equal(h.components.api.days.at(-1).uptime, 100);
  assert.equal(h.components.api.days[0].uptime, null);
  const feed = await get(e, '/status.atom', { accept: '*/*' });
  assert.match(feed.headers.get('content-type'), /^application\/atom\+xml/);
  assert.match(await feed.text(), /^<\?xml[\s\S]*<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom">/);
});

test('a missing check is "no data", never "up"; a failing part is "down"; a stale list is "degraded"', async () => {
  const e = env();
  assert.match(await text(e, '/status'), /There are no recent checks to report\./);
  e.DB.raw.prepare("INSERT INTO probes (ts, component, state, ms, code) VALUES (?, 'website', 'up', 5, 200)").run(NOWMS - 20 * 60000);
  const old = await (await get(e, '/api/v1/status/history', { accept: 'application/json' })).json();
  assert.equal(old.components.website.status, 'nodata');
  const { probe } = await import('../src/status.mjs');
  const fetcher = (listAge, fail) => async (req) => {
    const p = new URL(req.url).pathname;
    if (fail === p) return new Response('no', { status: 500 });
    if (p === '/list/manifest.json') return new Response(JSON.stringify({ version: 'v', updated: NOWMS - listAge }), { headers: { 'content-type': 'application/json' } });
    if (p === '/api/v1/status') return new Response('{"ok":true}');
    return new Response('<html></html>');
  };
  const by = (rows) => Object.fromEntries(rows.map((r) => [r.component, r.state]));
  assert.deepEqual(by(await probe(e, NOWMS, fetcher(60000, null), ORIGIN)), { website: 'up', api: 'up', list: 'up', reports: 'up' });
  assert.equal(by(await probe(e, NOWMS, fetcher(31 * 60000, null), ORIGIN)).list, 'degraded');
  assert.equal(by(await probe(e, NOWMS, fetcher(0, '/api/v1/status'), ORIGIN)).api, 'down');
  assert.equal(by(await probe(e, NOWMS, async () => { throw new Error('boom'); }, ORIGIN)).website, 'down');
  assert.equal(by(await probe(env({ SALT: '' }), NOWMS, fetcher(0, null), ORIGIN)).reports, 'down');
  e.DB.raw.prepare("INSERT INTO probes (ts, component, state, ms, code) VALUES (?, 'api', 'down', 5, 500)").run(NOWMS - 60000);
  assert.match(await text(e, '/status'), /Some services are down\./);
});

test('after a week checks become one count per day, nothing is kept past 90 days, and the history still shows them', async () => {
  const e = env();
  const d = (n) => { const t = Math.floor(NOWMS / DAY) * DAY - n * DAY + 3600000; return t; };
  const ins = e.DB.raw.prepare("INSERT INTO probes (ts, component, state, ms, code) VALUES (?, 'api', ?, 5, 200)");
  for (let i = 0; i < 20; i++) ins.run(d(10) + i * 300000, i < 18 ? 'up' : 'down');
  ins.run(d(2), 'up');
  e.DB.raw.prepare("INSERT INTO probe_days (day, component, up, degraded, down) VALUES ('2000-01-01', 'api', 5, 0, 0)").run();
  e.DB.raw.prepare("INSERT INTO incidents (started, ended, updated, component, kind, state, title, body, author) VALUES (?, ?, ?, 'api', 'incident', 'resolved', 'Old', '', 'x')").run(NOWMS - 200 * DAY, NOWMS - 199 * DAY, NOWMS - 199 * DAY);
  await cron(e, '17 3 * * *');
  const day = new Date(d(10)).toISOString().slice(0, 10);
  assert.deepEqual({ ...e.DB.raw.prepare('SELECT up, degraded, down FROM probe_days WHERE day = ? AND component = ?').get(day, 'api') }, { up: 18, degraded: 0, down: 2 });
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM probes'), 1, 'the recent check stays');
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM probe_days WHERE day = '2000-01-01'"), 0);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM incidents'), 0);
  await cron(e, '17 3 * * *');
  assert.deepEqual({ ...e.DB.raw.prepare('SELECT up, down FROM probe_days WHERE day = ?').get(day) }, { up: 18, down: 2 }, 'running it again counts nothing twice');
  const h = await (await get(e, '/api/v1/status/history', { accept: 'application/json' })).json();
  assert.equal(h.components.api.days.find((x) => x.day === day).uptime, 90);
});

test('a daily clean-up on a database without the new tables still tidies the rest', async () => {
  const e = env();
  for (const t of ['probes', 'probe_days', 'incidents', 'daily_counts']) e.DB.raw.exec('DROP TABLE ' + t);
  const quiet = console.error; console.error = () => {};
  try { await cron(e, '17 3 * * *'); } finally { console.error = quiet; }
  const page = await get(e, '/status');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /not available on this copy yet|no recent checks/);
});

test('EXTERNAL_STATUS_URL shows "Independent status page" only when it is a plain https address', async () => {
  assert.doesNotMatch(await text(env(), '/status'), /Independent status page/);
  const html = await text(env({ EXTERNAL_STATUS_URL: 'https://stats.uptimerobot.com/abc123' }), '/status');
  assert.match(html, /<a href="https:\/\/stats\.uptimerobot\.com\/abc123" rel="noopener noreferrer">Independent status page<\/a>/);
  for (const bad of ['http://x.example/s', 'javascript:alert(1)', 'https://a.example/"x', 'https://u:p@a.example/']) assert.doesNotMatch(await text(env({ EXTERNAL_STATUS_URL: bad }), '/status'), /Independent status page/, bad);
});

test('the status routes are public GETs with CORS, answer HEAD and OPTIONS, and refuse other methods', async () => {
  const e = env();
  for (const path of ['/api/v1/status/history', '/status.atom']) {
    const res = await get(e, path, { accept: '*/*' });
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get('access-control-allow-origin'), '*', path);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', path);
    assert.match(res.headers.get('cache-control'), /max-age=60/, path);
    const head = await call(e, 'HEAD', path);
    assert.equal(head.status, 200, path); assert.equal(await head.text(), '', path);
    assert.equal((await call(e, 'OPTIONS', path)).status, 204, path);
    const post = await call(e, 'POST', path, {});
    assert.equal(post.status, 405, path); assert.equal(post.headers.get('allow'), 'GET, HEAD, OPTIONS', path);
  }
  const doc = await (await get(e, '/api/v1/openapi.json', { accept: 'application/json' })).json();
  assert.ok(doc.paths['/api/v1/status/history'] && doc.paths['/status.atom'] && doc.components.schemas.StatusHistory);
  assert.ok(doc.components.schemas.Status.properties.openRegistrations);
  const s = await (await get(e, '/api/v1/status', { accept: 'application/json' })).json();
  assert.equal(s.software, 'GuardianSupportBlock'); assert.equal(typeof s.openRegistrations, 'boolean'); assert.match(s.updatedAt, /^\d{4}-\d\d-\d\dT/);
  assert.equal(s.openRegistrations, true);
  assert.equal((await (await get(env({ GITHUB_CLIENT_ID: '' }), '/api/v1/status', { accept: 'application/json' })).json()).openRegistrations, false);
});

test('nothing personal is in the history, the feed or the page, whoever wrote the notes', async () => {
  const e = env();
  const c = await ownerCookie(e);
  await cron(e, CHECKS);
  const made = await api(e, c, 'POST', '/admin/incidents/post', { title: 'Slow answers', body: 'Looking into it', component: 'api' });
  assert.equal(made.status, 200);
  const out = [(await text(e, '/status')).match(/<h2 id="components">[\s\S]*<h2 id="facts">/)[0], await (await get(e, '/api/v1/status/history', { accept: '*/*' })).text(), await (await get(e, '/status.atom', { accept: '*/*' })).text()].join('\n');
  for (const secret of [OWNER.login, OWNER.login.toLowerCase(), 'owner (token)', 'ip_hash', 'user_hash', 'net_hash']) assert.ok(!out.toLowerCase().includes(secret.toLowerCase()), secret);
  assert.doesNotMatch(out, /\b[0-9a-f]{40,}\b/, 'no hash');
  const h = JSON.parse(await (await get(e, '/api/v1/status/history', { accept: '*/*' })).text());
  assert.deepEqual(Object.keys(h.incidents[0]).sort(), ['body', 'component', 'ended', 'id', 'kind', 'started', 'state', 'title', 'updated']);
});

// ---------- the owner's incident notes ----------
const note = (e, cookie, path, body, extra) => api(e, cookie, 'POST', '/admin/incidents/' + path, body, extra);
test('the owner posts, changes and removes status notes; each is audited and shown escaped', async () => {
  const e = env();
  const c = await ownerCookie(e);
  const made = await (await note(e, c, 'post', { title: '<b>Slow</b> & late', body: '<script>alert(1)</script>', component: 'list', state: 'investigating' })).json();
  assert.equal(made.ok, true); assert.ok(made.id >= 1);
  let html = await text(e, '/status');
  assert.ok(html.includes('&lt;b&gt;Slow&lt;/b&gt; &amp; late') && html.includes('&lt;script&gt;'));
  assert.doesNotMatch(html, /<script>alert|<b>Slow/);
  assert.match(html, /<strong>investigating<\/strong> · Shared list · started/);
  const atom = await (await get(e, '/status.atom', { accept: '*/*' })).text();
  assert.ok(atom.includes('[investigating] &lt;b&gt;Slow&lt;/b&gt; &amp; late'), 'escaped for XML');
  assert.equal((await note(e, c, 'update', { id: made.id, state: 'resolved' })).status, 200);
  const row = e.DB.raw.prepare('SELECT state, ended FROM incidents WHERE id = ?').get(made.id);
  assert.equal(row.state, 'resolved'); assert.ok(row.ended);
  assert.equal((await note(e, c, 'update', { id: made.id, state: 'monitoring' })).status, 200);
  assert.equal(e.DB.raw.prepare('SELECT ended FROM incidents WHERE id = ?').get(made.id).ended, null, 'reopening clears the end');
  assert.equal((await note(e, c, 'update', { id: 9999, state: 'resolved' })).status, 404);
  assert.equal((await note(e, c, 'remove', { id: made.id })).status, 200);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM incidents'), 0);
  const acts = rowsOf(e, "SELECT action, actor FROM audit WHERE type = 'incident' ORDER BY n").map((r) => r.action);
  assert.deepEqual(acts, ['incident posted', 'incident updated', 'incident updated', 'incident removed']);
  assert.ok(rowsOf(e, "SELECT actor FROM audit WHERE type = 'incident'").every((r) => r.actor), 'every row says who');
});

test('the incident routes are owner-only and refuse bad sessions, origins and values', async () => {
  const e = env();
  const owner = await ownerCookie(e), rev = await reviewerCookie(e);
  const body = { title: 'T' };
  // Not signed in, a reviewer, and the owner without the same-site header or from another origin.
  assert.equal((await call(e, 'POST', '/admin/incidents/post', body)).status, 401);
  assert.equal((await note(e, rev, 'post', body)).status, 403);
  assert.equal((await note(e, rev, 'update', { id: 1, state: 'resolved' })).status, 403);
  assert.equal((await note(e, rev, 'remove', { id: 1 })).status, 403);
  assert.equal((await call(e, 'POST', '/admin/incidents/post', body, { cookie: owner })).status, 403, 'no x-gsb header');
  assert.equal((await note(e, owner, 'post', body, { origin: 'https://evil.example' })).status, 403, 'another origin');
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM incidents'), 0);
  // GET is not allowed, with the right Allow.
  const got = await api(e, owner, 'GET', '/admin/incidents/post');
  assert.equal(got.status, 405); assert.equal(got.headers.get('allow'), 'POST, OPTIONS');
  // Bad values.
  for (const bad of [{}, { title: '' }, { title: 'x'.repeat(121) }, { title: 'a\u0000b' }, { title: 'T', body: 'x'.repeat(1001) }, { title: 'T', body: 5 }, { title: 'T', component: 'nope' },
    { title: 'T', kind: 'other' }, { title: 'T', state: 'done' }, { title: 5 }]) {
    assert.equal((await note(e, owner, 'post', bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  assert.equal((await note(e, owner, 'update', { id: 'x' })).status, 400);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM incidents'), 0);
  assert.equal((await note(e, owner, 'post', body)).status, 200);
  assert.equal((await note(e, owner, 'update', { id: 1, state: 'bogus' })).status, 400);
  assert.equal((await note(e, owner, 'update', { id: 1, title: '' })).status, 400);
  // The token that the tools use is the owner too and needs no cookie.
  assert.equal((await call(e, 'POST', '/admin/incidents/post', { title: 'From a tool' }, auth)).status, 200);
});

test('posting notes is rate-limited per hour and capped in total', async () => {
  const e = env();
  const c = await ownerCookie(e);
  for (let i = 0; i < 10; i++) assert.equal((await note(e, c, 'post', { title: 'n' + i })).status, 200, 'note ' + i);
  const slow = await note(e, c, 'post', { title: 'one too many' });
  assert.equal(slow.status, 429); assert.equal(slow.headers.get('retry-after'), '3600');
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM incidents'), 10);
  const full = env(); const ins = full.DB.raw.prepare("INSERT INTO incidents (started, updated, component, state, title, author) VALUES (1, 1, 'api', 'resolved', 't', 'x')");
  for (let i = 0; i < 200; i++) ins.run();
  const c2 = await ownerCookie(full);
  assert.equal((await note(full, c2, 'post', { title: 'more' })).status, 409);
});

test('the owner page for status notes shows the form to the owner only, and its script parses', async () => {
  const e = env();
  const owner = await ownerCookie(e), rev = await reviewerCookie(e);
  const page = (cookie) => call(e, 'GET', '/moderate/incidents', undefined, { accept: 'text/html', ...(cookie ? { cookie } : {}) });
  const mineHtml = await (await page(owner)).text();
  assert.match(mineHtml, /<form id="inc-form"/); assert.match(mineHtml, /src="\/assets\/incidents\.js"/);
  assert.match(mineHtml, /<noscript|<meta name="robots" content="noindex">/);
  for (const cookie of [rev, null]) { const body = await (await page(cookie)).text(); assert.doesNotMatch(body, /inc-form/); assert.match(body, /for the owner/); }
  assert.match(mineHtml, /href="\/moderate\/incidents"/, 'the account menu links to it');
  new vm.Script(await text(e, '/assets/incidents.js'));
  assert.doesNotMatch(await text(e, '/sitemap.xml'), /incidents/);
});

// ---------- 5. Stats ----------
const seedYear = (e, { decisions = 12, appealsDecided = 0 } = {}) => {
  const day0 = Math.floor(NOWMS / DAY) * DAY;
  const rep = e.DB.raw.prepare("INSERT INTO concerns (user_hash, type, id, category, vote, ip_hash, ts, first_ts) VALUES (?, 'video', ?, 'violence_horror', 1, 'h', ?, ?)");
  const aud = e.DB.raw.prepare("INSERT INTO audit (ts, actor, action, type, id, category) VALUES (?, ?, ?, 'video', ?, 'violence_horror')");
  for (let i = 0; i < decisions; i++) {
    const id = 'v' + String(i).padStart(10, '0');
    rep.run('u' + i, id, day0 - 3 * DAY - i * 1000, day0 - 3 * DAY - i * 1000);
    aud.run(day0 - 2 * DAY + i * 1000 - 3600000 * (i % 3), ['Sam-B', 'Owner-Test', 'Alex-C'][i % 3], 'approve', id);
  }
  const dis = e.DB.raw.prepare("INSERT INTO disputes (type, id, contact, grounds, state, ts, decided_ts) VALUES ('video', ?, '', 'g', ?, ?, ?)");
  for (let i = 0; i < appealsDecided; i++) dis.run('d' + String(i).padStart(10, '0'), i < Math.ceil(appealsDecided / 4) ? 'upheld' : 'dismissed', day0 - 5 * DAY, day0 - 2 * DAY);
  e.DB.raw.prepare("INSERT INTO labels (type, id, state, category, ts) VALUES ('video', 'p0000000000', 'published', 'adult_themes', ?)").run(NOWMS - 9 * DAY);
};

test('the daily job writes the figures once, repeats safely, and the stats page shows counts with a last-updated day', async () => {
  const e = env(); seedYear(e, { decisions: 12, appealsDecided: 12 });
  await cron(e, '17 3 * * *');
  const metric = (m) => rowsOf(e, 'SELECT SUM(n) AS n FROM daily_counts WHERE metric = ?', m)[0].n;
  assert.equal(metric('reports'), 12); assert.equal(metric('handled'), 12); assert.equal(metric('upheld'), 3); assert.equal(metric('dismissed'), 9);
  const before = JSON.stringify(rowsOf(e, 'SELECT * FROM daily_counts ORDER BY day, metric'));
  await cron(e, '17 3 * * *');
  assert.equal(JSON.stringify(rowsOf(e, 'SELECT * FROM daily_counts ORDER BY day, metric')), before, 'a second run changes nothing');
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM daily_counts WHERE metric = 'ran'"), 1);
  const page = await text(e, '/stats');
  assert.match(page, /The last 52 weeks/);
  assert.match(page, /Daily figures last updated \d{4}-\d\d-\d\d \(UTC\)/);
  assert.match(plain(page), /Appeals upheld, of those decided\s+25%/);
  assert.match(plain(page), /Nine in ten decisions made within\s+\d+ (hours|days?)/);
  assert.match(page, /role="img" aria-label="Reports received in each of the last 52 weeks, oldest first: (0, ){51}12|oldest first: [0-9, ]+12/);
  assert.equal((page.match(/<h1[\s>]/g) || []).length, 1);
});

test('stats show no per-reviewer figure, and small numbers are not shown as numbers', async () => {
  const e = env(); seedYear(e, { decisions: 4, appealsDecided: 3 });
  await cron(e, '17 3 * * *');
  const page = await text(e, '/stats');
  const words = plain(page);
  assert.match(words, /Too few to say/);
  assert.match(words, /Fewer than 10 decisions in the last 90 days, so no figure is shown/);
  assert.match(words, /Fewer than 10 appeals decided/);
  assert.match(words, /Reviewers active in the last 30 days\s+fewer than 10/);
  for (const name of ['Sam-B', 'Owner-Test', 'sam-b']) assert.ok(!page.replace(/github\.com\/neil-bh\/guardiansupportblock/g, '').toLowerCase().includes(name.toLowerCase()), name);
  assert.doesNotMatch(words, /leaderboard|top contributor|reviewer of the month|fastest/i);
});

test('the stats page works before the daily figures exist and on a database without the table', async () => {
  const e = env();
  const page = await text(e, '/stats');
  assert.match(page, /The daily figures have not been written yet/);
  e.DB.raw.exec('DROP TABLE daily_counts');
  const again = await get(env(), '/stats'); assert.equal(again.status, 200);
  const noTable = env(); noTable.DB.raw.exec('DROP TABLE daily_counts');
  const res = await get(noTable, '/stats');
  assert.equal(res.status, 200); assert.doesNotMatch(await res.text(), /undefined|NaN/);
});

// ---------- 6. Review fixes: cheap reads, incident end time, wait times, few reviewers, feed author, cron routing ----------
const withCaches = async (fn) => {
  const store = new Map();
  globalThis.caches = { default: { match: async (k) => { const v = store.get(k.url); return v ? v.clone() : undefined; }, put: async (k, v) => { store.set(k.url, v); }, delete: async () => true } };
  try { await fn(); } finally { delete globalThis.caches; }
};
const spy = (e) => {
  const log = { queries: [], rows: 0 };
  const real = e.DB.prepare.bind(e.DB);
  e.DB.prepare = (q) => {
    const wrap = (st, args) => ({
      bind: (...a) => wrap(real(q).bind(...a), a),
      run: () => st.run(), first: async () => { log.queries.push({ q, args }); const r = await st.first(); log.rows += r ? 1 : 0; return r; },
      all: async () => { log.queries.push({ q, args }); const r = await st.all(); log.rows += r.results.length; return r; } });
    return wrap(real(q), []);
  };
  return log;
};
const seedWeek = (e) => {
  const ins = e.DB.raw.prepare("INSERT INTO probes (ts, component, state, ms, code) VALUES (?, ?, 'up', 5, 200)");
  const dayIns = e.DB.raw.prepare("INSERT OR REPLACE INTO probe_days (day, component, up, degraded, down) VALUES (?, ?, ?, 0, 0)");
  const slot0 = NOWMS - (NOWMS % 300000);
  e.DB.raw.exec('BEGIN');
  for (const c of ['website', 'api', 'list', 'reports']) {
    for (let i = 0; i < 8 * 288; i++) ins.run(slot0 - i * 300000, c);
    for (let d = 0; d < 90; d++) dayIns.run(new Date(NOWMS - d * DAY).toISOString().slice(0, 10), c, 288);
  }
  e.DB.raw.exec('COMMIT');
};

test('reading the status with 8 days of checks reads a bounded number of rows and never scans the raw checks', async () => {
  const e = env(); seedWeek(e);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM probes'), 8 * 288 * 4);
  const log = spy(e);
  const data = await (await import('../src/status.mjs')).loadStatus(e, NOWMS);
  assert.ok(data.components.every((c) => c.state === 'up'));
  assert.ok(log.rows <= 90 * 4 + 4 + 10, 'rows read: ' + log.rows);
  for (const { q, args } of log.queries) {
    const plan = e.DB.raw.prepare('EXPLAIN QUERY PLAN ' + q).all(...args).map((r) => r.detail).join(' | ');
    assert.doesNotMatch(plan, /SCAN (probes|probe_days)\b(?! USING)/, q + ' -> ' + plan);
  }
});

test('the status is remembered for a minute: a second page, the history and the feed ask the database nothing', async () => {
  await withCaches(async () => {
    const e = env(); seedWeek(e);
    const log = spy(e);
    await get(e, '/status');
    const first = log.queries.length;
    assert.ok(first > 0);
    await get(e, '/status'); await get(e, '/api/v1/status/history', { accept: 'application/json' }); await get(e, '/status.atom', { accept: '*/*' });
    assert.equal(log.queries.filter((x) => /probe/.test(x.q)).length, first - log.queries.slice(0, first).filter((x) => !/probe/.test(x.q)).length, 'no more probe reads after the first page');
  });
});

test('the five-minute check adds to today once per slot, and the daily roll-up of a past day does not count it twice', async () => {
  const e = env();
  const slot = Math.floor((NOWMS - 12 * DAY) / DAY) * DAY + 12 * 3600000;
  await cron(e, CHECKS, slot); await cron(e, CHECKS, slot); await cron(e, CHECKS, slot + 300000);
  const d = new Date(slot).toISOString().slice(0, 10);
  assert.deepEqual({ ...e.DB.raw.prepare("SELECT up, degraded, down FROM probe_days WHERE day = ? AND component = 'api'").get(d) }, { up: 2, degraded: 0, down: 0 });
  await cron(e, '17 3 * * *');
  assert.deepEqual({ ...e.DB.raw.prepare("SELECT up, degraded, down FROM probe_days WHERE day = ? AND component = 'api'").get(d) }, { up: 2, degraded: 0, down: 0 }, 'rolled up, not doubled');
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM probes WHERE ts < ' + (NOWMS - 7 * DAY)), 0);
});

test('migration 0010 and schema.sql both index the checks by time', () => {
  for (const f of ['migrations/0010_status_stats.sql', 'schema.sql']) assert.match(sql(f), /CREATE INDEX IF NOT EXISTS probes_ts ON probes \(ts\)/, f);
});

test('updating an already resolved note keeps when it ended', async () => {
  const e = env(); const c = await ownerCookie(e);
  const made = await (await note(e, c, 'post', { title: 'Slow', state: 'investigating' })).json();
  await note(e, c, 'update', { id: made.id, state: 'resolved' });
  e.DB.raw.prepare('UPDATE incidents SET ended = 12345 WHERE id = ?').run(made.id);
  await note(e, c, 'update', { id: made.id, state: 'resolved', title: 'Slow, fixed' });
  assert.equal(e.DB.raw.prepare('SELECT ended FROM incidents WHERE id = ?').get(made.id).ended, 12345);
});

test('a wait is measured from the report that led to this decision, not an older one', async () => {
  const e = env();
  const H = 3600000, t0 = NOWMS - 30 * DAY;
  const rep = e.DB.raw.prepare("INSERT INTO concerns (user_hash, type, id, category, vote, ip_hash, ts, first_ts) VALUES (?, 'video', ?, 'violence_horror', 1, 'h', ?, ?)");
  const aud = e.DB.raw.prepare("INSERT INTO audit (ts, actor, action, type, id, category) VALUES (?, ?, ?, 'video', ?, 'violence_horror')");
  for (let i = 0; i < 12; i++) {
    const id = 'w' + String(i).padStart(10, '0');
    rep.run('u1' + i, id, t0, t0);                         // first report, decided 2 hours later
    aud.run(t0 + 2 * H, ['A', 'B', 'C'][i % 3], 'approve', id);
    rep.run('u2' + i, id, t0 + 100 * H, t0 + 100 * H);     // a later report, decided 101 hours after the first, 1 hour after this one
    aud.run(t0 + 101 * H, ['A', 'B', 'C'][i % 3], 'clear', id);
  }
  const { extras } = await import('../src/stats.mjs');
  const y = (await extras(e, NOWMS)).year;
  assert.equal(y.wait.n, 24);
  assert.equal(y.wait.p90Hours, 2, 'the slowest tenth is 2 hours, not 101');
  assert.equal(y.wait.medianHours, 1);
});

test('with fewer than 3 people deciding, the weekly decisions chart and the wait figures are not shown', async () => {
  const e = env(); seedYear(e, { decisions: 12 });
  e.DB.raw.prepare("UPDATE audit SET actor = CASE WHEN actor = 'Alex-C' THEN 'Sam-B' ELSE actor END").run();
  await cron(e, '17 3 * * *');
  const page = await text(e, '/stats'), words = plain(page);
  assert.match(words, /Not shown while few people review, so no one person's activity can be read off\./);
  assert.doesNotMatch(words, /Nine in ten decisions made within\s+\d+ (hours|days?)/);
  assert.doesNotMatch(page, /Decisions made in each of the last/);
  assert.match(words, /decisions by reviewers/);
  assert.ok(!page.toLowerCase().includes('alex-c') && !page.toLowerCase().includes('sam-b'));
});

test('the Atom feed names an author at feed level', async () => {
  const e = env(); await cron(e, CHECKS);
  const atom = await (await get(e, '/status.atom', { accept: '*/*' })).text();
  assert.match(atom, /<\/id><author><name>GuardianSupportBlock<\/name><\/author><updated>/);
});

test('scheduled(): any */5 string checks, only the daily string tidies, anything else does nothing', async () => {
  const e = env();
  e.DB.raw.prepare("INSERT INTO rate VALUES ('2000-01-01', 'u:x', 1)").run();
  await cron(e, '*/5 * * * *'); assert.equal(count(e, 'SELECT COUNT(*) AS n FROM probes'), 4);
  const e2 = env(); await cron(e2, '*/5 0-23 * * *'); assert.equal(count(e2, 'SELECT COUNT(*) AS n FROM probes'), 4);
  const quiet = console.error; let said = '';
  console.error = (m) => { said += m; };
  try { for (const odd of ['0 4 * * *', '', undefined]) await cron(e, odd); } finally { console.error = quiet; }
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM rate'), 1, 'nothing was tidied');
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM probes'), 4, 'no further checks');
  assert.match(said, /unknown cron/);
  await cron(e, '17 3 * * *'); assert.equal(count(e, 'SELECT COUNT(*) AS n FROM rate'), 0, 'the daily string tidies');
});

// ---------- the reference's examples, its links, and the guide's Errors table ----------
// A small JSON Schema check, enough for this API's description: type, const, enum, pattern, bounds, required, properties,
// items, additionalProperties, allOf and oneOf. $ref is followed inside the document.
function valid(doc, schema, v, where = '$') {
  const fail = (why) => { throw new Error(where + ': ' + why); };
  if (schema.$ref) return valid(doc, doc.components.schemas[schema.$ref.split('/').pop()], v, where);
  if (schema.allOf) { for (const s of schema.allOf) valid(doc, s, v, where); }
  if (schema.oneOf) {
    const hits = schema.oneOf.filter((s) => { try { valid(doc, s, v, where); return true; } catch (e) { return false; } });
    if (!hits.length) fail('matches none of oneOf');
  }
  if (schema.const !== undefined && v !== schema.const) fail('const');
  if (schema.enum && !schema.enum.includes(v)) fail('enum ' + JSON.stringify(v));
  const types = [].concat(schema.type || []);
  const is = (t) => (t === 'null' ? v === null : t === 'array' ? Array.isArray(v) : t === 'object' ? v !== null && typeof v === 'object' && !Array.isArray(v) : t === 'integer' ? Number.isInteger(v) : t === 'number' ? typeof v === 'number' : typeof v === t);
  if (types.length && !types.some(is)) fail('type ' + types.join('|') + ' for ' + JSON.stringify(v));
  if (typeof v === 'string') {
    if (schema.pattern && !new RegExp(schema.pattern).test(v)) fail('pattern');
    if (schema.maxLength !== undefined && v.length > schema.maxLength) fail('maxLength');
    if (schema.minLength !== undefined && v.length < schema.minLength) fail('minLength');
  }
  if (typeof v === 'number' && schema.minimum !== undefined && v < schema.minimum) fail('minimum');
  if (Array.isArray(v)) {
    if (schema.minItems !== undefined && v.length < schema.minItems) fail('minItems');
    if (schema.maxItems !== undefined && v.length > schema.maxItems) fail('maxItems');
    if (schema.items) v.forEach((x, i) => valid(doc, schema.items, x, where + '[' + i + ']'));
  }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of schema.required || []) if (!(k in v)) fail('missing ' + k);
    for (const [k, x] of Object.entries(v)) {
      if (schema.properties && schema.properties[k]) valid(doc, schema.properties[k], x, where + '.' + k);
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') valid(doc, schema.additionalProperties, x, where + '.' + k);
    }
  }
}

test('every example request and response in the OpenAPI description is valid JSON that fits its schema', async () => {
  const doc = await (await get(env({ PUBLIC_DISPUTES: '1' }), '/api/v1/openapi.json', { accept: 'application/json' })).json();
  let seen = 0;
  for (const [path, methods] of Object.entries(doc.paths)) for (const [verb, op] of Object.entries(methods)) {
    const sent = op.requestBody && op.requestBody.content['application/json'];
    if (sent) {
      const values = sent.examples ? Object.values(sent.examples).map((e) => e.value) : [sent.example];
      assert.ok(values.length && values.every((x) => x !== undefined), verb + ' ' + path + ' has an example request');
      for (const x of values) { valid(doc, sent.schema, JSON.parse(JSON.stringify(x))); seen++; }
    }
    for (const [code, r] of Object.entries(op.responses)) for (const [type, m] of Object.entries(r.content || {})) {
      if (m.example === undefined) { assert.ok(!/^2/.test(code) || /atom|openapi/.test(path + type) || type === 'text/csv', verb + ' ' + path + ' ' + code + ' has no example'); continue; }
      if (type === 'application/json') { valid(doc, m.schema, JSON.parse(JSON.stringify(m.example)), verb + ' ' + path + ' ' + code); seen++; }
    }
  }
  assert.ok(seen >= 25, 'checked ' + seen + ' examples');
});

test('the reference shows an example request and an example response under each endpoint, and every schema link has its target', async () => {
  const e = env({ PUBLIC_DISPUTES: '1' });
  const doc = await (await get(e, '/api/v1/openapi.json', { accept: 'application/json' })).json();
  const body = await text(e, '/api-docs/reference');
  const cards = body.split('<section class="endpoint" id="').slice(1).filter((c) => !c.startsWith('schema-'));
  assert.equal(cards.length, Object.values(doc.paths).reduce((n, m) => n + Object.keys(m).length, 0));
  for (const card of cards) assert.ok(card.includes('<h4>Example request</h4>'), 'example request: ' + card.slice(0, 40));
  const withExample = Object.values(doc.paths).flatMap((m) => Object.values(m)).filter((op) => Object.entries(op.responses).some(([c, r]) => /^2/.test(c) && Object.values(r.content || {}).some((x) => x.example !== undefined))).length;
  assert.ok(withExample >= 13 && body.split('<h4>Example response</h4>').length - 1 === withExample, 'example responses: ' + withExample);
  // a response example is the JSON the description carries, shown as it is
  const status = body.slice(body.indexOf('id="status"'));
  assert.ok(status.includes('&quot;list&quot;: {'), 'the status example is shown');
  const ids = new Set([...body.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const links = [...body.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  assert.ok(links.filter((l) => l.startsWith('schema-')).length >= 20, 'schema links are there');
  for (const l of links) assert.ok(ids.has(l), 'anchor exists: #' + l);
  assert.ok(body.includes('<a href="#schema-ReportAccepted">ReportAccepted</a>'));
  assert.ok(body.includes('<a href="#schema-SingleReport">SingleReport</a> or <a href="#schema-BatchReport">BatchReport</a>'));
});

test('the contents sit beside the page on the guide and the reference, as a labelled nav, and no paragraph there runs long', async () => {
  const e = env({ PUBLIC_DISPUTES: '1' });
  for (const path of ['/api-docs', '/api-docs/reference']) {
    const body = await text(e, path);
    assert.ok(body.includes('<div class="docs-cols"><nav class="docs-nav"'), path);
    assert.equal((body.match(/<nav class="toc" aria-label="On this page">/g) || []).length, 1, path);
    for (const p of body.matchAll(/<p(?: [^>]*)?>(.*?)<\/p>/gs)) assert.ok(p[1].replace(/<[^>]+>/g, '').length <= 420, path + ' long paragraph: ' + p[1].slice(0, 60));
  }
  const css = await text(e, '/assets/style.css');
  assert.match(css, /@media \(min-width: 72rem\) \{[^@]*\.docs-cols > \.toc \{[^}]*position: sticky; top: 1rem/);
  const guide = await text(e, '/api-docs');
  const order = ['conventions', 'authentication', 'errors', 'limits'].map((id) => guide.indexOf('<li><a href="#' + id + '">'));
  assert.ok(order.every((n, i) => n > 0 && (i === 0 || n > order[i - 1])), 'On this page lists Conventions, Authentication, Errors, Rate limits in order');
  for (const say of ['Public calls', 'Reviewer area', 'Owner area', 'Sign in with GitHub at']) assert.ok(guide.includes(say), say);
});

test('the guide\'s Errors table names every error string the handlers can send, and each one is a real string', async () => {
  const guide = await text(env(), '/api-docs');
  const table = guide.slice(guide.indexOf('<h2 id="errors">'), guide.indexOf('<h2 id="limits">'));
  const named = new Set([...table.matchAll(/<code>([a-z][a-z ]+)<\/code>/g)].map((m) => m[1]));
  const found = new Set();
  for (const f of ['report.mjs', 'backup.mjs', 'common.mjs', 'worker.mjs']) for (const m of sql('src/' + f).matchAll(/error: '([^']+)'/g)) found.add(m[1]);
  found.add('not from this site');   // the reviewer pages (src/admin.mjs), in the same refusal
  assert.ok(found.size >= 30, 'found ' + found.size + ' error strings');
  assert.deepEqual([...found].filter((x) => !named.has(x)), [], 'in a handler, missing from the Errors table');
  const code = (f) => sql('src/' + f);
  const real = [...named].filter((x) => !/^(bad json|retry|slow down)$/.test(x) && x.split(' ').length < 6);
  for (const x of ['bad json', 'slow down', 'https only', 'method not allowed', 'server error', 'not configured', 'backups are full', 'recently decided', 'already open']) assert.ok(named.has(x), x);
  for (const x of real.filter((n) => n.includes(' '))) {
    assert.ok(['report.mjs', 'backup.mjs', 'common.mjs', 'worker.mjs', 'admin.mjs'].some((f) => code(f).includes("'" + x + "'")), 'a string the table names but no handler sends: ' + x);
  }
  assert.match(table, /<th scope="row" class="n">429<\/th>/);
  assert.ok(table.includes('Retry-After') && table.includes('{"error":"slow down","retryAfter":3600,"limit":"reports_network"}') || table.includes('&quot;retryAfter&quot;:3600'));
});
