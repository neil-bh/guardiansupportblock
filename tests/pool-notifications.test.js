// SPDX-License-Identifier: AGPL-3.0-only
// Phase 4: the signed-in header (account menu and bell, rendered on the server), the page after a GitHub sign-in, and the
// notification system (computed items, owner announcements, per-person read and dismissed state).
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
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
const FILES = ['schema.sql', 'migrations/0002_subjects.sql', 'migrations/after/0003_drop_v1.sql', 'migrations/0004_review.sql', 'migrations/0005_round2.sql', 'migrations/0006_round3.sql', 'migrations/0007_github.sql'];
function fresh(files = [...FILES, 'migrations/0008_notifications.sql']) {
  const db = new DatabaseSync(':memory:');
  for (const f of files) db.exec(sql(f));
  return d1(db);
}
const base = { SALT: 'a-test-salt-of-24-chars!', ADMIN_TOKEN: 'admin-secret', GSB_ITERATIONS: '10000' };
const env = (over = {}) => ({ DB: fresh(), ...base, ...gh.GH, ...over });
const auth = { authorization: 'Bearer admin-secret' };
const mine = { 'x-gsb': '1' };
const load = () => import('../src/worker.mjs');
const call = async (e, method, path, body, headers = {}) => (await load()).default.fetch(new Request('https://pool.test' + path, {
  method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), e, {});
const page = (e, path, cookie, headers = {}) => call(e, 'GET', path, undefined, { accept: 'text/html', ...(cookie ? { cookie } : {}), ...headers });
const api = (e, cookie, method, path, body, extra = {}) => call(e, method, path, body, { ...mine, cookie, ...extra });
const count = (e, q, ...a) => e.DB.raw.prepare(q).get(...a).n;
const OWNER = { id: 1001, login: 'Owner-Test' }, SAM = { id: 2001, login: 'Sam-B' }, ANN = { id: 2002, login: 'Ann-C' };
let ips = 0;
const fromIp = () => '30.' + Math.floor(++ips / 250) + '.' + (ips % 250) + '.1';
const sign = (e, person, opts) => gh.signIn(call, e, person, opts);
async function ownerCookie(e) { const r = await sign(e, OWNER, { ip: fromIp() }); assert.ok(r.session); return r.session; }
async function reviewer(e, person = SAM) {
  const made = await (await call(e, 'POST', '/admin/moderators/create', { username: person.login }, auth)).json();
  const r = await sign(e, person, { query: new URL(made.link).search, ip: fromIp() });
  assert.ok(r.session); return { cookie: r.session, id: made.id };
}
const NOW = Date.now(), DAY = 86400000;
const audit = (e, ts, actor, action, type, id) => e.DB.raw.prepare('INSERT INTO audit (ts, actor, action, type, id) VALUES (?, ?, ?, ?, ?)').run(ts, actor, action, type, id);
const UC = (c) => 'UC' + c.repeat(22), V = (c) => c.repeat(11);
const items = async (e, cookie, q = '') => (await (await api(e, cookie, 'GET', '/admin/notifications' + q)).json());
const post = (e, cookie, path, body) => api(e, cookie, 'POST', '/admin/notifications/' + path, body);
const bellOf = (html) => { const m = html.match(/<a class="bell"[^>]*aria-label="Notifications(?:, (\d+) unread)?"/); return m ? Number(m[1] || 0) : null; };

test.after(() => gh.restore());

// ---------- 1. after sign-in ----------
test('the page after a GitHub sign-in carries the next page, goes there at once, and its CSP lets only our own script run', async () => {
  const e = env();
  const flow = await gh.begin(call, e, '?next=/moderate/notifications', { 'cf-connecting-ip': '9.9.9.9' });
  const out = await gh.finish(call, e, flow, gh.mint(OWNER));
  const body = await out.res.text();
  assert.equal(out.res.status, 200);
  assert.match(body, /<body data-next="\/moderate\/notifications">/);
  assert.match(body, /<script src="\/assets\/continue\.js"><\/script>/);
  assert.match(body, /http-equiv="refresh" content="0;url=\/moderate\/notifications"/, 'a meta refresh is the fallback');
  assert.match(out.res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.doesNotMatch(body, /style=|onclick|<script>[^<]/);
  const js = await (await page(e, '/assets/continue.js')).text();
  new vm.Script(js);
  // Run it: only a local path is followed.
  const run = (next) => { let to = null; vm.runInNewContext(js, { document: { body: { getAttribute: () => next } }, location: { replace: (u) => { to = u; } } }); return to; };
  assert.equal(run('/moderate'), '/moderate');
  assert.equal(run('//evil.example/x'), null);
  assert.equal(run('https://evil.example/'), null);
  assert.equal(run('javascript:alert(1)'), null);
});

test('the landing page shows the account menu in its very first answer, for the owner and for a reviewer', async () => {
  const e = env();
  const oc = await ownerCookie(e), rv = await reviewer(e);
  for (const [cookie, role, login] of [[oc, 'Owner', 'owner-test'], [rv.cookie, 'Reviewer', 'sam-b']]) {
    for (const path of ['/moderate', '/', '/moderators/handbook', '/moderate/notifications', '/moderate/account']) {
      const res = await page(e, path, cookie);
      const html = await res.text();
      assert.equal(res.status, 200, path);
      assert.match(html, /<button type="button" class="avbtn" id="avbtn"[^>]*aria-expanded="false"/, path + ': the avatar button is in the first answer');
      assert.ok(html.includes('<strong class="avname">' + login + '</strong>'), path + ' names the GitHub login');
      assert.match(html, new RegExp('class="avrole (owner|rev)">' + role + '<'), path + ' role chip');
      assert.doesNotMatch(html, /id="signin"/, path + ': no "Sign in" link once signed in');
      assert.match(res.headers.get('cache-control'), /no-store/, path + ': a personal page is never shared-cached');
    }
  }
  // Signed out: the sign-in link, no menu, and a public page stays cacheable.
  const anon = await page(e, '/');
  const html = await anon.text();
  assert.match(html, /id="signin"[^>]*>Sign in</);
  assert.doesNotMatch(html, /Reviewer sign/i, 'the header link is plain "Sign in"');
  assert.doesNotMatch(html, /avbtn|class="bell"/);
  assert.match(anon.headers.get('cache-control'), /public/);
  // A bearer token is not a browser session: the header does not show a menu for it.
  const tok = await call(e, 'GET', '/', undefined, { accept: 'text/html', ...auth });
  assert.doesNotMatch(await tok.text(), /avbtn/);
  // The error page also knows who you are.
  const nf = await page(e, '/no-such-page', oc);
  assert.equal(nf.status, 404);
  assert.match(await nf.text(), /id="avbtn"/);
});

// ---------- 2. the menu ----------
test('the account menu has the rows, owner-only Reviewers, accessible markup, a deterministic avatar and no inline style', async () => {
  const e = env();
  const oc = await ownerCookie(e), rv = await reviewer(e);
  const o = await (await page(e, '/moderate', oc)).text(), r = await (await page(e, '/moderate', rv.cookie)).text();
  for (const html of [o, r]) {
    const menu = html.slice(html.indexOf('id="avmenu"'), html.indexOf('</header>'));
    for (const say of ['Signed in as', 'My reviewer profile', 'href="/moderate/account"', 'Notifications', 'href="/moderate#history"', 'History', 'Help and handbook', 'href="/moderators/handbook"', 'Sign out']) assert.ok(menu.includes(say), say);
    assert.match(html, /id="avbtn"[^>]*aria-haspopup="menu"[^>]*aria-controls="avmenu"/);
    assert.match(html, /id="avmenu" role="menu" aria-label="Account" hidden/);
    assert.ok((menu.match(/role="menuitem"/g) || []).length >= 6);
    assert.doesNotMatch(html, /<[^>]+ style=/, 'the content security policy forbids inline style');
    assert.match(menu, /<img class="avimg" src="https:\/\/avatars\.githubusercontent\.com\/u\/\d+\?s=64" alt="[^"]+" width="\d+" height="\d+" referrerpolicy="no-referrer" loading="lazy"/, 'the GitHub picture is derived from the numeric id');
    assert.match(menu, /<span class="avtxt" aria-hidden="true">[A-Z?]{1,2}<\/span>/, 'initials stay underneath as the fallback');
  }
  assert.match(o, /href="\/moderate\/moderators"/, 'the owner sees Reviewers');
  assert.doesNotMatch(r, /href="\/moderate\/moderators"/, 'a reviewer does not');
  const { initials, hue } = await import('../src/header.mjs');
  assert.equal(initials('sam-b'), 'SB'); assert.equal(initials('owner-test'), 'OT'); assert.equal(initials('octocat'), 'OC'); assert.equal(initials(''), '?');
  assert.equal(hue('sam-b'), hue('sam-b')); assert.ok(hue('sam-b') >= 0 && hue('sam-b') < 12);
  assert.match(r, /avatar hue\d+/);
  // The behaviour is in the one site script: Esc, outside click, focus, arrow keys, sign out.
  const js = await (await page(e, '/assets/site.js')).text();
  new vm.Script(js);
  for (const say of ["ev.key === 'Escape'", 'btn.focus()', "'ArrowDown'", 'aria-expanded', '/admin/logout']) assert.ok(js.includes(say), say);
  const css = await (await page(e, '/assets/style.css')).text();
  assert.match(css, /\.avatar\.hue11 \{/); assert.match(css, /header\.top \.hdr-end \.avmenu \{/);
  assert.doesNotMatch(css, /\.pmenu/, 'the old menu styles are gone');
});

// ---------- 3 and 4. the review home ----------
test('the welcome block fills the row, and the weekly panel is gone from the review home', async () => {
  const css = await (await page(env(), '/assets/style.css')).text();
  assert.match(css, /\.mod \.welcome \{[^}]*width: 100%; max-width: none/);
  assert.doesNotMatch(css, /\.mod \.welcome \{[^}]*max-width: 40rem/);
  const html = await (await page(env(), '/moderate')).text();
  assert.doesNotMatch(html, /chalerts|listed by reviewers this week/);
  assert.match(html, /id="notestrip"[^>]*hidden/);
  const { MODERATE_JS } = await import('../src/moderate.mjs');
  new vm.Script(MODERATE_JS);
  assert.match(MODERATE_JS, /\/admin\/notifications\?top=1/);
  assert.doesNotMatch(MODERATE_JS, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(/);
});

// ---------- 5. computed notifications ----------
test('computed items: the week\'s listings, the queue, appeals and applications (owner), overturned decisions (reviewer)', async () => {
  const e = env();
  const oc = await ownerCookie(e), rv = await reviewer(e);
  // Nothing yet: nothing to say.
  assert.deepEqual((await items(e, rv.cookie)).items, []);
  audit(e, NOW - DAY, 'sam-b', 'approve', 'channel', UC('a')); audit(e, NOW - 2 * DAY, 'sam-b', 'approve', 'channel', UC('b'));
  audit(e, NOW - DAY, 'sam-b', 'relist', 'video', V('c')); audit(e, NOW - DAY, 'owner-test', 'approve', 'video', V('d')); audit(e, NOW - DAY, 'owner-test', 'approve', 'video', V('e'));
  audit(e, NOW - 9 * DAY, 'sam-b', 'approve', 'channel', UC('z'));      // too old
  const weekly = (await items(e, rv.cookie)).items.find((i) => i.kind === 'weekly');
  assert.equal(weekly.title, '2 channels and 3 videos were listed this week');
  assert.equal(weekly.details, undefined, 'a reviewer is not shown the owner\'s second-look list');
  const ow = (await items(e, oc)).items.find((i) => i.kind === 'weekly');
  assert.equal(ow.details.length, 2, 'the owner sees the channels others listed'); assert.ok(ow.details.every((d) => d.by === 'sam-b'));
  // The queue.
  e.DB.raw.prepare("INSERT INTO concerns (user_hash, type, id, category, vote, ip_hash, ts) VALUES ('u1', 'channel', ?, 'violence_horror', 1, 'ip1', ?)").run(UC('q'), NOW);
  const q = (await items(e, rv.cookie, '?x=1')).items.find((i) => i.kind === 'queue');
  assert.match(q.title, /^1 report is waiting for a decision$/);
  // Appeals and applications are the owner's.
  e.DB.raw.prepare("INSERT INTO disputes (type, id, contact, grounds, ts) VALUES ('channel', ?, '', 'it is fine', ?)").run(UC('a'), NOW);
  e.DB.raw.prepare("INSERT INTO applications (username, display_name, reason, contact, created, adult, github_id, github_login) VALUES ('ann-c', 'ann-c', 'I would like to help.', '', ?, 1, 2002, 'ann-c')").run(NOW);
  const kinds = (list) => list.map((i) => i.kind);
  assert.ok(kinds((await items(e, oc)).items).includes('appeals') && kinds((await items(e, oc)).items).includes('applications'));
  assert.ok(!kinds((await items(e, rv.cookie)).items).includes('appeals') && !kinds((await items(e, rv.cookie)).items).includes('applications'));
  assert.match((await items(e, oc)).items.find((i) => i.kind === 'appeals').title, /^1 appeal waiting$/);
  // A reviewer's decision that someone else then changed.
  audit(e, NOW - 3 * DAY, 'sam-b', 'approve', 'channel', UC('f')); audit(e, NOW - 2 * DAY, 'owner-test', 'clear', 'channel', UC('f'));
  audit(e, NOW - 3 * DAY, 'sam-b', 'approve', 'channel', UC('g')); audit(e, NOW - 2 * DAY, 'ann-c', 'approve', 'channel', UC('g'));   // agreed with: not overturned
  const ov = (await items(e, rv.cookie)).items.find((i) => i.kind === 'overturned');
  assert.equal(ov.title, '1 decision of yours was changed this week');
  assert.ok(!(await items(e, oc)).items.some((i) => i.kind === 'overturned'), 'the owner has no such item');
});

// ---------- 6. read and dismissed ----------
test('read and dismissed are kept per person on the server, need the x-gsb header and our own origin, and lower the bell', async () => {
  const e = env();
  const oc = await ownerCookie(e), a = await reviewer(e, SAM), b = await reviewer(e, ANN);
  audit(e, NOW - DAY, 'x', 'approve', 'channel', UC('a'));
  const before = await items(e, a.cookie);
  assert.equal(before.unread, 1);
  assert.equal(bellOf(await (await page(e, '/', a.cookie)).text()), 1, 'the bell in the header shows the count');
  const key = before.items[0].key;
  // Refused without the header, from another origin, and with no session.
  assert.equal((await call(e, 'POST', '/admin/notifications/dismiss', { key }, { cookie: a.cookie })).status, 403);
  assert.equal((await api(e, a.cookie, 'POST', '/admin/notifications/dismiss', { key }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call(e, 'POST', '/admin/notifications/dismiss', { key }, mine)).status, 401);
  assert.equal((await call(e, 'GET', '/admin/notifications')).status, 401);
  assert.equal((await post(e, a.cookie, 'dismiss', { key: 'not a key' })).status, 400);
  // Read: still listed, no longer unread.
  assert.equal((await (await post(e, a.cookie, 'read', { key })).json()).unread, 0);
  const afterRead = await items(e, a.cookie);
  assert.equal(afterRead.items[0].read, true); assert.equal(bellOf(await (await page(e, '/', a.cookie)).text()), 0);
  assert.equal((await items(e, b.cookie)).unread, 1, 'someone else is unaffected');
  // Dismiss: gone for this person only; a read mark never undoes a dismissal.
  await post(e, a.cookie, 'dismiss', { key });
  await post(e, a.cookie, 'read', { key });
  assert.deepEqual((await items(e, a.cookie)).items, []);
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM notification_state WHERE who = ? AND state = 'dismissed'", 'm:' + a.id), 1);
  assert.equal((await items(e, b.cookie)).items.length, 1);
  assert.equal((await items(e, oc)).items.length, 1);
  // Mark all read.
  assert.equal((await (await post(e, b.cookie, 'read', { all: true })).json()).unread, 0);
  // State is keyed by the reviewer's id, not their name.
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM notification_state WHERE who LIKE 'm:%'"), 2);
  // Capped: a person keeps at most 300 rows.
  for (let i = 0; i < 320; i++) e.DB.raw.prepare("INSERT OR REPLACE INTO notification_state (who, nkey, state, ts) VALUES (?, ?, 'read', ?)").run('m:' + a.id, 'x:' + i, NOW - 1000 + i);
  await post(e, a.cookie, 'dismiss', { key: 'queue:2026-01-01' });
  assert.ok(count(e, 'SELECT COUNT(*) AS n FROM notification_state WHERE who = ?', 'm:' + a.id) <= 300);
});

// ---------- 7. announcements ----------
test('announcements: only the owner posts, plain text with limits, shown to every reviewer, expiring, escaped everywhere', async () => {
  const e = env();
  const oc = await ownerCookie(e), rv = await reviewer(e);
  assert.equal((await post(e, rv.cookie, 'post', { title: 'Hi', text: 'There' })).status, 403, 'a reviewer cannot post');
  assert.equal((await post(e, rv.cookie, 'remove', { id: 1 })).status, 403);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM announcements'), 0);
  const evil = '<script>alert(1)</script> & "quotes" <img src=x onerror=alert(2)>';
  assert.equal((await post(e, oc, 'post', { title: '<b>Rota</b>', text: evil, expiresDays: 7 })).status, 200);
  assert.equal((await post(e, oc, 'post', { title: '', text: 'x' })).status, 400);
  assert.equal((await post(e, oc, 'post', { title: 'x'.repeat(81), text: 'x' })).status, 400);
  assert.equal((await post(e, oc, 'post', { title: 'ok', text: 'x'.repeat(281) })).status, 400);
  assert.equal((await post(e, oc, 'post', { title: 'ok', text: 'x'.repeat(280) , expiresDays: 5 })).status, 400, 'only the offered expiry choices');
  assert.equal((await post(e, oc, 'post', { title: 'ok', text: 'a\u0000b' })).status, 400);
  assert.equal((await post(e, oc, 'post', { title: 'No end', text: 'x'.repeat(280) })).status, 200);
  const seen = await items(e, rv.cookie);
  assert.equal(seen.items.length, 2); assert.equal(seen.items[0].kind, 'announcement'); assert.equal(seen.canPost, false);
  assert.equal(seen.items.find((i) => i.title === '<b>Rota</b>').text, evil, 'the API gives the plain text as it was posted');
  assert.equal(seen.unread, 2);
  // On the page it is escaped: no tag survives.
  const html = await (await page(e, '/moderate/notifications', rv.cookie)).text();
  assert.ok(html.includes('&lt;b&gt;Rota&lt;/b&gt;') && html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;'));
  assert.doesNotMatch(html, /<script>alert|<img src=x|<b>Rota/);
  assert.equal(bellOf(html), 2);
  assert.doesNotMatch(html, /id="post-form"/, 'a reviewer is not shown the form');
  assert.match(await (await page(e, '/moderate/notifications', oc)).text(), /id="post-form"[\s\S]*maxlength="280"/);
  // The strip shows the top item.
  assert.equal((await items(e, rv.cookie, '?top=1')).items.length, 1);
  // Expired ones are not shown, and the daily tidy removes them.
  e.DB.raw.prepare('UPDATE announcements SET expires = ? WHERE title = ?').run(NOW - 1000, '<b>Rota</b>');
  assert.equal((await items(e, rv.cookie)).items.length, 1);
  const w = (await load());
  await w.prune(e, NOW);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM announcements'), 1);
  // The owner removes one for everyone; the audit log says so.
  const id = e.DB.raw.prepare('SELECT id FROM announcements').get().id;
  assert.equal((await post(e, oc, 'remove', { id })).status, 200);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM announcements'), 0);
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM audit WHERE action IN ('announcement posted', 'announcement removed')"), 3);
  assert.equal((await post(e, oc, 'remove', { id: 'x' })).status, 400);
});

test('posting is rate-limited and capped at twenty live announcements', async () => {
  const e = env();
  const oc = await ownerCookie(e);
  let last;
  for (let i = 0; i < 11; i++) last = await post(e, oc, 'post', { title: 'n' + i, text: 'text' });
  assert.equal(last.status, 429); assert.equal((await last.json()).limit, 'announcements');
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM announcements'), 10);
  const f = env(), fc = await ownerCookie(f);
  for (let i = 0; i < 20; i++) f.DB.raw.prepare('INSERT INTO announcements (title, body, created, author) VALUES (?, ?, ?, ?)').run('t' + i, 'b', NOW - i, 'owner-test');
  const res = await post(f, fc, 'post', { title: 'one more', text: 'x' });
  assert.equal(res.status, 409); assert.equal((await res.json()).code, 'too_many');
});

// ---------- 8. the page, the migration, an older database ----------
test('the notifications page: signed out asks to sign in; signed in lists items with actions; an empty list says so', async () => {
  const e = env();
  assert.match(await (await page(e, '/moderate/notifications')).text(), /Sign in with GitHub|Continue with GitHub/);
  const rv = await reviewer(e);
  const empty = await (await page(e, '/moderate/notifications', rv.cookie)).text();
  assert.match(empty, /<h1>Notifications<\/h1>/); assert.match(empty, /You are all caught up/);
  audit(e, NOW - DAY, 'x', 'approve', 'channel', UC('a'));
  const full = await (await page(e, '/moderate/notifications', rv.cookie)).text();
  assert.match(full, /<li class="notif tone-info unread" data-key="weekly:\d+">/);
  assert.match(full, /data-act="dismiss"/); assert.match(full, /src="\/assets\/notifications\.js"/);
  assert.doesNotMatch(full, /<[^>]+ style=/);
  new vm.Script(await (await page(e, '/assets/notifications.js')).text());
  assert.match(full, /<li><a href="\/moderate\/notifications" aria-current="page">|class="mi" href="\/moderate\/notifications" aria-current="page"/);
});

test('migration 0008 can be run again, and a database without it still serves every page', async () => {
  const e = env();
  e.DB.raw.exec(sql('migrations/0008_notifications.sql')); e.DB.raw.exec(sql('migrations/0008_notifications.sql'));
  const old = { DB: fresh(FILES), ...base, ...gh.GH };
  const oc = await ownerCookie(old);
  for (const path of ['/moderate', '/moderate/notifications', '/']) assert.equal((await page(old, path, oc)).status, 200, path);
  assert.equal(bellOf(await (await page(old, '/', oc)).text()), 0);
});

test('the wording: reviewers sign in with GitHub everywhere, and no page talks of reviewer passwords or reset links', async () => {
  const e = env();
  for (const path of ['/moderate', '/apply', '/moderators/handbook', '/faq', '/privacy', '/api-docs', '/about', '/code-of-conduct']) {
    const html = await (await page(e, path)).text();
    assert.doesNotMatch(html, /forgot(ten)?[- ]password|password[- ]reset|reset link|stolen password|sign in with a password|password as a salted/i, path);
  }
  for (const path of ['/moderate', '/apply', '/moderators/handbook', '/faq']) assert.match(await (await page(e, path)).text(), /GitHub/, path);
  assert.match(await (await page(e, '/faq')).text(), /sign in with their GitHub account/);
});

test('signed out, /moderate is a GitHub-style sign-in card', async () => {
  const html = await (await page(env(), '/moderate')).text();
  const main = html.match(/<main[\s\S]*<\/main>/)[0];
  assert.match(main, /Sign in to GuardianSupportBlock/);
  assert.match(main, /Reviewers sign in with their GitHub account\./);
  assert.match(main, /<a id="github-login" class="ghbtn" href="\/auth\/github"><svg[\s\S]*<span>Continue with GitHub<\/span><\/a>/);
  assert.match(main, /We only read your GitHub username\. No access to your code or email\./);
  assert.match(main, /Want to help review\? <a href="\/apply">Apply to become a reviewer<\/a>/);
  assert.doesNotMatch(html, /Reviewer sign-in|Reviewer sign in/i);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
});

test('/apply shows the same GitHub sign-in card as /moderate', async () => {
  const main = (await (await page(env(), '/apply')).text()).match(/<main[\s\S]*<\/main>/)[0];
  assert.match(main, /<section id="gh-step" class="card login"/);
  assert.match(main, /<a class="ghbtn" id="gh-apply" href="\/auth\/github\?intent=apply"><svg[\s\S]*<span>Continue with GitHub<\/span><\/a>/);
  assert.match(main, /We only read your GitHub username, number and account age\./);
});

// ---------- the bell's pull-out panel ----------
test('the bell is still a link to the full page, and carries the dialog attributes and a hidden panel for the script', async () => {
  const e = env();
  const oc = await ownerCookie(e);
  const html = await (await page(e, '/moderate', oc)).text();
  const bell = html.match(/<a class="bell"[^>]*>/)[0];
  assert.match(bell, /href="\/moderate\/notifications"/, 'no script: still a link');
  assert.match(bell, /aria-haspopup="dialog"/); assert.match(bell, /aria-expanded="false"/); assert.match(bell, /aria-controls="bellpanel"/);
  assert.match(html, /id="bellpanel" role="dialog" aria-label="Notifications"[^>]* hidden>/);
  assert.match(html, /Mark all as read/); assert.match(html, /<a href="\/moderate\/notifications">See all notifications<\/a>/);
  assert.doesNotMatch(html, /<[^>]+ style=/);
});

test('site.js has the panel code, no eval and no inline style, and the relative time reads as people say it', async () => {
  const { SITE_JS } = await import('../src/assets.mjs');
  new vm.Script(SITE_JS);
  for (const say of ['bellpanel', '/admin/notifications', "'x-gsb'", "'Escape'", 'Could not load. Try again']) assert.ok(SITE_JS.includes(say), say);
  assert.doesNotMatch(SITE_JS, /\beval\(|new Function|innerHTML|\.style\b|setAttribute\('style'/);
  const ctx = { document: { getElementById: () => null, documentElement: {}, querySelectorAll: () => [] }, window: {} };
  vm.runInNewContext(SITE_JS, ctx);
  const ago = ctx.window.gsbAgo, t = 1000000000000;
  assert.equal(ago(t, t + 20000), 'Just now');
  assert.equal(ago(t, t + 5 * 60000), '5 min ago');
  assert.equal(ago(t, t + 60 * 60000), '1 hour ago');
  assert.equal(ago(t, t + 3 * 3600000), '3 hours ago');
  assert.equal(ago(t, t + 2 * 86400000), '2 days ago');
  assert.equal(ago(t, t + 40 * 86400000), '1 month ago');
  assert.equal(ago(t, t - 5000), 'Just now');
});

// ---------- the panel's own code, fed with what the real handler returns ----------
// A very small DOM: enough for the bell code to build rows, so the test can read back what a person would see.
function stubDom() {
  const byId = {}, listeners = {};
  class Node {
    constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.className = ''; this.hidden = false; this.disabled = false; this.parent = null; this.handlers = {}; this._text = ''; }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    set textContent(v) { this._text = String(v); this.children = []; }
    get firstChild() { return this.children[0] || null; }
    appendChild(c) { c.parent = this; this.children.push(c); return c; }
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') byId[v] = this; }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(t, f) { (this.handlers[t] = this.handlers[t] || []).push(f); }
    get classList() { const n = this; return { contains: (c) => n.className.split(' ').includes(c), remove: (c) => { n.className = n.className.split(' ').filter((x) => x && x !== c).join(' '); } }; }
    all(test, out = []) { for (const c of this.children) { if (test(c)) out.push(c); c.all(test, out); } return out; }
    querySelectorAll(sel) { const cls = sel.replace(/^\./, '').split('.'); return this.all((n) => cls.every((c) => n.classList.contains(c))); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; }
    focus() { doc.activeElement = this; }
    set href(v) { this.attrs.href = v; } get href() { return this.attrs.href; }
  }
  const doc = { activeElement: null, documentElement: {}, body: new Node('body'),
    createElement: (t) => new Node(t), createElementNS: (ns, t) => new Node(t),
    getElementById: (id) => byId[id] || null, querySelectorAll: () => [],
    addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); } };
  doc.activeElement = doc.body;
  const mk = (id, tag = 'div') => { const n = new Node(tag); n.setAttribute('id', id); return n; };
  mk('bell', 'a'); mk('bellpanel'); mk('bp-body'); mk('bp-all', 'button');
  byId.bellpanel.hidden = true;
  return { doc, byId, Node };
}
const flush = () => new Promise((r) => setTimeout(r, 20));
async function openPanel(fetchImpl) {
  const { SITE_JS } = await import('../src/assets.mjs');
  const dom = stubDom();
  const ctx = { document: dom.doc, window: {}, location: { pathname: '/moderate', hash: '' }, fetch: fetchImpl, JSON, Date, Math, Promise, Number, String, Array };
  vm.runInNewContext(SITE_JS, ctx);
  const bell = dom.byId.bell;
  bell.handlers.click[0]({ preventDefault() {}, button: 0 });
  await flush();
  return { ...dom, ctx, bell, panel: dom.byId.bellpanel, body: dom.byId['bp-body'] };
}
const rows = (body) => body.querySelectorAll('.bp-item');
const rowText = (r) => r.querySelector('.bp-t').textContent;

test('the panel shows what the real /admin/notifications answers: href, key, two-line text, unread dot, and the Earlier order', async () => {
  const e = env();
  const oc = await ownerCookie(e);
  for (let i = 1; i <= 5; i++) assert.equal((await post(e, oc, 'post', { title: 'News ' + i, text: 'Line two of news ' + i })).status, 200);
  const first = await items(e, oc);
  assert.equal(first.items.length, 5, 'the real handler gives five announcements');
  for (const it of first.items.slice(0, 4)) assert.equal((await post(e, oc, 'read', { key: it.key })).status, 200);
  const feed = await items(e, oc);
  assert.equal(feed.unread, 1);
  for (const it of feed.items) assert.ok(it.key && it.title, 'real items have a key and a title');
  // Give the read ones distinct, out-of-order times (the panel must sort them), and one real row a same-page link.
  const readItems = feed.items.filter((i) => i.read);
  [4000, 1000, 3000, 2000].forEach((d, i) => { readItems[i].ts = NOW - d; });
  const unreadItem = feed.items.find((i) => !i.read);
  unreadItem.href = '/moderate#history'; unreadItem.kind = 'queue'; unreadItem.tone = 'action';
  const expectEarlier = readItems.slice().sort((a, b) => b.ts - a.ts).slice(0, 3).map((i) => i.key);
  let calls = [];
  const p = await openPanel((u, o) => { calls.push(u); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(feed) }); });
  assert.equal(calls[0], '/admin/notifications');
  const all = rows(p.body);
  const unread = all.filter((r) => r.classList.contains('unread'));
  assert.deepEqual(unread.map((r) => r.getAttribute('data-key')), [unreadItem.key]);
  const q = unread[0];
  assert.equal(q.tag, 'a'); assert.equal(q.href, '/moderate#history'); assert.ok(q.classList.contains('tone-action'));
  assert.equal(rowText(q), unreadItem.title); assert.equal(q.querySelector('.bp-x').textContent, unreadItem.text);
  assert.ok(q.querySelector('.bp-dot'), 'unread dot'); assert.equal(q.getAttribute('aria-label'), 'Unread: ' + unreadItem.title);
  assert.equal(all.length, 4, 'one unread and three earlier');
  const later = p.body.querySelector('.bp-earlier');
  assert.ok(later); assert.deepEqual(later.querySelectorAll('.bp-item').map((r) => r.getAttribute('data-key')), expectEarlier, 'Earlier: newest first, then cut to three (fix 4)');
  assert.ok(later.querySelectorAll('.bp-item').every((r) => r.tag === 'button' && !r.classList.contains('unread')), 'announcements without a link are buttons, with no unread mark');
  assert.equal(later.children[0].textContent, 'Earlier (3)');
  assert.equal(p.ctx.document.activeElement !== p.ctx.document.body, true, 'focus is not lost after drawing (fix 5)');
});

test('the panel sorts the read items newest first BEFORE keeping three, and an empty panel keeps focus', async () => {
  const t = Date.now();
  const mkr = (k, ts) => ({ key: k, kind: 'announcement', tone: 'info', title: k, text: '', read: true, ts });
  const p = await openPanel(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ unread: 0, items: [mkr('old1', t - 5000), mkr('old2', t - 4000), mkr('old3', t - 3000), mkr('new', t)] }) }));
  assert.ok(p.body.querySelectorAll('.bp-item').some((r) => r.getAttribute('data-key') === 'new'), 'the newest read item is not cut off');
  assert.equal(p.body.querySelectorAll('.bp-item').length, 3);
  const empty = await openPanel(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ unread: 0, items: [] }) }));
  assert.match(empty.body.textContent, /You are all caught up/);
  assert.equal(empty.ctx.document.activeElement, empty.panel, 'the panel itself holds focus when there are no rows');
});

test('a 401 on the panel says Signed out and links to /moderate instead of offering a retry', async () => {
  const p = await openPanel(() => Promise.resolve({ ok: false, status: 401, json: () => Promise.resolve({}) }));
  const a = p.body.querySelector('.bp-retry');
  assert.equal(a.tag, 'a'); assert.equal(a.href, '/moderate'); assert.equal(a.textContent, 'Signed out. Sign in again');
  const bad = await openPanel(() => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) }));
  assert.equal(bad.body.querySelector('.bp-retry').tag, 'button'); assert.equal(bad.body.querySelector('.bp-retry').textContent, 'Could not load. Try again');
});

test('clicking a row to another place on this page sets the hash and closes the panel; /moderate listens for hashchange', async () => {
  const t = Date.now();
  const feed = { unread: 1, items: [{ key: 'w:1', kind: 'weekly', tone: 'info', title: 'W', text: '', href: '/moderate#history', read: false, ts: t }] };
  const p = await openPanel((u, o) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(u === '/admin/notifications' ? feed : { unread: 0 }) }));
  const row = rows(p.body)[0]; row.pathname = '/moderate'; row.hash = '#history';
  let prevented = false;
  row.handlers.click[0]({ preventDefault() { prevented = true; } });
  assert.ok(prevented); assert.equal(p.ctx.location.hash, '#history'); assert.equal(p.panel.hidden, true);
  const mod = fs.readFileSync(__dirname + '/../src/moderate.mjs', 'utf8');
  assert.match(mod, /addEventListener\('hashchange'/);
  assert.match(mod, /function viewFromHash\(\)/, 'one reader of the hash, used at start-up and on change');
});

// ---------- the GitHub picture ----------
test('the GitHub picture: exact-host img-src on signed-in pages only, derived from the id, with a script fallback to initials', async () => {
  const e = env();
  const oc = await ownerCookie(e), rv = await reviewer(e);
  const o = await page(e, '/moderate', oc), r = await page(e, '/moderate', rv.cookie), pub = await page(e, '/privacy');
  const csp = (res) => res.headers.get('content-security-policy');
  assert.match(csp(o), /img-src 'self' https:\/\/avatars\.githubusercontent\.com;/);
  assert.match(csp(r), /img-src 'self' https:\/\/avatars\.githubusercontent\.com;/);
  assert.doesNotMatch(csp(pub), /avatars/, 'public pages keep img-src self');
  assert.doesNotMatch(csp(o), /\*|https:;|img-src[^;]*data:/);
  assert.match(await o.text(), new RegExp('/u/' + OWNER.id + '\\?s=64'));
  assert.match(await r.text(), new RegExp('/u/' + SAM.id + '\\?s=64'));
  // A password-only owner session has no GitHub id: initials only, CSP unchanged.
  const { avatar, avatarUrl } = await import('../src/header.mjs');
  assert.doesNotMatch(avatar('owner', false, null), /<img/);
  assert.match(avatar('owner', false, null), /aria-hidden="true">OW</);
  assert.equal(avatarUrl('1; x'), null); assert.equal(avatarUrl('0'), null); assert.equal(avatarUrl('<b>'), null);
  assert.equal(avatarUrl(2001), 'https://avatars.githubusercontent.com/u/2001?s=64');
  // The fallback: an error on the picture (heard in the capture phase) hides it and reveals the initials.
  const js = await (await page(e, '/assets/site.js')).text();
  assert.match(js, /addEventListener\('error'[\s\S]*?, true\)/);
  const css = await (await page(e, '/assets/style.css')).text();
  assert.match(css, /\.avatar\.noimg \.avimg \{ display: none/);
  const listeners = {};
  const node = { className: 'avatar hue1', removeAttribute() {} };
  const img = { tagName: 'IMG', className: 'avimg', parentNode: node };
  vm.runInNewContext(js, { document: { getElementById: () => null, addEventListener: (t, f) => { listeners[t] = f; }, documentElement: {}, querySelectorAll: () => [] }, window: {} });
  listeners.error({ target: img });
  assert.match(node.className, /noimg/);
  const before = node.className; listeners.error({ target: { tagName: 'SCRIPT', className: 'avimg', parentNode: node } });
  assert.equal(node.className, before);
});
