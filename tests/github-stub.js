// SPDX-License-Identifier: AGPL-3.0-only
// A stand-in for GitHub's OAuth endpoints (the code exchange and /user), and a helper that signs in through the real routes of the
// Worker with it. Nothing here reaches the network: global fetch is replaced while a test runs.
const assert = require('node:assert');

const real = globalThis.fetch;
const people = new Map();      // code -> { id, login, created_at }
const revoked = [];            // tokens GitHub was told to forget
const seen = [];               // what the Worker sent to GitHub: { url, method, body, headers }
let n = 0;
const DAY = 86400000;
const OLD = new Date(Date.now() - 400 * DAY).toISOString();

// A person who can sign in: mint() returns the code GitHub would put in the redirect.
const mint = (person) => { const code = 'code' + (++n).toString().padStart(8, '0'); people.set(code, { created_at: OLD, ...person }); return code; };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (!/^https:\/\/(github\.com|api\.github\.com)\//.test(u)) return real(url, init);
  const body = init.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : null;
  seen.push({ url: u, method: init.method || 'GET', body, headers: Object.fromEntries(new Headers(init.headers || {})) });
  if (u === 'https://github.com/login/oauth/access_token') {
    const p = body && people.get(body.code);
    if (!p || !body.code_verifier || !body.client_secret) return json({ error: 'bad_verification_code' });
    people.delete(body.code);                    // a code works once, like GitHub's
    const token = 'tok-' + body.code;
    people.set(token, p);
    return json({ access_token: token, token_type: 'bearer', scope: 'read:user' });
  }
  if (u === 'https://api.github.com/user') {
    const p = people.get(String(init.headers && (init.headers.authorization || init.headers.Authorization) || '').replace(/^Bearer /, ''));
    return p ? json({ id: p.id, login: p.login, created_at: p.created_at }) : json({ message: 'Bad credentials' }, 401);
  }
  // The grant revoke: needs the app's own id and secret as basic auth, and the token in the body; the token dies.
  if (u === 'https://api.github.com/applications/' + GH.GITHUB_CLIENT_ID + '/grant' && (init.method || 'GET') === 'DELETE') {
    const want = 'Basic ' + Buffer.from(GH.GITHUB_CLIENT_ID + ':' + GH.GITHUB_CLIENT_SECRET).toString('base64');
    const hdr = String(init.headers && (init.headers.authorization || init.headers.Authorization) || '');
    let tok = ''; try { tok = JSON.parse(String(init.body)).access_token; } catch (e) { /* none */ }
    if (hdr !== want || !people.has(tok)) return json({ message: 'Not Found' }, 404);
    people.delete(tok); revoked.push(tok);
    return new Response(null, { status: 204 });
  }
  return json({}, 404);
};

const GH = { GITHUB_CLIENT_ID: 'test-client-id', GITHUB_CLIENT_SECRET: 'test-client-secret', SITE_URL: 'https://pool.test', OWNER_GITHUB: 'owner-test' };
const setCookies = (res) => res.headers.getSetCookie().map((c) => c.split(';')[0]);
const jar = (res, extra = []) => [...extra, ...setCookies(res)].filter((c) => !/=$/.test(c)).join('; ');

// Start the flow in a "browser" (a cookie jar), return what GitHub would be sent and what the browser holds.
async function begin(call, e, query = '', headers = {}) {
  const res = await call(e, 'GET', '/auth/github' + query, undefined, { 'cf-connecting-ip': '9.9.9.9', ...headers });
  const loc = res.headers.get('location') || '';
  const to = loc.startsWith('https://github.com/') ? new URL(loc) : null;
  return { res, to, state: to && to.searchParams.get('state'), cookie: jar(res) };
}
// Finish it: GitHub sends the browser back with a code and the state.
async function finish(call, e, flow, code, { state = flow.state, cookie = flow.cookie, ip = '9.9.9.9', extra = '' } = {}) {
  const res = await call(e, 'GET', '/auth/github/callback?code=' + code + '&state=' + state + extra, undefined, { 'cf-connecting-ip': ip, cookie });
  const cookies = setCookies(res);
  return { res, session: cookies.find((c) => /^__Host-gsb=[0-9a-f]{64}$/.test(c)), apply: cookies.find((c) => /^__Host-gsb_ap=[0-9a-f]{64}$/.test(c)), cookies };
}
// The whole sign-in for one GitHub person; returns the session cookie (or the apply cookie), and the raw answer.
async function signIn(call, e, person, { query = '', ip = '9.9.9.9' } = {}) {
  const flow = await begin(call, e, query, { 'cf-connecting-ip': ip });
  if (!flow.to) return { res: flow.res, flow, session: undefined, apply: undefined, cookies: [], cookie: undefined };   // refused at the start
  const out = await finish(call, e, flow, mint(person), { ip });
  return { ...out, flow, cookie: out.session || out.apply };
}

module.exports = { GH, mint, seen, revoked, signIn, begin, finish, setCookies, jar, OLD, DAY, restore: () => { globalThis.fetch = real; } };
