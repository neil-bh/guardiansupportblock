// SPDX-License-Identifier: AGPL-3.0-only
// What the service says about itself in public: the reason codes, the transparency counts, the API description
// (OpenAPI 3.1) and the small well-known files. Counts only here: never an ID, a name or a hash.
import { CATEGORIES, CATEGORY_NAMES, DAY_MS, budget, sourceOf, edge, remember, remembered } from './common.mjs';
import { LIMITS, MAX_BATCH, MAX_REPORT_BYTES } from './report.mjs';
import { BACKUP_LIMITS, MAX_DATA, BACKUP_KEEP_MS } from './backup.mjs';
import { COUNT_LIMITS, FEATURES, BLOCK_SIZES } from './usage.mjs';
import { LICENCE, LICENCE_URL, ATTRIBUTION, ABOUT } from './list.mjs';
import { AUTHOR, CONTACT_EMAIL, ACCENT } from './site.mjs';

export const VERSION_INFO = { api: 'v1', service: '1.1.0' };
// The day this code was written; security.txt expires one year after it, so a forgotten service stops vouching for itself.
export const BUILD_DATE = '2026-12-18';

// Why an entry was not listed, taken off the list, or a dispute settled. The codes are stored and public; the text is shown.
export const REASONS = { not_unsuitable: 'Not unsuitable for children', wrong_category: 'Wrong category',
  cannot_view: 'Could not be viewed', duplicate: 'Duplicate', mistake: 'Listed by mistake',
  meets_category: 'Fits the category it is listed under', channel_pattern: 'The channel as a whole fits the category',
  not_an_appeal: 'Not an appeal (spam, a test, or nothing to answer)', other: 'Other' };
// Which codes go with which action. The two "it stays" codes are for a dispute that is dismissed (and never the
// "it goes" codes there: a dismissed dispute must not read "Not unsuitable for children"). `other` always needs a
// note of at least NOTE_MIN characters, whatever the action.
const GOES = ['not_unsuitable', 'wrong_category', 'cannot_view', 'duplicate', 'mistake', 'other'];
export const REASONS_FOR = { reject: GOES, unlist: GOES, upheld: GOES, dismissed: ['meets_category', 'channel_pattern', 'not_an_appeal', 'other'],
  recategorise: ['wrong_category', 'mistake', 'other'], approve: ['meets_category', 'channel_pattern', 'other'] };
export const NOTE_MIN = 10;

const TRANSPARENCY_DAYS = 90;
// GET /api/v1/transparency: what the reviewers did in the last 90 days, in numbers. Six small aggregate queries.
// The figures, cached at the edge for ten minutes and memoised in the isolate, so a miss does not walk the tables again.
export async function cachedTransparency(env, origin, now, ctx) {
  const cache = edge(), key = new Request(origin + '/__transparency-v1');
  const hit = cache && await cache.match(key);
  if (hit) return hit.json();
  const held = remembered(env, 'transparency', now);
  if (held) return held;
  const built = remember(env, 'transparency', now, await transparency(env, now));
  if (cache) {
    const store = new Response(JSON.stringify(built), { headers: { 'cache-control': 'max-age=600' } });
    if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, store)); else await cache.put(key, store);
  }
  return built;
}

export async function transparency(env, now) {
  const since = now - TRANSPARENCY_DAYS * DAY_MS;
  const all = async (sql, ...binds) => (await env.DB.prepare(sql).bind(...binds).all()).results;
  const actions = {};
  for (const r of await all('SELECT action, COUNT(*) AS n FROM audit WHERE ts >= ? GROUP BY action', since)) actions[r.action] = r.n;
  // An approve of an entry that was already listed is a move to another category (or a new note), not a new listing.
  const again = Number(((await all("SELECT COUNT(*) AS n FROM audit WHERE ts >= ? AND action = 'approve' AND json_extract(\"before\", '$.state') = 'published'", since))[0] || { n: 0 }).n) || 0;
  const a = (name) => actions[name] || 0;
  const byCategory = {};
  for (const c of CATEGORIES) byCategory[c] = 0;
  for (const r of await all("SELECT category, COUNT(*) AS n FROM audit WHERE ts >= ? AND action IN ('approve', 'relist') AND category IS NOT NULL AND COALESCE(json_extract(\"before\", '$.state'), '') <> 'published' GROUP BY category", since)) {
    if (Object.prototype.hasOwnProperty.call(byCategory, r.category)) byCategory[r.category] = r.n;
  }
  const reasons = {};
  for (const code of Object.keys(REASONS)) reasons[code] = 0;
  // `reasons` is all of them together, as it always was; the two that follow keep "why it is not on the list" apart
  // from "why it stayed on the list" (a dismissed dispute).
  const reasonsNotListed = {}, reasonsKept = {};
  for (const code of REASONS_FOR.reject) reasonsNotListed[code] = 0;
  for (const code of REASONS_FOR.dismissed) reasonsKept[code] = 0;
  for (const r of await all("SELECT reason, action = 'dispute dismissed' AS kept, COUNT(*) AS n FROM audit WHERE ts >= ? AND reason IS NOT NULL AND action IN ('reject', 'clear', 'dispute upheld', 'dispute dismissed') GROUP BY reason, kept", since)) {
    if (Object.prototype.hasOwnProperty.call(reasons, r.reason)) reasons[r.reason] += r.n;
    const into = r.kept ? reasonsKept : reasonsNotListed;
    if (Object.prototype.hasOwnProperty.call(into, r.reason)) into[r.reason] += r.n;
  }
  const disputes = { open: 0, upheld: 0, dismissed: 0 };
  for (const r of await all("SELECT state, COUNT(*) AS n FROM disputes WHERE state = 'open' OR decided_ts >= ? GROUP BY state", since)) {
    if (Object.prototype.hasOwnProperty.call(disputes, r.state)) disputes[r.state] = r.n;
  }
  const mods = (await all("SELECT COUNT(*) AS n FROM moderators WHERE status = 'active'"))[0];
  // Waiting: reported by a parent and not yet decided by anyone.
  const queue = (await all('SELECT COUNT(*) AS n, MIN(first) AS oldest FROM (SELECT MIN(c.ts) AS first FROM concerns c LEFT JOIN labels l ON l.type = c.type AND l.id = c.id ' +
    'WHERE l.id IS NULL GROUP BY c.type, c.id)'))[0] || { n: 0, oldest: null };
  // How long the oldest open appeal and the oldest waiting application have waited (null: none is waiting).
  const days = (ts) => (ts ? Math.max(0, Math.floor((now - ts) / DAY_MS)) : null);
  const appeal = (await all("SELECT MIN(ts) AS t FROM disputes WHERE state = 'open'"))[0];
  const applicant = (await all("SELECT MIN(created) AS t FROM applications WHERE status = 'pending'"))[0];
  return { days: TRANSPARENCY_DAYS, generated: new Date(now).toISOString(),
    // blocked: new listings only. removed: taken off by a decision or an upheld dispute. reverted: an owner's walk-back
    // of one account's decisions (each entry went back to how it stood, on or off the list).
    decisions: { blocked: a('approve') - again + a('relist'), notBlocked: a('reject'), removed: a('clear') + a('dispute upheld'), restored: a('restore'), recategorised: again, reverted: a('revert') },
    byCategory, reasons, reasonsNotListed, reasonsKept, disputes, moderators: (Number(mods && mods.n) || 0) + 1,
    queue: { waiting: Number(queue.n) || 0, oldestDays: queue.oldest ? Math.max(0, Math.floor((now - queue.oldest) / DAY_MS)) : 0 },
    oldestAppealDays: days(appeal && appeal.t), oldestApplicationDays: days(applicant && applicant.t) };
}

// OpenAPI's info.contact from OPERATOR (a name) and CONTACT (mailto:, a bare address, or https:); src/site.mjs gives the defaults.
export function contactOf(env) {
  const name = String((env && env.OPERATOR) || '').replace(/[<>"\u0000-\u001f]/g, '').trim().slice(0, 100) || AUTHOR;
  const given = String((env && env.CONTACT) || '').trim() || CONTACT_EMAIL;
  const out = {};
  if (name) out.name = name;
  const mail = /^(?:mailto:)?([^\s@<>"']+@[^\s@<>"']+)$/i.exec(given);
  if (mail) out.email = mail[1];
  else if (/^https:\/\/[^\s"'<>]+$/.test(given)) out.url = given;
  return Object.keys(out).length ? out : null;
}
// ---- the small files ----
// RFC 9116. Contact is the published address (env.CONTACT, else the default in src/site.mjs).
export function securityTxt(env, origin) {
  const given = (typeof env.CONTACT === 'string' ? env.CONTACT.trim() : '') || CONTACT_EMAIL;
  const contact = !given ? origin + '/security' : /^(mailto:|https:\/\/)/i.test(given) ? given : /^[^\s@]+@[^\s@]+$/.test(given) ? 'mailto:' + given : origin + '/security';
  const expires = new Date(Date.parse(BUILD_DATE + 'T00:00:00Z') + 365 * DAY_MS).toISOString();
  return ['Contact: ' + contact, 'Expires: ' + expires, 'Preferred-Languages: en', 'Policy: ' + origin + '/security',
    'Canonical: ' + origin + '/.well-known/security.txt', ''].join('\n');
}
export const robotsTxt = (origin) => ['User-agent: *', 'Allow: /', 'Disallow: /admin/', 'Disallow: /moderate', 'Disallow: /api/',
  'Sitemap: ' + origin + '/sitemap.xml', ''].join('\n');
// The public pages (the same list as PUBLIC_PATHS in pages.mjs), used when no list is passed.
export const DEFAULT_PATHS = ['/', '/how-it-works', '/faq', '/about', '/guidelines', '/appeal', '/transparency', '/stats', '/data', '/privacy', '/security', '/status', '/api-docs', '/apply',
  '/moderators/handbook', '/code-of-conduct'];
export function sitemapXml(origin, paths) {
  const list = (Array.isArray(paths) && paths.length ? paths : DEFAULT_PATHS).filter((p) => typeof p === 'string' && /^\/[A-Za-z0-9/_-]*$/.test(p));
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    list.map((p) => '  <url><loc>' + origin + p + '</loc></url>\n').join('') + '</urlset>\n';
}
// A violet hexagon with three linked nodes (GuardianTube's mark is a teal shield with a tick): one small file, nothing loaded from anywhere.
export const FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="' + ACCENT + '" d="M16 2 28 9v14L16 30 4 23V9z" stroke-linejoin="round" stroke="' + ACCENT + '" stroke-width="2"/>' +
  '<path fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round" d="M16 10.5 11.5 18h9z"/><g fill="#fff"><circle cx="16" cy="10.5" r="2.5"/><circle cx="11.5" cy="18" r="2.5"/><circle cx="20.5" cy="18" r="2.5"/></g></svg>';

// ---- OpenAPI 3.1 ----
const ref = (name) => ({ $ref: '#/components/schemas/' + name });
const jsonBody = (schema, example) => ({ 'application/json': example === undefined ? { schema } : { schema, example } });
const answer = (description, schema, example, headers) => ({ description, ...(headers ? { headers } : {}), content: jsonBody(schema, example) });
const errorOf = (description, codes, example, headers) => answer(description, { allOf: [ref('Error'), { properties: { error: { enum: codes } } }] }, example, headers);
const RETRY = { 'Retry-After': { description: 'Seconds until the limit starts again.', schema: { type: 'integer', minimum: 1 } } };
const CORS_HEADER = { 'Access-Control-Allow-Origin': { description: 'Always `*`: any origin may read.', schema: { type: 'string', const: '*' } } };
const ETAG = { ETag: { description: 'Send it back in If-None-Match to get 304 when nothing changed.', schema: { type: 'string' } } };
const WRITE_ERRORS = [
  ['415', errorOf('The body is not `Content-Type: application/json`.', ['json only'], { error: 'json only' })],
  ['403', errorOf('A browser on another website sent this (an `Origin` that is neither this service nor youtube.com).', ['origin not allowed', 'not from this site'], { error: 'origin not allowed' })],
  ['413', errorOf('The body is longer than the limit for this route.', ['too large'], { error: 'too large' })],
  ['503', errorOf('The service is not set up to accept writes (no secret salt), or cannot store more.', ['not configured', 'backups are full'], { error: 'not configured' })]
];
const withWriteErrors = (responses) => { const out = { ...responses }; for (const [code, r] of WRITE_ERRORS) if (!out[code]) out[code] = r; return out; };
const slow = (text) => errorOf('A limit is used up (`limit` names which). ' + text, ['slow down'], { error: 'slow down', retryAfter: 3600, limit: 'reports_network' }, RETRY);

// The OpenAPI document for every public endpoint, as a plain object. The numbers come from the same settings the
// handlers read, so the document cannot drift from the service it describes.
export function openapi(origin, env = {}) {
  const L = LIMITS(env), B = BACKUP_LIMITS(env), U = COUNT_LIMITS(env);
  const channelId = { type: 'string', pattern: '^UC[0-9A-Za-z_-]{22}$', description: 'A YouTube channel ID.', examples: ['UCaaaaaaaaaaaaaaaaaaaaaa'] };
  const videoId = { type: 'string', pattern: '^[0-9A-Za-z_-]{11}$', description: 'A YouTube video ID.', examples: ['dQw4w9WgXcQ'] };
  const category = { type: 'string', enum: CATEGORIES, description: CATEGORIES.map((c) => c + ': ' + CATEGORY_NAMES[c]).join('; ') };
  const entry = { type: 'object', required: ['action', 'categories'], properties: { action: { type: 'string', enum: ['block'] }, categories: { type: 'array', items: category, minItems: 1 } } };
  const reportLimits = 'Limits, per UTC day unless stated, counted per report in a batch: ' + L.installDaily + ' block reports per install and ' + L.networkDaily +
    ' per network; ' + L.wordInstallHourly + ' word reports per install and ' + L.wordNetworkHourly + ' per network per HOUR; ' + L.newSubjectsNetworkDaily +
    ' channels or videos nobody has reported before per network, and ' + L.newSubjectsDaily + ' for the whole service (word reports: ' + L.newWordVideosNetworkDaily +
    ' new videos per network, ' + L.newWordVideosDaily + ' for the service; over that they are left out and counted in `skipped`, not refused). ' +
    'A network is one IPv4 address or one IPv6 /64. One wider allocation (an IPv4 /24, an IPv6 /48) may bring ' + L.newSubjectsWideDaily +
    ' channels or videos nobody has reported before per day. The service also has a daily budget of ' + budget(env, 0)[1] + ' written rows from public routes, counted as the database bills them (a report is about 3 rows, each counter 2). Of this, one network may use a fifth and one allocation a quarter. ' +
    'When it is spent, every public write answers 429 with Retry-After set to the next UTC midnight (the list can still be read). ' +
    'Sending again a report that is already stored unchanged (within a day) costs nothing, stores nothing and is not counted against any limit. Over a limit the answer is 429 with Retry-After and nothing from the request is stored: send the same request again later.';
  const backupId = { type: 'string', pattern: '^[0-9a-f]{64}$', description: 'Derived on the device from the restore code; the service stores only its SHA-256.' };
  const backupErrors = (extra = {}) => withWriteErrors({
    '400': errorOf('The body is not what this route takes.', ['bad json', 'bad id', 'bad data'], { error: 'bad id' }),
    '429': slow('Per network per UTC day: ' + B.savesNetworkDaily + ' saves, ' + B.readsNetworkDaily + ' reads, ' + B.deletesNetworkDaily + ' deletes; ' +
      B.newNetworkDaily + ' NEW backups per allocation (an IPv4 /24, an IPv6 /48) and ' + B.newDaily + ' for the whole service. Saving a backup again unchanged stores nothing, and keeps it in use.'), ...extra });
  const listFile = (summary, description, schema, example) => ({ get: { tags: ['List'], summary, description, operationId: summary.replace(/[^A-Za-z]+/g, '_').toLowerCase(),
    parameters: [{ name: 'If-None-Match', in: 'header', required: false, schema: { type: 'string' }, description: 'The ETag of the copy you hold.' }],
    responses: { '200': answer('The file.', schema, example, { ...CORS_HEADER, ...ETAG }), '304': { description: 'Your copy is current (no body).', headers: ETAG } } } });
  // Example answers for the three that had none: built from the same lists the handlers use, so a key cannot be missing.
  const zero = (keys) => Object.fromEntries(keys.map((k) => [k, 0]));
  const entryEx = { action: 'block', categories: ['violence_horror'] };
  const exportEx = { schema: 1, version: 'pool-0123456789ab', generated: '2026-12-18T08:50:00.000Z', licence: LICENCE, licenceUrl: LICENCE_URL, attribution: ATTRIBUTION, about: ABOUT,
    source: origin + '/list/rules-v1.json', code: null, channels: { UCaaaaaaaaaaaaaaaaaaaaaa: entryEx }, videos: {} };
  const transparencyEx = { days: 90, generated: '2026-12-18T09:00:00.000Z', decisions: { blocked: 12, notBlocked: 5, removed: 1, restored: 0, recategorised: 2, reverted: 0 },
    byCategory: { ...zero(CATEGORIES), [CATEGORIES[0]]: 7, [CATEGORIES[1]]: 5 }, reasons: { ...zero(Object.keys(REASONS)), duplicate: 3, not_unsuitable: 2 },
    reasonsNotListed: { ...zero(REASONS_FOR.reject), duplicate: 3, not_unsuitable: 2 }, reasonsKept: zero(REASONS_FOR.dismissed),
    disputes: { open: 1, upheld: 0, dismissed: 2 }, moderators: 4, queue: { waiting: 6, oldestDays: 3 }, oldestAppealDays: 2, oldestApplicationDays: null };
  const day = (d, uptime, samples) => ({ day: d, uptime, samples });
  const part = (name, days) => ({ name, status: 'up', uptime: 100, days });
  const historyEx = { ok: true, days: 90, generated: '2026-12-18T09:00:00.000Z', status: 'up', components: {
    website: part('Website', [day('2026-12-17', 100, 288), day('2026-12-18', 100, 108)]), api: part('API', [day('2026-12-17', 100, 288), day('2026-12-18', 100, 108)]),
    list: part('Shared list', [day('2026-12-17', 100, 288), day('2026-12-18', 100, 108)]), reports: part('Report intake', [day('2026-12-17', 100, 288), day('2026-12-18', 100, 108)]) },
    incidents: [{ id: 1, component: 'api', kind: 'incident', state: 'resolved', title: 'Slow answers', body: 'Answers were slow for a short time.', started: '2026-12-10T09:00:00.000Z',
      updated: '2026-12-10T09:40:00.000Z', ended: '2026-12-10T09:40:00.000Z' }] };
  const paths = {
    '/list/manifest.json': listFile('The list manifest', 'Small. Ask for this first, and no more often than every 10 minutes (it is cached that long). ' +
      'When `version` differs from the list you hold, fetch `file` from the same folder and check its SHA-256 against `sha256` before using it.', ref('Manifest'),
      { version: 'pool-0123456789ab', file: 'rules-v1.json', sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', channels: 7, videos: 9,
        updated: 1797560828421, changed: 1797500000000, licence: LICENCE, attribution: ATTRIBUTION }),
    '/list/rules-v1.json': listFile('The published list', 'Every listed channel and video with its category. `schema` is 1 and stays 1: fields are only ever added, so ignore any you do not know. ' +
      'Licence ' + LICENCE + ': credit "' + ATTRIBUTION + '".', ref('Rules'),
      { schema: 1, version: 'pool-0123456789ab', licence: LICENCE, attribution: ATTRIBUTION, about: 'What a listing means.', channels: { UCaaaaaaaaaaaaaaaaaaaaaa: { action: 'block', categories: ['violence_horror'] } }, videos: {} }),
    '/list/export.json': listFile('The list as a JSON download', 'The same entries as rules-v1.json with the licence, the attribution text and when it was generated.', ref('Export'), exportEx),
    '/list/export.csv': { get: { tags: ['List'], summary: 'The list as a CSV download', operationId: 'the_list_as_csv',
      parameters: [{ name: 'If-None-Match', in: 'header', required: false, schema: { type: 'string' }, description: 'The ETag of the copy you hold.' }],
      description: 'Lines starting with # give the licence, attribution and generated time; then a header row `type,id,action,categories` (categories separated by a space).',
      responses: { '200': { description: 'The file.', headers: { ...CORS_HEADER, ...ETAG }, content: { 'text/csv': { schema: { type: 'string' },
        example: '# licence: ' + LICENCE + '\ntype,id,action,categories\nchannel,UCaaaaaaaaaaaaaaaaaaaaaa,block,violence_horror\n' } } }, '304': { description: 'Your copy is current (no body).', headers: ETAG } } } },
    '/openapi.json': { get: { tags: ['Service'], summary: 'This document', operationId: 'openapi', description: 'Also served at /api/v1/openapi.json. Cached for a while; open to any origin.',
      responses: { '200': { description: 'The OpenAPI 3.1 description of this API.', headers: CORS_HEADER, content: { 'application/json': { schema: { type: 'object', required: ['openapi', 'info', 'paths'] } } } } } } },
    '/api/v1/status': { get: { tags: ['Service'], summary: 'Is the service up, and what is it serving', operationId: 'status',
      responses: { '200': answer('Up.', ref('Status'), { ok: true, list: { version: 'pool-0123456789ab', channels: 7, videos: 9 }, api: 'v1', service: VERSION_INFO.service,
        time: '2026-12-18T09:00:00.000Z', source: null, software: 'GuardianSupportBlock', openRegistrations: true, updatedAt: '2026-12-18T08:50:00.000Z' }, CORS_HEADER) } } },
    '/api/v1/status/history': { get: { tags: ['Service'], summary: 'Service health over the last 90 days', operationId: 'statusHistory',
      description: 'For each part of the service (`website`, `api`, `list`, `reports`): its state now, its uptime over 90 days and one figure per day, from checks the service makes on itself every five minutes. `uptime` is a percentage, or null when there were no checks. A day with no checks has `samples` 0. Also the latest incident notes the owner wrote. Cached for a minute. A check made from inside the service cannot see a failure of the platform it runs on.',
      responses: { '200': answer('The history.', ref('StatusHistory'), historyEx, CORS_HEADER) } } },
    '/status.atom': { get: { tags: ['Service'], summary: 'Incident notes as an Atom feed', operationId: 'statusFeed',
      description: 'The latest incident notes, newest first. Cached for a minute.',
      responses: { '200': { description: 'An Atom 1.0 feed.', headers: CORS_HEADER, content: { 'application/atom+xml': { schema: { type: 'string' } } } } } } },
    '/api/v1/transparency': { get: { tags: ['Service'], summary: 'What the reviewers did in the last 90 days, in numbers', operationId: 'transparency',
      description: 'Counts only: no IDs and no names. Cached for 10 minutes.',
      responses: { '200': answer('The counts.', ref('Transparency'), transparencyEx, CORS_HEADER) } } },
    '/api/v1/openapi.json': { get: { tags: ['Service'], summary: 'This document', operationId: 'openapiV1', description: 'Also served at /openapi.json.',
      responses: { '200': answer('OpenAPI 3.1.', { type: 'object' }, undefined, CORS_HEADER) } } },
    '/api/v1/report': { post: { tags: ['Reports'], summary: 'Report a channel or video, or withdraw a report', operationId: 'report',
      description: 'One report, or up to ' + MAX_BATCH + ' in `reports`. The body is at most ' + MAX_REPORT_BYTES + ' bytes. Nothing is published by reports alone: a reviewer decides. ' +
        'Sending the same report again replaces the earlier one; `vote: 0` withdraws it. ' + reportLimits,
      requestBody: { required: true, content: { 'application/json': { schema: { oneOf: [ref('SingleReport'), ref('BatchReport')] }, examples: {
        channel: { summary: 'A channel, with the video that prompted it', value: { user: '0123456789abcdef0123456789abcdef', channel: 'UCaaaaaaaaaaaaaaaaaaaaaa', video: 'dQw4w9WgXcQ', category: 'violence_horror', vote: 1, client: 'GuardianTube', version: '0.22.5' } },
        video: { summary: 'One video', value: { user: '0123456789abcdef0123456789abcdef', video: 'dQw4w9WgXcQ', category: 'adult_themes', vote: 1 } },
        withdraw: { summary: 'Withdraw a report', value: { user: '0123456789abcdef0123456789abcdef', channel: 'UCaaaaaaaaaaaaaaaaaaaaaa', vote: 0 } },
        batch: { summary: 'A batch, with a word report', value: { user: '0123456789abcdef0123456789abcdef', client: 'GuardianTube', version: '0.22.5',
          reports: [{ video: 'dQw4w9WgXcQ', category: 'adult_themes', vote: 1 }, { kind: 'word', video: 'aaaaaaaaaaa', vote: 1 }] } } } } } },
      responses: withWriteErrors({
        '200': answer('Stored.', ref('ReportAccepted'), { ok: true, accepted: 2 }, CORS_HEADER),
        '400': errorOf('The body is not a report. Nothing was stored, also for a batch with one bad item.', ['bad json', 'bad user', 'bad client', 'bad batch', 'bad report', 'bad kind',
          'bad word report', 'bad vote', 'bad channel', 'bad video', 'need a channel or a video', 'bad category'], { error: 'bad category' }),
        '429': slow('Nothing was stored; keep the reports and send them again after Retry-After seconds.') }) } },
    '/api/v1/disputes': { post: { tags: ['Disputes'], summary: 'Object to a listed entry', operationId: 'dispute',
      description: 'Only while the service has disputes switched on (otherwise this path answers 404). A contact detail is optional: the answer carries a reference code, shown once, ' +
        'with which the outcome can be read at /api/v1/disputes/status. Up to 3 open disputes per entry. After one is dismissed, one more about the same entry is taken within 30 days; after two dismissals in 30 days the answer is 409 `recently decided` ' +
        'with `reopens` (when it can be disputed again) and `retryAfterDays`. A dispute dismissed as "not an appeal" does not count. ' +
        'Limits per UTC day: ' + L.disputesNetworkDaily + ' per network, ' + L.disputesDaily + ' for the whole service; a try that is refused (404, 409) uses up none of them.',
      requestBody: { required: true, content: jsonBody(ref('Dispute'), { type: 'channel', id: 'UCaaaaaaaaaaaaaaaaaaaaaa', grounds: 'This is my channel. It is a cooking channel for families.' }) },
      responses: withWriteErrors({
        '200': answer('Filed.', ref('DisputeFiled'), { ok: true, ref: 'K7QF-2MPD-X9TB' }, CORS_HEADER),
        '400': errorOf('The body is not a dispute.', ['bad json', 'bad subject', 'bad contact', 'bad grounds'], { error: 'bad grounds' }),
        '404': errorOf('That channel or video is not on the list (or disputes are switched off).', ['not listed', 'not found'], { error: 'not listed' }),
        '409': errorOf('There are already 3 open disputes about this entry; or one was dismissed in the last 30 days and the one further dispute allowed in that time has been used (`reopens`, an ISO time, and `retryAfterDays` say when it can be disputed again).', ['already open', 'recently decided'], { error: 'already open' }),
        '429': slow('Try again after Retry-After seconds.') }) } },
    '/api/v1/disputes/status': { get: { tags: ['Disputes'], summary: 'Where a dispute stands', operationId: 'disputeStatus',
      description: 'Only while disputes are switched on. The reference code is the only key; nothing about the entry or the disputer is returned.',
      parameters: [{ name: 'ref', in: 'query', required: true, schema: { type: 'string', pattern: '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$' }, example: 'K7QF-2MPD-X9TB' }],
      responses: { '200': answer('The state.', ref('DisputeStatus'), { state: 'dismissed', reason: 'meets_category', reasonText: REASONS.meets_category, decided: '2026-12-20T10:00:00.000Z' }, CORS_HEADER),
        '400': errorOf('Not a reference code.', ['bad ref'], { error: 'bad ref' }), '404': errorOf('No dispute has that code (or disputes are switched off).', ['not found'], { error: 'not found' }) } } },
    '/api/v1/count': { post: { tags: ['Service'], summary: 'Add one install to the anonymous usage totals', operationId: 'count',
      description: 'For the GuardianTube app, at most once a day per install. The device works out itself whether this is its first count ever, this week or this month, and sends no identifier; the service adds to daily totals and stores nothing else from the message. ' +
        '`features` is sent only when a parent agreed to it. Limits per UTC day: ' + U.networkDaily + ' per network and ' + U.wideDaily + ' per allocation (an IPv4 /24, an IPv6 /48), and a daily allowance of its own for the whole service.',
      requestBody: { required: true, content: jsonBody(ref('Count'), { client: 'guardiantube', version: '1.1.0', tizen: '9.0', first: false, week: true, month: false }) },
      responses: withWriteErrors({ '200': answer('Counted.', ref('Ok'), { ok: true }, CORS_HEADER),
        '400': errorOf('The body is not a count.', ['bad json', 'bad client', 'bad version', 'bad tizen', 'bad flag', 'bad features'], { error: 'bad version' }),
        '429': slow('Do not retry before the next day.') }) } },
    '/api/v1/backup': { post: { tags: ['Backups'], summary: 'Save (or replace) an encrypted backup', operationId: 'backupSave',
      description: 'The device encrypts before sending; the service cannot read a backup. `data` is base64, at most ' + MAX_DATA + ' characters. ' +
        'A backup neither saved nor read for ' + Math.round(BACKUP_KEEP_MS / DAY_MS) + ' days (13 months) is deleted.',
      requestBody: { required: true, content: jsonBody(ref('BackupSave'), { id: 'a'.repeat(64), data: 'AAECAwQFBgc=' }) },
      responses: backupErrors({ '200': answer('Saved.', ref('Ok'), { ok: true }, CORS_HEADER) }) } },
    '/api/v1/backup/get': { post: { tags: ['Backups'], summary: 'Read a backup back', operationId: 'backupGet',
      description: 'POST, so the id is never in an address or a request log.',
      requestBody: { required: true, content: jsonBody(ref('BackupId'), { id: 'a'.repeat(64) }) },
      responses: backupErrors({ '200': answer('The backup.', ref('BackupData'), { ok: true, data: 'AAECAwQFBgc=', updated: 1797560828421 }, CORS_HEADER),
        '404': errorOf('No backup has that id.', ['not found'], { error: 'not found' }) }) } },
    '/api/v1/backup/delete': { post: { tags: ['Backups'], summary: 'Delete a backup', operationId: 'backupDelete',
      description: 'Answers ok whether or not a backup had that id.',
      requestBody: { required: true, content: jsonBody(ref('BackupId'), { id: 'a'.repeat(64) }) },
      responses: backupErrors({ '200': answer('Gone.', ref('Ok'), { ok: true }, CORS_HEADER) }) } }
  };
  const count = { type: 'integer', minimum: 0 };
  // Who runs this copy and where its code is: only what the operator has published, and only in a usable form.
  const contact = contactOf(env), source = sourceOf(env);
  return {
    ...(source ? { externalDocs: { description: 'Source code and self-hosting guide', url: source } } : {}),
    openapi: '3.1.0',
    info: { title: 'GuardianSupportBlock API', version: VERSION_INFO.service, summary: 'A shared, community-reviewed list of channels and videos unsuitable for young children.',
      description: 'Reads are open to any origin and need no key. Writes take `Content-Type: application/json`; a browser on another website (an `Origin` header that is neither ' +
        'this service nor youtube.com) is refused with 403. Every error is `{"error": "<fixed string>"}`; the strings are listed per endpoint and do not change within v1. ' +
        'Version policy: v1 is additive. Fields are only added, never removed or renamed; ignore fields you do not know. A breaking change gets a new path, and the old one ' +
        'keeps working for at least 6 months. Daily limits start again at 00:00 UTC, hourly ones on the hour. HEAD works wherever GET does; a known path with the wrong method answers 405 with Allow. ' +
        'Times are Unix milliseconds (UTC) unless a field says ISO 8601.',
      ...(contact ? { contact } : {}),
      license: { name: 'List: ' + LICENCE + '. Service code: AGPL-3.0-only.', url: LICENCE_URL } },
    servers: [{ url: origin }],
    tags: [{ name: 'List' }, { name: 'Reports' }, { name: 'Disputes' }, { name: 'Backups' }, { name: 'Service' }],
    paths,
    components: { schemas: {
      Error: { type: 'object', required: ['error'], properties: { error: { type: 'string', description: 'A fixed string that names what went wrong.' },
        retryAfter: { type: 'integer', minimum: 1, description: 'With 429 only: seconds to wait (the same number as the Retry-After header).' },
        limit: { type: 'string', pattern: '^[a-z0-9_]+$', description: 'With 429 only: a short, stable name of the limit that refused, such as reports_network, new_subjects_allocation or write_budget_service. Never an address or a hash.' },
        reopens: { type: 'string', format: 'date-time', description: 'With 409 `recently decided` only: when the entry can be disputed again.' },
        retryAfterDays: { type: 'integer', minimum: 1, description: 'With 409 `recently decided` only: the same, in whole days from now.' } } },
      Ok: { type: 'object', required: ['ok'], properties: { ok: { const: true } } },
      Manifest: { type: 'object', required: ['version', 'file', 'sha256', 'channels', 'videos', 'updated'], properties: {
        version: { type: 'string' }, file: { type: 'string', const: 'rules-v1.json' }, sha256: { type: 'string', pattern: '^[0-9a-f]{64}$', description: 'SHA-256 (hex) of the bytes of `file`.' },
        channels: count, videos: count, updated: { type: 'integer', description: 'When this copy was built, Unix milliseconds.' },
        changed: { type: ['integer', 'null'], description: 'When a decision last changed the list, Unix milliseconds.' }, licence: { type: 'string' }, attribution: { type: 'string' } } },
      Entry: entry,
      Rules: { type: 'object', required: ['schema', 'version', 'channels', 'videos'], properties: { schema: { const: 1 }, version: { type: 'string' }, licence: { type: 'string' },
        attribution: { type: 'string' }, about: { type: 'string', description: 'What a listing means.' },
        channels: { type: 'object', additionalProperties: ref('Entry'), propertyNames: { pattern: channelId.pattern } },
        videos: { type: 'object', additionalProperties: ref('Entry'), propertyNames: { pattern: videoId.pattern } } } },
      Export: { type: 'object', required: ['schema', 'version', 'generated', 'licence', 'attribution', 'channels', 'videos'], properties: { schema: { const: 1 }, version: { type: 'string' },
        generated: { type: 'string', format: 'date-time' }, licence: { type: 'string', const: LICENCE }, licenceUrl: { type: 'string' }, attribution: { type: 'string', const: ATTRIBUTION },
        about: { type: 'string' }, source: { type: 'string' }, code: { type: ['string', 'null'], description: 'Where the service code is published, when it is.' },
        channels: { type: 'object', additionalProperties: ref('Entry') }, videos: { type: 'object', additionalProperties: ref('Entry') } } },
      Status: { type: 'object', required: ['ok', 'list', 'api', 'service', 'time', 'source'], properties: { ok: { const: true },
        software: { type: 'string', const: 'GuardianSupportBlock', description: 'The name of the software this service runs.' },
        openRegistrations: { type: 'boolean', description: 'Whether reviewer applications are being taken: GitHub sign-in is set up and the waiting list is not full.' },
        updatedAt: { type: 'string', format: 'date-time', description: 'When the shared list was last built.' },
        list: { type: 'object', required: ['version', 'channels', 'videos'], properties: { version: { type: 'string' }, channels: count, videos: count } },
        api: { type: 'string', const: 'v1' }, service: { type: 'string', description: 'Version of the service code.' }, time: { type: 'string', format: 'date-time' },
        source: { type: ['string', 'null'], description: 'Where the code of this running service is published.' } } },
      StatusHistory: { type: 'object', required: ['ok', 'days', 'generated', 'status', 'components', 'incidents'], properties: { ok: { const: true }, days: { const: 90 }, generated: { type: 'string', format: 'date-time' },
        status: { type: 'string', enum: ['up', 'degraded', 'down', 'maintenance', 'nodata'], description: 'The worst state of any part, now.' },
        components: { type: 'object', description: 'Keyed by `website`, `api`, `list` and `reports`.', additionalProperties: { type: 'object', properties: { name: { type: 'string' },
          status: { type: 'string', enum: ['up', 'degraded', 'down', 'maintenance', 'nodata'] }, uptime: { type: ['number', 'null'], description: 'Percent over 90 days; null when there is no data.' },
          days: { type: 'array', items: { type: 'object', properties: { day: { type: 'string', format: 'date' }, uptime: { type: ['number', 'null'] }, samples: { type: 'integer', minimum: 0 } } } } } } },
        incidents: { type: 'array', items: { type: 'object', properties: { id: { type: 'integer' }, component: { type: 'string', description: '`all` or a component key.' }, kind: { type: 'string', enum: ['incident', 'maintenance'] },
          state: { type: 'string', enum: ['investigating', 'identified', 'monitoring', 'resolved'] }, title: { type: 'string' }, body: { type: 'string' },
          started: { type: 'string', format: 'date-time' }, updated: { type: 'string', format: 'date-time' }, ended: { type: ['string', 'null'], format: 'date-time' } } } } } },
      Transparency: { type: 'object', required: ['days', 'generated', 'decisions', 'byCategory', 'reasons', 'disputes', 'moderators', 'queue'], properties: {
        days: { const: 90 }, generated: { type: 'string', format: 'date-time' },
        decisions: { type: 'object', required: ['blocked', 'notBlocked', 'removed', 'restored'], properties: { blocked: { ...count, description: 'New listings (a move to another category is not one).' }, notBlocked: count,
          removed: { ...count, description: 'Taken off by a decision or an upheld dispute.' }, restored: count, recategorised: { ...count, description: 'Listed entries decided again: moved to another category, or the note changed.' },
          reverted: { ...count, description: 'Entries put back to how they stood when the owner walked back one account\'s decisions.' } } },
        byCategory: { type: 'object', description: 'Entries listed, by category.', properties: Object.fromEntries(CATEGORIES.map((c) => [c, count])) },
        reasons: { type: 'object', description: 'Every reason code given, together (the next two fields split it).', properties: Object.fromEntries(Object.keys(REASONS).map((c) => [c, count])) },
        reasonsNotListed: { type: 'object', description: 'Why entries were not listed or were taken off.', properties: Object.fromEntries(REASONS_FOR.reject.map((c) => [c, count])) },
        reasonsKept: { type: 'object', description: 'Why entries stayed listed when a dispute was dismissed.', properties: Object.fromEntries(REASONS_FOR.dismissed.map((c) => [c, count])) },
        oldestAppealDays: { type: ['integer', 'null'], minimum: 0, description: 'Days the oldest open dispute has waited; null when none is open.' },
        oldestApplicationDays: { type: ['integer', 'null'], minimum: 0, description: 'Days the oldest reviewer application has waited; null when none is waiting.' },
        disputes: { type: 'object', required: ['open', 'upheld', 'dismissed'], properties: { open: count, upheld: count, dismissed: count } },
        moderators: { ...count, description: 'Active reviewer accounts, the owner included.' },
        queue: { type: 'object', required: ['waiting', 'oldestDays'], properties: { waiting: count, oldestDays: count } } } },
      Report: { type: 'object', required: ['vote'], description: 'Give `channel`, `video` or both (with a channel, the video is the evidence for it).', properties: {
        channel: channelId, video: videoId, category: { ...category, description: 'Needed when vote is 1 (not for a word report). ' + category.description },
        vote: { type: 'integer', enum: [1, 0, -1], description: '1: should be blocked. -1: should not be. 0: withdraw my report.' },
        kind: { type: 'string', enum: ['word'], description: 'A video one of the family\'s own blocked words hid: `video` and `vote` (1 or 0) only, never a channel, category or the word.' } } },
      SingleReport: { allOf: [ref('Reporter'), ref('Report')] },
      Reporter: { type: 'object', required: ['user'], properties: { user: { type: 'string', pattern: '^[0-9a-f]{32}$', description: 'A random ID the install made for itself (lower-case hex). Only its SHA-256 is stored.' },
        client: { type: 'string', maxLength: 32 }, version: { type: 'string', maxLength: 16 } } },
      BatchReport: { allOf: [ref('Reporter'), { type: 'object', required: ['reports'], properties: { reports: { type: 'array', minItems: 1, maxItems: MAX_BATCH, items: ref('Report') } } }] },
      ReportAccepted: { type: 'object', required: ['ok'], properties: { ok: { const: true }, accepted: { ...count, description: 'For a batch: how many reports were stored.' },
        skipped: { ...count, description: 'Word reports left out because the limit on new videos was reached.' } } },
      Dispute: { type: 'object', required: ['type', 'id', 'grounds'], properties: { type: { type: 'string', enum: ['channel', 'video'] }, id: { type: 'string', description: 'The channel or video ID.' },
        grounds: { type: 'string', minLength: 1, maxLength: 2000 }, contact: { type: 'string', maxLength: 200, description: 'Optional. Seen by the owner only, and deleted 30 days after the decision.' } } },
      DisputeFiled: { type: 'object', required: ['ok', 'ref'], properties: { ok: { const: true }, ref: { type: 'string', description: 'Keep it: it is shown once and is the only way to read the outcome.' } } },
      DisputeStatus: { type: 'object', required: ['state', 'reason', 'decided'], properties: { state: { type: 'string', enum: ['open', 'upheld', 'dismissed'] },
        reason: { type: ['string', 'null'], enum: [...Object.keys(REASONS), null] }, reasonText: { type: ['string', 'null'] }, decided: { type: ['string', 'null'], format: 'date-time' },
        relisted: { type: 'boolean', description: 'Only with state upheld, and only when true: the entry is on the list again (listed again, or the decision was undone).' },
        note: { type: 'string', maxLength: 500, description: 'Only with state dismissed, when the reviewer wrote one: their note, as plain text.' } } },
      Count: { type: 'object', required: ['client', 'version'], properties: { client: { const: 'guardiantube' }, version: { type: 'string', pattern: '^\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$' },
        tizen: { type: 'string', pattern: '^\\d{1,2}\\.\\d$' }, first: { type: 'boolean' }, week: { type: 'boolean' }, month: { type: 'boolean' },
        features: { type: 'object', required: ['blocks', ...FEATURES.map(([k]) => k)], properties: { blocks: { enum: BLOCK_SIZES }, ...Object.fromEntries(FEATURES.map(([k]) => [k, { type: 'boolean' }])) } } } },
      BackupId: { type: 'object', required: ['id'], properties: { id: backupId } },
      BackupSave: { type: 'object', required: ['id', 'data'], properties: { id: backupId, data: { type: 'string', maxLength: MAX_DATA, pattern: '^[A-Za-z0-9+/]+={0,2}$' } } },
      BackupData: { type: 'object', required: ['ok', 'data', 'updated'], properties: { ok: { const: true }, data: { type: 'string' }, updated: { type: 'integer', description: 'When it was last saved, Unix milliseconds.' } } }
    } }
  };
}

