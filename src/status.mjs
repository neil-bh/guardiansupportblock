// SPDX-License-Identifier: AGPL-3.0-only
// Service status: a check every five minutes of four parts of the service, a 90-day history, and incident notes that the
// owner writes by hand. The checks call this service's own handlers in-process, so nothing outside is asked, and they carry
// no user data. A Worker cannot tell that Cloudflare or the Worker itself is down: an outside monitor covers that
// (docs/OPERATIONS.md), and a gap in the checks is shown as "no data", never as "up".
import { DAY_MS, json, limits, readJson, auditRow, configured, day, remembered, remember } from './common.mjs';

export const COMPONENTS = [['website', 'Website', '/'], ['api', 'API', '/api/v1/status'], ['list', 'Shared list', '/list/manifest.json'], ['reports', 'Report intake', null]];
export const INCIDENT_STATES = ['investigating', 'identified', 'monitoring', 'resolved'];
export const INCIDENT_KINDS = ['incident', 'maintenance'];
export const STATUS_DAYS = 90;           // how long the history is shown and kept
export const KEEP_RAW_DAYS = 7;          // checks are kept one by one this long, then only as counts per day
const SLOT = 300000, SLOW_MS = 2000, STALE_LIST_MS = 30 * 60000, GAP_MS = 15 * 60000;
export const TITLE_MAX = 120, BODY_MAX = 1000, INCIDENTS_MAX = 200;
export const POST_LIMITS = { perPersonHour: 10, wholeServiceDay: 40, editsHour: 60 };
const PRIVATE = { 'cache-control': 'no-store' };
const reply = (data, status = 200) => json(data, status, PRIVATE);
const bad = (why) => reply({ error: why }, 400);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const names = Object.fromEntries(COMPONENTS.map(([id, name]) => [id, name]));
names.all = 'Everything';

// ---- the checks ----
// `fetcher(request)` answers a request the way the Worker would. `origin` is only an address to put in the request.
export async function probe(env, now, fetcher, origin) {
  const timed = async (fn) => {
    const t0 = Date.now();
    let state = 'down', code = 0;
    try { ({ state, code } = await fn()); } catch (e) { state = 'down'; }
    const ms = Math.max(0, Date.now() - t0);
    return { state: state === 'up' && ms > SLOW_MS ? 'degraded' : state, ms, code };
  };
  const ask = (path, accept) => fetcher(new Request(origin + path, { headers: { accept } }));
  const rows = [];
  for (const [id, , path] of COMPONENTS) {
    rows.push({ component: id, ...await timed(async () => {
      if (id === 'website') { const r = await ask(path, 'text/html'); await r.arrayBuffer(); return { state: r.status === 200 ? 'up' : 'down', code: r.status }; }
      if (id === 'api') { const r = await ask(path, 'application/json'); const b = r.status === 200 ? await r.json() : null; return { state: b && b.ok === true ? 'up' : 'down', code: r.status }; }
      if (id === 'list') {
        const r = await ask(path, 'application/json'); const m = r.status === 200 ? await r.json() : null;
        const good = m && typeof m.version === 'string' && Number.isFinite(m.updated);
        return { state: !good ? 'down' : now - m.updated > STALE_LIST_MS ? 'degraded' : 'up', code: r.status };
      }
      // Report intake: the write path is set up (the secret salt) and the database answers a read. Nothing is written.
      await env.DB.prepare('SELECT 1 AS x FROM rate LIMIT 1').first();
      return { state: configured(env) ? 'up' : 'down', code: 0 };
    }) });
  }
  return rows;
}

// One row per component per five-minute slot, and the same check added to today's count in probe_days, in one batch. The
// count is only added if the slot had no row yet, so running a slot twice never counts it twice. The page then reads
// probe_days (at most 90 days of four parts), never the raw rows.
export async function recordProbes(env, now, rows) {
  const ts = now - (now % SLOT), today = day(now);
  await env.DB.batch(rows.flatMap((r) => [
    env.DB.prepare('INSERT INTO probe_days (day, component, up, degraded, down) SELECT ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM probes WHERE component = ? AND ts = ?) ' +
      'ON CONFLICT(day, component) DO UPDATE SET up = up + excluded.up, degraded = degraded + excluded.degraded, down = down + excluded.down')
      .bind(today, r.component, r.state === 'up' ? 1 : 0, r.state === 'degraded' ? 1 : 0, r.state === 'down' ? 1 : 0, r.component, ts),
    env.DB.prepare('INSERT OR IGNORE INTO probes (ts, component, state, ms, code) VALUES (?, ?, ?, ?, ?)').bind(ts, r.component, r.state, r.ms, r.code)]));
}

// The five-minute job.
export async function runProbes(env, now, fetcher, origin) { await recordProbes(env, now, await probe(env, now, fetcher, origin)); }

// What the daily clean-up does about status: checks older than a week become one count per day, and nothing older than
// 90 days is kept. The roll-up and the delete are in one batch. The day's count is set from the checks themselves (they are
// all still there), not added to what recordProbes kept, so a day is never counted twice or lost.
export function tidyStatus(env, now) {
  const cut = Math.floor((now - KEEP_RAW_DAYS * DAY_MS) / DAY_MS) * DAY_MS;
  return [
    env.DB.prepare("INSERT INTO probe_days (day, component, up, degraded, down) SELECT strftime('%Y-%m-%d', ts / 1000, 'unixepoch'), component, SUM(state = 'up'), SUM(state = 'degraded'), SUM(state = 'down') " +
      'FROM probes WHERE ts < ? GROUP BY 1, 2 ON CONFLICT(day, component) DO UPDATE SET up = excluded.up, degraded = excluded.degraded, down = excluded.down').bind(cut),
    env.DB.prepare('DELETE FROM probes WHERE ts < ?').bind(cut),
    env.DB.prepare('DELETE FROM probe_days WHERE day < ?').bind(day(now - STATUS_DAYS * DAY_MS)),
    env.DB.prepare('DELETE FROM incidents WHERE ended IS NOT NULL AND ended < ?').bind(now - STATUS_DAYS * DAY_MS)
  ];
}

// ---- reading it back ----
const dayState = (up, degraded, down) => {
  const total = up + degraded + down;
  if (!total) return 'nodata';
  if (down / total >= 0.05) return 'down';
  return down || degraded ? 'degraded' : 'up';
};
const pct = (up, degraded, down) => { const t = up + degraded + down; return t ? Math.floor((up + degraded) / t * 10000) / 100 : null; };

export async function incidentRows(env, limit = 10) {
  try {
    return (await env.DB.prepare('SELECT id, started, ended, updated, component, kind, state, title, body FROM incidents ORDER BY started DESC, id DESC LIMIT ?').bind(limit).all()).results;
  } catch (e) { return []; }
}

// Everything the page, the JSON and the feed show. No author names, no addresses: only components, states and times.
export async function loadStatus(env, now) {
  const first = day(now - (STATUS_DAYS - 1) * DAY_MS);
  const count = {};   // component -> day -> [up, degraded, down]
  let latest = {}, have = true;
  try {
    // The days come from probe_days (kept up to date by recordProbes, today included): at most 90 days of each part. Each
    // part's latest check is one seek on the (component, ts) key. The raw checks are never scanned.
    for (const r of (await env.DB.prepare('SELECT day, component, up, degraded, down FROM probe_days WHERE day >= ?').bind(first).all()).results) (count[r.component] = count[r.component] || {})[r.day] = [r.up, r.degraded, r.down];
    for (const [id] of COMPONENTS) {
      const r = await env.DB.prepare('SELECT component, state, ts, ms FROM probes WHERE component = ? ORDER BY ts DESC LIMIT 1').bind(id).first();
      if (r) latest[id] = r;
    }
  } catch (e) { have = false; latest = {}; }
  const incidents = await incidentRows(env, 10);
  const open = (await incidentRows(env, 50)).filter((i) => i.ended === null);
  const days = [];
  for (let i = STATUS_DAYS - 1; i >= 0; i--) days.push(day(now - i * DAY_MS));
  const components = COMPONENTS.map(([id, name]) => {
    const per = count[id] || {};
    const series = days.map((d) => { const [u, g, x] = per[d] || [0, 0, 0]; return { day: d, state: dayState(u, g, x), up: u, degraded: g, down: x, samples: u + g + x, uptime: pct(u, g, x) }; });
    const sum = series.reduce((a, s) => [a[0] + s.up, a[1] + s.degraded, a[2] + s.down], [0, 0, 0]);
    const l = latest[id];
    let state = !l || now - l.ts > GAP_MS ? 'nodata' : l.state;
    if (open.some((i) => i.kind === 'maintenance' && (i.component === id || i.component === 'all'))) state = 'maintenance';
    return { id, name, state, uptime: pct(...sum), days: series, lastCheck: l ? l.ts : null };
  });
  const states = components.map((c) => c.state);
  const overall = states.includes('down') ? 'down' : states.includes('degraded') ? 'degraded' : states.includes('maintenance') ? 'maintenance' : states.includes('nodata') ? 'nodata' : 'up';
  return { have, overall, components, incidents, generated: now };
}

// The same, kept for 60 seconds in this isolate and in the edge cache, so a busy page, the history and the feed read the
// database about once a minute between them.
const STATUS_TTL = 60000;
export async function cachedStatus(env, origin, now, ctx) {
  const held = remembered(env, 'status', now);
  if (held && now - held.at < STATUS_TTL) return held.data;
  const cache = typeof caches !== 'undefined' ? caches.default : null, key = new Request(origin + '/__status-v1');
  const hit = cache && await cache.match(key);
  if (hit) { const data = await hit.json(); if (now - data.generated < STATUS_TTL && data.generated <= now) { remember(env, 'status', now, { at: data.generated, data }); return data; } }
  const data = await loadStatus(env, now);
  remember(env, 'status', now, { at: now, data });
  if (cache) {
    const store = new Response(JSON.stringify(data), { headers: { 'cache-control': 'max-age=60' } });
    if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, store)); else await cache.put(key, store);
  }
  return data;
}

export const STATE_WORDS = { up: 'Operational', degraded: 'Degraded', down: 'Down', nodata: 'No data', maintenance: 'Maintenance' };
export const BANNER = { up: 'All services are operating.', degraded: 'Some services are slow or out of date.', down: 'Some services are down.', maintenance: 'Planned maintenance is under way.',
  nodata: 'There are no recent checks to report.' };
const iso = (t) => (t ? new Date(t).toISOString() : null);

// GET /api/v1/status/history: daily percentages for 90 days and the latest incident notes. Counts and words only.
export function historyJson(data) {
  const clean = (i) => ({ id: i.id, component: i.component, kind: i.kind, state: i.state, title: i.title, body: i.body, started: iso(i.started), updated: iso(i.updated), ended: iso(i.ended) });
  return { ok: true, days: STATUS_DAYS, generated: iso(data.generated), status: data.overall,
    components: Object.fromEntries(data.components.map((c) => [c.id, { name: c.name, status: c.state, uptime: c.uptime, days: c.days.map((d) => ({ day: d.day, uptime: d.uptime, samples: d.samples })) }])),
    incidents: data.incidents.map(clean) };
}

const xml = (t) => String(t === null || t === undefined ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
export function atomFeed(data, origin) {
  const newest = data.incidents.reduce((m, i) => Math.max(m, i.updated || 0), 0) || data.generated;
  return '<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom"><title>GuardianSupportBlock service status</title>' +
    '<id>' + xml(origin + '/status') + '</id><author><name>GuardianSupportBlock</name></author><updated>' + iso(newest) + '</updated><link rel="self" href="' + xml(origin + '/status.atom') + '"/><link rel="alternate" href="' + xml(origin + '/status') + '"/>' +
    data.incidents.map((i) => '<entry><id>' + xml(origin + '/status#incident-' + i.id) + '</id><title>' + xml('[' + i.state + '] ' + i.title) + '</title><updated>' + iso(i.updated) + '</updated>' +
      '<published>' + iso(i.started) + '</published><link rel="alternate" href="' + xml(origin + '/status#incident-' + i.id) + '"/>' +
      '<summary type="text">' + xml((names[i.component] || i.component) + (i.kind === 'maintenance' ? ' (maintenance)' : '') + (i.body ? ': ' + i.body : '')) + '</summary></entry>').join('') + '</feed>\n';
}

// ---- the page ----
// `h`: { esc, london, plural, out } from the pages module.
export function statusSections(h, data, externalUrl) {
  const legend = '<ul class="legend" aria-label="What the colours mean">' + ['up', 'degraded', 'down', 'maintenance', 'nodata'].map((s) => '<li><span class="cell st-' + s + '" aria-hidden="true"></span>' + STATE_WORDS[s] + '</li>').join('') + '</ul>';
  const row = (c) => {
    const tally = { up: 0, degraded: 0, down: 0, nodata: 0 };
    for (const d of c.days) tally[d.state]++;
    const label = c.name + ', last ' + STATUS_DAYS + ' days, oldest first: ' + tally.up + ' days operational, ' + tally.degraded + ' degraded, ' + tally.down + ' down, ' + tally.nodata + ' with no data.';
    return '<section class="component" aria-labelledby="c-' + c.id + '"><div class="c-head"><h3 id="c-' + c.id + '">' + h.esc(c.name) + '</h3><span class="c-state st-text-' + c.state + '">' +
      '<span class="cell st-' + c.state + '" aria-hidden="true"></span>' + STATE_WORDS[c.state] + '</span><span class="c-up">' + (c.uptime === null ? 'No uptime figure yet' : c.uptime.toFixed(2) + '% up') + '</span></div>' +
      '<div class="strip" role="img" aria-label="' + h.esc(label) + '">' + c.days.map((d) => '<span class="cell st-' + d.state + '" title="' + h.esc(d.day + ': ' + STATE_WORDS[d.state] + (d.uptime === null ? '' : ', ' + d.uptime.toFixed(2) + '% up')) + '"></span>').join('') + '</div>' +
      '<p class="strip-scale" aria-hidden="true"><span>' + STATUS_DAYS + ' days ago</span><span>Today</span></p></section>';
  };
  const incident = (i) => '<article class="incident" id="incident-' + i.id + '"><h3>' + h.esc(i.title) + '</h3><p class="meta"><strong>' + h.esc(i.state) + '</strong> · ' + h.esc(names[i.component] || i.component) +
    (i.kind === 'maintenance' ? ' · maintenance' : '') + ' · started ' + h.esc(h.london(i.started)) + (i.ended ? ' · ended ' + h.esc(h.london(i.ended)) : '') + '</p>' + (i.body ? '<p>' + h.esc(i.body) + '</p>' : '') + '</article>';
  return '<p class="lead"><span class="ok-dot' + (data.overall === 'up' ? '' : ' bad') + '" aria-hidden="true"></span>' + h.esc(BANNER[data.overall]) + '</p>' +
    (data.have ? '' : '<p class="note">The history is not available on this copy yet.</p>') + '<h2 id="components">Components</h2>' + legend + data.components.map(row).join('') +
    '<p class="note">The service checks itself every five minutes. A check that is missing is shown as "no data", not as operational. A check made from inside the service cannot see a failure of the platform it runs on' +
    (externalUrl ? ': ' + h.out(externalUrl, 'Independent status page') + ' watches it from outside.' : '.') + '</p>' +
    '<h2 id="incidents">Incidents</h2>' + (data.incidents.length ? data.incidents.map(incident).join('') : '<p>No incidents are recorded for the last ' + STATUS_DAYS + ' days.</p>') +
    '<p>For a script: <a href="/api/v1/status/history"><code>GET /api/v1/status/history</code></a>, or follow the <a href="/status.atom">Atom feed</a>.</p>';
}

export const STATUS_STYLE = String.raw`
/* service status (outside the shared base) */
.legend { display: flex; flex-wrap: wrap; gap: .3rem 1.2rem; margin: .6rem 0 1rem; padding: 0; list-style: none; color: var(--muted); font-size: .9rem; }
.legend li { display: inline-flex; align-items: center; gap: .4rem; }
.cell { display: inline-block; width: .8rem; height: .8rem; border-radius: 2px; background: var(--raised); }
.st-up { background: var(--keep); } .st-degraded { background: var(--warn); } .st-down { background: var(--block-solid); } .st-maintenance { background: var(--accent); } .st-nodata { background: var(--raised); outline: 1px solid var(--border); outline-offset: -1px; }
.component { margin: 1rem 0; padding: .9rem 1rem; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); }
.c-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: .3rem 1rem; }
.c-head h3 { margin: 0; flex: 1 1 auto; }
.c-state { display: inline-flex; align-items: center; gap: .4rem; font-weight: 600; }
.c-up { color: var(--muted); font-variant-numeric: tabular-nums; }
.strip { display: flex; gap: 2px; margin-top: .6rem; }
.strip .cell { flex: 1 1 0; width: auto; height: 1.7rem; min-width: 2px; }
.strip-scale { display: flex; justify-content: space-between; margin: .25rem 0 0; color: var(--muted); font-size: .8rem; }
.incident { margin: .8rem 0; padding: .8rem 1rem; border-left: 4px solid var(--accent); background: var(--surface); border-radius: 0 var(--radius) var(--radius) 0; }
.incident h3 { margin: 0 0 .2rem; } .incident p { margin: .25rem 0; overflow-wrap: anywhere; } .incident .meta { color: var(--muted); font-size: .9rem; }
.inc-admin { margin: .8rem 0; padding: .8rem 1rem; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); }
.inc-admin select { width: auto; min-width: 9rem; }
`;

// ---- the owner's routes (called from admin.mjs once the owner is known) ----
export async function incidentsRoute(request, env, path, now, w) {
  if (w.role !== 'owner') return reply({ error: 'owner only' }, 403);
  const read = await readJson(request, 6000, PRIVATE);
  if (read.refused) return read.refused;
  const b = read.body;
  const text = (v, max, min = 0) => (typeof v === 'string' && v.trim().length >= min && v.trim().length <= max && !CONTROL.test(v) ? v.trim() : null);
  if (path === '/admin/incidents/post') {
    const title = text(b.title, TITLE_MAX, 1), body = b.body === undefined ? '' : text(b.body, BODY_MAX);
    if (title === null) return bad('the title is needed and at most ' + TITLE_MAX + ' characters, in plain text');
    if (body === null) return bad('the text is at most ' + BODY_MAX + ' characters, in plain text');
    const component = b.component === undefined ? 'all' : b.component, kind = b.kind === undefined ? 'incident' : b.kind, state = b.state === undefined ? 'investigating' : b.state;
    if (!names[component]) return bad('component must be one of all, ' + COMPONENTS.map((c) => c[0]).join(', '));
    if (!INCIDENT_KINDS.includes(kind)) return bad('kind must be one of ' + INCIDENT_KINDS.join(', '));
    if (!INCIDENT_STATES.includes(state)) return bad('state must be one of ' + INCIDENT_STATES.join(', '));
    const total = (await env.DB.prepare('SELECT COUNT(*) AS n FROM incidents').first()).n;
    if (total >= INCIDENTS_MAX) return reply({ error: 'there are already ' + INCIDENTS_MAX + ' notes: remove one first', code: 'too_many' }, 409);
    const gate = await limits(env, [['incpost:' + w.actor, POST_LIMITS.perPersonHour, 'hour'], ['incpost:all', POST_LIMITS.wholeServiceDay, 'day']], now);
    if (!gate.ok || !(await gate.take())) return json({ error: 'too many notes: wait a while', code: 'slow_down', limit: 'incidents' }, 429, { ...PRIVATE, 'retry-after': '3600' });
    const res = await env.DB.prepare('INSERT INTO incidents (started, ended, updated, component, kind, state, title, body, author) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(now, state === 'resolved' ? now : null, now, component, kind, state, title, body, w.actor).run();
    const id = Number(res.meta && res.meta.last_row_id) || 0;
    await auditRow(env, now, w.actor, 'incident posted', 'incident', String(id), null, state).run();
    return reply({ ok: true, id });
  }
  const id = Number(b.id);
  if (!Number.isInteger(id) || id < 1) return bad('id must be a note number');
  const gate = await limits(env, [['incedit:' + w.actor, POST_LIMITS.editsHour, 'hour']], now);
  if (!gate.ok || !(await gate.take())) return json({ error: 'too many changes: wait a while', code: 'slow_down', limit: 'incidents' }, 429, { ...PRIVATE, 'retry-after': '3600' });
  const row = await env.DB.prepare('SELECT id, state, title, body FROM incidents WHERE id = ?').bind(id).first();
  if (!row) return reply({ error: 'not found' }, 404);
  if (path === '/admin/incidents/remove') {
    await env.DB.batch([env.DB.prepare('DELETE FROM incidents WHERE id = ?').bind(id), auditRow(env, now, w.actor, 'incident removed', 'incident', String(id), null, null)]);
    return reply({ ok: true });
  }
  const state = b.state === undefined ? row.state : b.state;
  const title = b.title === undefined ? row.title : text(b.title, TITLE_MAX, 1), body = b.body === undefined ? row.body : text(b.body, BODY_MAX);
  if (!INCIDENT_STATES.includes(state)) return bad('state must be one of ' + INCIDENT_STATES.join(', '));
  if (title === null) return bad('the title is needed and at most ' + TITLE_MAX + ' characters, in plain text');
  if (body === null) return bad('the text is at most ' + BODY_MAX + ' characters, in plain text');
  await env.DB.batch([env.DB.prepare('UPDATE incidents SET state = ?, title = ?, body = ?, updated = ?, ended = CASE WHEN ? = \'resolved\' THEN COALESCE(ended, ?) ELSE NULL END WHERE id = ?').bind(state, title, body, now, state, now, id),
    auditRow(env, now, w.actor, 'incident updated', 'incident', String(id), null, state)]);
  return reply({ ok: true });
}
export const INCIDENT_POSTS = ['/admin/incidents/post', '/admin/incidents/update', '/admin/incidents/remove'];

// The owner's page for writing them.
export function incidentsMain(h, rows) {
  const opt = (list, sel) => list.map((v) => '<option value="' + h.esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + h.esc(v) + '</option>').join('');
  return '<p class="lead">Notes that appear on the <a href="/status">status page</a> and in its feed, in plain text. The checks run by themselves; these are for what a person needs to say.</p>' +
    '<section class="card" aria-labelledby="inc-h"><h2 id="inc-h">Write a note</h2><form id="inc-form" novalidate>' +
    '<label>Title <input name="title" maxlength="' + TITLE_MAX + '" required autocomplete="off"></label>' +
    '<label>Text (optional) <textarea name="body" maxlength="' + BODY_MAX + '" rows="3"></textarea></label>' +
    '<label>Part of the service <select name="component"><option value="all">Everything</option>' + COMPONENTS.map(([id, name]) => '<option value="' + id + '">' + h.esc(name) + '</option>').join('') + '</select></label>' +
    '<label>Kind <select name="kind">' + opt(INCIDENT_KINDS, 'incident') + '</select></label>' +
    '<label>State <select name="state">' + opt(INCIDENT_STATES, 'investigating') + '</select></label>' +
    '<button type="submit" class="primary">Post</button><p id="inc-status" role="status"></p></form></section>' +
    '<h2>Notes</h2>' + (rows.length ? rows.map((i) => '<div class="inc-admin" data-id="' + i.id + '"><h3>' + h.esc(i.title) + '</h3><p class="meta">' + h.esc(names[i.component] || i.component) + ' · ' + h.esc(i.kind) + ' · started ' + h.esc(h.london(i.started)) + '</p>' +
      '<label>State <select name="state">' + opt(INCIDENT_STATES, i.state) + '</select></label><button type="button" data-act="save">Save</button><button type="button" data-act="remove">Remove</button></div>').join('')
      : '<p>No notes yet.</p>');
}
export const INCIDENTS_SIGNED_OUT = '<p class="card">This page is for the owner. <a class="btn" href="/moderate">Sign in with GitHub</a></p>';
export const INCIDENTS_JS = String.raw`'use strict';
// Post, change the state of, and remove a status note. The notes themselves are drawn by the server, every word escaped there.
(function () {
  var form = document.getElementById('inc-form'); if (!form) return;
  var say = document.getElementById('inc-status');
  function api(path, body) {
    return fetch(path, { method: 'POST', headers: { 'x-gsb': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (o) { if (!r.ok) throw new Error(o.error || 'error ' + r.status); return o; }); });
  }
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = form.elements;
    if (!f.title.value.trim()) { say.textContent = 'Give it a title.'; return; }
    say.textContent = 'Posting...';
    api('/admin/incidents/post', { title: f.title.value, body: f.body.value, component: f.component.value, kind: f.kind.value, state: f.state.value })
      .then(function () { location.reload(); }, function (e) { say.textContent = 'Not posted: ' + e.message; });
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-act]'); if (!b) return;
    var box = b.closest('.inc-admin'), id = Number(box.getAttribute('data-id'));
    var job = b.getAttribute('data-act') === 'save' ? api('/admin/incidents/update', { id: id, state: box.querySelector('select').value }) : api('/admin/incidents/remove', { id: id });
    b.disabled = true;
    job.then(function () { location.reload(); }, function (e) { b.disabled = false; say.textContent = 'Not done: ' + e.message; });
  });
})();
`;
