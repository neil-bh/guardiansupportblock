// SPDX-License-Identifier: AGPL-3.0-only
// Reviewer accounts: applications (made after signing in with GitHub), invites and the owner's decisions. Reviewers have no password:
// they are known by their GitHub numeric id (github.mjs). The owner is a GitHub login (OWNER_GITHUB) and is not a row here.
// Every change is written to the audit log with who did it. Invite links are kept only as SHA-256.
import { json, sha256, rateKey, wideKey, limits, adminBudgets, slowDown, auditRow, readWrite, GITHUB_LOGIN, ownerLogin, isOwnerOrReserved } from './common.mjs';
import { applicant, clearApplyCookie } from './github.mjs';

const PRIVATE = { 'cache-control': 'no-store' };
const reply = (data, status = 200) => json(data, status, PRIVATE);
const bad = (why, status = 400) => reply({ error: why }, status);
export const USERNAME = GITHUB_LOGIN;
export const INVITE_MS = 3 * 86400000;
export const MAX_PENDING_APPLICATIONS = 200;

const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const randomToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
const tokenHash = (t) => sha256('reset:' + t);

// Every limit must pass (one batch, nothing written when refused): null, or the 429 to send. The accounts' daily
// write allowance ('w:admin') is named as itself; the others keep the plain name given.
async function counted(env, checks, now, name) {
  const gate = await limits(env, checks, now);
  if (gate.ok && await gate.take()) return null;
  return slowDown(now, gate.window || 'day', /^(w:admin$|wa:|wa48:)/.test(gate.key || '') ? gate.key : name);
}

// ---- the public application form (POST /api/v1/apply) ----
// Needs the GitHub sign-in on the application page first (a cookie from github.mjs): the account, its name and its id come from GitHub,
// never from the form. One waiting application per GitHub id.
export async function apply(request, env, now) {
  const read = await readWrite(request, 4000);
  if (read.refused) return read.refused;
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return bad('not from this site', 403);
  const b = read.body;
  // The same answer whatever happens inside, so the form tells a robot (or anyone) nothing.
  const thanks = reply({ ok: true });
  if (typeof b.website === 'string' && b.website !== '') return thanks;   // honeypot: a person never sees this field
  const who = await applicant(request, env, now);
  if (!who) return reply({ error: 'Sign in with GitHub first, then send the form.', code: 'github_needed' }, 401);
  const reason = clean(b.reason, 500), contact = clean(b.contact, 200);
  if (await isOwnerOrReserved(env, who.login)) return bad('That GitHub account cannot apply.');
  if (reason.length < 10) return bad('Tell us a little about why you would like to help (at least 10 characters).');
  if (b.conduct !== true) return bad('Please confirm you have read the code of conduct.');
  // Reviewers see what children should not: the applicant says they are an adult, and that they said so is kept.
  if (b.adult !== true) return bad('Please confirm that you are 18 or over. Reviewers must be adults.');
  const ip = await rateKey(request, env, now);
  // Billed rows: six counters (2 each) and the application.
  const wk = await wideKey(request, env, now);
  const full = await counted(env, [['apply:' + ip, 3, 'day'], ['apply48:' + wk, 6, 'day'], ['apply:all', 100, 'day'], ...adminBudgets(env, 15, ip, wk)], now, 'applications');
  if (full) return full;
  const open = await env.DB.prepare("SELECT COUNT(*) AS n FROM applications WHERE status = 'pending'").first();
  if (open.n >= MAX_PENDING_APPLICATIONS) return bad('Applications are paused at the moment. Please try again later.', 503);
  // Someone who is already a reviewer has nothing to apply for; one waiting application per GitHub id (a second changes nothing).
  const already = await env.DB.prepare('SELECT 1 AS x FROM moderators WHERE github_id = ?').bind(who.id).first();
  if (!already) {
    await env.DB.prepare('INSERT OR IGNORE INTO applications (username, display_name, reason, contact, created, adult, github_id, github_login) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
      .bind(who.login, who.login, reason, contact || null, now, who.id, who.login).run();
  }
  const res = thanks;
  res.headers.append('set-cookie', clearApplyCookie());
  await env.DB.prepare('DELETE FROM github_identities WHERE id_hash = ?').bind(who.hash).run();
  return res;
}

// ---- owner only ----
// An invite link starts the GitHub sign-in with a token. It works once, for 3 days, and only for the GitHub login named here
// (the account's username unless the owner says another), so a link that reaches the wrong person signs nobody in.
const issue = async (env, request, now, moderatorId, by, login) => {
  const token = randomToken();
  await env.DB.batch([
    // an older link for the same person stops working when a new one is made
    env.DB.prepare('UPDATE reset_tokens SET used = 1 WHERE moderator_id = ?').bind(moderatorId),
    env.DB.prepare("INSERT INTO reset_tokens (token_hash, moderator_id, purpose, created, expires, created_by, github_login) VALUES (?, ?, 'invite', ?, ?, ?, ?)")
      .bind(await tokenHash(token), moderatorId, now, now + INVITE_MS, by, login)
  ]);
  return { link: new URL(request.url).origin + '/auth/github?invite=' + token, expires: now + INVITE_MS, githubLogin: login };
};

export async function overview(env) {
  const all = async (q) => (await env.DB.prepare(q).all()).results;
  return reply({
    // clash: someone else is waiting for the same username; taken: an account already has it.
    applications: (await all("SELECT a.id, a.username, a.github_login AS githubLogin, a.display_name AS displayName, a.reason, a.contact, a.created, a.adult = 1 AS adult, " +
      "(SELECT COUNT(*) FROM applications b WHERE b.status = 'pending' AND b.username = a.username) > 1 AS clash, " +
      "EXISTS (SELECT 1 FROM moderators m WHERE m.username = a.username) AS taken FROM applications a WHERE a.status = 'pending' ORDER BY a.id"))
      .map((a) => ({ ...a, adult: !!a.adult, clash: !!a.clash, taken: !!a.taken })),
    moderators: await all('SELECT id, username, github_login AS githubLogin, github_id IS NOT NULL AS linked, display_name AS displayName, status, created, approved_by AS approvedBy, last_login AS lastLogin, suspend_reason AS suspendReason, contact, adult = 1 AS adult FROM moderators ORDER BY id'),
    ownerLogin: ownerLogin(env)
  });
}

// contact: how the applicant asked to be reached. Kept with the account for the owner only (never in a public answer).
async function createAccount(env, now, by, username, displayName, contact = null, adult = null, github = null) {
  try {
    // From an approved application the account is active at once, with the applicant's GitHub id; made by hand it waits (pending) for an invite.
    const r = await env.DB.prepare('INSERT INTO moderators (username, display_name, status, created, approved_by, contact, adult, github_id, github_login) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(username, displayName, github ? 'active' : 'pending', now, by, contact, adult, github ? github.id : null, github ? github.login : null).run();
    return r.meta && r.meta.last_row_id ? r.meta.last_row_id : (await env.DB.prepare('SELECT id FROM moderators WHERE username = ?').bind(username).first()).id;
  } catch (e) { return 0; }
}

const loginOf = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const refusedLogin = async (env, login) => !GITHUB_LOGIN.test(login) || await isOwnerOrReserved(env, login);

export async function ownerAction(request, env, path, now, w, body) {
  const by = w.actor;
  if (path === '/admin/moderators/create') {
    // The username IS the person's GitHub login: the invite link only signs in that login.
    const username = loginOf(body.username);
    if (await refusedLogin(env, username)) return bad('Enter the person\'s GitHub username (not a reserved name, and not the owner).');
    const id = await createAccount(env, now, by, username, username);
    if (!id) return bad('That username is already taken.', 409);
    await auditRow(env, now, by, 'moderator created', 'moderator', username).run();
    return reply({ ok: true, id, ...(await issue(env, request, now, id, by, username)) });
  }
  if (path === '/admin/applications/decide') {
    const app = Number.isInteger(body.id) ? await env.DB.prepare("SELECT id, username, display_name, contact, adult, github_id, github_login FROM applications WHERE id = ? AND status = 'pending'").bind(body.id).first() : null;
    if (!app) return bad('No waiting application with that number.', 404);
    if (body.decision === 'decline') {
      // A declined applicant never became a moderator: the log names the application by number, never the username, and the contact goes at once.
      await env.DB.batch([env.DB.prepare("UPDATE applications SET status = 'declined', decided = ?, decided_by = ?, contact = NULL WHERE id = ?").bind(now, by, app.id),
        auditRow(env, now, by, 'application declined', 'application', String(app.id))]);
      return reply({ ok: true });
    }
    if (body.decision !== 'approve') return bad('decision must be approve or decline');
    // An application without a GitHub account cannot be approved: there is nobody to link.
    if (!app.github_id) return bad('This application has no GitHub account. Decline it.', 409);
    if (await isOwnerOrReserved(env, app.username)) return bad('That GitHub account cannot be a reviewer. Decline this application.', 409);
    const id = await createAccount(env, now, by, app.username, app.username, app.contact || null, app.adult === 1 ? 1 : null, { id: app.github_id, login: app.github_login || app.username });
    if (!id) return bad('That username is already in use. Decline this application, or ask them to apply with another account.', 409);
    await env.DB.batch([env.DB.prepare("UPDATE applications SET status = 'approved', decided = ?, decided_by = ?, contact = NULL WHERE id = ?").bind(now, by, app.id),
      auditRow(env, now, by, 'application approved', 'moderator', app.username, null, 'application ' + app.id)]);
    return reply({ ok: true, id, username: app.username, signIn: true });
  }
  const target = Number.isInteger(body.id) ? await env.DB.prepare('SELECT id, username, github_id, status FROM moderators WHERE id = ?').bind(body.id).first() : null;
  if (!target) return bad('No reviewer with that number.', 404);
  if (path === '/admin/moderators/status') {
    if (body.status === 'suspended') {
      // Pausing an account always says why (the owner's words, kept with the account and in the log).
      const why = clean(typeof body.reason === 'string' && body.reason.trim() ? body.reason : body.note, 300);
      if (why.length < 3) return bad('Say why this account is being paused (a few words).');
      // So the owner can look over what they did recently (History, filtered by this name; tools/pool-admin revert undoes it).
      const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM audit WHERE actor = ? AND ts > ? AND "before" IS NOT NULL').bind(target.username, now - 7 * 86400000).first();
      await env.DB.batch([env.DB.prepare("UPDATE moderators SET status = 'suspended', suspend_reason = ? WHERE id = ?").bind(why, target.id),
        env.DB.prepare('DELETE FROM mod_sessions WHERE moderator_id = ?').bind(target.id),      // signed out at once
        env.DB.prepare('UPDATE reset_tokens SET used = 1 WHERE moderator_id = ?').bind(target.id),
        auditRow(env, now, by, 'moderator suspended', 'moderator', target.username, null, null, { note: why })]);
      return reply({ ok: true, username: target.username, decisions7d: Number(recent && recent.n) || 0 });
    }
    if (body.status === 'active') {
      if (target.status !== 'suspended') return bad('That reviewer is not suspended.');
      await env.DB.batch([env.DB.prepare('UPDATE moderators SET status = ?, suspend_reason = NULL WHERE id = ?').bind(target.github_id ? 'active' : 'pending', target.id),
        auditRow(env, now, by, 'moderator reactivated', 'moderator', target.username)]);
      return reply({ ok: true });
    }
    // There is no deleting an account (its decisions stay in the log under its name); its contact can be forgotten.
    if (body.contact === null && body.status === undefined) {
      await env.DB.batch([env.DB.prepare('UPDATE moderators SET contact = NULL WHERE id = ?').bind(target.id),
        auditRow(env, now, by, 'moderator contact removed', 'moderator', target.username)]);
      return reply({ ok: true });
    }
    return bad('status must be suspended or active');
  }
  if (path === '/admin/moderators/reset') {
    // An invite link: for a reviewer who has not linked GitHub yet.
    if (target.status === 'suspended') return bad('Reactivate this reviewer first.');
    if (target.github_id) return bad('This reviewer already signs in with GitHub. There is nothing to invite.');
    const login = body.github === undefined ? target.username : loginOf(body.github);
    if (await refusedLogin(env, login)) return bad('Enter the person\'s GitHub username.');
    const made = await issue(env, request, now, target.id, by, login);
    await env.DB.batch([auditRow(env, now, by, 'invite link issued', 'moderator', target.username)]);
    return reply({ ok: true, username: target.username, purpose: 'invite', ...made });
  }
  return bad('not found', 404);
}
