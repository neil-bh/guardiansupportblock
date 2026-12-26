// SPDX-License-Identifier: AGPL-3.0-only
// Sign in with GitHub (OAuth web flow with state and PKCE). Reviewers, the owner and applicants all come in this way.
//   GET /auth/github[?intent=signin|apply][&invite=<token>][&next=<local path>]  starts: a one-time state row, a cookie that binds it
//                                                  to this browser, then a redirect to GitHub (scope read:user only, no email, no repo).
//   GET /auth/github/callback?code=&state=         finishes: state checked (once, this browser, 10 minutes), the code exchanged and
//                                                  GitHub's /user read, both from the Worker and never from the page.
// The person is known by GitHub's numeric id (it never changes). A reviewer's USERNAME is fixed when the account is made or approved: everything
// that is counted or remembered per reviewer (limits, the log, who listed what) is keyed on it. The GitHub login is only a label, refreshed at each
// sign-in, so renaming a GitHub account escapes nothing and a stranger who takes a freed login inherits nothing.
// Nothing is kept of GitHub's token: it is used for one /user call and dropped. Every refusal is a redirect to a page with a short code
// (?signin=<code>), the same whether an account exists or not.
import { sha256, rateKey, wideKey, signInKey, limits, adminBudgets, auditRow, configured, githubOn, ownerLogin, isOwnerOrReserved, siteOrigin, GITHUB_LOGIN, SAFE } from './common.mjs';
import { SESSION_MS, cookies, randomId, cookieOf } from './session.mjs';

export const STATE_COOKIE = '__Host-gsb_gh', APPLY_COOKIE = '__Host-gsb_ap';
export const CALLBACK_PATH = '/auth/github/callback';
const STATE_MS = 10 * 60 * 1000, APPLY_MS = 3600 * 1000;
const GH_AUTHORIZE = 'https://github.com/login/oauth/authorize', GH_TOKEN = 'https://github.com/login/oauth/access_token', GH_USER = 'https://api.github.com/user';
// Where a person may be sent after signing in: our own reviewer and application pages, nothing else.
const NEXT = /^\/(?:moderate(?:\/[a-z]{1,20})?|apply)$/;
export const safeNext = (v, fallback = '/moderate') => (typeof v === 'string' && NEXT.test(v) ? v : fallback);
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// The browser's nonce travels in a cookie as <nonce>.<MAC>, the MAC keyed by the service's SALT, so a made-up cookie is refused with no database read.
async function mac(env, nonce) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('gsb-github:' + env.SALT), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex2(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(nonce))));
}
const hex2 = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
async function nonceOf(request, env) {
  const v = cookieOf(request, STATE_COOKIE), m = /^([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(v);
  return m && (await mac(env, m[1])) === m[2] ? m[1] : null;
}

const redirect = (to, extra = []) => {
  const res = new Response(null, { status: 303, headers: { location: to, 'cache-control': 'no-store', ...SAFE } });
  for (const c of extra) res.headers.append('set-cookie', c);
  return res;
};
const clearState = STATE_COOKIE + '=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0';
const refuse = (page, code) => redirect(page + '?signin=' + code, [clearState]);
// A sign-in that worked goes to the page through a page of ours, not a redirect: a cookie set on a redirect that began on github.com is
// not sent on the very next request (SameSite=Strict), so the page would open signed out. A link our own page follows is same-site.
function hop(to, list) {
  const at = to.replace(/&/g, '&amp;');
  // The page carries where to go; /assets/continue.js replaces this page in the history with it at once (the meta refresh is
  // the fallback when scripts are off). The page it lands on makes the header's account menu from the session cookie that
  // this answer set, so the badge is there in its first answer.
  const res = new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=' + at +
    '"><title>Signing in</title><body data-next="' + at + '"><p>Signed in. <a href="' + at + '">Continue</a></p><script src="/assets/continue.js"></script></body></html>',
  { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...SAFE, 'content-security-policy': "default-src 'none'; script-src 'self'; frame-ancestors 'none'" } });
  for (const c of list) res.headers.append('set-cookie', c);
  return res;
}

// Per-network limits, for every start and every finish: they cost the shared allowance nothing, so a flood cannot spend it.
// The shared daily allowance and the service-wide hourly cap are charged only for a callback whose state was valid (see `service`), and
// never for the owner, so a flood of made-up requests cannot lock out the owner or anyone with a real sign-in under way.
// Before them, Cloudflare's own rate limiter (the SIGNIN_RATE binding, 20 a minute per network for starts and finishes together) turns a
// burst away without touching the database. It is approximate and per Cloudflare location, so the exact limits here stay. A copy without
// the binding, or a limiter that fails, goes on to those limits.
async function burst(request, env) {
  if (!env.SIGNIN_RATE) return false;
  try { return (await env.SIGNIN_RATE.limit({ key: await signInKey(request, env) })).success === false; } catch (e) { return false; }
}
async function counted(request, env, now, name, per, perWide) {
  if (await burst(request, env)) return false;
  const ip = await rateKey(request, env, now), wk = await wideKey(request, env, now);
  const gate = await limits(env, [[name + ':' + ip, per, 'hour'], [name + '48:' + wk, perWide, 'hour']], now);
  return gate.ok && await gate.take();
}
async function service(request, env, now) {
  const ip = await rateKey(request, env, now), wk = await wideKey(request, env, now);
  const gate = await limits(env, [['ghback:all', 400, 'hour'], ...adminBudgets(env, 12, ip, wk)], now);
  return gate.ok && await gate.take();
}

export async function start(request, env, now) {
  const url = new URL(request.url);
  const intent = url.searchParams.get('intent') === 'apply' ? 'apply' : 'signin';
  const page = intent === 'apply' ? '/apply' : '/moderate';
  if (!configured(env)) return refuse(page, 'unavailable');
  if (!githubOn(env)) return refuse(page, 'not_configured');
  if (!(await counted(request, env, now, 'ghstart', 30, 90))) return refuse(page, 'busy');
  const invite = url.searchParams.get('invite');
  const inviteHash = typeof invite === 'string' && /^[0-9a-f]{64}$/.test(invite) ? await sha256('reset:' + invite) : null;
  const next = safeNext(url.searchParams.get('next'), intent === 'apply' ? '/apply' : '/moderate');
  const state = hex(32), nonce = hex(16), verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  await env.DB.prepare('INSERT INTO github_states (state_hash, nonce_hash, verifier, intent, invite_hash, next, created, expires) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(await sha256('ghstate:' + state), await sha256('ghnonce:' + nonce), verifier, intent, inviteHash, next, now, now + STATE_MS).run();
  const to = new URL(GH_AUTHORIZE);
  to.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  to.searchParams.set('redirect_uri', siteOrigin(env, request) + CALLBACK_PATH);
  to.searchParams.set('scope', 'read:user');
  to.searchParams.set('state', state);
  to.searchParams.set('code_challenge', challenge);
  to.searchParams.set('code_challenge_method', 'S256');
  to.searchParams.set('allow_signup', 'false');
  // Lax, not Strict: the browser comes back from github.com, and a Strict cookie would not be sent on that request.
  return redirect(to.toString(), [STATE_COOKIE + '=' + nonce + '.' + await mac(env, nonce) + '; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + STATE_MS / 1000]);
}

// Best effort: GitHub forgets the grant, so the token is not just dropped but dead. Needs the OAuth app's own credentials; any failure is ignored.
async function revoke(env, token) {
  try {
    await fetch('https://api.github.com/applications/' + encodeURIComponent(env.GITHUB_CLIENT_ID) + '/grant', { method: 'DELETE',
      headers: { accept: 'application/vnd.github+json', authorization: 'Basic ' + btoa(env.GITHUB_CLIENT_ID + ':' + env.GITHUB_CLIENT_SECRET), 'content-type': 'application/json', 'user-agent': 'GuardianSupportBlock', 'x-github-api-version': '2022-11-28' },
      body: JSON.stringify({ access_token: token }), signal: AbortSignal.timeout(4000) });
  } catch (e) { /* ignored */ }
}

// Exchange the code and read who this is: { id, login, created } or null. Any failure, of any kind, is the same null.
async function whoIsThis(env, request, code, verifier) {
  try {
    const body = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: siteOrigin(env, request) + CALLBACK_PATH, code_verifier: verifier });
    const got = await fetch(GH_TOKEN, { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'GuardianSupportBlock' }, body, signal: AbortSignal.timeout(8000) });
    const t = got.ok ? await got.json() : null;
    if (!t || typeof t.access_token !== 'string' || !t.access_token) return null;
    const res = await fetch(GH_USER, { headers: { accept: 'application/vnd.github+json', authorization: 'Bearer ' + t.access_token, 'user-agent': 'GuardianSupportBlock', 'x-github-api-version': '2022-11-28' }, signal: AbortSignal.timeout(8000) });
    const u = res.ok ? await res.json() : null;
    await revoke(env, t.access_token);
    const login = u && typeof u.login === 'string' ? u.login.toLowerCase() : '';
    if (!u || !Number.isSafeInteger(u.id) || u.id <= 0 || !GITHUB_LOGIN.test(login)) return null;
    const created = Date.parse(u.created_at);
    return { id: u.id, login, created: Number.isFinite(created) ? created : null };
  } catch (e) { return null; }
}

async function newSession() {
  const id = randomId();
  return { id, hash: await sha256('session:' + id) };
}

export async function callback(request, env, now) {
  const url = new URL(request.url);
  if (!configured(env)) return refuse('/moderate', 'unavailable');
  if (!githubOn(env)) return refuse('/moderate', 'not_configured');
  if (!(await counted(request, env, now, 'ghback', 20, 60))) return refuse('/moderate', 'busy');
  const code = url.searchParams.get('code') || '', state = url.searchParams.get('state') || '';
  const nonce = await nonceOf(request, env);
  // One answer for a missing, wrong, used or old state, and for another browser's: the sign-in has to be started again.
  const row = nonce && /^[0-9a-f]{64}$/.test(state)
    ? await env.DB.prepare('SELECT * FROM github_states WHERE state_hash = ?').bind(await sha256('ghstate:' + state)).first() : null;
  if (!row || row.used || row.expires <= now || row.nonce_hash !== await sha256('ghnonce:' + nonce)) return refuse('/moderate', 'expired');
  const claim = await env.DB.prepare('UPDATE github_states SET used = 1 WHERE state_hash = ? AND used = 0').bind(row.state_hash).run();
  if (!claim.meta || claim.meta.changes !== 1) return refuse('/moderate', 'expired');
  const page = row.intent === 'apply' ? '/apply' : '/moderate';
  if (url.searchParams.get('error')) return refuse(page, 'cancelled');
  if (!/^[A-Za-z0-9_-]{8,200}$/.test(code)) return refuse(page, 'expired');
  const gh = await whoIsThis(env, request, code, row.verifier);
  if (!gh) return refuse(page, 'github_error');
  const next = safeNext(row.next, page);
  const link = await env.DB.prepare('SELECT github_id FROM owner_link WHERE id = 1').first();
  // The owner (the pinned id, or before the first sign-in the one login named in OWNER_GITHUB) is never turned away by the service-wide caps.
  const maybeOwner = link ? link.github_id === gh.id : gh.login === ownerLogin(env);
  if (!maybeOwner && !(await service(request, env, now))) return refuse(page, 'busy');

  // 1. The owner: by the pinned numeric id; the first time, by the login in OWNER_GITHUB (which then pins the id).
  let isOwner = false;
  if (link) isOwner = link.github_id === gh.id;
  else if (gh.login === ownerLogin(env)) {
    const pin = await env.DB.prepare('INSERT OR IGNORE INTO owner_link (id, github_id, github_login, linked) VALUES (1, ?, ?, ?)').bind(gh.id, gh.login, now).run();
    isOwner = !!pin.meta && pin.meta.changes === 1;
    if (!isOwner) isOwner = (await env.DB.prepare('SELECT github_id FROM owner_link WHERE id = 1').first() || {}).github_id === gh.id;
  }
  if (isOwner) {
    const s = await newSession();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO sessions (id_hash, created, expires, via, login, github_id) VALUES (?, ?, ?, ?, ?, ?)').bind(s.hash, now, now + SESSION_MS, 'github', gh.login, gh.id),
      env.DB.prepare('UPDATE owner_link SET github_login = ? WHERE id = 1').bind(gh.login),
      env.DB.prepare('INSERT OR IGNORE INTO owner_logins (login, seen) VALUES (?, ?)').bind(gh.login, now),
      env.DB.prepare('DELETE FROM sessions WHERE login = ? AND id_hash NOT IN (SELECT id_hash FROM sessions WHERE login = ? ORDER BY created DESC, rowid DESC LIMIT 5)').bind(gh.login, gh.login),
      auditRow(env, now, gh.login, 'login', 'moderator', gh.login, null, 'github')]);
    return hop(next, [...cookies(s.id, SESSION_MS / 1000), clearState]);
  }

  // 2. A reviewer, by GitHub id.
  let mod = await env.DB.prepare('SELECT id, username, status FROM moderators WHERE github_id = ?').bind(gh.id).first();
  // 3. An invite link for a reviewer the owner made: it works once, only for the login the owner named, and links this GitHub id.
  if (!mod && row.invite_hash) {
    const inv = await env.DB.prepare('SELECT t.token_hash, t.moderator_id, t.github_login, m.username, m.status FROM reset_tokens t JOIN moderators m ON m.id = t.moderator_id ' +
      "WHERE t.token_hash = ? AND t.used = 0 AND t.expires > ? AND t.purpose = 'invite' AND m.github_id IS NULL AND m.status <> 'suspended'").bind(row.invite_hash, now).first();
    if (inv && (inv.github_login || inv.username) === gh.login) {
      const took = await env.DB.prepare('UPDATE reset_tokens SET used = 1 WHERE token_hash = ? AND used = 0 AND expires > ?').bind(inv.token_hash, now).run();
      if (took.meta && took.meta.changes === 1) {
        await env.DB.batch([
          env.DB.prepare("UPDATE moderators SET github_id = ?, github_login = ?, status = 'active' WHERE id = ? AND github_id IS NULL").bind(gh.id, gh.login, inv.moderator_id),
          env.DB.prepare('UPDATE reset_tokens SET used = 1 WHERE moderator_id = ?').bind(inv.moderator_id),
          auditRow(env, now, inv.username, 'invite accepted', 'moderator', inv.username, null, 'github')]);
        mod = { id: inv.moderator_id, username: inv.username, status: 'active' };
      }
    }
  }
  if (mod) {
    if (mod.status === 'suspended') return refuse('/moderate', 'paused');
    if (mod.status !== 'active') return refuse('/moderate', 'not_reviewer');
    const s = await newSession();
    // The login is a label that can change; the username (what limits and the log are keyed on) never does.
    await env.DB.batch([
      env.DB.prepare('INSERT INTO mod_sessions (id_hash, moderator_id, created, expires) VALUES (?, ?, ?, ?)').bind(s.hash, mod.id, now, now + SESSION_MS),
      env.DB.prepare('DELETE FROM mod_sessions WHERE moderator_id = ? AND id_hash NOT IN (SELECT id_hash FROM mod_sessions WHERE moderator_id = ? ORDER BY created DESC, rowid DESC LIMIT 5)').bind(mod.id, mod.id),
      env.DB.prepare('UPDATE moderators SET github_login = ?, last_login = ? WHERE id = ?').bind(gh.login, now, mod.id),
      auditRow(env, now, mod.username, 'login', 'moderator', mod.username, null, 'github')]);
    return hop(next, [...cookies(s.id, SESSION_MS / 1000), clearState]);
  }

  // 4. Someone applying: their GitHub identity is held for an hour so the form can be sent.
  if (row.intent === 'apply') {
    const minDays = Number(env.MIN_GITHUB_AGE_DAYS === undefined || env.MIN_GITHUB_AGE_DAYS === '' ? 30 : env.MIN_GITHUB_AGE_DAYS);
    const age = Number.isFinite(minDays) && minDays >= 0 ? minDays : 30;
    if (await isOwnerOrReserved(env, gh.login)) return refuse('/apply', 'not_allowed');
    if (gh.created === null || gh.created > now - age * 86400000) return refuse('/apply', 'too_new');
    const id = randomId();
    await env.DB.prepare('INSERT INTO github_identities (id_hash, github_id, github_login, created, expires) VALUES (?, ?, ?, ?, ?)')
      .bind(await sha256('apply:' + id), gh.id, gh.login, now, now + APPLY_MS).run();
    return hop('/apply?github=1&as=' + gh.login, [APPLY_COOKIE + '=' + id + '; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + APPLY_MS / 1000, clearState]);
  }
  // 5. Anyone else: not a reviewer.
  return refuse('/moderate', 'not_reviewer');
}

// Who applied: the GitHub identity behind the application cookie, or null.
export async function applicant(request, env, now) {
  const id = cookieOf(request, APPLY_COOKIE);
  if (!/^[0-9a-f]{64}$/.test(id)) return null;
  const row = await env.DB.prepare('SELECT github_id, github_login FROM github_identities WHERE id_hash = ? AND expires > ?').bind(await sha256('apply:' + id), now).first();
  return row ? { id: row.github_id, login: row.github_login, hash: await sha256('apply:' + id) } : null;
}
export const clearApplyCookie = () => APPLY_COOKIE + '=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0';

export async function tidyGithub(env, now) {
  return [env.DB.prepare('DELETE FROM github_states WHERE expires < ?').bind(now - 3600000),
    env.DB.prepare('DELETE FROM github_identities WHERE expires < ?').bind(now)];
}
