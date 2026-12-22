// SPDX-License-Identifier: AGPL-3.0-only
// Notifications for signed-in reviewers (the bell in the header, /moderate/notifications and the strip on the review home).
// Two sources. COMPUTED items are worked out from the data each time (the week's listings, the queue, appeals, applications,
// decisions of yours that were overturned): each has a key that carries its period, so dismissing one hides it for that
// period only. ANNOUNCEMENTS are plain text the owner posts (table `announcements`) and every reviewer sees. Read and
// dismissed state is per person, on the server (table `notification_state`, keyed by `who`: 'm:<reviewer id>' or 'o:<login>').
// All text is escaped where it is shown: announcements are plain text, never HTML.
import { json, auditRow, limits, readJson, remember, remembered, ownerNames, DAY_MS } from './common.mjs';
import { COOKIE, cookieOf, who as whoIs } from './session.mjs';
import { queueCount } from './admin.mjs';
import { esc, icon } from './header.mjs';

const PRIVATE = { 'cache-control': 'no-store' };
const reply = (data, status = 200) => json(data, status, PRIVATE);
const bad = (why) => reply({ error: why }, 400);

export const TITLE_MAX = 80, TEXT_MAX = 280, LIVE_MAX = 20, STATE_MAX = 300, ANNOUNCE_DAYS = 90, EXPIRY_CHOICES = [1, 7, 30, 90];
export const POST_LIMITS = { perPersonHour: 10, wholeServiceDay: 60 };
const KEY = /^[a-z]{1,12}:[A-Za-z0-9_-]{1,30}$/;
const WEEK_MS = 7 * DAY_MS;
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

// Who this is, for the state table. The owner (by GitHub login, or the break-glass owner) is 'o:<name>'; a reviewer is 'm:<id>'.
export const identity = (w) => (w.role === 'owner' ? { who: 'o:' + String(w.username || 'owner').slice(0, 40), role: 'owner', actor: w.actor }
  : { who: 'm:' + w.id, role: 'moderator', actor: w.actor });

const n = async (env, sql, ...args) => Number(((await env.DB.prepare(sql).bind(...args).first()) || { n: 0 }).n) || 0;

// Counts that are the same for everybody are kept for ten minutes (the header asks on every page); `fresh` skips that.
async function shared(env, now, fresh) {
  const held = fresh ? null : remembered(env, 'notify-shared', now);
  if (held) return held;
  const since = now - WEEK_MS;
  const listed = { channel: 0, video: 0 };
  for (const r of (await env.DB.prepare("SELECT type, COUNT(DISTINCT id) AS n FROM audit WHERE action IN ('approve', 'relist') AND type IN ('channel', 'video') AND ts > ? GROUP BY type").bind(since).all()).results) listed[r.type] = r.n;
  let queue = 0;
  try { queue = await queueCount(env, now); } catch (e) { queue = 0; }
  return remember(env, 'notify-shared', now, { listed, queue });
}

// Every item for this person, with its read and dismissed state. Dismissed ones are left out unless `all`.
export async function feed(env, me, now, { fresh = false, all = false } = {}) {
  const items = [];
  const state = {};
  try {
    for (const r of (await env.DB.prepare('SELECT nkey, state FROM notification_state WHERE who = ?').bind(me.who).all()).results) state[r.nkey] = r.state;
  } catch (e) { /* migration 0008 not applied yet: no state, no announcements */ }

  // 1. Announcements from the owner: plain text, newest first, until they expire.
  try {
    for (const a of (await env.DB.prepare('SELECT id, title, body, created, expires, author FROM announcements WHERE (expires IS NULL OR expires > ?) AND created > ? ORDER BY created DESC, id DESC LIMIT ?')
      .bind(now, now - ANNOUNCE_DAYS * DAY_MS, LIVE_MAX).all()).results) {
      items.push({ key: 'a:' + a.id, kind: 'announcement', id: a.id, tone: 'info', title: a.title, text: a.body, ts: a.created, expires: a.expires, author: a.author });
    }
  } catch (e) { /* as above */ }

  // 2. Things waiting for this person.
  const sh = await shared(env, now, fresh);
  const day = new Date(now).toISOString().slice(0, 10);
  if (me.role === 'owner') {
    const appeals = await n(env, "SELECT COUNT(*) AS n FROM disputes WHERE state = 'open'");
    if (appeals) items.push({ key: 'appeals:' + day, kind: 'appeals', tone: 'action', title: plural(appeals, 'appeal', 'appeals') + ' waiting', text: appeals === 1 ? 'Someone has contested a listing and is waiting for an answer.' : 'People have contested listings and are waiting for an answer.', href: '/moderate#disputes', link: 'Open Disputes', ts: now });
    const apps = await n(env, "SELECT COUNT(*) AS n FROM applications WHERE status = 'pending'");
    if (apps) items.push({ key: 'applications:' + day, kind: 'applications', tone: 'action', title: plural(apps, 'application', 'applications') + ' to become a reviewer', text: 'Someone has asked to join. You decide who becomes a reviewer.', href: '/moderate/moderators', link: 'Open Reviewers', ts: now });
  } else {
    const o = await env.DB.prepare(
      'SELECT COUNT(*) AS n, MAX(last) AS last FROM (SELECT a.type, a.id, MAX(b.n) AS last FROM audit a JOIN audit b ON b.type = a.type AND b.id = a.id AND b.n > a.n AND b.actor <> a.actor ' +
      "WHERE a.actor = ? AND a.ts > ? AND ((a.action IN ('approve', 'relist') AND b.action IN ('reject', 'clear', 'dispute upheld', 'revert')) OR (a.action IN ('reject', 'clear') AND b.action IN ('approve', 'relist', 'revert'))) GROUP BY a.type, a.id)")
      .bind(me.actor, now - WEEK_MS).first();
    if (o && o.n > 0) items.push({ key: 'overturned:' + o.last, kind: 'overturned', tone: 'info', title: plural(o.n, 'decision of yours was', 'decisions of yours were') + ' changed this week', text: 'Someone else has since decided the other way. That is normal: it is how mistakes get caught. Read the reason in History if you want to know why.', href: '/moderate#history', link: 'Open History', ts: now });
  }
  if (sh.queue > 0) items.push({ key: 'queue:' + day, kind: 'queue', tone: 'action', title: plural(sh.queue, 'report is', 'reports are') + ' waiting for a decision', text: 'Reviewing is voluntary: do as many as suits you today.', href: '/moderate', link: 'Open the queue', ts: now });
  const ch = sh.listed.channel, vi = sh.listed.video;
  if (ch + vi > 0) {
    const item = { key: 'weekly:' + Math.floor(now / WEEK_MS), kind: 'weekly', tone: 'info', title: plural(ch, 'channel', 'channels') + ' and ' + plural(vi, 'video', 'videos') + ' were listed this week',
      text: 'Newly listed (or put back on the list) in the last 7 days, by reviewers and the owner.', href: '/moderate#history', link: 'Open History', ts: now };
    if (me.role === 'owner') {
      // The owner's second look: the whole channels that someone other than the owner listed this week.
      const mine = await ownerNames(env);
      const rows = (await env.DB.prepare("SELECT a.id, a.actor AS by, a.category, MAX(a.ts) AS ts FROM audit a WHERE a.type = 'channel' AND a.action IN ('approve', 'relist') AND a.ts > ? AND a.actor NOT IN (" + mine.map(() => '?').join(', ') + ') GROUP BY a.id ORDER BY ts DESC LIMIT 50')
        .bind(now - WEEK_MS, ...mine).all()).results;
      if (rows.length) item.details = rows.map((r) => ({ id: r.id, by: r.by, category: r.category }));
    }
    items.push(item);
  }

  for (const it of items) {
    it.read = state[it.key] === 'read';
    it.dismissed = state[it.key] === 'dismissed';
  }
  const shown = all ? items : items.filter((it) => !it.dismissed);
  return { items: shown, unread: items.filter((it) => !it.read && !it.dismissed).length };
}

// Just the number for the bell. Never throws: a missing table or a slow query must not take a page down.
export async function unreadCount(env, me, now) {
  try { return (await feed(env, me, now)).unread; } catch (e) { return 0; }
}

// The signed-in person for a page: from the session cookie only (never from a bearer token), or null. `unread` is for the bell.
export async function headerMe(request, env, now) {
  if (!request || !cookieOf(request, COOKIE)) return null;
  let w;
  try { w = await whoIs(request, env, now); } catch (e) { return null; }
  if (!w || w.kind !== 'session') return null;
  const me = identity(w);
  return { role: w.role === 'owner' ? 'owner' : 'moderator', username: w.username, displayName: w.displayName, githubId: w.githubId || null, unread: await unreadCount(env, me, now) };
}

// ---- the routes (called from admin.mjs after the caller is known; a cookie's POST has already passed sameSite()) ----
async function setState(env, me, keys, state, now) {
  const list = [...new Set(keys)].filter((k) => typeof k === 'string' && KEY.test(k)).slice(0, 60);
  if (!list.length) return 0;
  await env.DB.batch([
    ...list.map((k) => env.DB.prepare('INSERT INTO notification_state (who, nkey, state, ts) VALUES (?, ?, ?, ?) ON CONFLICT(who, nkey) DO UPDATE SET state = CASE WHEN notification_state.state = \'dismissed\' THEN \'dismissed\' ELSE excluded.state END, ts = excluded.ts')
      .bind(me.who, k, state, now)),
    // A person keeps at most STATE_MAX rows: the oldest go.
    env.DB.prepare('DELETE FROM notification_state WHERE who = ? AND nkey NOT IN (SELECT nkey FROM notification_state WHERE who = ? ORDER BY ts DESC, nkey LIMIT ?)').bind(me.who, me.who, STATE_MAX)]);
  return list.length;
}

export async function notificationsRoute(request, env, path, now, w) {
  const me = identity(w);
  const url = new URL(request.url);
  if (request.method === 'GET') {
    const out = await feed(env, me, now, { fresh: true });
    const top = url.searchParams.get('top') === '1';
    return reply({ unread: out.unread, items: top ? out.items.filter((i) => !i.read && i.kind !== 'queue').slice(0, 1) : out.items, canPost: me.role === 'owner', limits: { title: TITLE_MAX, text: TEXT_MAX, live: LIVE_MAX } });
  }
  const read = await readJson(request, 4000, PRIVATE);
  if (read.refused) return read.refused;
  const body = read.body;
  if (path === '/admin/notifications/read') {
    let keys = Array.isArray(body.keys) ? body.keys : typeof body.key === 'string' ? [body.key] : [];
    if (body.all === true) keys = (await feed(env, me, now)).items.filter((i) => !i.read).map((i) => i.key);
    await setState(env, me, keys, 'read', now);
    return reply({ ok: true, unread: (await feed(env, me, now)).unread });
  }
  if (path === '/admin/notifications/dismiss') {
    if (typeof body.key !== 'string' || !KEY.test(body.key)) return bad('key must be a notification key');
    await setState(env, me, [body.key], 'dismissed', now);
    return reply({ ok: true, unread: (await feed(env, me, now)).unread });
  }
  // The rest is the owner's.
  if (me.role !== 'owner') return reply({ error: 'owner only' }, 403);
  if (path === '/admin/notifications/post') {
    const title = typeof body.title === 'string' ? body.title.trim() : '', text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!title || title.length > TITLE_MAX) return bad('the title is needed and at most ' + TITLE_MAX + ' characters');
    if (!text || text.length > TEXT_MAX) return bad('the text is needed and at most ' + TEXT_MAX + ' characters');
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(title + text)) return bad('plain text only');
    let days = null;
    if (body.expiresDays !== undefined && body.expiresDays !== null && body.expiresDays !== '') {
      days = Number(body.expiresDays);
      if (!EXPIRY_CHOICES.includes(days)) return bad('expiresDays must be one of ' + EXPIRY_CHOICES.join(', ') + ' or left out');
    }
    const live = await n(env, 'SELECT COUNT(*) AS n FROM announcements WHERE (expires IS NULL OR expires > ?) AND created > ?', now, now - ANNOUNCE_DAYS * DAY_MS);
    if (live >= LIVE_MAX) return reply({ error: 'there are already ' + LIVE_MAX + ' live announcements: remove one first', code: 'too_many' }, 409);
    const gate = await limits(env, [['annpost:' + me.who, POST_LIMITS.perPersonHour, 'hour'], ['annpost:all', POST_LIMITS.wholeServiceDay, 'day']], now);
    if (!gate.ok || !(await gate.take())) return reply({ error: 'too many announcements: wait a while', code: 'slow_down', limit: 'announcements' }, 429, { 'retry-after': '3600' });
    const res = await env.DB.prepare('INSERT INTO announcements (title, body, created, expires, author) VALUES (?, ?, ?, ?, ?)')
      .bind(title, text, now, days ? now + days * DAY_MS : null, w.actor).run();
    await auditRow(env, now, w.actor, 'announcement posted', 'announcement', String((res.meta && res.meta.last_row_id) || ''), null, null).run();
    return reply({ ok: true });
  }
  if (path === '/admin/notifications/remove') {
    const id = Number(body.id);
    if (!Number.isInteger(id) || id < 1) return bad('id must be an announcement number');
    const gone = await env.DB.prepare('DELETE FROM announcements WHERE id = ?').bind(id).run();
    if (gone.meta && gone.meta.changes === 1) {
      await env.DB.batch([env.DB.prepare('DELETE FROM notification_state WHERE nkey = ?').bind('a:' + id), auditRow(env, now, w.actor, 'announcement removed', 'announcement', String(id), null, null)]);
    }
    return reply({ ok: true });
  }
  return reply({ error: 'not found' }, 404);
}

// What the daily clean-up removes: announcements past their end (or older than 90 days) and state rows older than 90 days.
export const tidyNotifications = (env, now) => [
  env.DB.prepare('DELETE FROM announcements WHERE (expires IS NOT NULL AND expires < ?) OR created < ?').bind(now, now - ANNOUNCE_DAYS * DAY_MS),
  env.DB.prepare('DELETE FROM notification_state WHERE ts < ?').bind(now - 90 * DAY_MS)];

// ---- the page ----
const london = (ts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ts));
const ICON_OF = { announcement: 'bell', weekly: 'history', queue: 'queue', appeals: 'help', applications: 'people', overturned: 'user' };

function noteItem(it, owner) {
  const label = it.title;
  return '<li class="notif tone-' + esc(it.tone) + (it.read ? '' : ' unread') + '" data-key="' + esc(it.key) + '"' + (it.id ? ' data-id="' + esc(it.id) + '"' : '') + '>' +
    '<span class="note-ico">' + icon(ICON_OF[it.kind] || 'bell') + '</span>' +
    '<div class="note-body"><h3>' + esc(it.title) + (it.read ? '' : ' <span class="newtag">New</span>') + '</h3><p>' + esc(it.text) + '</p>' +
    (it.details ? '<details class="note-more"><summary>Channels listed by others this week (' + it.details.length + ')</summary><ul>' +
      it.details.map((d) => '<li><code>' + esc(d.id) + '</code> ' + esc(d.category || '') + ', by ' + esc(d.by) + '</li>').join('') + '</ul></details>' : '') +
    '<p class="meta">' + (it.kind === 'announcement' ? 'From ' + esc(it.author) + ' · ' + esc(london(it.ts)) + (it.expires ? ' · until ' + esc(london(it.expires)) : '') : 'Worked out just now') +
    (it.href ? ' · <a href="' + esc(it.href) + '">' + esc(it.link || 'Open') + '</a>' : '') + '</p></div>' +
    '<div class="note-act">' + (it.read ? '' : '<button type="button" data-act="read">Mark read</button>') +
    '<button type="button" data-act="dismiss" aria-label="Dismiss: ' + esc(label) + '">Dismiss</button>' +
    (owner && it.kind === 'announcement' ? '<button type="button" data-act="remove" aria-label="Remove for everyone: ' + esc(label) + '">Remove for everyone</button>' : '') + '</div></li>';
}

export function notesMain(out, me) {
  const owner = me.role === 'owner';
  return '<p class="lead">Messages from the owner, and what is waiting for you. Dismissing one only hides it for you.</p>' +
    '<div class="notes-bar"><p id="notes-status" role="status" class="muted"></p><button type="button" id="mark-all"' + (out.unread ? '' : ' disabled') + '>Mark all as read</button></div>' +
    '<ul class="notes" id="notes">' + out.items.map((i) => noteItem(i, owner)).join('') + '</ul>' +
    '<p class="empty-note card" id="notes-empty"' + (out.items.length ? ' hidden' : '') + '>You are all caught up. Nothing is waiting for you.</p>' +
    (owner ? '<section class="card postbox" aria-labelledby="post-h"><h2 id="post-h">Post an announcement</h2><p class="note">Shown to every reviewer, as plain text, until it expires. At most ' + LIVE_MAX + ' at a time.</p>' +
      '<form id="post-form" novalidate><label>Title <input name="title" maxlength="' + TITLE_MAX + '" required autocomplete="off"></label>' +
      '<label>Text <textarea name="text" maxlength="' + TEXT_MAX + '" rows="3" required></textarea><span class="hint"><span id="left">' + TEXT_MAX + '</span> characters left</span></label>' +
      '<label>Show it for <select name="expiresDays"><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option><option value="1">1 day</option><option value="">Until I remove it (up to 90 days)</option></select></label>' +
      '<button type="submit" class="primary">Post</button><p id="post-status" role="status"></p></form></section>' : '');
}

export const NOTES_SIGNED_OUT = '<p class="card">Notifications are for signed-in reviewers. <a class="btn primary" href="/moderate">Sign in with GitHub</a></p>';

export const NOTES_STYLE = String.raw`
.notes { list-style: none; margin: .8rem 0; padding: 0; display: grid; gap: .6rem; }
.notif { display: grid; grid-template-columns: 2.4rem minmax(0, 1fr) auto; gap: .2rem .9rem; align-items: start; padding: .9rem 1rem; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); }
.notif.unread { border-color: var(--accent); }
.note-ico { display: grid; place-items: center; width: 2.4rem; height: 2.4rem; border-radius: 50%; background: var(--raised); color: var(--accent); }
.notif.tone-action .note-ico { background: var(--accent); color: var(--on-accent); }
.note-ico .ico { width: 1.2rem; height: 1.2rem; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.note-body h3 { margin: 0 0 .15rem; font-size: 1.02rem; }
.note-body p { margin: .1rem 0; color: var(--muted); overflow-wrap: anywhere; }
.note-body .meta { font-size: .85rem; }
.newtag { display: inline-block; margin-left: .3rem; padding: 0 .45rem; border-radius: 999px; background: var(--accent); color: var(--on-accent); font-size: .7rem; font-weight: 700; vertical-align: middle; }
.note-more { margin: .4rem 0; font-size: .9rem; } .note-more summary { cursor: pointer; min-height: 2rem; }
.note-act { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .4rem; }
.note-act button, .notes-bar button { min-height: 2.5rem; margin: 0; padding: 0 .8rem; font-size: .88rem; font-weight: 600; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); cursor: pointer; }
.note-act button:hover:not(:disabled), .notes-bar button:hover:not(:disabled) { background: var(--raised); }
.notes-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; }
.notes-bar button:disabled { opacity: .45; cursor: default; }
.postbox label { display: block; margin: .6rem 0; font-size: .92rem; }
.postbox .hint { display: block; color: var(--muted); font-size: .85rem; }
.postbox button { min-height: 2.75rem; padding: 0 1.2rem; }
.empty-note[hidden] { display: none; }
@media (max-width: 40rem) {
  .notif { grid-template-columns: 2.4rem minmax(0, 1fr); }
  .note-act { grid-column: 1 / -1; justify-content: flex-start; }
}
`;

export const NOTES_JS = String.raw`'use strict';
// Mark read, dismiss, remove and post. The list itself is made by the server (every word of it escaped there).
(function () {
  var list = document.getElementById('notes'); if (!list) return;
  var status = document.getElementById('notes-status');
  function api(path, body) {
    return fetch(path, { method: 'POST', headers: { 'x-gsb': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (o) { if (!r.ok) throw new Error(o.error || 'error ' + r.status); return o; }); });
  }
  function say(t) { status.textContent = t || ''; }
  function counts(unread) {
    var n = Number(unread) || 0;
    Array.prototype.forEach.call(document.querySelectorAll('[data-unread]'), function (e) { e.textContent = n > 99 ? '99+' : String(n); e.hidden = n === 0; });
    var bell = document.querySelector('.bell');
    if (bell) bell.setAttribute('aria-label', 'Notifications' + (n ? ', ' + n + ' unread' : ''));
    document.getElementById('mark-all').disabled = n === 0;
  }
  function empty() { document.getElementById('notes-empty').hidden = list.children.length > 0; }
  list.addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-act]'); if (!b) return;
    var li = b.closest('li'), key = li.getAttribute('data-key'), act = b.getAttribute('data-act');
    b.disabled = true; say('');
    var job = act === 'read' ? api('/admin/notifications/read', { key: key })
      : act === 'dismiss' ? api('/admin/notifications/dismiss', { key: key })
      : api('/admin/notifications/remove', { id: Number(li.getAttribute('data-id')) }).then(function () { return api('/admin/notifications/read', { keys: [] }); });
    job.then(function (o) {
      if (act === 'read') { li.classList.remove('unread'); var t = li.querySelector('.newtag'); if (t) t.remove(); b.remove(); }
      else { li.remove(); empty(); }
      counts(o.unread);
    }, function (e) { b.disabled = false; say('Could not do that: ' + e.message); });
  });
  document.getElementById('mark-all').addEventListener('click', function () {
    api('/admin/notifications/read', { all: true }).then(function (o) {
      Array.prototype.forEach.call(list.querySelectorAll('li.unread'), function (li) { li.classList.remove('unread'); var t = li.querySelector('.newtag'); if (t) t.remove(); var r = li.querySelector('[data-act="read"]'); if (r) r.remove(); });
      counts(o.unread);
    }, function (e) { say('Could not do that: ' + e.message); });
  });
  var form = document.getElementById('post-form');
  if (form) {
    var left = document.getElementById('left');
    form.elements.text.addEventListener('input', function () { left.textContent = String(form.elements.text.maxLength - form.elements.text.value.length); });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var ps = document.getElementById('post-status'), f = form.elements;
      if (!f.title.value.trim() || !f.text.value.trim()) { ps.textContent = 'Give it a title and some text.'; return; }
      ps.textContent = 'Posting...';
      api('/admin/notifications/post', { title: f.title.value, text: f.text.value, expiresDays: f.expiresDays.value === '' ? null : Number(f.expiresDays.value) })
        .then(function () { location.reload(); }, function (e) { ps.textContent = 'Not posted: ' + e.message; });
    });
  }
})();
`;
