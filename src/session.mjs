// SPDX-License-Identifier: AGPL-3.0-only
// Sign-in. Reviewers and the owner sign in with GitHub (github.mjs); that gives a random session id, kept in a cookie. Only the
// SHA-256 of the id is stored, so a copy of the database cannot be used to sign in. This file holds the sessions, and the owner's
// BREAK-GLASS password / token form (POST /admin/login), which works only while GitHub sign-in is not set up or ALLOW_PASSWORD_FALLBACK=1.
// The bearer token for the tools is unaffected. The limits below count the break-glass tries.
//
// Limits, all per 15 minutes (the numbers are the constants below). Every try is ONE row, written before the password
// is checked, by a statement that also counts, so parallel tries cannot slip past and a refused try writes nothing:
//   - one network (an IPv4 address, an IPv6 /64): 10 tries, at any name.
//   - one allocation (an IPv6 /48, an IPv4 /24): 30 tries, so a customer's many /64s do not each get ten.
//   - the whole service: 200 tries on the ordinary path; one reviewer name: 100 from all networks together.
//   - when either of those last two is used up, sign-in does not close at once: a network still under its own limits
//     gets 2 more tries on a slow path, so the owner or a reviewer with the RIGHT password still gets in from their
//     own address while others are guessing. The slow path has a ceiling too: 40 tries for the whole service.
//   - every try is counted as 15 billed rows against the accounts side's own daily allowance (5,000 rows, shared with
//     the password requests and applications), of which one network has a tenth (33 tries a day, right or wrong) and
//     one allocation a fifth: a source that uses its share up answers 429 until midnight UTC, and nobody else does.
// So guessing is bounded at 10 per network and 30 per allocation, and in all at 240 per 15 minutes (200 + 40), 140
// against one reviewer name, from however many networks. A flood that uses all 240 makes cookie sign-in wait for
// up to 15 minutes; the owner's bearer token (the tools) is not a sign-in and is never limited by any of this.
import { json, sha256, day, signInKey, signInWideKey, rateKey, wideKey, auditRow, readJson, slowDown, adminBudgets, githubOn, fallbackOn, ownerLogin, ownerNames } from './common.mjs';
import { parseHash, verifyPassword, same, DEFAULT_ITERATIONS } from './password.mjs';
import { tidyGithub } from './github.mjs';

// __Host-: the browser only accepts it over https, for this exact host, with Path=/ and no Domain, so a sibling site
// under the same parent name cannot plant one.
export const COOKIE = '__Host-gsb', MARKER = 'gsb_in';
export const SESSION_MS = 12 * 3600 * 1000;
const WINDOW_MS = 15 * 60 * 1000, MAX_TRIES = 10, MAX_ALL = 200, MAX_WIDE = 30, MAX_USER = 100, MAX_SLOW = 2, MAX_SLOW_ALL = 40;
export const SIGN_IN_LIMITS = { windowMinutes: 15, perNetwork: MAX_TRIES, wholeService: MAX_ALL, perName: MAX_USER, slowPathPerNetwork: MAX_SLOW };
const MAX_LOGIN_BYTES = 4096;
export const USERNAME = /^[a-z0-9_-]{3,20}$/;
const PRIVATE = { 'cache-control': 'no-store' };

export const cookieOf = (request, name) => {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
};
export const randomId = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const cookies = (id, maxAge) => [
  COOKIE + '=' + id + '; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + maxAge,
  // A hint for the pages (is there a Sign out to show?). It grants nothing.
  MARKER + '=' + (id ? '1' : '') + '; Secure; SameSite=Strict; Path=/; Max-Age=' + maxAge
];
const withCookies = (data, status, list) => {
  const res = json(data, status, PRIVATE);
  for (const c of list) res.headers.append('set-cookie', c);
  return res;
};

// Is this request from a signed-in browser? Looks the cookie's hash up and checks it has not expired.
export async function signedIn(request, env, now) {
  const w = await who(request, env, now);
  return !!w && w.kind === 'session';
}

// Who is calling: the bearer token ('owner (token)'), the owner's cookie ('owner'), or a reviewer's cookie (their
// username). A reviewer whose account is not active has no session, even if a row survives. null when nobody.
export async function who(request, env, now) {
  const given = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  // Hashes are compared so the time taken says nothing about the token.
  if (given && env.ADMIN_TOKEN && (await sha256(given)) === (await sha256(env.ADMIN_TOKEN))) {
    return { kind: 'token', role: 'owner', actor: 'owner (token)', username: 'owner', displayName: 'Owner' };
  }
  const id = cookieOf(request, COOKIE);
  if (!/^[0-9a-f]{64}$/.test(id)) return null;
  const h = await sha256('session:' + id);
  const own = await env.DB.prepare('SELECT expires, login, github_id FROM sessions WHERE id_hash = ?').bind(h).first();
  // The owner who signed in with GitHub is named by their login everywhere (the log, the header); the break-glass password is 'owner'.
  if (own && own.expires > now) return own.login ? { kind: 'session', role: 'owner', actor: own.login, username: own.login, displayName: own.login, github: true, githubId: own.github_id || null, hash: h }
    : { kind: 'session', role: 'owner', actor: 'owner', username: 'owner', displayName: 'Owner', hash: h };
  const m = await env.DB.prepare('SELECT m.id, m.username, m.display_name, m.github_id FROM mod_sessions s JOIN moderators m ON m.id = s.moderator_id ' +
    "WHERE s.id_hash = ? AND s.expires > ? AND m.status = 'active'").bind(h, now).first();
  return m ? { kind: 'session', role: 'moderator', actor: m.username, username: m.username, displayName: m.display_name, id: m.id, githubId: m.github_id || null, hash: h } : null;
}

// A request that changes something with only a cookie behind it must come from our own page: the custom header
// cannot be sent cross-site without a CORS preflight (which this service refuses), and Origin must match.
export function sameSite(request) {
  if (request.headers.get('x-gsb') !== '1') return false;
  const origin = request.headers.get('origin');
  return !origin || origin === new URL(request.url).origin;
}

export const passwordSetUp = (env) => !!parseHash(env.ADMIN_PASSWORD_HASH);

// One row per try in login_fails: ip_hash (the network), net_hash (the allocation), name_hash (the reviewer name
// tried, NULL for the owner), slow (1 on the slow path). Rows live 15 minutes. Returns 'ok', 'slow' or null (refused).
// The two counts for the whole service are not scans of this table: they are counters in `rate`, one per five
// minutes ('login:all', 'login:slow'), and the last three are added up (so "15 minutes" is 10 to 15 for those two).
// A try is ONE batch, which D1 runs as one transaction: a guard first (it fails the batch, on rate.n NOT NULL, when a
// limit is reached or the accounts' daily write allowance is spent, so nothing is written), then the row, then the counters.
const N = (where) => '(SELECT COUNT(*) FROM login_fails WHERE ts > ? AND ' + where + ')';
// What one try is billed, as an upper estimate: its row with four indexes (5), the same again when it is deleted, and
// its counters.
const BUCKET_MS = 5 * 60 * 1000, TRY_ROWS = 15;
const bucket = (t) => new Date(Math.floor(t / BUCKET_MS) * BUCKET_MS).toISOString().slice(0, 16);
const RECENT = '(SELECT COALESCE(SUM(n), 0) FROM rate WHERE key = ? AND day IN (?, ?, ?))';
const UP = 'INSERT INTO rate (day, key, n) VALUES (?, ?, ?) ON CONFLICT(day, key) DO UPDATE SET n = n + ?';
const ROOM = 'COALESCE((SELECT n FROM rate WHERE day = ? AND key = ?), 0) + ? <= ?';
// rk, wk: today's keys for the network and the allocation (their shares of the accounts' allowance).
async function admit(env, ip, wide, name, now, rk, wk) {
  const since = now - WINDOW_MS, b = [bucket(now), bucket(now - BUCKET_MS), bucket(now - 2 * BUCKET_MS)], today = day(now);
  const shares = adminBudgets(env, TRY_ROWS, rk, wk);     // [key, limit, 'day', rows] for the network, the allocation, the service
  // The caller's own counts first, by index: an address that is over its limit costs a handful of rows to refuse.
  const own = (await env.DB.prepare('SELECT ' + N('ip_hash = ?') + ' AS mine, ' + N('net_hash = ?') + ' AS wide').bind(since, ip, since, wide).first()) || { mine: 0, wide: 0 };
  if (own.mine >= MAX_TRIES || own.wide >= MAX_WIDE) return null;
  const mine = N('ip_hash = ?') + ' < ? AND ' + N('net_hash = ?') + ' < ? AND ' + shares.map(() => ROOM).join(' AND ');
  const binds = [since, ip, MAX_TRIES, since, wide, MAX_WIDE];
  for (const [key, limit] of shares) binds.push(today, key, TRY_ROWS, limit);
  const attempt = async (slow, more, moreBinds, counter) => {
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO rate (day, key, n) SELECT 'guard', 'guard', NULL WHERE NOT (" + mine + ' AND ' + more + ')').bind(...binds, ...moreBinds),
        env.DB.prepare('INSERT INTO login_fails (ip_hash, ts, name_hash, net_hash, slow) VALUES (?, ?, ?, ?, ?)').bind(ip, now, name, wide, slow),
        env.DB.prepare(UP).bind(b[0], counter, 1, 1),
        ...shares.map(([key]) => env.DB.prepare(UP).bind(today, key, TRY_ROWS, TRY_ROWS))]);
      return true;
    } catch (e) {
      // Nothing was written. Was it the guard? The usual wording says so at once; any other wording is not taken for a
      // failure before the same condition has been read once more (only then). Not met: refused. Met: a real failure.
      if (/NOT NULL|constraint/i.test(String(e && e.message))) return false;
      const met = await env.DB.prepare('SELECT (' + mine + ' AND ' + more + ') AS ok').bind(...binds, ...moreBinds).first();
      if (met && !met.ok) return false;
      throw e;
    }
  };
  if (await attempt(0, RECENT + ' < ? AND (? IS NULL OR ' + N('name_hash = ?') + ' < ?)', ['login:all', ...b, MAX_ALL, name, since, name, MAX_USER], 'login:all')) return 'ok';
  if (await attempt(1, N('slow = 1 AND ip_hash = ?') + ' < ? AND ' + RECENT + ' < ?', [since, ip, MAX_SLOW, 'login:slow', ...b, MAX_SLOW_ALL], 'login:slow')) return 'slow';
  // Which it was: a share of the accounts' allowance used up (this network's, this allocation's, the service's), or the sign-in limits.
  const used = {};
  for (const r of (await env.DB.prepare('SELECT key, n FROM rate WHERE day = ? AND key IN (?, ?, ?)').bind(today, ...shares.map((c) => c[0])).all()).results) used[r.key] = r.n;
  const spent = shares.find(([key, limit]) => (used[key] || 0) + TRY_ROWS > limit);
  return spent ? { spent: spent[0] } : null;
}
const TOO_MANY = () => json({ error: 'too many tries: wait 15 minutes', retryAfter: WINDOW_MS / 1000, limit: 'sign_in' }, 429, { ...PRIVATE, 'retry-after': String(WINDOW_MS / 1000) });
export const PAUSED = 'This account is paused. Contact the owner.';

// A fixed hash to check against when the username is unknown or not usable, so the time taken says nothing about it.
// Made once with password.mjs (no secret in it). One derive, at a bounded iteration count (10,000 to 100,000, as the real accounts).
const DUMMY = 'pbkdf2$20000$scDA3BfHM4c0GwAzkG9NYg==$iJVeiUYl8Q6RWAP6aSkTIh/q/YgN7C8+VgD5xcPJ5Nk=';
const iterations = (env) => { const n = Number(env.GSB_ITERATIONS); return n >= 10000 && n <= 100000 ? n : DEFAULT_ITERATIONS; };
async function wasteTime(env, password) {
  const p = parseHash(DUMMY), n = iterations(env);
  const stored = n === p.iterations ? DUMMY : 'pbkdf2$' + n + '$' + DUMMY.split('$').slice(2).join('$');
  try { await verifyPassword(password, stored); } catch (e) { /* the runtime cannot do it; the caller answers anyway */ }
}

export async function login(request, env, now) {
  if (!sameSite(request)) return json({ error: 'not from this site' }, 403, PRIVATE);
  if (!fallbackOn(env)) return json({ error: 'Password sign-in is turned off. Sign in with GitHub.', code: 'github_only' }, 403, PRIVATE);
  const read = await readJson(request, MAX_LOGIN_BYTES, PRIVATE);
  if (read.refused) return read.refused;
  const body = read.body;
  const ip = await signInKey(request, env), wide = await signInWideKey(request, env);
  const name = typeof body.username === 'string' ? body.username.trim().toLowerCase().slice(0, 40) : '';
  const owner = name === '' || name === 'owner';
  const userKey = owner ? null : await sha256('user:' + name);
  const let_in = await admit(env, ip, wide, userKey, now, await rateKey(request, env, now), await wideKey(request, env, now));
  if (!let_in) return TOO_MANY();
  // A share of the accounts' daily write allowance is used up (this network's, this allocation's, or all of it): this
  // sign-in waits for midnight UTC. Open sessions and the tools' token go on working.
  if (let_in.spent) return slowDown(now, 'day', let_in.spent);
  if (Math.random() < 0.05) await env.DB.prepare('DELETE FROM login_fails WHERE ts < ?').bind(now - WINDOW_MS).run();
  let ok = false;
  if (typeof body.password === 'string') {
    if (body.password.length > 200) return json({ error: 'wrong username or password' }, 401, PRIVATE);
    if (owner) {
      if (!passwordSetUp(env)) return json({ error: 'password sign-in is not set up' }, 400, PRIVATE);
      try { ok = await verifyPassword(body.password, env.ADMIN_PASSWORD_HASH); } catch (e) {
        console.error('password check failed', e && e.message);
        return json({ error: 'password sign-in is not available right now; use the token sign-in below', code: 'password_unavailable' }, 503, PRIVATE);
      }
    } else {
      // Reviewers have no password: any other name gets the same work and the same answer as a wrong owner password.
      await wasteTime(env, body.password);
    }
  } else if (typeof body.token === 'string' && env.ADMIN_TOKEN) {
    // The owner's token sign-in. Hashes are compared so the time taken says nothing about the token.
    ok = same(new TextEncoder().encode(await sha256(body.token.slice(0, 400))), new TextEncoder().encode(await sha256(env.ADMIN_TOKEN)));
  } else return json({ error: 'password needed' }, 400, PRIVATE);
  if (!ok) {
    return json({ error: 'wrong username or password' }, 401, PRIVATE);
  }
  const id = randomId();
  const hash = await sha256('session:' + id);
  // The owner signing in clears the network's failed guesses.
  const stmts = [env.DB.prepare('DELETE FROM login_fails WHERE ip_hash = ?').bind(ip)];
  // via: 'token' when the admin token was typed into the form, so those sessions can be told apart (and ended) when the token is changed.
  const via = typeof body.password === 'string' ? 'password' : 'token';
  stmts.push(env.DB.prepare('INSERT INTO sessions (id_hash, created, expires, via) VALUES (?, ?, ?, ?)').bind(hash, now, now + SESSION_MS, via),
    auditRow(env, now, 'owner', 'login', 'moderator', 'owner', null, via === 'token' ? 'token' : 'break-glass'));
  await env.DB.batch(stmts);
  return withCookies({ ok: true, role: 'owner', username: 'owner' }, 200, cookies(id, SESSION_MS / 1000));
}

export async function logout(request, env, now) {
  if (!sameSite(request)) return json({ error: 'not from this site' }, 403, PRIVATE);
  const id = cookieOf(request, COOKIE);
  if (/^[0-9a-f]{64}$/.test(id)) {
    const h = await sha256('session:' + id);
    await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(h), env.DB.prepare('DELETE FROM mod_sessions WHERE id_hash = ?').bind(h)]);
  }
  return withCookies({ ok: true }, 200, cookies('', 0));
}

export async function status(request, env, now) {
  const w = await who(request, env, now);
  const fallback = fallbackOn(env);
  const out = { signedIn: !!w && w.kind === 'session', github: githubOn(env), ownerGithub: ownerLogin(env), passwordFallback: fallback, passwordSetUp: fallback && passwordSetUp(env), tokenSignIn: fallback && !!env.ADMIN_TOKEN };
  if (out.signedIn) {
    Object.assign(out, { role: w.role, username: w.username, displayName: w.displayName });
    // What is waiting for this person: open disputes for everyone signed in; applications for the owner.
    const n = async (sql) => Number(((await env.DB.prepare(sql).first()) || { n: 0 }).n) || 0;
    out.waiting = { disputes: await n("SELECT COUNT(*) AS n FROM disputes WHERE state = 'open'") };
    if (w.role === 'owner') {
      out.waiting.applications = await n("SELECT COUNT(*) AS n FROM applications WHERE status = 'pending'");
      // Reviewers who ran into one of their limits in the last 7 days (History, "limit reached", says which).
      out.alerts = Number(((await env.DB.prepare("SELECT COUNT(DISTINCT actor) AS n FROM audit WHERE action = 'limit reached' AND actor <> 'service' AND ts > ?").bind(now - 7 * 86400000).first()) || { n: 0 }).n) || 0;
      // Every whole channel a moderator (not the owner) put on the list in the last 7 days, for the owner's second look.
      const mine = await ownerNames(env), qs = mine.map(() => '?').join(', ');
      const listed = (await env.DB.prepare("SELECT a.id, a.actor AS by, a.category, MAX(a.ts) AS ts FROM audit a WHERE a.type = 'channel' AND a.action IN ('approve', 'relist') AND a.ts > ? " +
        'AND a.actor NOT IN (' + qs + ') GROUP BY a.id ORDER BY ts DESC LIMIT 50').bind(now - 7 * 86400000, ...mine).all()).results;
      const total = listed.length < 50 ? listed.length : Number(((await env.DB.prepare("SELECT COUNT(DISTINCT id) AS n FROM audit WHERE type = 'channel' AND action IN ('approve', 'relist') AND ts > ? " +
        'AND actor NOT IN (' + qs + ')').bind(now - 7 * 86400000, ...mine).first()) || { n: 0 }).n) || 0;
      out.channelAlerts = { count: total, days: 7, items: listed };
    }
  }
  return json(out, 200, PRIVATE);
}

export async function tidy(env, now) {
  return [env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
    env.DB.prepare('DELETE FROM mod_sessions WHERE expires < ?').bind(now),
    env.DB.prepare('DELETE FROM login_fails WHERE ts < ?').bind(now - WINDOW_MS),
    ...await tidyGithub(env, now)];
}
