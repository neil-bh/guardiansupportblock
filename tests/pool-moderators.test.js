// SPDX-License-Identifier: AGPL-3.0-only
// GuardianSupportBlock reviewer accounts: sign in with GitHub (against a stub of GitHub's endpoints, tests/github-stub.js), apply, approve,
// invite, decide, audit; the owner's pinned GitHub id; the break-glass password; limits; CSRF.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const gh = require('./github-stub.js');

const sql = (file) => fs.readFileSync(__dirname + (/\.mjs$/.test(file) ? '/../src/' : '/../') + file, 'utf8');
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
  for (const f of ['schema.sql', 'migrations/0002_subjects.sql', 'migrations/after/0003_drop_v1.sql', 'migrations/0004_review.sql', 'migrations/0005_round2.sql', 'migrations/0006_round3.sql', 'migrations/0007_github.sql', 'migrations/0008_notifications.sql']) db.exec(sql(f));
  return d1(db);
}
// GitHub sign-in is on (the OAuth app's id and secret are set); `plain` has neither, as before the owner registers the app.
const base = { SALT: 'a-test-salt-of-24-chars!', ADMIN_TOKEN: 'admin-secret', GSB_ITERATIONS: '10000' };
const env = (over = {}) => ({ DB: fresh(), ...base, ...gh.GH, ...over });
const plain = (over = {}) => ({ DB: fresh(), ...base, ...over });
const auth = { authorization: 'Bearer admin-secret' };
const mine = { 'x-gsb': '1' };
const V = (c) => c.repeat(11);
const load = () => import('../src/worker.mjs');
let ipn = 0;
const call = async (e, method, path, body, headers = {}) => (await load()).default.fetch(new Request('https://pool.test' + path, {
  method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), e, {});
const owner = (e, path, body) => call(e, 'POST', path, body, auth);
const cookieFrom = (res) => res.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith('__Host-gsb='));
const login = (e, body, ip = '9.9.9.9') => call(e, 'POST', '/admin/login', body, { ...mine, 'cf-connecting-ip': ip });
const count = (e, sqlText, ...a) => e.DB.raw.prepare(sqlText).get(...a).n;
const as = (cookie, extra = {}) => ({ cookie, ...mine, ...extra });
const PW = 'blue lantern river 42';
const OWNER = { id: 1001, login: 'Owner-Test' };       // GitHub reports the login in its own case; the service lower-cases it
const SAM = { id: 2001, login: 'Sam-B' };
const sign = (e, person, opts) => gh.signIn(call, e, person, opts);
let ips = 0;
const fromIp = () => '20.' + Math.floor(++ips / 250) + '.' + (ips % 250) + '.1';
// The owner signed in with GitHub: a session cookie.
async function ownerCookie(e, person = OWNER) { const r = await sign(e, person, { ip: fromIp() }); assert.ok(r.session, 'the owner got a session'); return r.session; }
// A reviewer, made the way the owner would: create, open the invite link (it goes to GitHub), come back signed in.
async function reviewer(e, person = SAM, ip = fromIp()) {
  const made = await (await owner(e, '/admin/moderators/create', { username: person.login })).json();
  assert.match(made.link, /^https:\/\/pool\.test\/auth\/github\?invite=[0-9a-f]{64}$/);
  const r = await sign(e, person, { query: new URL(made.link).search, ip });
  assert.ok(r.session, 'the invited reviewer got a session');
  return { cookie: r.session, id: made.id, link: made.link };
}
// Apply through GitHub: returns the application cookie.
const applyAs = async (e, person = SAM, ip = fromIp()) => { const r = await sign(e, person, { query: '?intent=apply', ip }); return r.apply; };
const application = { reason: 'I am a parent and want to help keep the list fair.', conduct: true, adult: true };
const send = (e, cookie, body = application, ip = '5.5.5.5') => call(e, 'POST', '/api/v1/apply', body, { 'cf-connecting-ip': ip, ...(cookie ? { cookie } : {}) });

test.after(() => gh.restore());

// ---------- the flow ----------

test('apply with GitHub, approve, sign in with GitHub, decide: History names the reviewer by their GitHub login', async () => {
  const e = env();
  assert.equal((await send(e, undefined)).status, 401, 'the form needs the GitHub sign-in first');
  const cookie = await applyAs(e);
  assert.ok(cookie, 'GitHub sign-in for an application gives a cookie');
  const res = await send(e, cookie);
  assert.equal(res.status, 200);
  assert.deepEqual(e.DB.raw.prepare('SELECT username, github_id, github_login, display_name FROM applications').get(), { username: 'sam-b', github_id: 2001, github_login: 'sam-b', display_name: 'sam-b' });
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM github_identities'), 0, 'the application cookie is used up');
  const list = await (await call(e, 'GET', '/admin/moderators', undefined, auth)).json();
  assert.equal(list.applications.length, 1);
  assert.equal(list.applications[0].githubLogin, 'sam-b');
  const ok = await (await owner(e, '/admin/applications/decide', { id: list.applications[0].id, decision: 'approve' })).json();
  assert.equal(ok.link, undefined, 'no invite link: the person just signs in');
  assert.deepEqual(e.DB.raw.prepare("SELECT status, github_id, adult, pw_hash FROM moderators WHERE username = 'sam-b'").get(), { status: 'active', github_id: 2001, adult: 1, pw_hash: '' });
  const r = await sign(e, SAM, { ip: '9.8.7.6' });
  assert.ok(r.session);
  const me = await (await call(e, 'GET', '/admin/session', undefined, { cookie: r.session })).json();
  assert.deepEqual([me.signedIn, me.role, me.username, me.displayName], [true, 'moderator', 'sam-b', 'sam-b']);
  assert.equal((await call(e, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'approve', category: 'violence_horror' }, as(r.session))).status, 200);
  assert.equal((await call(e, 'POST', '/admin/decide', { type: 'video', id: V('b'), decision: 'reject', reason: 'other', note: 'Not what the report said it was.' }, as(r.session))).status, 200);
  assert.equal((await call(e, 'POST', '/admin/skip', { type: 'video', id: V('c') }, as(r.session))).status, 200);
  const log = await (await call(e, 'GET', '/admin/log?actor=sam-b', undefined, as(r.session))).json();
  assert.deepEqual(log.items.map((i) => i.action), ['reject', 'approve'], 'skips and sign-ins are kept out of the default view');
  assert.ok(log.items.every((i) => i.actor === 'sam-b'));
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM applications WHERE status = 'approved' AND contact IS NULL"), 1);
});

test('the start: scope read:user only, PKCE (S256), a fixed redirect address, a state bound to this browser, nothing secret in the address', async () => {
  const e = env({ SITE_URL: 'https://gsb.example' });
  const flow = await gh.begin(call, e, '', { host: 'attacker.example' });
  assert.equal(flow.res.status, 303);
  assert.equal(flow.to.origin + flow.to.pathname, 'https://github.com/login/oauth/authorize');
  const q = flow.to.searchParams;
  assert.deepEqual([q.get('client_id'), q.get('scope'), q.get('code_challenge_method'), q.get('redirect_uri')], ['test-client-id', 'read:user', 'S256', 'https://gsb.example/auth/github/callback']);
  assert.match(q.get('state'), /^[0-9a-f]{64}$/);
  assert.doesNotMatch(flow.to.toString(), /test-client-secret|admin-secret/);
  const row = e.DB.raw.prepare('SELECT * FROM github_states').get();
  assert.equal(q.get('code_challenge'), crypto.createHash('sha256').update(row.verifier).digest('base64url'), 'the challenge is the hash of the verifier kept here');
  assert.notEqual(row.state_hash, q.get('state'), 'only a hash of the state is stored');
  const cookie = flow.res.headers.getSetCookie().find((c) => c.startsWith('__Host-gsb_gh='));
  assert.match(cookie, /Secure/); assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Lax/); assert.match(cookie, /Max-Age=600/);
  // The code exchange is done by the Worker, with the verifier, the secret and the same fixed address.
  gh.seen.length = 0;
  const done = await gh.finish(call, e, flow, gh.mint(OWNER));
  const exchange = gh.seen.find((s) => s.url.endsWith('/access_token'));
  assert.deepEqual([exchange.body.code_verifier, exchange.body.client_secret, exchange.body.redirect_uri], [row.verifier, 'test-client-secret', 'https://gsb.example/auth/github/callback']);
  assert.ok(done.session);
  // Sessions keep the other cookies' rules: Secure, HttpOnly, Strict.
  const set = done.res.headers.getSetCookie().find((c) => c.startsWith('__Host-gsb='));
  assert.match(set, /Secure/); assert.match(set, /HttpOnly/); assert.match(set, /SameSite=Strict/);
  // The page that follows is reached by a link of ours (a redirect from github.com would not carry the Strict cookie).
  assert.equal(done.res.status, 200);
  assert.match(await done.res.text(), /http-equiv="refresh" content="0;url=\/moderate"/);
  assert.ok(done.res.headers.getSetCookie().some((c) => /^__Host-gsb_gh=;.*Max-Age=0/.test(c)), 'the state cookie is cleared');
});

test('state: wrong, other browser, replayed, expired and missing all give one refusal and no session', async () => {
  const e = env();
  const bad = [];
  const refused = (r) => { bad.push(r.res.headers.get('location')); assert.equal(r.res.status, 303); assert.equal(r.session, undefined); };
  let flow = await gh.begin(call, e);
  refused(await gh.finish(call, e, flow, gh.mint(OWNER), { state: 'f'.repeat(64) }));                       // a made-up state
  flow = await gh.begin(call, e);
  refused(await gh.finish(call, e, flow, gh.mint(OWNER), { cookie: '' }));                                   // another browser: no cookie
  flow = await gh.begin(call, e);
  const other = await gh.begin(call, e);
  refused(await gh.finish(call, e, flow, gh.mint(OWNER), { cookie: other.cookie }));                          // another browser's cookie
  refused(await gh.finish(call, e, flow, gh.mint(OWNER), { cookie: flow.cookie.replace(/\.[0-9a-f]{64}/, '.' + '0'.repeat(64)) }));   // a cookie with a bad signature
  flow = await gh.begin(call, e);
  const ok = await gh.finish(call, e, flow, gh.mint(OWNER));
  assert.ok(ok.session);
  refused(await gh.finish(call, e, flow, gh.mint(OWNER)));                                                     // replay of the same state
  flow = await gh.begin(call, e);
  e.DB.raw.prepare('UPDATE github_states SET expires = 1 WHERE state_hash = ?').run(crypto.createHash('sha256').update('ghstate:' + flow.state).digest('hex'));
  refused(await gh.finish(call, e, flow, gh.mint(OWNER)));                                                     // too old
  assert.equal(new Set(bad).size, 1, 'every refusal looks the same: ' + JSON.stringify(bad));
  assert.match(bad[0], /^\/moderate\?signin=expired$/);
  // A code GitHub does not know, a cancelled sign-in and an error from GitHub.
  flow = await gh.begin(call, e);
  assert.match((await gh.finish(call, e, flow, 'code00000000')).res.headers.get('location'), /signin=github_error/);
  flow = await gh.begin(call, e);
  assert.match((await gh.finish(call, e, flow, gh.mint(OWNER), { extra: '&error=access_denied' })).res.headers.get('location'), /signin=cancelled/);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM sessions') + count(e, 'SELECT COUNT(*) AS n FROM mod_sessions'), 1, 'only the one good sign-in made a session');
});

test('the owner: found by OWNER_GITHUB the first time, then pinned by GitHub id; a renamed or re-registered login changes nothing', async () => {
  const e = env();
  const first = await sign(e, OWNER, { ip: '1.1.1.1' });
  const me = await (await call(e, 'GET', '/admin/session', undefined, { cookie: first.session })).json();
  assert.deepEqual([me.role, me.username, me.displayName], ['owner', 'owner-test', 'owner-test']);
  assert.deepEqual(e.DB.raw.prepare('SELECT github_id, github_login FROM owner_link').get(), { github_id: 1001, github_login: 'owner-test' });
  // Somebody else who registers the same login (after the owner renamed or deleted it) is not the owner.
  const squat = await sign(e, { id: 9999, login: 'owner-test' }, { ip: '1.1.1.2' });
  assert.equal(squat.session, undefined);
  assert.match(squat.res.headers.get('location'), /signin=not_reviewer/);
  // The owner, renamed on GitHub, is still the owner: the number is what counts.
  const renamed = await sign(e, { id: 1001, login: 'owner-renamed' }, { ip: '1.1.1.3' });
  assert.ok(renamed.session);
  assert.equal((await (await call(e, 'GET', '/admin/session', undefined, { cookie: renamed.session })).json()).username, 'owner-renamed');
  assert.equal(e.DB.raw.prepare('SELECT github_login FROM owner_link').get().github_login, 'owner-renamed');
  // Before the pin, a different login is no owner; OWNER_GITHUB can name another account.
  const other = env({ OWNER_GITHUB: 'someone-else' });
  assert.equal((await sign(other, OWNER, { ip: '1.1.1.4' })).session, undefined, 'owner-test is not the owner here');
  const named = await sign(other, { id: 55, login: 'Someone-Else' }, { ip: '1.1.1.5' });
  assert.ok(named.session);
  // Their decisions are in the log under their GitHub login, and the owner's 'login' line says how they came in.
  await call(other, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'reject', reason: 'other', note: 'Not what the report said it was.' }, as(named.session));
  const log = await (await call(other, 'GET', '/admin/log?group=decisions', undefined, as(named.session))).json();
  assert.equal(log.items[0].actor, 'someone-else');
  assert.deepEqual({ ...other.DB.raw.prepare("SELECT actor, reason FROM audit WHERE action = 'login'").get() }, { actor: 'someone-else', reason: 'github' });
  // The owner may do owner things; a reviewer may not.
  assert.equal((await call(other, 'GET', '/admin/moderators', undefined, as(named.session))).status, 200);
});

test('a GitHub account that is not a reviewer is sent to apply: unknown, applicant and suspended all learn only about themselves', async () => {
  const e = env();
  const stranger = await sign(e, { id: 31337, login: 'stranger' });
  assert.equal(stranger.session, undefined);
  assert.equal(stranger.res.headers.get('location'), '/moderate?signin=not_reviewer');
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM moderators') + count(e, 'SELECT COUNT(*) AS n FROM applications') + count(e, 'SELECT COUNT(*) AS n FROM sessions') + count(e, 'SELECT COUNT(*) AS n FROM mod_sessions'), 0, 'nothing is created for a stranger');
  // A reviewer made by hand but who has not used the invite is "not a reviewer" yet, the same answer.
  await owner(e, '/admin/moderators/create', { username: 'pat' });
  assert.equal((await sign(e, { id: 4, login: 'pat' })).res.headers.get('location'), '/moderate?signin=not_reviewer');
  // The session and owner routes know nothing of an unlinked person.
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, as('__Host-gsb=' + '0'.repeat(64)))).status, 401);
});

test('an invite link works once, only for the login the owner named, for 3 days; a new link replaces the old', async () => {
  const e = env();
  const made = await (await owner(e, '/admin/moderators/create', { username: 'Sam-B' })).json();
  assert.ok(made.expires - Date.now() > 3 * 86400000 - 5000 && made.expires - Date.now() <= 3 * 86400000 + 5000);
  const q = new URL(made.link).search, token = new URLSearchParams(q).get('invite');
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM reset_tokens WHERE token_hash = ?', token), 0, 'only a hash of the link is stored');
  // Somebody else opens the link: nothing happens to the account, and the link is not used up.
  const thief = await sign(e, { id: 666, login: 'thief' }, { query: q, ip: '2.2.2.2' });
  assert.equal(thief.session, undefined);
  assert.equal(e.DB.raw.prepare("SELECT github_id FROM moderators WHERE username = 'sam-b'").get().github_id, null);
  // A renamed account (same login, new number) cannot take it over either once it is linked, but the right person can link it.
  const good = await sign(e, SAM, { query: q, ip: '2.2.2.3' });
  assert.ok(good.session);
  assert.deepEqual({ ...e.DB.raw.prepare("SELECT status, github_id FROM moderators WHERE username = 'sam-b'").get() }, { status: 'active', github_id: 2001 });
  const again = await sign(e, { id: 777, login: 'sam-b' }, { query: q, ip: '2.2.2.4' });
  assert.equal(again.session, undefined, 'a used link does nothing, even for the same login on another account');
  assert.equal((await owner(e, '/admin/moderators/reset', { id: made.id })).status, 400, 'a linked reviewer has nothing to reset');
  // expiry, replacement and "reset" for someone made before GitHub sign-in
  const old = e.DB.raw.prepare("INSERT INTO moderators (username, display_name, pw_hash, status, created) VALUES ('ola', 'Ola', 'pbkdf2$x', 'active', 1)").run().lastInsertRowid;
  assert.equal((await sign(e, { id: 88, login: 'ola' })).session, undefined, 'an old password account cannot sign in until the owner invites it again');
  const l1 = (await (await owner(e, '/admin/moderators/reset', { id: Number(old) })).json()).link, l2 = (await (await owner(e, '/admin/moderators/reset', { id: Number(old), github: 'Ola-Gh' })).json()).link;
  assert.equal((await sign(e, { id: 88, login: 'ola' }, { query: new URL(l1).search, ip: '2.2.2.5' })).session, undefined, 'replaced by the new one');
  e.DB.raw.prepare('UPDATE reset_tokens SET expires = ?').run(Date.now() - 1);
  assert.equal((await sign(e, { id: 88, login: 'ola-gh' }, { query: new URL(l2).search, ip: '2.2.2.6' })).session, undefined, 'expired');
  const l3 = (await (await owner(e, '/admin/moderators/reset', { id: Number(old), github: 'Ola-Gh' })).json()).link;
  const ola = await sign(e, { id: 88, login: 'ola-gh' }, { query: new URL(l3).search, ip: '2.2.2.7' });
  assert.ok(ola.session, 'the owner named a different GitHub login for them');
  assert.deepEqual({ ...e.DB.raw.prepare("SELECT username, github_login FROM moderators WHERE id = ?").get(Number(old)) }, { username: 'ola', github_login: 'ola-gh' }, 'linked to the login the owner named; the username stays what it was');
  const accounts = await (await call(e, 'GET', '/admin/log?group=accounts', undefined, auth)).json();
  assert.ok(accounts.items.some((i) => i.action === 'invite accepted' && i.actor === 'sam-b'));
  assert.doesNotMatch(JSON.stringify(accounts), new RegExp(token), 'no link in the log');
});

test('a reviewer who renames their GitHub account keeps the account (the number is the key) and the USERNAME stays; the login is only a label', async () => {
  const e = env();
  const sam = await reviewer(e);
  const second = await sign(e, { id: 2001, login: 'Sam-Renamed' }, { ip: '3.3.3.3' });
  assert.ok(second.session);
  assert.deepEqual({ ...e.DB.raw.prepare('SELECT username, display_name, github_login, github_id FROM moderators').get() }, { username: 'sam-b', display_name: 'sam-b', github_login: 'sam-renamed', github_id: 2001 });
  assert.equal((await call(e, 'GET', '/admin/session', undefined, { cookie: sam.cookie })).status, 200, 'the earlier session still works');
  assert.equal((await (await call(e, 'GET', '/admin/session', undefined, { cookie: second.session })).json()).username, 'sam-b');
  // Another account that already holds the new login: the number still wins, the username is left alone.
  await reviewer(e, { id: 2002, login: 'kim' });
  await sign(e, { id: 2001, login: 'kim' }, { ip: '3.3.3.4' });
  assert.equal(e.DB.raw.prepare('SELECT username FROM moderators WHERE github_id = 2001').get().username, 'sam-b');
  assert.equal(e.DB.raw.prepare('SELECT github_login FROM moderators WHERE github_id = 2001').get().github_login, 'kim');
  // Somebody who takes the old login over is a different number, so a stranger.
  assert.equal((await sign(e, { id: 5555, login: 'sam-b' }, { ip: '3.3.3.5' })).session, undefined);
});

// ---------- applying ----------

test('the application form: GitHub first, honeypot, validation, one request per GitHub account, account age, rate limit, nothing personal', async () => {
  const e = env();
  const c1 = await applyAs(e, SAM);
  assert.equal((await send(e, c1, { ...application, website: 'http://spam' })).status, 200, 'a robot is told it worked');
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM applications'), 0, 'but nothing is stored');
  assert.equal((await send(e, c1, { ...application, reason: 'short' })).status, 400);
  assert.equal((await send(e, c1, { ...application, conduct: false })).status, 400);
  assert.equal((await send(e, c1, { ...application, adult: 'yes' })).status, 400, 'true, not something truthy');
  assert.equal((await send(e, 'x=1')).status, 401);
  assert.equal((await send(e, '__Host-gsb_ap=' + 'a'.repeat(64))).status, 401, 'a made-up cookie');
  assert.equal((await send(e, c1, { ...application, reason: 'x'.repeat(501), contact: 'a@b.test' }, '5.5.1.1')).status, 200, 'long text is cut to 500, not refused');
  assert.equal(count(e, 'SELECT MAX(LENGTH(reason)) AS n FROM applications'), 500);
  // the cookie was used up; a second sign-in and the same GitHub account again is one request, not two
  assert.equal((await send(e, c1)).status, 401, 'used up');
  const c2 = await applyAs(e, SAM);
  assert.equal((await send(e, c2, application, '5.5.1.2')).status, 200);
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM applications WHERE github_id = 2001"), 1, 'one waiting application per GitHub account');
  // a reserved login and the owner's cannot apply
  assert.equal(await applyAs(e, { id: 3, login: 'admin' }), undefined);
  assert.match((await sign(e, { id: 3, login: 'admin' }, { query: '?intent=apply', ip: fromIp() })).res.headers.get('location'), /^\/apply\?signin=not_allowed$/);
  // an account younger than 30 days
  const young = await sign(e, { id: 4, login: 'newbie', created_at: new Date(Date.now() - 5 * gh.DAY).toISOString() }, { query: '?intent=apply', ip: fromIp() });
  assert.equal(young.apply, undefined);
  assert.equal(young.res.headers.get('location'), '/apply?signin=too_new');
  const edge = await sign(e, { id: 5, login: 'edgecase', created_at: new Date(Date.now() - 31 * gh.DAY).toISOString() }, { query: '?intent=apply', ip: fromIp() });
  assert.ok(edge.apply, '31 days is old enough');
  assert.equal((await sign(env({ MIN_GITHUB_AGE_DAYS: '2' }), { id: 4, login: 'newbie', created_at: new Date(Date.now() - 5 * gh.DAY).toISOString() }, { query: '?intent=apply' })).res.status, 200, 'the age is configurable');
  assert.equal((await sign(env({ MIN_GITHUB_AGE_DAYS: '0' }), { id: 4, login: 'newbie', created_at: new Date().toISOString() }, { query: '?intent=apply' })).res.status, 200, 'and can be switched off');
  // three a day from one network
  for (const [i, who] of [{ id: 11, login: 'aaa' }, { id: 12, login: 'bbb' }, { id: 15, login: 'eee' }].entries()) assert.equal((await send(e, await applyAs(e, who), application, '5.5.2.1')).status, 200, 'first three ' + i);
  assert.equal((await send(e, await applyAs(e, { id: 13, login: 'ccc' }), application, '5.5.2.1')).status, 429, 'three a day from one network');
  assert.equal((await send(e, await applyAs(e, { id: 13, login: 'ccc' }), application, '6.6.6.6')).status, 200, 'another network is fine');
  const cols = e.DB.raw.prepare('PRAGMA table_info(applications)').all().map((c) => c.name);
  assert.deepEqual(cols.filter((c) => /ip|mail|hash|token/i.test(c)), [], 'no network address, email, hash or token column');
  assert.equal((await call(e, 'POST', '/api/v1/apply', application, { origin: 'https://evil.example', cookie: await applyAs(e, { id: 14, login: 'ddd' }) })).status, 403);
  assert.ok((await call(e, 'POST', '/api/v1/apply', 'x', { 'content-type': 'text/plain' })).status >= 400);
  // someone who is already a reviewer who applies again is not stored twice
  await reviewer(e, { id: 2500, login: 'rev' });
  assert.equal((await send(e, await applyAs(e, { id: 2500, login: 'rev' }) || undefined)).status, 401, 'a reviewer signing in on the apply page is simply signed in');
});

test('owner: create rules, reserved and taken names, decline, old applications, and an application is deleted 90 days after the decision', async () => {
  const e = env();
  for (const bad of [{ username: 'owner' }, { username: 'owner-test' }, { username: 'Has Space' }, { username: '-x' }, { username: '' }, { username: 'x'.repeat(40) }]) {
    assert.equal((await owner(e, '/admin/moderators/create', bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await owner(e, '/admin/moderators/create', { username: 'Fine_1'.replace('_', '-') })).status, 200);
  assert.equal((await owner(e, '/admin/moderators/create', { username: 'fine-1' })).status, 409);
  await send(e, await applyAs(e, { id: 21, login: 'fine-1' }));
  const app1 = (await (await call(e, 'GET', '/admin/moderators', undefined, auth)).json()).applications[0];
  assert.equal((await owner(e, '/admin/applications/decide', { id: app1.id, decision: 'approve' })).status, 409, 'name taken: the owner is told, not the applicant');
  assert.equal((await owner(e, '/admin/applications/decide', { id: app1.id, decision: 'decline' })).status, 200);
  assert.equal((await owner(e, '/admin/applications/decide', { id: app1.id, decision: 'decline' })).status, 404, 'decided once');
  // an application with no GitHub account has nobody to link
  e.DB.raw.prepare("INSERT INTO applications (username, display_name, reason, created, adult) VALUES ('nolink', 'No Link', 'a request with no account', " + Date.now() + ", 1)").run();
  const nolink = e.DB.raw.prepare("SELECT id FROM applications WHERE username = 'nolink'").get().id;
  assert.equal((await owner(e, '/admin/applications/decide', { id: nolink, decision: 'approve' })).status, 409);
  const { prune } = await load();
  e.DB.raw.prepare("UPDATE applications SET decided = ? WHERE status = 'declined'").run(Date.now() - 89 * 86400000);
  await prune(e, Date.now());
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM applications WHERE status = 'declined'"), 1);
  e.DB.raw.prepare("UPDATE applications SET decided = ? WHERE status = 'declined'").run(Date.now() - 91 * 86400000);
  await prune(e, Date.now());
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM applications WHERE status = 'declined'"), 0);
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM applications WHERE status = 'pending'"), 1, 'a waiting application is not deleted');
  // unused sign-in state and application identities are tidied
  await gh.begin(call, e); await applyAs(e, { id: 41, login: 'tidy' });
  e.DB.raw.prepare('UPDATE github_states SET expires = 1').run(); e.DB.raw.prepare('UPDATE github_identities SET expires = 1').run();
  await prune(e, Date.now() + 2 * 3600000);
  assert.deepEqual([count(e, 'SELECT COUNT(*) AS n FROM github_states'), count(e, 'SELECT COUNT(*) AS n FROM github_identities')], [0, 0]);
});

// ---------- access ----------

test('a suspended reviewer is signed out at once and cannot sign in or act, and is told why only when they sign in', async () => {
  const e = env();
  const sam = await reviewer(e);
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, as(sam.cookie))).status, 200);
  assert.equal((await owner(e, '/admin/moderators/status', { id: sam.id, status: 'suspended', reason: 'broke the guidelines' })).status, 200);
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, as(sam.cookie))).status, 401);
  assert.equal((await call(e, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'reject', reason: 'other' }, as(sam.cookie))).status, 401);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM mod_sessions'), 0);
  const again = await sign(e, SAM, { ip: '4.4.4.4' });
  assert.deepEqual([again.session, again.res.headers.get('location')], [undefined, '/moderate?signin=paused']);
  assert.equal((await owner(e, '/admin/moderators/reset', { id: sam.id })).status, 400, 'no link for a suspended account');
  await owner(e, '/admin/moderators/status', { id: sam.id, status: 'active' });
  assert.ok((await sign(e, SAM, { ip: '4.4.4.5' })).session, 'reactivated, GitHub works again');
  const log = await (await call(e, 'GET', '/admin/log?group=accounts', undefined, auth)).json();
  assert.ok(['moderator suspended', 'moderator reactivated'].every((a) => log.items.some((i) => i.action === a && i.actor === 'owner (token)' && i.id === 'sam-b')));
});

test('a reviewer cannot reach owner routes; nobody signed out can; the owner (GitHub or token) can', async () => {
  const e = env();
  const sam = await reviewer(e);
  const oc = await ownerCookie(e);
  const routes = [['GET', '/admin/moderators'], ['POST', '/admin/moderators/create', { username: 'zed' }],
    ['POST', '/admin/moderators/status', { id: sam.id, status: 'suspended', reason: 'broke the guidelines' }], ['POST', '/admin/moderators/reset', { id: sam.id }],
    ['POST', '/admin/applications/decide', { id: 1, decision: 'approve' }]];
  for (const [m, p, b] of routes) {
    assert.equal((await call(e, m, p, b, as(sam.cookie))).status, 403, 'moderator: ' + p);
    assert.equal((await call(e, m, p, b, mine)).status, 401, 'signed out: ' + p);
  }
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM moderators'), 1, 'nothing changed');
  assert.equal((await call(e, 'GET', '/admin/moderators', undefined, auth)).status, 200);
  assert.equal((await call(e, 'GET', '/admin/moderators', undefined, as(oc))).status, 200);
  assert.equal((await call(e, 'POST', '/admin/moderators/create', { username: 'zed' }, as(oc))).status, 200);
  for (const p of ['/admin/pending', '/admin/labels', '/admin/rejected', '/admin/disputes', '/admin/log']) assert.equal((await call(e, 'GET', p, undefined, as(sam.cookie))).status, 200, p);
});

test('every change made with a reviewer or owner cookie needs the header and our own origin; sign-out ends the session', async () => {
  const e = env();
  const sam = await reviewer(e);
  const attempts = [['/admin/decide', { type: 'video', id: V('a'), decision: 'reject', reason: 'other' }], ['/admin/skip', { type: 'video', id: V('a') }], ['/admin/resolve', { text: V('a') }]];
  for (const [p, b] of attempts) {
    assert.equal((await call(e, 'POST', p, b, { cookie: sam.cookie })).status, 403, 'no header: ' + p);
    assert.equal((await call(e, 'POST', p, b, { cookie: sam.cookie, ...mine, origin: 'https://evil.example' })).status, 403, 'other origin: ' + p);
  }
  assert.equal((await call(e, 'POST', '/admin/logout', undefined, { cookie: sam.cookie })).status, 403);
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM audit WHERE action IN ('reject', 'skip')"), 0);
  const oc = await ownerCookie(e);
  assert.equal((await call(e, 'POST', '/admin/moderators/create', { username: 'zed' }, { cookie: oc })).status, 403);
  assert.equal((await call(e, 'POST', '/admin/moderators/create', { username: 'zed' }, as(oc))).status, 200);
  assert.equal((await call(e, 'POST', '/admin/logout', undefined, as(oc))).status, 200);
  assert.equal((await call(e, 'GET', '/admin/moderators', undefined, as(oc))).status, 401);
});

test('reviewers have no passwords: a reviewer name at the owner form is refused like a wrong password', async () => {
  const e = plain();
  e.DB.raw.prepare("INSERT INTO moderators (username, display_name, pw_hash, status, created) VALUES ('ola', 'Ola', 'pbkdf2$20000$AAAA$AAAA', 'active', 1)").run();
  const a = await login(e, { username: 'ola', password: PW }, '2.2.2.1'), b = await login(e, { username: 'nobody', password: PW }, '2.2.2.2');
  assert.deepEqual([a.status, await a.text()], [b.status, await b.text()], 'the same answer as for an unknown name');
  assert.equal(b.status, 401);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM mod_sessions'), 0);
});

test('the break-glass owner password and token: open only while GitHub sign-in is not set up, or when ALLOW_PASSWORD_FALLBACK is 1', async () => {
  const { hashPassword } = await import('../src/password.mjs');
  const ADMIN_PASSWORD_HASH = await hashPassword(PW, 10000);
  // GitHub not set up: the sign-in page says so, and the password works.
  const off = plain({ ADMIN_PASSWORD_HASH });
  const s = await (await call(off, 'GET', '/admin/session')).json();
  assert.deepEqual([s.github, s.passwordFallback, s.passwordSetUp, s.tokenSignIn, s.ownerGithub], [false, true, true, true, '']);
  // The form is in the page only while the fallback is open: with GitHub on, /moderate carries no password or token field at all.
  assert.match(await (await call(off, 'GET', '/moderate')).text(), /type="password"/);
  assert.doesNotMatch(await (await call(env(), 'GET', '/moderate')).text(), /type="password"|token-box|Owner password|Owner break-glass/);
  const start = await call(off, 'GET', '/auth/github');
  assert.equal(start.headers.get('location'), '/moderate?signin=not_configured');
  const res = await login(off, { password: PW });
  assert.equal(res.status, 200);
  const cookie = cookieFrom(res);
  assert.equal((await (await call(off, 'GET', '/admin/session', undefined, { cookie })).json()).username, 'owner');
  await call(off, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'reject', reason: 'other', note: 'Not what the report said it was.' }, as(cookie));
  assert.equal((await (await call(off, 'GET', '/admin/log', undefined, as(cookie))).json()).items[0].actor, 'owner');
  assert.equal((await login(off, { username: 'owner', password: PW }, '7.7.7.7')).status, 200, 'the name owner works too');
  assert.equal((await login(off, { token: 'admin-secret' })).status, 200);
  assert.equal((await login(off, { password: 'wrong wrong wrong' }, '7.7.7.8')).status, 401);
  // GitHub set up: the form is shut.
  const on = env({ ADMIN_PASSWORD_HASH });
  const t = await (await call(on, 'GET', '/admin/session')).json();
  assert.deepEqual([t.github, t.passwordFallback, t.passwordSetUp, t.tokenSignIn], [true, false, false, false]);
  const shut = await login(on, { password: PW });
  assert.deepEqual([shut.status, (await shut.json()).code], [403, 'github_only']);
  assert.equal((await login(on, { token: 'admin-secret' })).status, 403);
  assert.equal(count(on, 'SELECT COUNT(*) AS n FROM sessions'), 0);
  assert.equal((await call(on, 'GET', '/admin/moderators', undefined, auth)).status, 200, 'the tools token is not a sign-in and always works');
  // ... until the owner switches the fallback on.
  const back = env({ ADMIN_PASSWORD_HASH, ALLOW_PASSWORD_FALLBACK: '1' });
  assert.equal((await login(back, { password: PW })).status, 200);
  assert.equal((await (await call(back, 'GET', '/admin/session')).json()).passwordFallback, true);
  // Only one of id and secret is not "set up".
  const half = env({ GITHUB_CLIENT_SECRET: '' });
  assert.equal((await (await call(half, 'GET', '/admin/session')).json()).github, false);
  assert.equal((await call(half, 'GET', '/auth/github')).headers.get('location'), '/moderate?signin=not_configured');
});

test('sign-in limits for the break-glass form: per network and for the service, never for the GitHub callback path', async () => {
  const { hashPassword } = await import('../src/password.mjs');
  const o = plain({ ADMIN_PASSWORD_HASH: await hashPassword('the real owner pw', 10000) });
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push((await login(o, { password: 'wrong wrong ' + i }, '7.7.7.7')).status);
  assert.deepEqual(codes.slice(0, 10), Array(10).fill(401));
  assert.ok(codes.slice(10).every((c) => c === 429), 'ten a network, then it waits');
  assert.equal((await login(o, { password: 'the real owner pw' }, '12.9.9.9')).status, 200, 'another network is fine');
  // reviewer-looking names count against the network too, and say nothing about existence
  const p = plain();
  for (let i = 0; i < 10; i++) assert.equal((await login(p, { username: 'sam' + i, password: 'nope nope nope' }, '10.0.0.1')).status, 401);
  assert.equal((await login(p, { username: 'sam', password: 'nope' }, '10.0.0.1')).status, 429);
  // the owner signing in clears that network's tries
  const e2 = plain({ ADMIN_PASSWORD_HASH: await hashPassword('the real owner pw', 10000) });
  await login(e2, { username: 'owner', password: 'bad one' }, '7.7.7.7');
  assert.equal((await login(e2, { username: 'owner', password: 'the real owner pw' }, '7.7.7.7')).status, 200);
  assert.equal(count(e2, "SELECT COUNT(*) AS n FROM login_fails WHERE ip_hash NOT LIKE 'u:%'"), 0);
});

test('the callback is limited per network: past 20 an hour it answers busy, another network is fine, and nothing is exchanged', async () => {
  const e = env();
  const flows = [];
  for (let i = 0; i < 22; i++) flows.push(await gh.begin(call, e, '', { 'cf-connecting-ip': '8.8.' + i + '.1' }));
  const codes = [];
  gh.seen.length = 0;
  for (let i = 0; i < 22; i++) codes.push((await gh.finish(call, e, flows[i], 'nocode00', { ip: '8.8.8.8' })).res.headers.get('location'));
  assert.equal(codes.slice(0, 20).every((l) => /signin=github_error/.test(l)), true);
  assert.deepEqual(codes.slice(20), ['/moderate?signin=busy', '/moderate?signin=busy']);
  assert.equal(gh.seen.filter((s) => s.url.endsWith('/access_token')).length, 20, 'a refused callback does no work');
  assert.ok((await gh.finish(call, e, await gh.begin(call, e, '', { 'cf-connecting-ip': '8.9.9.9' }), gh.mint(OWNER), { ip: '8.9.9.9' })).session, 'another network');
  // starting is limited too
  const s = [];
  for (let i = 0; i < 32; i++) s.push((await call(e, 'GET', '/auth/github', undefined, { 'cf-connecting-ip': '8.7.7.7' })).headers.get('location'));
  assert.equal(s.filter((l) => /signin=busy/.test(l)).length, 2);
});

test('no open redirect: next must be one of our own pages; the address after sign-in never comes from a link', async () => {
  const e = env();
  const target = async (next, ip) => {
    const flow = await gh.begin(call, e, '?next=' + encodeURIComponent(next), { 'cf-connecting-ip': ip });
    const out = await gh.finish(call, e, flow, gh.mint(OWNER), { ip });
    return /url=([^"]*)"/.exec(await out.res.text())[1];
  };
  assert.equal(await target('/moderate/moderators', '1.0.0.1'), '/moderate/moderators');
  assert.equal(await target('/apply', '1.0.0.2'), '/apply');
  for (const [i, bad] of ['//evil.example', 'https://evil.example', '/\\evil.example', '/moderate/../x', '/moderate?x=1', 'javascript:alert(1)', '/admin/log', '/moderate/a b', '/moderate//evil.example', '/moderate\r\nx: y'].entries()) {
    assert.equal(await target(bad, '1.0.1.' + i), '/moderate', bad);
  }
  // A forged return address in the callback itself is ignored: only what was stored at the start counts.
  const flow = await gh.begin(call, e, '?next=/moderate', { 'cf-connecting-ip': '1.0.9.9' });
  const out = await gh.finish(call, e, flow, gh.mint(OWNER), { ip: '1.0.9.9', extra: '&next=https://evil.example&redirect_uri=https://evil.example' });
  assert.match(await out.res.text(), /url=\/moderate"/);
  assert.equal(new URL(flow.to).searchParams.get('redirect_uri'), 'https://pool.test/auth/github/callback');
  // /auth routes take GET only and carry no CORS.
  const post = await call(e, 'POST', '/auth/github', {});
  assert.equal(post.status, 405);
  const get = await call(e, 'GET', '/auth/github', undefined, { origin: 'https://evil.example' });
  assert.equal(get.headers.get('access-control-allow-origin'), null);
});

// ---------- the rest of the account pages and the log ----------

test('History: who did what, filter by reviewer and action, paged, sign-ins kept apart', async () => {
  const e = env();
  const sam = await reviewer(e, SAM);
  const kim = await reviewer(e, { id: 2002, login: 'kim' });
  for (let i = 0; i < 6; i++) await call(e, 'POST', '/admin/decide', { type: 'video', id: V('abcdef'[i]), decision: i % 2 ? 'reject' : 'approve', category: 'adult_themes', reason: i % 2 ? 'duplicate' : undefined }, as(i < 4 ? sam.cookie : kim.cookie));
  await call(e, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'clear', undo: true, reason: 'mistake' }, auth);
  const all = await (await call(e, 'GET', '/admin/log', undefined, auth)).json();
  assert.ok(all.items.every((i) => i.action !== 'login'), 'sign-ins are hidden by default');
  assert.equal(all.total, 7 + 4, 'decisions + the four account rows (two created, two invites accepted)');
  const byKim = await (await call(e, 'GET', '/admin/log?actor=kim&group=decisions', undefined, auth)).json();
  assert.equal(byKim.total, 2);
  assert.ok(byKim.items.every((i) => i.actor === 'kim'));
  const approvals = await (await call(e, 'GET', '/admin/log?action=approve', undefined, auth)).json();
  assert.ok(approvals.items.every((i) => i.action === 'approve') && approvals.total === 3);
  const page1 = await (await call(e, 'GET', '/admin/log?group=decisions&limit=3&offset=0', undefined, auth)).json();
  const page2 = await (await call(e, 'GET', '/admin/log?group=decisions&limit=3&offset=3', undefined, auth)).json();
  assert.equal(page1.items.length, 3); assert.equal(page2.items.length, 3);
  assert.equal(new Set([...page1.items, ...page2.items].map((i) => i.n)).size, 6);
  assert.ok(page1.items[0].n > page2.items[0].n, 'newest first');
  const signs = await (await call(e, 'GET', '/admin/log?group=signins', undefined, auth)).json();
  assert.equal(signs.total, 2); assert.deepEqual(signs.items.map((i) => i.actor).sort(), ['kim', 'sam-b']);
  assert.equal((await (await call(e, 'GET', '/admin/log?limit=100000', undefined, auth)).json()).limit, 100, 'page size is capped');
  assert.equal((await call(e, 'GET', "/admin/log?actor=' OR 1=1 --", undefined, auth)).status, 200);
});

test('the log and the database never hold a GitHub token, the OAuth secret, the code or the state', async () => {
  const e = env();
  const flow = await gh.begin(call, e);
  const code = gh.mint(SAM);
  await gh.finish(call, e, flow, code);
  const dump = JSON.stringify(['audit', 'sessions', 'mod_sessions', 'github_states', 'github_identities', 'owner_link', 'moderators', 'applications', 'rate', 'login_fails'].map((t) => e.DB.raw.prepare('SELECT * FROM ' + t).all()));
  for (const secret of [code, flow.state, 'test-client-secret', 'tok-' + code, 'admin-secret']) assert.ok(!dump.includes(secret), 'not stored: ' + secret.slice(0, 8));
});

test('Add links decisions are logged as such; the audit never holds a link', async () => {
  const e = env();
  const sam = await reviewer(e);
  await call(e, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'approve', category: 'violence_horror', source: 'links' }, as(sam.cookie));
  const row = e.DB.raw.prepare("SELECT actor, reason FROM audit WHERE action = 'approve'").get();
  assert.deepEqual({ ...row }, { actor: 'sam-b', reason: 'added by link' });
  assert.doesNotMatch(JSON.stringify(e.DB.raw.prepare('SELECT * FROM audit').all()), /pbkdf2|invite=|auth\/github/);
});

test('the schema can be run again over a live database, and an old audit row keeps its actor', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(sql('schema.sql'));
  db.prepare("INSERT INTO audit (ts, actor, action) VALUES (1, 'moderator', 'approve')").run();
  db.prepare("INSERT INTO moderators (username, display_name, created) VALUES ('sam', 'Sam', 1)").run();
  db.exec(sql('schema.sql')); db.exec(sql('schema.sql'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audit').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM moderators').get().n, 1);
  assert.doesNotMatch(sql('schema.sql'), /ALTER TABLE/i, 'no statement that fails the second time');
});

test('output escaping: reasons that look like markup are never HTML on the owner page', async () => {
  const e = env();
  await send(e, await applyAs(e), { ...application, reason: '<script>alert(1)</script> and more words here', contact: '"><svg onload=1>' });
  const row = e.DB.raw.prepare('SELECT display_name, reason, contact FROM applications').get();
  assert.doesNotMatch(JSON.stringify(row), /[<>]/, 'angle brackets are removed on the way in');
  const accounts = await (await call(e, 'GET', '/assets/accounts.js')).text();
  assert.doesNotMatch(accounts, /innerHTML/, 'and the page only uses textContent');
});

test('the new pages: served with the strict policy, the same header and footer, no inline script, scripts parse', async () => {
  const e = env();
  for (const p of ['/apply', '/moderate/account', '/moderate/moderators', '/moderate']) {
    const res = await call(e, 'GET', p);
    assert.equal(res.status, 200, p);
    const html = await res.text();
    assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
    assert.doesNotMatch(res.headers.get('content-security-policy'), /unsafe-inline/);
    assert.doesNotMatch(res.headers.get('content-security-policy'), /github/i, 'GitHub is reached by the Worker, not by the page: no new origin');
    assert.match(html, /<header class="top">/); assert.match(html, /<footer class="bottom">/);
    assert.doesNotMatch(html, /<script(?![^>]*src=)|\son[a-z]+=|style="/i, p + ' has no inline script or style');
  }
  const apply_ = await (await call(e, 'GET', '/apply')).text();
  assert.match(apply_, /name="website"/); assert.match(apply_, /href="\/auth\/github\?intent=apply"/); assert.match(apply_, /Code of conduct/i);
  assert.doesNotMatch(apply_, /name="username"|type="password"/, 'the application has no username or password field');
  const moderate = await (await call(e, 'GET', '/moderate')).text();
  assert.match(moderate, /href="\/auth\/github"/); assert.doesNotMatch(moderate, /Forgot your password|id="username"/);
  assert.equal((await call(e, 'GET', '/moderate/moderators')).headers.get('cache-control'), 'no-store');
  for (const f of ['accounts.js', 'site.js', 'moderate.js']) {
    const code = await (await call(e, 'GET', '/assets/' + f)).text();
    assert.doesNotThrow(() => new vm.Script(code), f);
    assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/, f);
  }
  const accounts = await (await call(e, 'GET', '/assets/accounts.js')).text();
  assert.doesNotMatch(accounts, /localStorage|sessionStorage|document\.cookie/, 'no token or link is kept in the browser');
  assert.match(await (await call(e, 'GET', '/faq')).text(), /href="\/apply"/);
});

test('the signed-out session answer says how to sign in; the token and tools keep working', async () => {
  const e = env();
  assert.deepEqual(await (await call(e, 'GET', '/admin/session')).json(), { signedIn: false, github: true, ownerGithub: 'owner-test', passwordFallback: false, passwordSetUp: false, tokenSignIn: false });
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, auth)).status, 200);
  assert.equal((await call(e, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'reject', reason: 'other' }, auth)).status, 200);
  assert.equal((await (await call(e, 'GET', '/admin/log', undefined, auth)).json()).items[0].actor, 'owner (token)');
});

test('disputes hide the contact from reviewers', async () => {
  const e = env();
  const sam = await reviewer(e);
  e.DB.raw.prepare("INSERT INTO disputes (type, id, contact, grounds, state, ts) VALUES ('channel', 'UC' || hex(randomblob(11)), 'mum@example.test', 'grounds text', 'open', 1)").run();
  const mod = await (await call(e, 'GET', '/admin/disputes', undefined, as(sam.cookie))).json();
  assert.equal(mod.items.length, 1);
  assert.ok(!('contact' in mod.items[0]));
  const own = await (await call(e, 'GET', '/admin/disputes', undefined, auth)).json();
  assert.equal(own.items[0].contact, 'mum@example.test');
});

test('an applicant confirms they are an adult; their contact stays with the account for the owner only; a paused account is told why at sign-in', async () => {
  const e = env();
  const minor = await send(e, await applyAs(e), { ...application, adult: undefined });
  assert.deepEqual([minor.status, (await minor.json()).error], [400, 'Please confirm that you are 18 or over. Reviewers must be adults.']);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM applications'), 0);
  assert.equal((await send(e, await applyAs(e), { ...application, contact: 'sam@example.org' })).status, 200);
  assert.equal(count(e, 'SELECT adult AS n FROM applications'), 1, 'that it was confirmed is recorded');
  const before = await (await call(e, 'GET', '/admin/moderators', undefined, auth)).json();
  assert.deepEqual([before.applications[0].adult, before.applications[0].contact], [true, 'sam@example.org']);
  const ok = await (await owner(e, '/admin/applications/decide', { id: before.applications[0].id, decision: 'approve' })).json();
  assert.equal(e.DB.raw.prepare('SELECT contact FROM applications').get().contact, null, 'the application no longer holds it');
  const after = await (await call(e, 'GET', '/admin/moderators', undefined, auth)).json();
  assert.equal(after.moderators[0].contact, 'sam@example.org', 'the owner can still reach them');
  const sam = (await sign(e, SAM, { ip: '6.6.6.1' })).session;
  for (const path of ['/admin/session', '/admin/log', '/admin/moderators']) {
    assert.doesNotMatch(await (await call(e, 'GET', path, undefined, as(sam))).text(), /sam@example\.org/, path);
  }
  for (const path of ['/api/v1/transparency', '/api/v1/status', '/list/manifest.json']) {
    assert.doesNotMatch(await (await call(e, 'GET', path)).text(), /sam@example\.org/, path);
  }
  assert.equal((await owner(e, '/admin/moderators/status', { id: ok.id, status: 'suspended', reason: 'Away until January.' })).status, 200);
  assert.equal((await sign(e, SAM, { ip: '6.6.6.2' })).res.headers.get('location'), '/moderate?signin=paused');
  assert.equal((await owner(e, '/admin/moderators/status', { id: ok.id, contact: null })).status, 200);
  assert.equal(e.DB.raw.prepare('SELECT contact FROM moderators').get().contact, null);
});

// ---------- security of the GitHub sign-in ----------

const approveVideo = (e, cookie, c) => call(e, 'POST', '/admin/decide', { type: 'video', id: V(c), decision: 'approve', category: 'violence_horror' }, as(cookie));

test('renaming a GitHub account escapes nothing: the limit, the log and the revert stay with the username, and the freed login is a different account', async () => {
  const e = env({ MOD_DECISIONS_HOURLY: '2' });
  const sam = await reviewer(e);
  assert.equal((await approveVideo(e, sam.cookie, 'a')).status, 200);
  assert.equal((await approveVideo(e, sam.cookie, 'b')).status, 200);
  assert.equal((await approveVideo(e, sam.cookie, 'c')).status, 429, 'the hourly limit is reached');
  // Rename on GitHub, sign in again: the same account, the same limit.
  const renamed = await sign(e, { id: SAM.id, login: 'brand-new-name' }, { ip: fromIp() });
  assert.ok(renamed.session);
  assert.equal((await approveVideo(e, renamed.session, 'd')).status, 429, 'a new sign-in under a new login does not reset the limit');
  assert.deepEqual({ ...e.DB.raw.prepare('SELECT username, github_login FROM moderators').get() }, { username: 'sam-b', github_login: 'brand-new-name' });
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM audit WHERE actor = 'brand-new-name'"), 0, 'the log never names the label');
  // The owner reverts by the (unchanged) username and still reaches the old rows.
  const since = new Date(Date.now() - 3600000).toISOString();
  const dry = await (await call(e, 'POST', '/admin/revert', { actor: 'sam-b', since, dryRun: true }, auth)).json();
  assert.ok(dry.reverted.length >= 2, JSON.stringify(dry).slice(0, 200));
  // A stranger who takes the freed login applies: a different GitHub id, so a different person, and the name clash is refused.
  const cookie = await applyAs(e, { id: 5555, login: 'sam-b' });
  assert.equal((await send(e, cookie)).status, 200);
  const list = await (await call(e, 'GET', '/admin/moderators', undefined, auth)).json();
  assert.equal(list.applications.length, 1);
  assert.equal(list.applications[0].taken, true, 'the owner is shown that the name is taken');
  const approve = await owner(e, '/admin/applications/decide', { id: list.applications[0].id, decision: 'approve' });
  assert.equal(approve.status, 409);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM moderators'), 1);
  assert.equal((await owner(e, '/admin/moderators/create', { username: 'sam-b' })).status, 409);
  // They cannot sign in as a reviewer either: not their history, not their account.
  assert.equal((await sign(e, { id: 5555, login: 'sam-b' }, { ip: fromIp() })).session, undefined);
});

test('a renamed login never becomes a reserved name or the owner: the owner second look stays complete, and every name the owner has used is closed to reviewers', async () => {
  const e = env();
  const boss = await ownerCookie(e);
  const sam = await reviewer(e);
  e.DB.raw.prepare("UPDATE moderators SET created = created - 20 * 86400000").run();
  // The reviewer's GitHub login becomes "admin" and then the owner's own login: the username (and so the log, the lists) is unchanged.
  for (const login of ['admin', 'Owner-Test']) {
    const r = await sign(e, { id: SAM.id, login }, { ip: fromIp() });
    assert.ok(r.session, login);
    const me = await (await call(e, 'GET', '/admin/session', undefined, { cookie: r.session })).json();
    assert.deepEqual([me.role, me.username], ['moderator', 'sam-b'], login + ' is a label, not an identity');
  }
  const C = 'UC' + 'm'.repeat(22), O = 'UC' + 'n'.repeat(22);
  const note = 'Every upload is the same horror series, start to end.';
  const decideAs = (cookie, body) => call(e, 'POST', '/admin/decide', body, as(cookie));
  assert.equal((await decideAs(sam.cookie, { type: 'channel', id: C, decision: 'approve', category: 'violence_horror', note })).status, 200);
  assert.equal((await decideAs(boss, { type: 'channel', id: O, decision: 'approve', category: 'violence_horror', note })).status, 200);
  const look = async () => (await (await call(e, 'GET', '/admin/session', undefined, { cookie: boss })).json()).channelAlerts.items.map((i) => [i.id, i.by]);
  assert.deepEqual(await look(), [[C, 'sam-b']], 'the reviewer is in the owner second look; the owner is not');
  // The owner renames their GitHub account: old and new names are both the owner's, never a reviewer's.
  const boss2 = (await sign(e, { id: OWNER.id, login: 'Owner-New' }, { ip: fromIp() })).session;
  assert.ok(boss2);
  assert.deepEqual(await look(), [[C, 'sam-b']], 'rows under the old owner login are still the owner\'s');
  assert.deepEqual(e.DB.raw.prepare('SELECT login FROM owner_logins ORDER BY login').all().map((r) => r.login), ['owner-new', 'owner-test']);
  assert.equal((await owner(e, '/admin/moderators/create', { username: 'owner-test' })).status, 400, 'the owner\'s old login cannot be made a reviewer');
  assert.equal((await owner(e, '/admin/moderators/create', { username: 'admin' })).status, 400);
  const stranger = await sign(e, { id: 31337, login: 'owner-test' }, { query: '?intent=apply', ip: fromIp() });
  assert.equal(stranger.apply, undefined, 'a stranger who takes the owner\'s old login cannot apply');
  assert.match(stranger.res.headers.get('location'), /signin=not_allowed/);
  // An application that is somehow already waiting under such a name is refused at approval.
  e.DB.raw.prepare("INSERT INTO applications (username, display_name, reason, created, adult, github_id, github_login) VALUES ('owner-test', 'owner-test', 'x', 1, 1, 31338, 'owner-test')").run();
  const id = e.DB.raw.prepare("SELECT id FROM applications WHERE github_id = 31338").get().id;
  assert.equal((await owner(e, '/admin/applications/decide', { id, decision: 'approve' })).status, 409);
});

test('an invite is bound to the GitHub login the owner types, which may differ from an old username; it needs a valid login', async () => {
  const e = env();
  const old = e.DB.raw.prepare("INSERT INTO moderators (username, display_name, pw_hash, status, created) VALUES ('old_name', 'Old', 'pbkdf2$x', 'active', 1)").run().lastInsertRowid;
  // An underscore is not a GitHub login: asking with no login is refused, and so is any invalid one.
  assert.equal((await owner(e, '/admin/moderators/reset', { id: Number(old) })).status, 400);
  for (const bad of ['-x', 'x-', 'a'.repeat(40), 'has space', 'with_underscore', '']) assert.equal((await owner(e, '/admin/moderators/reset', { id: Number(old), github: bad })).status, 400, bad);
  const made = await (await owner(e, '/admin/moderators/reset', { id: Number(old), github: 'Old-Name' })).json();
  assert.equal(made.githubLogin, 'old-name');
  assert.equal((await sign(e, { id: 900, login: 'old_name' }, { query: new URL(made.link).search, ip: fromIp() })).session, undefined, 'the old username is not the login');
  const ok = await sign(e, { id: 900, login: 'old-name' }, { query: new URL(made.link).search, ip: fromIp() });
  assert.ok(ok.session);
  assert.deepEqual({ ...e.DB.raw.prepare('SELECT username, github_login, github_id FROM moderators WHERE id = ?').get(Number(old)) }, { username: 'old_name', github_login: 'old-name', github_id: 900 });
  // The page asks for it: the button prompts for the login, checks the rules, and sends it.
  const { default: page } = { default: fs.readFileSync(__dirname + '/../src/accounts.mjs', 'utf8') };
  assert.match(page, /window\.prompt\('GitHub username/);
  assert.match(page, /send\('\/admin\/moderators\/reset', \{ id: m\.id, github: gl \}\)/);
});

test('OWNER_GITHUB has no default: with GitHub configured but no valid owner login, sign-in is not configured and the password form stays shut', async () => {
  for (const OWNER_GITHUB of [undefined, '', '-bad-', 'has space']) {
    const e = env({ OWNER_GITHUB });
    const s = await (await call(e, 'GET', '/admin/session')).json();
    assert.deepEqual([s.github, s.ownerGithub, s.passwordFallback], [false, '', false], String(OWNER_GITHUB));
    assert.equal((await call(e, 'GET', '/auth/github')).headers.get('location'), '/moderate?signin=not_configured');
    assert.equal((await call(e, 'GET', '/auth/github?intent=apply')).headers.get('location'), '/apply?signin=not_configured');
    assert.equal((await login(e, { token: 'admin-secret' })).status, 403, 'a missing owner setting does not reopen the break-glass form');
  }
  const ok = env({ OWNER_GITHUB: ' Owner-Test ' });
  assert.equal((await (await call(ok, 'GET', '/admin/session')).json()).github, true);
  assert.ok((await call(ok, 'GET', '/auth/github')).headers.get('location').startsWith('https://github.com/'));
});

test('Cloudflare\'s rate limiter, when bound, turns a burst away before the database; without it, or when it fails, the limits in the database apply', async () => {
  const e = env();
  const hits = new Map(), ip = (a) => ({ 'cf-connecting-ip': a });
  e.SIGNIN_RATE = { limit: async ({ key }) => { hits.set(key, (hits.get(key) || 0) + 1); return { success: hits.get(key) <= 3 }; } };
  // Starts and finishes share one allowance.
  for (let i = 0; i < 2; i++) assert.ok((await gh.begin(call, e, '', ip('41.0.0.1'))).to);
  assert.equal((await call(e, 'GET', '/auth/github/callback?code=abcdefgh&state=' + 'f'.repeat(64), undefined, ip('41.0.0.1'))).headers.get('location'), '/moderate?signin=expired');
  const real = e.DB;
  e.DB = new Proxy({}, { get() { throw new Error('the database was touched'); } });
  assert.equal((await call(e, 'GET', '/auth/github', undefined, ip('41.0.0.1'))).headers.get('location'), '/moderate?signin=busy');
  assert.equal((await call(e, 'GET', '/auth/github?intent=apply', undefined, ip('41.0.0.1'))).headers.get('location'), '/apply?signin=busy');
  assert.equal((await call(e, 'GET', '/auth/github/callback?code=abcdefgh&state=' + 'f'.repeat(64), undefined, ip('41.0.0.1'))).headers.get('location'), '/moderate?signin=busy');
  e.DB = real;
  assert.ok((await gh.begin(call, e, '', ip('41.0.0.2'))).to, 'another network is not affected');
  assert.ok([...hits.keys()].every((k) => /^[0-9a-f]{64}$/.test(k)), 'the limiter is given a hash, never an address');
  e.SIGNIN_RATE = { limit: async () => { throw new Error('down'); } };
  assert.ok((await gh.begin(call, e, '', ip('41.0.0.3'))).to, 'a limiter that fails does not close sign-in');
});

test('a flood of starts or of made-up callbacks cannot lock the owner out, and the shared allowance is spent only by a valid state', async () => {
  const e = env();
  const ipOf = (i) => '40.' + (i % 250) + '.' + Math.floor(i / 250) + '.1';
  for (let i = 0; i < 520; i++) assert.ok((await gh.begin(call, e, '', { 'cf-connecting-ip': ipOf(i) })).to, 'start ' + i);
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM rate WHERE key = 'ghstart:all' OR key = 'w:admin'"), 0, 'starts draw nothing from the shared counters');
  // Callbacks with no or a made-up state: per network only, nothing shared is charged.
  for (let i = 0; i < 30; i++) await call(e, 'GET', '/auth/github/callback?code=abcdefgh&state=' + 'f'.repeat(64), undefined, { 'cf-connecting-ip': ipOf(1000 + i) });
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM rate WHERE key = 'ghback:all' OR key = 'w:admin'"), 0, 'a callback without a valid state costs the shared allowance nothing');
  // The owner signs in, first time (pinned by login) ...
  assert.ok((await sign(e, OWNER, { ip: ipOf(2000) })).session, 'the owner, after 520 starts');
  // ... and strangers with valid states fill the service-wide hourly cap (400).
  let busy = 0;
  for (let i = 0; i < 410; i++) {
    const r = await sign(e, { id: 700000 + i, login: 'stranger-' + i }, { ip: ipOf(3000 + i) });
    if (r.res.headers.get('location') === '/moderate?signin=busy') busy++;
  }
  assert.ok(busy >= 8, 'the service-wide cap does close for strangers: ' + busy);
  assert.ok(count(e, "SELECT n FROM rate WHERE key = 'ghback:all'") <= 400);
  // Now the owner (pinned id) still signs in, and a stranger is still held.
  assert.ok((await sign(e, OWNER, { ip: ipOf(4000) })).session, 'the pinned owner id bypasses the service-wide cap');
  assert.equal((await sign(e, { id: 800000, login: 'late-comer' }, { ip: ipOf(4001) })).res.headers.get('location'), '/moderate?signin=busy');
  assert.ok(e.DB.raw.prepare("SELECT n FROM rate WHERE key = 'w:admin'").get().n <= 5000);
});

test('migration 0009 ends every sign-in made before the switch, remembers the owner login, and can be run again', async () => {
  const e = env();
  const boss = await ownerCookie(e);
  const sam = await reviewer(e);
  e.DB.raw.exec("INSERT INTO sessions (id_hash, created, expires) VALUES ('old', 1, 99999999999999)");
  assert.ok(count(e, 'SELECT COUNT(*) AS n FROM sessions') >= 2 && count(e, 'SELECT COUNT(*) AS n FROM mod_sessions') >= 1);
  e.DB.raw.exec('DELETE FROM owner_logins');
  e.DB.raw.exec(sql('migrations/0009_owner_logins.sql')); e.DB.raw.exec(sql('migrations/0009_owner_logins.sql'));
  assert.deepEqual([count(e, 'SELECT COUNT(*) AS n FROM sessions'), count(e, 'SELECT COUNT(*) AS n FROM mod_sessions')], [0, 0]);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM owner_logins'), 1);
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM migrations WHERE name = '0009_owner_logins'"), 1);
  assert.equal((await call(e, 'GET', '/admin/session', undefined, { cookie: boss })).status, 200);
  assert.equal((await (await call(e, 'GET', '/admin/session', undefined, { cookie: sam.cookie })).json()).signedIn, false);
});

test('GitHub is told to forget the token after /user is read (best effort: a failure changes nothing)', async () => {
  const e = env();
  gh.revoked.length = 0; gh.seen.length = 0;
  assert.ok((await sign(e, OWNER, { ip: fromIp() })).session);
  assert.equal(gh.revoked.length, 1, 'the token was revoked');
  const del = gh.seen.find((s) => s.method === 'DELETE');
  assert.equal(del.url, 'https://api.github.com/applications/test-client-id/grant');
  assert.match(del.headers.authorization, /^Basic /);
  assert.doesNotMatch(JSON.stringify(e.DB.raw.prepare('SELECT * FROM audit').all()), /tok-code/);
  // GitHub refusing, or the request failing altogether, does not stop the sign-in.
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => { if ((init.method || '') === 'DELETE') throw new Error('network'); return real(url, init); };
  try { assert.ok((await sign(e, OWNER, { ip: fromIp() })).session); } finally { globalThis.fetch = real; }
});
