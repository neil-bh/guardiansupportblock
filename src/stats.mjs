// SPDX-License-Identifier: AGPL-3.0-only
// Public statistics: counts only, from what is already public or safe to count. Never an ID, never a hash.
// Cached for ten minutes (like the list) so a busy page costs the database almost nothing.
import { DAY_MS, day, remembered, remember } from './common.mjs';

const WEEKS = 12;
export const YEAR_WEEKS = 52;
export const KEEP_COUNTS_DAYS = 400;   // how long daily figures are kept (a year of weeks, with room)
export const MIN_DECIDERS = 3;          // wait times and the weekly decisions chart need at least this many different people deciding
const MIN_CELL = 10;                    // a figure made from fewer than this many things is not shown as a number
const edge = () => (typeof caches !== 'undefined' ? caches.default : null);
const key = (origin) => new Request(origin + '/__stats-v1');

// Installs are shown rounded down to the nearest ten, and "fewer than ten" below that, so a small number never singles anyone out.
export function rounded(n) {
  if (n < 10) return 'fewer than 10';
  return 'about ' + Math.floor(n / 10) * 10;
}

export async function extras(env, now) {
  const week = 7 * DAY_MS;
  const since = now - WEEKS * week;
  const rows = (await env.DB.prepare("SELECT type, ts FROM labels WHERE state = 'published' AND ts IS NOT NULL").all()).results;
  const added = Array(WEEKS).fill(0);
  let before = 0, thisWeek = 0, thisMonth = 0;
  for (const r of rows) {
    if (r.ts < since) before++;
    else added[Math.min(WEEKS - 1, Math.floor((r.ts - since) / week))]++;
    if (r.ts >= now - week) thisWeek++;
    if (r.ts >= now - 30 * DAY_MS) thisMonth++;
  }
  const sharing = (await env.DB.prepare('SELECT COUNT(DISTINCT user_hash) AS n FROM concerns WHERE vote = 1').first()) || { n: 0 };
  return { weeks: added, before, thisWeek, thisMonth, sharing: Number(sharing.n) || 0, since, ...await yearExtras(env, now) };
}

// ---- the last 52 weeks: counts only. Never a name, an ID or a per-person figure. ----
const startOfDay = (ms) => Math.floor(ms / DAY_MS) * DAY_MS;
const DAILY = [
  ['reports', "SELECT strftime('%Y-%m-%d', COALESCE(first_ts, ts) / 1000, 'unixepoch') AS d, COUNT(*) AS n FROM concerns WHERE vote = 1 AND COALESCE(first_ts, ts) >= ? AND COALESCE(first_ts, ts) < ? GROUP BY 1"],
  ['handled', "SELECT strftime('%Y-%m-%d', ts / 1000, 'unixepoch') AS d, COUNT(*) AS n FROM audit WHERE action IN ('approve', 'reject', 'clear') AND ts >= ? AND ts < ? GROUP BY 1"],
  ['upheld', "SELECT strftime('%Y-%m-%d', decided_ts / 1000, 'unixepoch') AS d, COUNT(*) AS n FROM disputes WHERE state = 'upheld' AND decided_ts >= ? AND decided_ts < ? GROUP BY 1"],
  ['dismissed', "SELECT strftime('%Y-%m-%d', decided_ts / 1000, 'unixepoch') AS d, COUNT(*) AS n FROM disputes WHERE state = 'dismissed' AND decided_ts >= ? AND decided_ts < ? GROUP BY 1"]
];

// The daily job: write the figures for the days that are over. The first run goes back a year; later runs repair the last
// three days, so a missed run is made good. Writing a day again gives the same number.
export async function snapshotDay(env, now) {
  const today = startOfDay(now);
  const have = await env.DB.prepare('SELECT COUNT(*) AS n FROM daily_counts').first();
  const from = today - (have && have.n ? 3 : 365) * DAY_MS;
  const yesterday = day(today - DAY_MS);
  await env.DB.batch([
    ...DAILY.map(([metric, q]) => env.DB.prepare('INSERT OR REPLACE INTO daily_counts (day, metric, n) SELECT d, ?, n FROM (' + q + ')').bind(metric, from, today)),
    env.DB.prepare("INSERT OR REPLACE INTO daily_counts (day, metric, n) SELECT ?, 'size', COUNT(*) FROM labels WHERE state = 'published'").bind(yesterday),
    env.DB.prepare("INSERT OR REPLACE INTO daily_counts (day, metric, n) VALUES (?, 'ran', 1)").bind(yesterday)
  ]);
}
export const tidyCounts = (env, now) => [env.DB.prepare('DELETE FROM daily_counts WHERE day < ?').bind(day(now - KEEP_COUNTS_DAYS * DAY_MS))];

async function yearExtras(env, now) {
  const week = 7 * DAY_MS, since = now - YEAR_WEEKS * week;
  const out = { year: { weeks: Array(YEAR_WEEKS).fill(0), byCategory: {}, reports: Array(YEAR_WEEKS).fill(0), handled: Array(YEAR_WEEKS).fill(0), upheld: 0, dismissed: 0, updated: null, wait: null, active: 0 } };
  const y = out.year, bucket = (ts) => Math.min(YEAR_WEEKS - 1, Math.floor((ts - since) / week));
  try {
    for (const r of (await env.DB.prepare("SELECT category, ts FROM labels WHERE state = 'published' AND ts IS NOT NULL AND ts >= ?").bind(since).all()).results) {
      y.weeks[bucket(r.ts)]++;
      y.byCategory[r.category] = (y.byCategory[r.category] || 0) + 1;
    }
    const firstDay = day(since);
    for (const r of (await env.DB.prepare("SELECT day, metric, n FROM daily_counts WHERE day >= ? AND metric IN ('reports', 'handled', 'upheld', 'dismissed', 'ran')").bind(firstDay).all()).results) {
      const ts = Date.parse(r.day + 'T12:00:00Z');
      if (r.metric === 'ran') { if (!y.updated || r.day > y.updated) y.updated = r.day; continue; }
      if (r.metric === 'upheld' || r.metric === 'dismissed') { y[r.metric] += r.n; continue; }
      if (ts >= since) y[r.metric][bucket(ts)] += r.n;
    }
    // How long a report waited before someone decided it: the middle one and the slowest tenth, over the last 90 days, in hours.
    // Each decision is timed from the first report that led to it: one made before the decision and after the previous decision on the same subject.
    const waits = (await env.DB.prepare("SELECT a.ts - (SELECT MIN(COALESCE(c.first_ts, c.ts)) FROM concerns c WHERE c.type = a.type AND c.id = a.id AND c.vote = 1 AND COALESCE(c.first_ts, c.ts) <= a.ts " +
      "AND COALESCE(c.first_ts, c.ts) > COALESCE((SELECT MAX(p.ts) FROM audit p WHERE p.type = a.type AND p.id = a.id AND p.action IN ('approve', 'reject', 'clear') AND p.ts < a.ts), 0)) AS w FROM audit a " +
      "WHERE a.action IN ('approve', 'reject', 'clear') AND a.ts >= ?").bind(now - 90 * DAY_MS).all()).results.map((r) => r.w).filter((v) => Number.isFinite(v) && v >= 0).sort((p, q) => p - q);
    if (waits.length >= MIN_CELL) y.wait = { n: waits.length, medianHours: Math.round(waits[Math.floor((waits.length - 1) / 2)] / 3600000), p90Hours: Math.round(waits[Math.floor((waits.length - 1) * 0.9)] / 3600000) };
    // How many different people decided: only the number is kept, so a figure that one person's activity could be read from can be left out.
    y.deciders = Number((await env.DB.prepare("SELECT COUNT(DISTINCT actor) AS n FROM audit WHERE ts >= ? AND action IN ('approve', 'reject', 'clear')").bind(since).first()).n) || 0;
    y.deciders90 = Number((await env.DB.prepare("SELECT COUNT(DISTINCT actor) AS n FROM audit WHERE ts >= ? AND action IN ('approve', 'reject', 'clear')").bind(now - 90 * DAY_MS).first()).n) || 0;
    if (y.deciders90 < MIN_DECIDERS) y.wait = null;
    y.active = Number((await env.DB.prepare("SELECT COUNT(DISTINCT actor) AS n FROM audit WHERE ts >= ? AND action IN ('approve', 'reject', 'clear', 'restore', 'relist')").bind(now - 30 * DAY_MS).first()).n) || 0;
  } catch (e) { /* a copy that has not been given the daily figures yet shows none */ }
  y.decided = y.upheld + y.dismissed;
  y.upheldShare = y.decided >= MIN_CELL ? Math.round(y.upheld / y.decided * 100) : null;
  return out;
}

export async function cachedExtras(env, origin, now, ctx) {
  const cache = edge();
  const hit = cache && await cache.match(key(origin));
  if (hit) return hit.json();
  const held = remembered(env, 'stats', now);
  if (held) return held;
  const built = remember(env, 'stats', now, await extras(env, now));
  if (cache) {
    const store = new Response(JSON.stringify(built), { headers: { 'cache-control': 'max-age=600' } });
    if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key(origin), store)); else await cache.put(key(origin), store);
  }
  return built;
}
