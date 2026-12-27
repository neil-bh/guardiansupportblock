// SPDX-License-Identifier: AGPL-3.0-only
// Anonymous usage counts. A TV says "count me" at most once a day, and says itself whether that is its first time ever,
// this week or this month (it remembers; the service cannot tell one TV from another). Each request only adds one to a few
// totals: no install code, no address, no time of day and no row per TV is ever stored, and the totals are not joined to
// each other. The owner reads them on /moderate/usage. Days are UTC days, as on the TV, so
// that a count lands in the week and month the TV meant, wherever it is.
import { DAY_MS, COUNTER_ROWS, json, num, readWrite, limits, slowDown, rateKey, wideKey, remembered, remember } from './common.mjs';
import { APP_REPO } from './site.mjs';

export const MAX_COUNT_BYTES = 1024;
export const KEEP_USAGE_DAYS = 400;
export const FEATURES = [['share', 'Sharing blocks'], ['words', 'Blocked words in use'], ['backup', 'Backup on'], ['shorts', 'Shorts hidden']];
export const BLOCK_SIZES = ['0', '1-9', '10-49', '50+'];
// Its own daily allowance of written rows, so that counting can never use up the budget that reports need (or the reverse).
export const COUNT_LIMITS = (env) => ({ networkDaily: num(env.COUNT_DAILY, 20), wideDaily: num(env.COUNT_WIDE_DAILY, 200), rowsDaily: num(env.COUNT_BUDGET_DAILY, 10000) });
const MAX_NAMES = 30;        // different app versions, and TV software versions, counted by name in one day; any more are "other", so made-up ones cannot pile up
const ALL = 'all';           // the "day" of the running total of first-time TVs, which is never deleted

const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/, TIZEN = /^\d{1,2}\.\d$/;
export const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const plus = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
export const mondayOf = (d) => plus(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));

// The totals one request adds to, or { error }.
export function metricsOf(body) {
  const flag = (v) => v === undefined || typeof v === 'boolean';
  if (body.client !== 'guardiantube') return { error: 'bad client' };
  if (typeof body.version !== 'string' || !VERSION.test(body.version)) return { error: 'bad version' };
  if (body.tizen !== undefined && (typeof body.tizen !== 'string' || !TIZEN.test(body.tizen))) return { error: 'bad tizen' };
  if (!flag(body.first) || !flag(body.week) || !flag(body.month)) return { error: 'bad flag' };
  const out = ['day'];
  if (body.first) out.push('first');
  if (body.month) out.push('month');
  // Versions are counted with a TV's first request of the week, so each TV counts once a week whatever its habits.
  if (body.week) out.push('week', 'v:' + body.version, 'os:' + (body.tizen || 'unknown'));
  if (body.features !== undefined) {
    const f = body.features;
    if (!f || typeof f !== 'object' || Array.isArray(f) || !BLOCK_SIZES.includes(f.blocks) || !FEATURES.every(([k]) => typeof f[k] === 'boolean')) return { error: 'bad features' };
    out.push('f:any', 'b:' + f.blocks, ...FEATURES.filter(([k]) => f[k]).map(([k]) => 'f:' + k));
  }
  return { metrics: out };
}

export async function count(request, env, now) {
  const { body, refused } = await readWrite(request, MAX_COUNT_BYTES);
  if (refused) return refused;
  const said = metricsOf(body);
  if (said.error) return json({ error: said.error }, 400);
  let metrics = said.metrics;
  const today = utcDay(now), L = COUNT_LIMITS(env);
  const rk = await rateKey(request, env, now), wk = await wideKey(request, env, now);
  const rows = 3 * COUNTER_ROWS + metrics.length + 1;
  const gate = await limits(env, [['uc:' + rk, L.networkDaily], ['uc48:' + wk, L.wideDaily], ['w:count', L.rowsDaily, 'day', rows]], now);
  if (!gate.ok || !(await gate.take())) return slowDown(now, gate.window, gate.key);
  if (body.week) {
    const seen = (await env.DB.prepare("SELECT metric FROM usage_counts WHERE day = ? AND ((metric >= 'v:' AND metric < 'v;') OR (metric >= 'os:' AND metric < 'os;'))").bind(today).all()).results.map((r) => r.metric);
    metrics = metrics.map((m) => {
      const kind = /^(v|os):/.exec(m);
      return kind && !seen.includes(m) && seen.filter((x) => x.startsWith(kind[0])).length >= MAX_NAMES ? kind[0] + 'other' : m;
    });
  }
  const add = (d, m) => env.DB.prepare('INSERT INTO usage_counts (day, metric, n) VALUES (?, ?, 1) ON CONFLICT(day, metric) DO UPDATE SET n = n + 1').bind(d, m);
  await env.DB.batch([...metrics.map((m) => add(today, m)), ...(body.first ? [add(ALL, 'first')] : [])]);
  return json({ ok: true });
}

// 'all' sorts after every date, so the running total stays.
export const tidyUsage = (env, now) => [env.DB.prepare('DELETE FROM usage_counts WHERE day < ?').bind(utcDay(now - KEEP_USAGE_DAYS * DAY_MS))];

// ---- the owner's page ----
export async function usageData(env, now) {
  const today = utcDay(now), week = mondayOf(today), month = today.slice(0, 7), lastMonth = plus(month + '-01', -1).slice(0, 7);
  const rows = (await env.DB.prepare("SELECT day, metric, n FROM usage_counts WHERE day >= ? OR metric IN ('day', 'first', 'week', 'month')").bind(lastMonth + '-01').all()).results;
  const sum = (metric, from, to) => rows.reduce((t, r) => t + (r.metric === metric && r.day >= from && r.day <= to ? r.n : 0), 0);
  const split = (prefix, from, to) => {
    const by = {};
    for (const r of rows) if (r.metric.startsWith(prefix) && r.day >= from && r.day <= to) by[r.metric.slice(prefix.length)] = (by[r.metric.slice(prefix.length)] || 0) + r.n;
    return by;
  };
  const days = Array.from({ length: 30 }, (_, i) => plus(today, i - 29)).map((d) => ({ day: d, n: sum('day', d, d), first: sum('first', d, d) }));
  const weeks = Array.from({ length: 12 }, (_, i) => plus(week, (i - 11) * 7)).map((d) => ({ day: d, n: sum('week', d, plus(d, 6)), first: sum('first', d, plus(d, 6)) }));
  const months = [];
  for (let m = month, i = 0; i < 12; i++, m = plus(m + '-01', -1).slice(0, 7)) months.unshift({ month: m, n: sum('month', m + '-01', m + '-31'), first: sum('first', m + '-01', m + '-31') });
  // Early in a week or a month few TVs have checked in yet: the one before is shown until this one has as many days behind it.
  const early = today < plus(week, 3), from = early ? plus(week, -7) : week, monthFrom = Number(today.slice(8)) <= 10 ? lastMonth : month;
  const total = rows.find((r) => r.day === ALL && r.metric === 'first');
  return { today, week, month, total: total ? total.n : 0, days, weeks, months, splitWeek: from, versions: split('v:', from, plus(from, 6)), tizen: split('os:', from, plus(from, 6)),
    splitMonth: monthFrom, features: split('f:', monthFrom + '-01', monthFrom + '-31'), blocks: split('b:', monthFrom + '-01', monthFrom + '-31') };
}

// What the service itself knows, as plain counts. A count that cannot be read is null and shown as a dash.
export async function serviceData(env, now) {
  const one = async (db, q, ...a) => { try { return Number((await db.prepare(q).bind(...a).first()).n) || 0; } catch (e) { return null; } };
  const month = now - 30 * DAY_MS;
  const [sharing, reports, words, listed, reviewers, backups, spent] = await Promise.all([
    one(env.DB, 'SELECT COUNT(DISTINCT user_hash) AS n FROM concerns WHERE vote = 1'),
    one(env.DB, 'SELECT COUNT(*) AS n FROM concerns WHERE vote = 1 AND COALESCE(first_ts, ts) >= ?', month),
    one(env.DB, 'SELECT COUNT(*) AS n FROM word_hits WHERE ts >= ?', month),
    one(env.DB, "SELECT COUNT(*) AS n FROM labels WHERE state = 'published'"),
    one(env.DB, "SELECT COUNT(*) AS n FROM moderators WHERE status = 'active'"),
    env.BACKUPS ? one(env.BACKUPS, 'SELECT COUNT(*) AS n FROM backups') : null,
    one(env.DB, "SELECT COALESCE(SUM(n), 0) AS n FROM rate WHERE day = ? AND key = 'w:count'", new Date(now).toISOString().slice(0, 10))]);
  return { sharing, reports, words, listed, reviewers, backups, full: spent !== null && spent > COUNT_LIMITS(env).rowsDaily - 25 };
}

// How often each release of the app was downloaded, from GitHub's public API. The request says nothing about anyone; no answer: null.
export async function downloads(env, now) {
  const held = remembered(env, 'downloads', now);
  if (held) return held;
  try {
    const res = await fetch('https://api.github.com/repos/' + APP_REPO + '/releases?per_page=100', { headers: { accept: 'application/vnd.github+json', 'user-agent': 'GuardianSupportBlock' }, signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const list = (await res.json()).filter((r) => !r.draft).map((r) => ({ tag: String(r.tag_name), day: String(r.published_at || '').slice(0, 10),
      n: (r.assets || []).reduce((t, a) => t + (Number(a.download_count) || 0), 0) }));
    return remember(env, 'downloads', now, { total: list.reduce((t, r) => t + r.n, 0), list });
  } catch (e) { return null; }
}

const nice = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const niceMonth = (m) => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

// One series of columns: a title per column (what the pointer shows), the highest value named, the first and last label under it.
function columns(h, items, what) {
  const W = 480, H = 190, top = 24, base = 160, peak = Math.max(1, ...items.map((i) => i.n)), bw = W / items.length;
  const at = items.findIndex((i) => i.n === peak);
  const bars = items.map((it, i) => {
    const tall = it.n ? Math.max(3, Math.round(it.n / peak * (base - top))) : 0, w = Math.min(28, bw - 3), x = i * bw + (bw - w) / 2;
    return '<g><title>' + h.esc(it.label + ': ' + it.n + ' ' + what) + '</title><rect class="hit" x="' + (i * bw).toFixed(1) + '" y="0" width="' + bw.toFixed(1) + '" height="' + base + '"/>' +
      (tall ? '<rect class="col" x="' + x.toFixed(1) + '" y="' + (base - tall) + '" width="' + w.toFixed(1) + '" height="' + tall + '" rx="3"/>' : '') + '</g>';
  }).join('');
  const x = Math.min(W - 16, Math.max(16, (at + .5) * bw));
  return '<svg class="art chart usage" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + h.esc(what + ', oldest first: ' + items.map((i) => i.n).join(', ')) + '"><path class="axis" d="M0 ' + (base + .5) + 'H' + W + '"/>' + bars +
    (at >= 0 ? '<text x="' + x.toFixed(1) + '" y="' + (top - 8) + '" text-anchor="middle">' + peak + '</text>' : '') +
    '<text x="0" y="' + (H - 8) + '">' + h.esc(items[0].label) + '</text><text x="' + W + '" y="' + (H - 8) + '" text-anchor="end">' + h.esc(items[items.length - 1].label) + '</text></svg>';
}
const table = (h, caption, heads, rows) => '<div class="scroll"><table class="data"><caption class="sr">' + h.esc(caption) + '</caption><thead><tr>' +
  heads.map((t, i) => '<th scope="col"' + (i ? ' class="n"' : '') + '>' + h.esc(t) + '</th>').join('') + '</tr></thead><tbody>' +
  rows.map((r) => '<tr>' + r.map((v, i) => (i ? '<td class="n">' + v + '</td>' : '<th scope="row">' + h.esc(v) + '</th>')).join('') + '</tr>').join('') + '</tbody></table></div>';

const show = (v) => (v === null || v === undefined ? '–' : String(v));
const servicePanel = (h, s) => '<div class="panel"><h2>This service</h2>' + table(h, 'What the service holds', ['What', 'Count'], [['TVs that have shared a block (past year)', show(s.sharing)], ['Block reports, last 30 days', show(s.reports)],
      ['Word-hidden videos sent, last 30 days', show(s.words)], ['Entries on the shared list', show(s.listed)], ['Backups stored', show(s.backups)], ['Active reviewers', show(s.reviewers)]]) + '</div>';
const downloadsPart = (h, d) => '<h2>Downloads from GitHub' + (d ? ': ' + d.total : '') + '</h2>' + (d && d.list.length ? table(h, 'Downloads by release', ['Release', 'Published', 'Downloads'], d.list.map((r) => [r.tag, h.esc(r.day), r.n])) : '<p class="note">' + (d ? 'No release yet.' : 'GitHub did not answer. Try again later.') + '</p>');
const serviceTables = (h, s, d) => servicePanel(h, s) + downloadsPart(h, d);

export function usageMain(h, u, s, d) {
  if (!u) return '<p class="warn">The counts could not be read. If this service was just updated, its database may not have migration 0012 (usage_counts) yet: run tools/pool-deploy, or apply the migration by hand.</p>' + serviceTables(h, s, d);
  const now = (list) => list[list.length - 1];
  const tile = (v, label, sub) => '<div class="card stat"><span class="stat-n">' + show(v) + '</span><p>' + label + '</p>' + (sub ? '<p class="note">' + sub + '</p>' : '') + '</div>';
  const share = (by, name) => {
    const all = Object.entries(by).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1)), t = all.reduce((x, e) => x + e[1], 0);
    return all.length ? '<ol class="cats">' + all.map(([k, n]) => '<li><span class="cat">' + h.esc(name(k)) + '</span><span class="cnt">' + n + ' (' + Math.round(n / t * 100) + '%)</span>' + h.bar(n, t) + '</li>').join('') + '</ol>' : '<p class="note">Nothing counted yet.</p>';
  };
  const answered = u.features.any || 0, y = u.days[u.days.length - 2];
  const parts = answered ? '<ol class="cats">' + FEATURES.map(([k, name]) => { const n = u.features[k] || 0; return '<li><span class="cat">' + name + '</span><span class="cnt">' + n + ' of ' + answered + '</span>' + h.bar(n, answered) + '</li>'; }).join('') + '</ol>' +
    '<h3>Own blocks on the TV</h3>' + table(h, 'Block-list size', ['Blocks', 'TVs'], BLOCK_SIZES.map((b) => [b === '0' ? 'None' : b, u.blocks[b] || 0]))
    : '<p class="note">No parent has switched this on yet. It is off unless they do.</p>';
  return '<p class="lead">How many TVs run GuardianTube, in anonymous totals. Only you can see this page.</p>' +
    (u.total ? '' : '<p class="early">No TV has been counted yet. A TV is counted once it has GuardianTube 1.1.0 or newer and a parent has opened it on their own profile. The first count comes the day after.</p>') +
    (s.full ? '<p class="warn">Today\'s allowance for counting is used up, so today\'s figures are too low. Raise COUNT_BUDGET_DAILY if this keeps happening.</p>' : '') +
    '<div class="grid">' + tile(now(u.days).n, 'TVs active today so far', y.n + ' yesterday') + tile(now(u.weeks).n, 'TVs active this week', u.weeks[u.weeks.length - 2].n + ' last week') +
    tile(now(u.months).n, 'TVs active this month', u.months[u.months.length - 2].n + ' last month') + tile(u.total, 'TVs counted in total', now(u.months).first + ' for the first time this month') + '</div>' +
    (u.total ? '<div class="two"><div class="panel"><h2>TVs active each day</h2>' + columns(h, u.days.map((x) => ({ label: nice(x.day), n: x.n })), 'TVs active each day') + '<p class="note">The last 30 days. Today is not over yet.</p></div>' +
    '<div class="panel"><h2>First-time TVs each week</h2>' + columns(h, u.weeks.map((x) => ({ label: 'Week of ' + nice(x.day), n: x.first })), 'first-time TVs each week') + '<p class="note">The last 12 weeks.</p></div></div>' : '') +
    '<div class="two"><div class="panel"><h2>App version</h2>' + share(u.versions, (k) => k) + '<p class="note">TVs counted in the week of ' + nice(u.splitWeek) + '.</p></div>' +
    '<div class="panel"><h2>TV software</h2>' + share(u.tizen, (k) => (k === 'unknown' ? 'Not known' : k === 'other' ? 'Other' : 'Tizen ' + k)) + '<p class="note">TVs counted in the week of ' + nice(u.splitWeek) + '.</p></div></div>' +
    '<div class="two"><div class="panel"><h2>Features in use</h2>' + parts + '<p class="note">Only TVs whose parent agreed, ' + niceMonth(u.splitMonth) + '.</p></div>' +
    servicePanel(h, s) + '</div>' +
    downloadsPart(h, d) +
    '<details class="usage-tables"><summary>The figures as tables</summary>' + table(h, 'Months', ['Month', 'Active TVs', 'First time'], [...u.months].reverse().map((m) => [niceMonth(m.month), m.n, m.first])) +
    table(h, 'Weeks', ['Week of', 'Active TVs', 'First time'], [...u.weeks].reverse().map((w) => [nice(w.day), w.n, w.first])) +
    table(h, 'Days', ['Day', 'Active TVs', 'First time'], [...u.days].reverse().map((x) => [nice(x.day), x.n, x.first])) + '</details>' +
    '<h2>How to read this</h2><ul><li>"First time" is a new install, an older install that has just been updated to a version that counts, or one whose app data was cleared.</li>' +
    '<li>An uninstall cannot be seen. It shows only as fewer active TVs.</li><li>A TV is counted from the day after a parent first opens the new version on their own profile, and not if they switched counting off. So the real number is higher.</li>' +
    '<li>Anyone can send a false count. Limits per network keep that small, but the figures are a guide and not proof.</li>' +
    '<li>Downloads include our own tests, and one download can be installed on several TVs.</li><li>A day starts at midnight UTC (1 am in a British summer). Daily figures are kept for ' + KEEP_USAGE_DAYS + ' days, the total for good.</li></ul>';
}
export const USAGE_SIGNED_OUT = '<p class="card">This page is for the owner. <a class="btn" href="/moderate">Sign in with GitHub</a></p>';
export const USAGE_STYLE = String.raw`
/* the owner's usage page (outside the shared base) */
.chart.usage { width: 100%; height: auto; }
.chart.usage text { fill: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
.usage-tables { margin: var(--sp-5) 0; }
.chart.usage .hit { fill: transparent; }
.chart.usage g:hover .col { opacity: 1; fill: var(--accent-strong); }
`;
