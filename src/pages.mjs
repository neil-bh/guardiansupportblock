// SPDX-License-Identifier: AGPL-3.0-only
// The public pages, the dump, and the shell the reviewer pages sit in. No external assets, thumbnails or embeds.
// Copy rules: this is the website of GuardianSupportBlock only, the community-driven block-list service. GuardianTube
// is a separate project (the app) with its own website; this site points to it and never repeats its set-up or user
// guide. The author, contact address and source link come from src/site.mjs, and a copy run by someone else overrides
// them with env.OPERATOR, env.CONTACT and env.SOURCE_URL.
import { cachedList } from './list.mjs';
import { CATEGORIES, CATEGORY_NAMES, CORS, adminBudgets, budgets, fallbackOn, json, plural, sourceOf } from './common.mjs';
import { REASONS, VERSION_INFO, cachedTransparency, openapi } from './public.mjs';
import { pic, picture, PICTURE_LICENCE } from './pictures.mjs';
import { STYLE, DISPUTE_JS, SITE_JS, CONTINUE_JS } from './assets.mjs';
import { MODERATE_JS, MODERATE_STYLE, moderateMain } from './moderate.mjs';
import { CHANNEL_EVIDENCE, CHANNEL_NOTE_MIN, MOD_LIMITS } from './admin.mjs';
import { mark, githubMark, desk, openRow, flow, promises, listCard } from './art.mjs';
import { cachedExtras, rounded, YEAR_WEEKS, MIN_DECIDERS } from './stats.mjs';
import { LIMITS as REPORT_LIMITS, MAX_REPORT_BYTES, MAX_DISPUTE_BYTES } from './report.mjs';
import { BACKUP_LIMITS } from './backup.mjs';
import { AUTHOR, CONTACT_EMAIL, GT_SITE_URL } from './site.mjs';
import { headerEnd, AVATAR_HOST, esc } from './header.mjs';
import { fundingUrls, sponsorMain, httpsUrl } from './sponsor.mjs';
import { cachedStatus, incidentRows, statusSections, incidentsMain, INCIDENTS_SIGNED_OUT, INCIDENTS_JS, STATUS_STYLE } from './status.mjs';
import { docsNav, DOCS_STYLE, referenceMain, typesMain, changelogMain, selfHostMain } from './docs.mjs';
import { headerMe, feed, identity, notesMain, NOTES_SIGNED_OUT, NOTES_STYLE, NOTES_JS } from './notifications.mjs';
import { who } from './session.mjs';
import { usageMain, usageData, serviceData, downloads, USAGE_SIGNED_OUT, USAGE_STYLE } from './usage.mjs';
import { APPLY_MAIN, ACCOUNT_MAIN, MODERATORS_MAIN, ACCOUNTS_STYLE, ACCOUNTS_JS } from './accounts.mjs';

// The TV app version these pages describe (tests/pool-pages.test.js keeps it equal to the APP_VERSION file), and the
// day the copy was last checked against the software.
export const APP_VERSION = '1.7.2';
export const UPDATED = '27 Dec 2026';
// The open-source app GuardianTube is a fork of, named on /privacy as its licence asks.
const UPSTREAM = 'TizenTube';

// The wording of data/categories.json (tests/pool.test.js keeps them the same).
export const DEFINITIONS = {
  adult_humour_language: 'Swearing, sexual jokes or crude humour aimed at adults or teenagers, including in videos that look made for children.',
  violence_horror: "Gore, realistic violence, jump scares or frightening imagery likely to upset a young child, including horror versions of children's characters.",
  adult_themes: 'Sexual content, drugs, self-harm, suicide, abuse or other subjects meant for adults.',
  dangerous_behaviour: 'Stunts, pranks or challenges that a child could copy and be hurt by, or that show cruelty to people or animals as entertainment.',
  low_quality_synthetic: "Mass-produced videos with incoherent, repetitive or misleading content, often using children's characters to attract young viewers. Using AI tools is never a reason on its own: the problem must be in what the child sees or hears."
};

// Every public page, in the order the sitemap lists them (read for /sitemap.xml).
export const PUBLIC_PATHS = ['/', '/how-it-works', '/faq', '/about', '/guidelines',
  '/appeal', '/transparency', '/stats', '/data', '/privacy', '/security', '/status', '/api-docs', '/apply',
  '/sponsor', '/api-docs/reference', '/api-docs/types', '/api-docs/self-host', '/api-docs/changelog', '/moderators/handbook', '/code-of-conduct'];

const SECURE = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'cross-origin-opener-policy': 'same-origin'
};

const text = (body, type, cache = 'public, max-age=300', extra = {}, status = 200) =>
  new Response(body, { status, headers: { 'content-type': type + '; charset=utf-8', 'cache-control': cache, ...SECURE, ...extra } });

let serviceVersion = '';

// What the operator has published about themselves. Empty means not published: nothing is ever made up.
const clean = (v) => String(v || '').trim();
const out = (href, label) => '<a href="' + esc(href) + '" rel="noopener noreferrer">' + esc(label) + '</a>';
// The contact address: a mailto link in HTML (a plain https address when a copy is set up with one).
const reachOf = (env) => clean(env.CONTACT) || CONTACT_EMAIL;
function contactHtml(env) {
  const c = reachOf(env);
  if (/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(c)) return '<a href="mailto:' + esc(c) + '">' + esc(c).replace('+', '+<wbr>').replace('@', '<wbr>@') + '</a>';
  if (/^https:\/\/[^\s"'<>]+$/.test(c)) return out(c, c);
  return esc(c);
}
const operatorOf = (env) => clean(env.OPERATOR) || AUTHOR;
const contactLine = (env) => 'Contact: ' + contactHtml(env) + '.';
const operatorLine = (env) => 'Author: ' + esc(operatorOf(env)) + '.';
const sourceLine = (env) => 'Source code: ' + out(sourceOf(env), 'the GuardianSupportBlock repository') + ' (service AGPL-3.0-only).';
// The GuardianTube site is a separate website. Every link to it is built here from one constant (src/site.mjs).
const gt = (path) => GT_SITE_URL + (path || '');
const gtLink = (path, label) => '<a href="' + esc(gt(path)) + '" rel="noopener">' + label + '</a>';

// Dates are shown in UK time, the way the people who run this read them.
const london = (ts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ts)) + ' (UK time)';

// Our own mark, drawn in the page: no image file and nothing from another site.
const MARK = mark();

// The one layout every page uses (public pages, the reviewer page and its sign-in): the same header, menu and footer.
// `c` carries the request's env and origin. `here` is the path, so the menu can show where you are and the page can
// name its canonical address. `desc` is the one-sentence description search engines and link previews show.
// Gives every cell of a table marked "stack" its column's name, which a phone shows above the cell (style.css).
const labelTables = (html) => html.replace(/<table class="data stack">.*?<\/table>/gs, (t) => {
  const heads = [...t.matchAll(/<th scope="col">(.*?)<\/th>/gs)].map((m) => m[1]);
  return t.replace(/<tr>(?!<th scope="col">).*?<\/tr>/gs, (row) => { let n = 0; return row.replace(/<t([hd])(?=[ >])/g, (c, k) => { const h = heads[n++]; return k === 'd' ? c + ' data-label="' + h + '"' : c; }); });
});
function shell(c, title, main, { script, cache, kind, here, heading = true, frames, desc, head, status, noindex, canonical } = {}) {
  const env = c.env, me = c.me || null;
  const left = [['/', 'Home'], ['/how-it-works', 'How it works'], ['/guidelines', 'Guidelines'], ['/transparency', 'Transparency'], ['/faq', 'FAQ']];
  const right = [['/stats', 'Stats'], ['/api-docs', 'For developers']];
  if (env.PUBLIC_DISPUTES === '1') left.push(['/appeal', 'Appeal']);
  if (env.PUBLIC_BROWSE === '1') left.push(['/browse', 'Browse']);
  const link = ([h, n]) => '<a href="' + h + '"' + (h === here ? ' aria-current="page"' : '') + '>' + n + '</a>';
  const full = (head || title) + ' - GuardianSupportBlock';
  const url = c.origin && (canonical || here) ? c.origin + (canonical || here) : '';
  const meta = '<meta name="description" content="' + esc(desc || '') + '">' +
    (url && !noindex ? '<link rel="canonical" href="' + esc(url) + '">' : '') +
    (noindex ? '<meta name="robots" content="noindex">' : '') +
    '<meta property="og:title" content="' + esc(head || title) + '"><meta property="og:description" content="' + esc(desc || '') + '">' +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="GuardianSupportBlock">' +
    (url ? '<meta property="og:url" content="' + esc(url) + '">' : '') +
    '<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#101216" media="(prefers-color-scheme: dark)">' +
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml">';
  const flinks = [['/privacy', 'Privacy'], ['/security', 'Security'], ['/guidelines', 'Guidelines'], ['/transparency', 'Transparency'], ['/stats', 'Stats'], ['/status', 'Status'], ['/api-docs', 'API']]
    .map(([h, n]) => '<a href="' + h + '">' + n + '</a>');
  if (fundingUrls(env).length) flinks.splice(7, 0, '<a href="/sponsor">Sponsor</a>');
  flinks.push('<a class="gh-link" href="' + esc(sourceOf(env)) + '" rel="noopener noreferrer" aria-label="GuardianSupportBlock on GitHub">' + githubMark('gh') + '<span>GitHub</span></a>');
  flinks.push('<a href="mailto:' + esc(reachOf(env)) + '">Contact</a>');
  const foot = '<p class="foot-tag">GuardianSupportBlock is a community-driven block-list service that apps can use.</p>' +
    '<nav class="foot-links" aria-label="Footer">' + flinks.join('<span aria-hidden="true"> · </span>') + '</nav>' +
    '<p class="foot-small">&copy; ' + esc(operatorOf(env)) + '' + (serviceVersion ? ' · Version ' + esc(serviceVersion) : '') +
    ' · Last updated ' + UPDATED + ' · Not affiliated with YouTube or Google.</p>' +
    '<p class="foot-small foot-credit">YouTube is a trademark of Google LLC. The GitHub, OpenAPI and Creative Commons logos belong to their owners and only show what the service uses. Icons: <a href="/assets/i/LICENSE.txt">Phosphor</a> (MIT licence). Photographs made with Google Gemini.</p>';
  return text('<!doctype html><html lang="en-GB"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + esc(full) + '</title>' + meta + '<link rel="stylesheet" href="/assets/style.css">' +
    '</head><body' + (kind ? ' class="' + kind + '"' : '') + '>' +
    '<a class="skip" href="#main">Skip to content</a>' +
    '<header class="top"><a class="brand" href="/">' + MARK + '<span>Guardian<span class="brand-2">SupportBlock</span></span></a>' + (me ? headerEnd(me, here) : '') +
    '<input type="checkbox" id="nav-toggle" class="nav-toggle" aria-label="Menu"><label for="nav-toggle" class="nav-btn" aria-hidden="true"></label>' +
    '<button type="button" class="nav-open" id="nav-open" aria-expanded="false" aria-controls="nav" hidden><span class="sr">Menu</span></button>' +
    '<nav id="nav" aria-label="Main"><div class="nav-l">' + left.map(link).join('') + '</div><div class="nav-r">' + right.map(link).join('') +
    (me ? '' : '<div class="acct" id="acct"><a class="signin" id="signin" href="/moderate"' + (here === '/moderate' ? ' aria-current="page"' : '') + '>Sign in</a></div>') + '</div></nav></header>' +
    '<main id="main">' + (heading ? '<h1>' + esc(title) + '</h1>' : '') + labelTables(main) + '</main>' +
    '<footer class="bottom">' + foot + '</footer>' +
    '<script src="/assets/site.js"></script>' + (script ? '<script src="' + script + '"></script>' : '') + '</body></html>', 'text/html', me ? 'private, no-store' : cache,
  frames || (me && me.githubId) ? { 'content-security-policy': SECURE['content-security-policy']
    .replace("img-src 'self'", me && me.githubId ? "img-src 'self' " + AVATAR_HOST : "img-src 'self'")
    .replace("frame-ancestors 'none'", frames ? "frame-src https://www.youtube-nocookie.com; frame-ancestors 'none'" : "frame-ancestors 'none'") } : {},
  status);
}

// Small pieces of markup used by several pages.
const next = (links) => '<p class="next"><strong>Next:</strong> ' + links.map(([h, n]) => '<a href="' + h + '">' + n + '</a>').join('<span aria-hidden="true"> · </span>') + '</p>';
const toc = (items) => '<nav class="toc" aria-label="On this page"><h2>On this page</h2><ol>' +
  items.map(([id, n]) => '<li><a href="#' + id + '">' + n + '</a></li>').join('') + '</ol></nav>';
const pre = (code, cls) => '<pre' + (cls ? ' class="' + cls + '"' : '') + '><code>' + esc(code) + '</code></pre>';
const counts = async (c) => (await cachedList(c.env, c.origin, c.now, c.ctx)).counts;
const sizeLine = (n) => 'Today the shared list holds ' + plural(n.channels, 'channel', 'channels') + ' and ' + plural(n.videos, 'video', 'videos') + '.';

// The wording about the two projects, used on the home page, About and the FAQ.
const TWO_NAMES = 'GuardianSupportBlock is a community-driven block-list service that apps can use. GuardianTube is a separate project: an app (on Samsung TVs today, with an experimental version for Android TV and Google TV; Android phones and tablets, Fire TV, Roku and others are planned) that is one of the apps using it. ' +
  'They have separate repositories and separate websites, and each links to the other.';

async function home(c) {
  const n = await counts(c);
  return shell(c, 'GuardianSupportBlock', '<div class="hero"><div class="hero-text"><h1>A shared block list for YouTube apps, built by the community</h1>' +
  '<p class="lead">Parents report channels and videos that are not right for young children. Volunteers check each report against public guidelines. Any app can use the list, free.</p>' +
  '<p><a class="btn" href="/how-it-works">How it works</a><a class="btn ghost" href="/api-docs">For developers</a><a class="btn ghost" href="/apply">Become a reviewer</a></p></div>' + desk() + '</div>' + openRow() +
  '<h2>The short answers</h2>' +
  '<div class="grid"><div class="card">' + pic('list') + '<h3>What is it?</h3><p>A small web service and an open list of YouTube channel and video IDs, each with a category. Apps download the list and hide what is on it, if their user wants that.</p></div>' +
  '<div class="card">' + pic('reviewer') + '<h3>Who decides?</h3><p>A person. Reports only join a queue. Nothing is listed until a volunteer reviewer has checked it against the <a href="/guidelines">guidelines</a>, and the <a href="/transparency">transparency page</a> shows what they did.</p></div>' +
  '<div class="card">' + pic('free') + '<h3>What does it cost?</h3><p>Nothing. No charge, no adverts, no tracking, and no account for families. The list is open data under CC BY-SA 4.0.</p></div>' +
  '<div class="card">' + pic('puzzle') + '<h3>Which apps use it?</h3><p>GuardianTube today. The <a href="/api-docs">API</a> is open, so any other app can use the list.</p></div></div>' +
  '<h2>How a block gets onto the list</h2><p>A parent blocks a channel in an app and, only if they choose, shares that block. A reviewer checks it. If it fits a category it joins the list, and apps that use the list hide it. <a href="/how-it-works">The four steps in pictures</a>.</p>' +
  '<h2>A growing community</h2><p class="early">The list grows with the families who share and the reviewers who check. ' + sizeLine(n) + ' ' +
  'Your input helps everyone get the most from it: <a href="/apply">become a reviewer</a>, build an app on the <a href="/api-docs">API</a>, or tell us what would help. <a href="/transparency">See what the reviewers have done</a>.</p>' +
  '<h2>What next</h2><div class="grid">' + [['/guidelines', 'rules', 'Guidelines', 'What can be listed, and what cannot.'], ['/apply', 'share', 'Become a reviewer', 'Help to check what parents report.'],
    ['/api-docs', 'code', 'For developers', 'The open API, the list as open data, and how to help.'], ['/about', 'heart', 'About', 'Why this exists and who runs it.']]
    .map(([h, i, t, d]) => '<a class="card" href="' + h + '">' + pic(i) + '<h3>' + t + '</h3><p>' + d + '</p></a>').join('') + '</div>' +
  '<p class="note">Thinking of reviewing? Read the <a href="/moderators/handbook">reviewer handbook</a> first. To use the list in something of your own, take the <a href="/data">open data</a>.</p>',
  { here: '/', heading: false, head: 'A community-driven block list for YouTube apps',
    desc: 'GuardianSupportBlock is a free, community-driven service: a shared list of YouTube channels and videos that volunteer reviewers have checked, which apps such as GuardianTube can use.' });
}

const howItWorks = (c) => shell(c, 'How it works', '<p class="lead">From one parent\'s block to every app that uses the list, in four steps.</p>' + flow() +
  '<h2>What a listing means</h2><p>' + MEANING + '</p>' +
  '<h2>Who sees what</h2><p>Apps get one small file of IDs and categories. Families never see who reported an entry or why it was listed, and reviewers never see who a family is. Each app decides what to do with the list: GuardianTube hides listed entries in the categories a parent leaves on, and a parent can switch off a category, or the whole list, at any time.</p>' +
  '<div class="two">' + promises() +
  '<div class="panel"><h2>What it cannot do</h2><p>It is a help, not a lock. A new channel will not be on the list yet, and the list does not judge videos by itself. How well it protects a child depends on the app that uses it and on the other protections a parent keeps on.</p>' +
  '<p>Think an entry is wrong? <a href="/appeal">How to contest a listing</a>.</p>' +
  '<p><a class="btn" href="/guidelines">Read the guidelines</a><a class="btn ghost" href="/faq">Read the FAQ</a></p></div></div>' +
  '<p>Using GuardianTube? ' + gtLink('/how-it-works', 'How it works in the app') + ' is on the GuardianTube site.</p>',
  { here: '/how-it-works', desc: 'How the GuardianSupportBlock shared list works: a parent blocks a channel, a volunteer checks the report, and apps that use the list hide it.' });

const QA = (c, n) => [
  ['What is the difference between GuardianTube and GuardianSupportBlock?', TWO_NAMES + ' ' + gtLink('/faq', 'The GuardianTube FAQ') + ' answers questions about the app.'],
  ['Do I need an account?', 'No. Families have no accounts and there is no sign-up. An app makes a random install code for itself, and the service keeps only a one-way hash of it, and only once you share something. The "Sign in" link at the top is for the volunteers who review reports; they sign in with their GitHub account.'],
  ['Is it free?', 'Yes. No charge, no adverts and no paid version. It is a volunteer project that costs very little to host.'],
  ['Who decides what is on the list?', 'A person. Reports from parents only go into a queue. A volunteer reviewer looks at each one and decides, following the <a href="/guidelines">guidelines</a>. Nothing is listed automatically.'],
  ['Will it block everything unsuitable?', 'No. ' + sizeLine(n) + ' New channels and videos appear all the time, and the list does not judge videos by itself. It helps, but it is not a lock.'],
  ['What gets sent when someone shares a block?', 'The channel or video ID, a category, the app name and version, and the app\'s random install code. Never a word that was blocked, a title, a profile name or what a family watches. The <a href="/privacy">privacy page</a> has the full list.'],
  ['Can you see what children watch?', 'No. An app never sends a watch history to this service. With the optional "Share word-hidden videos" switch on, GuardianTube sends the ID of a video that one of the parent\'s blocked words hid, never the word itself.'],
  ['A listing looks wrong. What do I do?', 'The <a href="/appeal">appeal page</a> says whether the form is open, and how to contest a listing when it is. When appeals are open, a reviewer other than the one who listed it looks again. To stop a listing hiding things on one device, the parent can switch off that category in the app.'],
  ['Who runs this?', operatorLine(c.env) + ' ' + contactLine(c.env) + ' <a href="/about">About this project</a>.'],
  ['Who are the reviewers?', 'Approved volunteers, chosen by the owner of the service, each signing in with their own GitHub account (there are no shared logins and no reviewer passwords). Every decision is logged with who made it. The <a href="/moderators/handbook">handbook</a> is public, and you can <a href="/apply">apply to help</a>.'],
  ['Can I see the whole list?', 'Yes, as a file: <a href="/data">Open data</a> has the downloads and what a listing means. There is no page for browsing it yet. <a href="/stats">Stats</a> shows how many entries there are in each category.'],
  ['Can I use the list in my own app?', 'Yes. The <a href="/api-docs">API</a> is open and the list is shared under CC BY-SA 4.0: credit GuardianSupportBlock and share your changes the same way. See <a href="/data">Open data</a>.'],
  ['Can I run my own copy?', 'Yes. The code is published under AGPL-3.0-only (' + out(sourceOf(c.env), 'repository') + '). If you run a changed copy for other people, you share your changes the same way. See <a href="/api-docs">For developers</a>.']
];
async function faq(c) {
  const n = await counts(c);
  return shell(c, 'Questions and answers', '<p class="lead">Short answers about the service. Questions about the app (installing, the PIN, age presets) are answered in the ' + gtLink('/faq', 'GuardianTube FAQ') + '.</p><div class="faq">' +
  QA(c, n).map(([q, a]) => '<details><summary>' + q + '</summary><p>' + a + '</p></details>').join('') + '</div>' +
  '<p>Still stuck? Write to ' + contactHtml(c.env) + '.</p>',
  { here: '/faq', head: 'FAQ', desc: 'Answers about the GuardianSupportBlock service: cost, accounts, who decides what is listed, what is sent, and how to use or run the list.' });
}

const rungs = (n, most) => 'w' + Math.round(n / most * 20) * 5;
const bar = (n, most) => '<span class="bar" aria-hidden="true"><span class="' + rungs(n, most) + '"></span></span>';

// A chart of whole numbers, one bar per week, oldest on the left: inline SVG, no script.
const weekBars = (vals, what) => {
  const W = 520, H = 120, bw = W / Math.max(1, vals.length), peak = Math.max(1, ...vals);
  return '<svg class="art chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(what) + ' in each of the last ' + vals.length + ' weeks, oldest first: ' + vals.join(', ') + '"><path class="axis" d="M0 110.5H' + W + '"/>' +
    vals.map((v, i) => { const h = Math.max(v ? 3 : 1, Math.round(v / peak * 100)); return '<rect class="col" x="' + (i * bw + 1).toFixed(1) + '" y="' + (110 - h) + '" width="' + Math.max(1, bw - 2).toFixed(1) + '" height="' + h + '" rx="1.5"/>'; }).join('') + '</svg>';
};
const spanOf = (hours) => (hours < 48 ? plural(hours, 'hour', 'hours') : plural(Math.round(hours / 24), 'day', 'days'));
// The last-year section of /stats. Counts only: no reviewer is named or counted on their own, and a figure made from
// fewer than ten things is not shown as a number.
const FEW_PEOPLE = 'Not shown while few people review, so no one person\'s activity can be read off.';
function yearSection(y) {
  if (!y) return '';
  const sum = (a) => a.reduce((t, v) => t + v, 0);
  const few52 = (y.deciders || 0) < MIN_DECIDERS, few90 = (y.deciders90 || 0) < MIN_DECIDERS;
  const card = (v, label) => '<div class="card stat"><span class="stat-n small">' + v + '</span><p>' + label + '</p></div>';
  const chart = (title, vals, what) => '<div class="panel"><h3>' + title + '</h3>' + (sum(vals) ? weekBars(vals, what) : '<p class="note">Nothing to chart yet.</p>') + '</div>';
  const catRows = CATEGORIES.map((k) => '<tr><th scope="row">' + esc(CATEGORY_NAMES[k]) + '</th><td class="n">' + ((y.byCategory || {})[k] || 0) + '</td></tr>').join('');
  return '<h2 id="year">The last ' + YEAR_WEEKS + ' weeks</h2><p>Counts for the whole service. There are no figures for any one reviewer, and no ranking of anyone.</p>' +
    '<div class="grid">' + card(sum(y.weeks), 'entries added') + card(sum(y.reports), 'reports received') + card(sum(y.handled), 'decisions by reviewers in this period') +
    card(y.wait ? spanOf(y.wait.medianHours) : (few90 ? 'Not shown' : 'Too few to say'), 'the middle wait from report to decision, last 90 days') + '</div>' +
    '<dl class="kv"><dt>Nine in ten decisions made within</dt><dd>' + (y.wait ? spanOf(y.wait.p90Hours) : few90 ? FEW_PEOPLE : 'Fewer than 10 decisions in the last 90 days, so no figure is shown') + '</dd>' +
    '<dt>Appeals upheld, of those decided</dt><dd>' + (y.upheldShare === null ? 'Fewer than 10 appeals decided in the last ' + YEAR_WEEKS + ' weeks, so no figure is shown' : y.upheldShare + '%') + '</dd>' +
    '<dt>Reviewers active in the last 30 days</dt><dd>' + esc(rounded(y.active || 0)) + '</dd></dl>' +
    '<div class="grid">' + chart('Entries added each week', y.weeks, 'Entries added') + chart('Reports received each week', y.reports, 'Reports received') + (few52 ? '<div class="panel"><h3>Decisions each week</h3><p class="note">' + FEW_PEOPLE + '</p></div>' : chart('Decisions each week', y.handled, 'Decisions made')) + '</div>' +
    '<div class="scroll"><table class="data"><caption>Entries added in the last ' + YEAR_WEEKS + ' weeks, by category</caption><thead><tr><th scope="col">Category</th><th scope="col" class="n">Entries</th></tr></thead><tbody>' + catRows + '</tbody></table></div>' +
    '<p class="note">' + (y.updated ? 'Daily figures last updated ' + esc(y.updated) + ' (UTC). ' : 'The daily figures have not been written yet; the report charts fill in after the first daily run. ') +
    'The list itself, under CC BY-SA 4.0, is on <a href="/data">Open data</a>.</p>';
}

async function stats(c) {
  const { env, origin, now, ctx } = c;
  const built = await cachedList(env, origin, now, ctx);
  const list = JSON.parse(built.file);
  const ex = await cachedExtras(env, origin, now, ctx);
  const by = {}; let channels = 0, videos = 0;
  for (const [kind, set] of [['channel', list.channels], ['video', list.videos]]) {
    for (const entry of Object.values(set || {})) {
      for (const cat of (entry.categories && entry.categories.length ? entry.categories : ['other'])) {
        by[cat] = by[cat] || { channel: 0, video: 0 };
        by[cat][kind]++;
      }
      if (kind === 'channel') channels++; else videos++;
    }
  }
  const total = channels + videos;
  const sum = (k) => (by[k] ? by[k].channel + by[k].video : 0);
  const ranked = [...CATEGORIES].sort((x, y) => sum(y) - sum(x));
  const most = Math.max(1, ...CATEGORIES.map(sum));
  const top = ranked.map((k) => '<li><span class="cat">' + esc(CATEGORY_NAMES[k]) + '</span><span class="cnt" data-count="' + sum(k) + '">' + sum(k) + '</span>' + bar(sum(k), most) + '</li>').join('');
  const body = ranked.map((k) => '<tr><th scope="row">' + esc(CATEGORY_NAMES[k]) + '</th><td class="n">' + (by[k] ? by[k].channel : 0) + '</td><td class="n">' + (by[k] ? by[k].video : 0) + '</td></tr>').join('');
  const chShare = total ? Math.round(channels / total * 20) * 5 : 0;
  const weeks = ex.weeks || [], peak = Math.max(1, ...weeks);
  const W = 360, H = 120, bw = W / Math.max(1, weeks.length);
  const bars = weeks.map((v, i) => { const h = Math.max(v ? 3 : 1, Math.round(v / peak * 100));
    return '<rect class="col" x="' + (i * bw + 3).toFixed(1) + '" y="' + (110 - h) + '" width="' + (bw - 6).toFixed(1) + '" height="' + h + '" rx="3"/>'; }).join('');
  let run = ex.before || 0; const totals = weeks.map((v) => (run += v));
  const hi = Math.max(1, ...totals, ex.before || 0);
  const pts = totals.map((t, i) => ((i + .5) * bw).toFixed(1) + ',' + (110 - Math.round(t / hi * 100))).join(' ');
  const growth = '<svg class="art chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Entries added in each of the last 12 weeks, oldest first: ' + weeks.join(', ') + '"><path class="axis" d="M0 110.5H' + W + '"/>' + bars + '</svg>';
  const line = '<svg class="art chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Entries on the list at the end of each of the last 12 weeks, oldest first: ' + totals.join(', ') + '"><path class="axis" d="M0 110.5H' + W + '"/>' + (totals.length ? '<polyline class="spark" pathLength="100" points="' + pts + '"/>' : '') + '</svg>';
  const card = (v, label) => '<div class="card stat"><span class="stat-n" data-count="' + v + '">' + v + '</span><p>' + label + '</p></div>';
  // Charts of a list that is a few weeks old are one bar and a spike: shown once four weeks have something in them.
  const enough = weeks.filter((v) => v > 0).length >= 4;
  return shell(c, 'Stats', '<p class="lead">Counts of what is on the shared list today. No names, no IDs, nothing about any family. These are not counts of blocked channels on anyone\'s device.</p>' +
    '<div class="grid">' + card(channels, 'channels on the list') + card(videos, 'videos on the list') + card(ex.thisWeek || 0, 'entries added in the last 7 days') + card(ex.thisMonth || 0, 'entries added in the last 30 days') + '</div>' +
    '<p class="early">The list is still growing. List version <code>' + esc(built.counts.version) + '</code>, built ' + esc(london(JSON.parse(built.manifest).updated)) + '. ' +
    'What the reviewers decided, and how often they said no, is on the <a href="/transparency">transparency page</a>.</p>' +
    '<div class="two"><div class="panel tint"><h2>Entries by category</h2><ol class="cats">' + top + '</ol></div>' +
    '<div class="panel"><h2>Channels and videos</h2><p class="split" role="img" aria-label="' + channels + ' channels and ' + videos + ' videos"><span class="splitbar" aria-hidden="true"><span class="' + (total ? 'w' + chShare : 'w0') + '"></span></span></p>' +
    '<p class="note"><strong>' + channels + '</strong> channels, <strong>' + videos + '</strong> videos.</p>' +
    '<h2>Installs that have shared a block</h2><p class="stat-n small">' + esc(rounded(ex.sharing || 0)) + '</p><p class="note">A rounded figure: fewer than ten is not shown exactly, so nobody stands out.</p></div></div>' +
    (enough ? '<div class="two"><div class="panel"><h2>Added each week</h2>' + growth + '<p class="note">Entries added in each of the last 12 weeks, oldest on the left.</p></div>' +
    '<div class="panel"><h2>Size of the list</h2>' + line + '<p class="note">The size of the list over the same 12 weeks.</p></div></div>'
      : '<p class="note">The 12-week charts will appear here once the list has entries in at least four different weeks.</p>') +
    yearSection(ex.year) + '<h2>By category</h2><div class="scroll"><table class="data"><caption class="sr">Entries on the shared list by category</caption><thead><tr><th scope="col">Category</th><th scope="col" class="n">Channels</th><th scope="col" class="n">Videos</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
    '<p class="note">These counts come straight from the list that apps download. The list itself is on <a href="/data">Open data</a>.</p>',
  { here: '/stats', cache: 'public, max-age=300', desc: 'How many channels and videos are on the GuardianSupportBlock shared list today, by category. Counts only.' });
}

const about = (c) => shell(c, 'About this project', '<p class="lead">What GuardianSupportBlock is, who it is for, and why it exists.</p>' +
  '<h2 id="what">What it is</h2><p><strong>GuardianSupportBlock</strong> is a community-driven service: a shared block list of YouTube channels and videos, and the small service behind this website that collects reports and publishes the list. Apps can use it through an open API.</p>' +
  '<p>' + TWO_NAMES + ' ' + gtLink('/', 'The GuardianTube site') + ' covers the app.</p>' +
  '<h2 id="why">Why it exists</h2><p>It began with one parent and a gap. YouTube Kids was too simple for a young child who was ahead of it. A supervised YouTube account, set to its youngest level, still showed things that parent did not want a five-year-old to meet: ' +
  'frightening versions of children\'s characters, crude commentary dressed as cartoons, and endless mass-produced videos. The parent built an app, GuardianTube, that can hide what they block.</p>' +
  '<p>The shared list came second: if one family has already found a channel like that and a careful person has checked it, the next family should not have to find it the hard way. It is its own project so that any app can use it.</p>' +
  '<h2 id="who">Who it is for</h2><ul><li><strong>Parents and guardians</strong>, through the apps they use. For GuardianTube, start at ' + gtLink('/for-parents', 'its parents page') + '.</li>' +
  '<li><strong>Volunteers</strong> who are willing to review what parents report: see the <a href="/moderators/handbook">reviewer handbook</a>.</li>' +
  '<li><strong>Developers</strong> who want to use the list in an app: see <a href="/api-docs">For developers</a>.</li></ul>' +
  '<h2 id="run">Who runs it</h2><p>' + operatorLine(c.env) + ' ' + contactLine(c.env) + ' It is an unpaid volunteer project, with no company behind it and nothing for sale. No postal address is published.</p>' +
  '<h2 id="open">How it stays honest</h2><ul><li>A person decides every entry, following public <a href="/guidelines">guidelines</a>, and the counts are on the <a href="/transparency">transparency page</a>.</li>' +
  '<li>The list is <a href="/data">open data</a> under CC BY-SA 4.0, so anyone can check what is on it.</li>' +
  '<li>' + (c.env.PUBLIC_DISPUTES === '1' ? 'A listing can be <a href="/appeal">contested</a> with a form, by anyone, without giving a name.' : 'There is no working form to contest a listing yet: the <a href="/appeal">appeal page</a> says how to write to us instead. We say so because a list like this should have one.') + '</li>' +
  '<li>' + sourceLine(c.env) + '</li></ul>' +
  '<h2 id="governance">How this is run</h2><ul>' +
  '<li><strong>Who decides.</strong> Today one person, the owner, runs the service, approves reviewers and has the last word on any entry. There is no committee and no vote.</li>' +
  '<li><strong>Reviewers</strong> are volunteers who <a href="/apply">apply</a> and are approved by the owner. They decide entries under the public <a href="/moderators/handbook">handbook</a>; every decision is logged under their name and the owner can undo it.</li>' +
  '<li><strong>Pausing a reviewer.</strong> The owner can pause (suspend) an account for breaking the <a href="/code-of-conduct">code of conduct</a> or the handbook. <a href="/moderators/handbook#suspension">How that works, and how to appeal</a>.</li>' +
  '<li><strong>How fast things happen.</strong> No promise yet. One volunteer reviews reports, applications and appeals in spare time. We aim to answer an appeal or an application within 14 days, and the <a href="/transparency">transparency page</a> shows how long the oldest one has waited.</li>' +
  '<li><strong>If the owner stops.</strong> There is no successor plan yet. Apps keep working without the shared list. The list stays reusable by anyone as <a href="/data">open data</a> under CC BY-SA 4.0 for as long as a copy exists, and the code is published under a free licence so that someone else could run the service.</li></ul>' +
  '<h2 id="help">Ways to help today</h2><ul><li>Use an app that supports the list and switch on sharing, if you are happy with what it sends.</li>' +
  '<li><a href="/apply">Apply to review</a>, after reading the <a href="/moderators/handbook">handbook</a>.</li>' +
  '<li>Report a bug or suggest a change in the ' + out(sourceOf(c.env), 'repository') + '.</li>' +
  '<li><a href="/sponsor">Support the project</a>.</li>' +
  '<li>Tell us about a security problem: <a href="/security">how to report one</a>.</li></ul>' +
  '<h2 id="not">What it is not</h2><p>An independent project: not made by, endorsed by or affiliated with YouTube, Google or Samsung. It is not a replacement for supervision, for a supervised Google account, or for talking with your child.</p>' +
  next([['/how-it-works', 'How it works'], ['/code-of-conduct', 'Code of conduct']]),
  { here: '/about', head: 'About', desc: 'Why the GuardianSupportBlock shared list exists, who it is for, who runs it and how the project stays honest.' });

const MEANING = 'A listing means that a volunteer judged this channel or video unsuitable for young children, in one category. It is not a claim of wrongdoing or of breaking YouTube\'s rules, and it says nothing about what a creator is like.';

const guidelines = (c) => shell(c, 'Guidelines', '<p class="lead">What can go on the shared list, what cannot, and what a listing means. Last changed ' + UPDATED + '.</p>' +
  '<h2 id="meaning">What a listing means</h2><p>' + MEANING + ' The list is for families with young children: the reference is a child under 9 meeting the video unsupervised on the family TV.</p>' +
  '<h2 id="categories">Categories</h2><p>The names are the ones parents see on the device. The code beside each name is its fixed id in the list file.</p><dl>' +
  CATEGORIES.map((k) => '<dt><strong>' + esc(CATEGORY_NAMES[k]) + '</strong> <code>' + esc(k) + '</code></dt><dd>' + esc(DEFINITIONS[k]) + '</dd>').join('') + '</dl>' +
  '<p>The <a href="/moderators/handbook">reviewer handbook</a> gives examples for each category: what to list, what not to list, and the borderline cases.</p>' +
  '<h2 id="how">How listing works</h2><ul><li>A reviewer reviews every report and decides before anything is listed. Reports never list anything by themselves.</li>' +
  '<li>A video is its own evidence. A reviewer can list a whole channel on their own judgement, but only where the problem is a pattern: at least three recent videos, or the channel\'s own stated purpose. The tool asks for ' + CHANNEL_EVIDENCE + ' reported videos ticked as evidence, or a written reason of ' + CHANNEL_NOTE_MIN + ' characters or more. A reviewer in their first 14 days cannot list a channel that nobody else has reported. Otherwise the video is listed, not the channel.</li>' +
  '<li>Each decision is logged under the reviewer\'s name, and the owner can undo it. The tool does not ask for a second reviewer, so a whole-channel listing rests on one person and the owner\'s review.</li>' +
  '<li>Disliking a creator is not a reason. Neither are politics, religion, an accent, or how a video was made.</li>' +
  '<li>Entries that no longer meet these rules are removed.</li></ul>' +
  '<h2 id="wrong">If you think a listing is wrong</h2><p><a href="/appeal">How to contest a listing</a>, for creators and for parents.</p>' +
  next([['/moderators/handbook', 'Reviewer handbook'], ['/appeal', 'Contest a listing'], ['/transparency', 'Transparency']]),
  { here: '/guidelines', desc: 'The GuardianSupportBlock guidelines: the five categories, what a listing means and does not mean, and how a channel or video comes to be listed.' });

// The numbers the Worker enforces, from the same functions its handlers call: the table cannot drift from the code.
// The write budgets as the service enforces them: [network, allocation, service] limits for reports, backups (the
// same function with the backups' divisor) and accounts, and the fraction one figure is of another, in words.
export const budgetFacts = (env) => {
  const three = (rows) => ({ net: rows[0][1], wide: rows[1][1], all: rows[2][1] });
  const part = (whole, n) => ({ 2: 'a half', 3: 'a third', 4: 'a quarter', 5: 'a fifth', 10: 'a tenth', 20: 'a twentieth' }[Math.round(whole / n)] || 'a share');
  return { B: three(budgets(env, 1, '', '')), K: three(budgets(env, 1, '', '', BACKUP_SHARE)), A: three(adminBudgets(env, 1, '', '')), part };
};
const BACKUP_SHARE = 4;   // src/backup.mjs passes 4 to budgets(); a test compares this with that file
export const apiLimits = (env) => ({ ...REPORT_LIMITS(env), ...BACKUP_LIMITS(env) });
const UA = 'Mozilla/5.0 (compatible; my-client/1.0)';
const ex3 = (curl, js, py) => '<details class="ex" open><summary>curl</summary>' + pre(curl) + '</details>' +
  '<details class="ex"><summary>JavaScript (fetch)</summary>' + pre(js) + '</details>' +
  '<details class="ex"><summary>Python (urllib)</summary>' + pre(py) + '</details>';
// Every error string the public API returns, as [status, strings, what it means, what to do]. A test compares this with the
// strings in the handlers, so a new one cannot be added to the code and left out of the guide.
const errRows = (L) => [
  ['400', ['bad json'], 'The body is empty, is not valid JSON, or is not a JSON object.', 'Fix the body. Sending it unchanged will fail again.'],
  ['400', ['bad user', 'bad client', 'bad batch', 'bad report', 'bad kind', 'bad word report', 'bad vote', 'bad channel', 'bad video', 'need a channel or a video', 'bad category'],
    '<code>POST /api/v1/report</code>: a field is missing or in the wrong shape. Nothing was stored, a batch with one bad item included.', 'The string names the problem. Fix that field and send again.'],
  ['400', ['bad id', 'bad data'], 'Backups: the <code>id</code> is not 64 lower-case hex characters, or <code>data</code> is not base64.', 'Fix the field the string names.'],
  ['400', ['bad subject', 'bad grounds', 'bad contact'], 'Appeals: the channel or video ID, the grounds (1 to 2,000 characters) or the contact detail (up to 200) is wrong.', 'Fix the field the string names.'],
  ['400', ['bad ref'], 'The appeal reference code is not in the shape the service gave it.', 'Send the code exactly as it was shown.'],
  ['400', ['https only'], 'A write was sent over plain <code>http</code>.', 'Use <code>https</code>.'],
  ['403', ['origin not allowed', 'not from this site'], 'A browser on another website sent the request. The reviewer pages use <code>not from this site</code>.', 'Send it from your own server. A client with no <code>Origin</code> is not refused.'],
  ['404', ['not found'], 'The path is unknown, no backup has that <code>id</code>, no appeal has that reference, or appeals are not open on this copy.', 'Check the address and the id.'],
  ['404', ['not listed'], 'An appeal about a channel or video that is not on the list.', 'Nothing to appeal. Do not retry.'],
  ['405', ['method not allowed'], 'The path exists but not for this method. The <code>Allow</code> header names the ones that work.', 'Use a method from <code>Allow</code>.'],
  ['409', ['already open'], L.openPerEntry + ' appeals about that entry are already waiting.', 'Wait for them to be decided.'],
  ['409', ['recently decided'], 'Two appeals about the entry were dismissed in 30 days. The body adds <code>reopens</code> and <code>retryAfterDays</code>.', 'Try again after <code>reopens</code>.'],
  ['413', ['too large'], 'The body is longer than the limit for the route.', 'Send less. The sizes are under Rate limits.'],
  ['415', ['json only'], 'The <code>content-type</code> is not <code>application/json</code>.', 'Send the header.'],
  ['429', ['slow down'], 'A limit or the daily budget is used up. The body adds <code>retryAfter</code> and <code>limit</code>.', 'Wait for <code>Retry-After</code>, then send the same request again.'],
  ['500', ['server error'], 'Something failed inside the service.', 'Try again later, and slower. If it lasts, look at the <a href="/status">status page</a>.'],
  ['503', ['not configured'], 'This copy has no secret salt, so it refuses every write.', 'Nothing to fix on your side. Tell whoever runs the copy.'],
  ['503', ['backups are full'], 'The service holds as many backups as it will store. It carries <code>Retry-After</code>.', 'Try again after <code>Retry-After</code>.']
];
const ep = (verb, path, body) => '<section class="endpoint"><h3><span class="verb' + (verb === 'POST' ? ' post' : '') + '">' + verb + '</span><code>' + path + '</code></h3>' + body + '</section>';

function apiDocs(c) {
  const o = c.origin, L = apiLimits(c.env), { B, K, A, part } = budgetFacts(c.env), open = c.env.PUBLIC_DISPUTES === '1';
  const statusEx = ex3(`curl ${o}/api/v1/status`,
`const res = await fetch('${o}/api/v1/status');
const status = await res.json();
console.log(status.ok, status.list.version, status.list.channels, status.list.videos);`,
`import json, urllib.request

req = urllib.request.Request('${o}/api/v1/status', headers={'User-Agent': '${UA}'})
with urllib.request.urlopen(req, timeout=20) as res:
    status = json.load(res)
print(status['ok'], status['list']['version'])`);
  const listEx = ex3(`curl -s ${o}/list/manifest.json
# {"version":"pool-...","file":"rules-v1.json","sha256":"<64 hex>","channels":7,"videos":9,"updated":1797560828421,"changed":1797474428421,"licence":"CC BY-SA 4.0","attribution":"GuardianSupportBlock contributors"}

curl -s -o rules-v1.json ${o}/list/rules-v1.json
sha256sum rules-v1.json    # must equal the manifest's sha256`,
`const base = '${o}/list/';
const manifest = await (await fetch(base + 'manifest.json')).json();
const bytes = await (await fetch(base + manifest.file)).arrayBuffer();
const digest = await crypto.subtle.digest('SHA-256', bytes);
const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
if (hex !== manifest.sha256) throw new Error('the list did not arrive intact: keep the old copy');
const list = JSON.parse(new TextDecoder().decode(bytes));
if (list.schema !== 1) throw new Error('a newer list format: keep the old copy');
console.log(Object.keys(list.channels).length, 'channels');`,
`import hashlib, json, urllib.request

BASE = '${o}/list/'
UA = {'User-Agent': '${UA}'}

def get(name):
    with urllib.request.urlopen(urllib.request.Request(BASE + name, headers=UA), timeout=20) as res:
        return res.read()

manifest = json.loads(get('manifest.json'))
body = get(manifest['file'])
if hashlib.sha256(body).hexdigest() != manifest['sha256']:
    raise SystemExit('the list did not arrive intact: keep the old copy')
rules = json.loads(body)
assert rules['schema'] == 1
print(len(rules['channels']), 'channels', len(rules['videos']), 'videos')`);
  const reportBody = `{"user":"0123456789abcdef0123456789abcdef","video":"VIDEO_ID_11","category":"violence_horror","vote":1,"client":"my-client","version":"1.0"}`;
  const reportEx = ex3(`curl -s -X POST ${o}/api/v1/report \\
  -H 'content-type: application/json' \\
  -d '${reportBody}'
# {"ok":true}`,
`const res = await fetch('${o}/api/v1/report', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ user: installCode, video: 'VIDEO_ID_11', category: 'violence_horror', vote: 1, client: 'my-client', version: '1.0' })
});
if (res.status === 429) {
  const wait = Number(res.headers.get('retry-after'));   // seconds
  // try again after that long, not before
} else if (!res.ok) {
  console.error((await res.json()).error);
}`,
`import json, secrets, urllib.request, urllib.error

install_code = secrets.token_hex(16)   # make it once, keep it, never share it
body = json.dumps({'user': install_code, 'video': 'VIDEO_ID_11', 'category': 'violence_horror',
                   'vote': 1, 'client': 'my-client', 'version': '1.0'}).encode()
req = urllib.request.Request('${o}/api/v1/report', data=body, method='POST',
                             headers={'content-type': 'application/json', 'User-Agent': '${UA}'})
try:
    with urllib.request.urlopen(req, timeout=20) as res:
        print(json.load(res))                       # {'ok': True}
except urllib.error.HTTPError as e:
    print(e.code, e.headers.get('retry-after'), e.read().decode())`);
  const backupEx = ex3(`# id: 64 lower-case hex characters that your client derives from its restore code
# data: your own ciphertext, base64, up to 28,000 characters
curl -s -X POST ${o}/api/v1/backup -H 'content-type: application/json' \\
  -d '{"id":"<64 hex>","data":"<base64>"}'            # {"ok":true}
curl -s -X POST ${o}/api/v1/backup/get -H 'content-type: application/json' \\
  -d '{"id":"<64 hex>"}'                              # {"ok":true,"data":"<base64>","updated":1797560828421}
curl -s -X POST ${o}/api/v1/backup/delete -H 'content-type: application/json' \\
  -d '{"id":"<64 hex>"}'                              # {"ok":true}`,
`const call = (path, body) => fetch('${o}/api/v1/' + path, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
}).then((r) => r.json().then((d) => ({ status: r.status, ...d })));

await call('backup', { id, data });            // save or replace
const saved = await call('backup/get', { id }); // { status: 200, ok: true, data, updated } or { status: 404, error: 'not found' }
await call('backup/delete', { id });`,
`import json, urllib.request

def call(path, body):
    req = urllib.request.Request('${o}/api/v1/' + path, data=json.dumps(body).encode(), method='POST',
                                 headers={'content-type': 'application/json', 'User-Agent': '${UA}'})
    with urllib.request.urlopen(req, timeout=20) as res:
        return json.load(res)

call('backup', {'id': backup_id, 'data': ciphertext_b64})
print(call('backup/get', {'id': backup_id})['updated'])
call('backup/delete', {'id': backup_id})`);
  return shell(c, 'API and developers', '<div class="docs-cols">' + docsNav('/api-docs') + '<p class="lead">A small JSON API over HTTPS. No key and no account are needed to read the list or to send a report.</p>' +
  '<h2 id="audiences">Who this is for</h2><ul class="audience"><li><strong>Families</strong>Start with the <a href="/faq">FAQ</a> and the <a href="/privacy">privacy page</a>.</li>' +
  '<li><strong>Reviewers</strong>The <a href="/moderators/handbook">handbook</a>, then <a href="/apply">apply</a>.</li>' +
  '<li><strong>App developers</strong>The <a href="#quick">quick start</a> below, the <a href="/api-docs/reference">reference</a> and the <a href="/api-docs/types">types</a>.</li>' +
  '<li><strong>Running a copy</strong><a href="/api-docs/self-host">Run your own</a>, and the <a href="/status">status page</a> for what to watch.</li>' +
  '<li><strong>Contributors</strong><a href="#contribute">Contributing</a> and the <a href="/api-docs/changelog">changelog</a>.</li></ul>' +
  toc([['quick', 'Quick start'], ['rules', 'Versioning and stability'], ['conventions', 'Conventions and CORS'], ['authentication', 'Authentication'], ['errors', 'Errors'], ['limits', 'Rate limits'], ['endpoints', 'Endpoints'], ['client', 'Writing another client'], ['host', 'Running your own copy'], ['contribute', 'Contributing'], ['safe', 'How it is kept safe']]) +
  '<h2 id="quick">Quick start</h2><dl class="kv"><dt>Base URL</dt><dd><code>' + esc(o) + '</code></dd>' +
  '<dt>The list</dt><dd><code>/list/manifest.json</code> and <code>/list/rules-v1.json</code></dd>' +
  '<dt>The API</dt><dd><code>/api/v1/...</code></dd>' +
  '<dt>Machine-readable description</dt><dd><a href="/openapi.json">/openapi.json</a> (OpenAPI 3.1)</dd>' +
  '<dt>The list as a download</dt><dd><a href="/data">Open data</a>: JSON and CSV, with the licence</dd></dl>' +
  '<p>Fetch the manifest, fetch the file it names, check the SHA-256, and use the list. Ask again no more often than every 10 minutes: the list is cached for that long, so asking sooner returns the same answer.</p>' + listEx +
  '<h2 id="rules">Versioning and stability</h2><ul>' +
  '<li><strong>Outside the v1 contract:</strong> <code>POST /api/v1/apply</code> is the endpoint behind the <a href="/apply">reviewer application form</a>. It is a form endpoint for this site, is not in the OpenAPI description, and may change without notice. The same goes for everything under <code>/admin/</code>.</li>' +
  '<li><strong>v1 is additive only.</strong> Fields and endpoints may be added. Nothing in v1 is removed or changes meaning. Ignore fields you do not know.</li>' +
  '<li><strong>The list file\'s <code>schema</code> stays 1.</strong> If you ever read another number, keep your last good copy and stop updating: that is what the TV app does.</li>' +
  '<li><strong>Deprecation:</strong> anything that is to be withdrawn is announced on this page at least 6 months before, and its responses carry a <code>Sunset</code> header with the date during that time. A breaking change gets a new path (<code>/api/v2</code>, <code>rules-v2.json</code>) beside the old one.</li>' +
  '<li>The service version and the time are in <code>/api/v1/status</code>. Health for people: <a href="/status">Service status</a>.</li></ul>' +
  '<h2 id="conventions">Conventions and CORS</h2><ul>' +
  '<li><strong>Reads</strong> (<code>GET</code>, and <code>HEAD</code>) send <code>access-control-allow-origin: *</code>: any website or tool may read the list and the status.</li>' +
  '<li><strong>Writes</strong> are <code>POST</code> with <code>content-type: application/json</code>.<ul>' +
  '<li>Any other content type gets <code>415 {"error":"json only"}</code>.</li>' +
  '<li>A browser request whose <code>Origin</code> is another website gets <code>403 {"error":"origin not allowed"}</code>. (The reviewer pages answer <code>403 {"error":"not from this site"}</code> in the same case.)</li>' +
  '<li>Server-side clients send no <code>Origin</code> and are not affected.</li>' +
  '<li>So a web page on another site can read, but cannot report on a visitor\'s behalf.</li></ul></li>' +
  '<li><strong>Errors</strong> are JSON with a 4xx or 5xx status. Every one is listed under <a href="#errors">Errors</a>.</li>' +
  '<li><strong>Times</strong> (<code>updated</code>, and so on) are Unix time in milliseconds, UTC.</li>' +
  '<li><strong>IDs:</strong> a channel ID is <code>UC</code> plus 22 characters; a video ID is 11 characters.</li>' +
  '<li><strong>Install code</strong> (<code>user</code>): 32 lower-case hex characters that your client makes at random once and keeps.</li>' +
  '<li><strong>Categories:</strong> ' + CATEGORIES.map((k) => '<code>' + k + '</code>').join(', ') + '. What each means is in the <a href="/guidelines">guidelines</a>.</li>' +
  '<li><strong>User-Agent:</strong> the host this runs on refuses some default script agents (Python\'s urllib among them) with 403 before the request reaches the service.<ul>' +
  '<li>Send a browser-like <code>User-Agent</code> that names your client, as the Python examples do.</li></ul></li></ul>' +
  '<h2 id="authentication">Authentication</h2>' +
  '<p>The public API has no keys, tokens or sign-up. Anyone may read the list, the status and the figures, and send a report or a backup call, within the <a href="#limits">rate limits</a>.</p>' +
  '<p>Reviewers and the owner use this website\'s own pages and sign in with GitHub. That is not part of the v1 contract, and a third-party app does not need it.</p>' +
  '<div class="scroll"><table class="data stack"><caption>Who needs to sign in</caption><thead><tr><th scope="col">Area</th><th scope="col">How you get in</th><th scope="col">What it covers</th></tr></thead><tbody>' +
  '<tr><th scope="row">Public calls</th><td>Nothing: no key and no account.</td><td>The list files, <code>/api/v1/status</code>, <code>/api/v1/transparency</code>, reports, backups and appeals.</td></tr>' +
  '<tr><th scope="row">Reviewer area</th><td>Sign in with GitHub at <a href="/moderate">/moderate</a>, after an application is approved. The browser then holds a session cookie that ends after 12 hours.</td><td>The reviewer pages and the <code>/admin/</code> calls behind them. Outside the v1 contract.</td></tr>' +
  '<tr><th scope="row">Owner area</th><td>The same GitHub sign-in, as the owner. The owner\'s own tools can also send a private token, and a break-glass password works only while GitHub sign-in is switched off.</td><td>Reviewer accounts, appeals, incident notes and settings. Outside the v1 contract.</td></tr></tbody></table></div>' +
  '<h2 id="errors">Errors</h2>' +
  '<p>Every error is JSON, with a 4xx or 5xx status and a fixed string in <code>error</code>.</p>' +
  '<p>Act on the status and the string. The strings do not change within v1, and a string you do not know is still an error.</p>' +
  pre('{"error":"bad category"}', 'wrap') +
  '<p>A <code>429</code> carries more: the wait in seconds, and the name of the limit. A <code>409 recently decided</code> adds <code>reopens</code> and <code>retryAfterDays</code>.</p>' +
  pre('HTTP/1.1 429\nretry-after: 3600\ncontent-type: application/json\n\n{"error":"slow down","retryAfter":3600,"limit":"reports_network"}', 'wrap') +
  '<div class="scroll"><table class="data errors"><caption>Every error the public API returns</caption><thead><tr><th scope="col" class="n">Status</th><th scope="col">The <code>error</code> string</th><th scope="col">What it means</th><th scope="col">What to do</th></tr></thead><tbody>' +
  errRows(L).map(([status, codes, meaning, todo]) => '<tr><th scope="row" class="n">' + status + '</th><td data-label="Error string">' + codes.map((k) => '<code>' + k + '</code>').join(', ') + '</td><td data-label="What it means">' + meaning + '</td><td data-label="What to do">' + todo + '</td></tr>').join('') +
  '</tbody></table></div>' +
  '<h3 id="retry-after">When you get a 429</h3><ul>' +
  '<li>Wait at least the <code>Retry-After</code> header (the same number as <code>retryAfter</code> in the body), then send the same request again.</li>' +
  '<li>Nothing from the refused request was stored, and it used up no allowance.</li>' +
  '<li><code>limit</code> says which limit refused. The names are under <a href="#limits">Rate limits</a>.</li>' +
  '<li>A <code>503 backups are full</code> also carries <code>Retry-After</code>, of one day.</li></ul>' +
  '<h2 id="limits">Rate limits</h2><p>Limits are counted per install code and per network.</p><ul>' +
  '<li>A network is one IPv4 address, or one IPv6 /64.</li><li>Daily windows end at midnight UTC and hourly ones on the hour.</li></ul>' +
  '<p>A refused request gets <code>429</code>, a <code>Retry-After</code> header in seconds, and <code>{"error":"slow down","retryAfter":N}</code>; it does not use up any allowance. The body also names the limit that refused, for example <code>"limit":"reports_network"</code>.</p>' +
  '<p>The names, by what they count:</p><ul>' +
  '<li><strong>Reports:</strong> <code>reports_install</code>, <code>reports_network</code>, <code>word_reports_install</code>, <code>word_reports_network</code></li>' +
  '<li><strong>Channels and videos not seen before:</strong> <code>new_subjects_network</code>, <code>new_subjects_allocation</code>, <code>new_subjects_service</code>, <code>new_word_videos_network</code>, <code>new_word_videos_service</code></li>' +
  '<li><strong>The daily write budget:</strong> <code>write_budget_network</code>, <code>write_budget_allocation</code>, <code>write_budget_service</code></li>' +
  '<li><strong>Backups:</strong> <code>backup_saves_network</code>, <code>backup_reads_network</code>, <code>backup_deletes_network</code>, <code>backup_new_allocation</code>, <code>backup_new_service</code></li>' +
  '<li><strong>Appeals:</strong> <code>disputes_network</code>, <code>disputes_service</code></li>' +
  '<li><strong>Reviewer accounts:</strong> <code>write_budget_accounts</code>, <code>write_budget_accounts_network</code> and <code>write_budget_accounts_allocation</code></li></ul>' +
  '<p>The last three are not about the public API: reviewer sign-in with GitHub and applications to review share their own allowance of ' + A.all.toLocaleString('en-GB') + ' database rows a day, apart from the public write budget.</p>' +
  '<p>Treat a name you do not know as "wait for <code>Retry-After</code>".</p>' +
  '<div class="scroll"><table class="data"><caption>The limits this copy of the service enforces</caption><thead><tr><th scope="col">What</th><th scope="col" class="n">Per install</th><th scope="col" class="n">Per network</th><th scope="col">Window</th></tr></thead><tbody>' +
  '<tr><th scope="row">Block reports</th><td class="n" data-limit="installDaily">' + L.installDaily + '</td><td class="n" data-limit="networkDaily">' + L.networkDaily + '</td><td>day</td></tr>' +
  '<tr><th scope="row">Word-hidden video reports</th><td class="n" data-limit="wordInstallHourly">' + L.wordInstallHourly + '</td><td class="n" data-limit="wordNetworkHourly">' + L.wordNetworkHourly + '</td><td>hour</td></tr>' +
  '<tr><th scope="row">Channels and videos the service has not seen before</th><td class="n">' + '-' + '</td><td class="n" data-limit="newSubjectsNetworkDaily">' + L.newSubjectsNetworkDaily + ' (<span data-limit="newSubjectsWideDaily">' + L.newSubjectsWideDaily + '</span> per allocation, ' + L.newSubjectsDaily + ' for the whole service)' + '</td><td>day</td></tr>' +
  '<tr><th scope="row">Word-hidden videos the service has not seen before</th><td class="n">' + '-' + '</td><td class="n" data-limit="newWordVideosNetworkDaily">' + L.newWordVideosNetworkDaily + ' (' + L.newWordVideosDaily + ' for the whole service)' + '</td><td>day</td></tr>' +
  '<tr><th scope="row">Backup: save</th><td class="n">' + '-' + '</td><td class="n" data-limit="savesNetworkDaily">' + L.savesNetworkDaily + '</td><td>day</td></tr>' +
  '<tr><th scope="row">Backup: get</th><td class="n">' + '-' + '</td><td class="n" data-limit="readsNetworkDaily">' + L.readsNetworkDaily + '</td><td>day</td></tr>' +
  '<tr><th scope="row">Backup: delete</th><td class="n">' + '-' + '</td><td class="n" data-limit="deletesNetworkDaily">' + L.deletesNetworkDaily + '</td><td>day</td></tr>' +
  '<tr><th scope="row">New backups</th><td class="n">' + '-' + '</td><td class="n" data-limit="newNetworkDaily">' + L.newNetworkDaily + ' (' + L.newDaily + ' for the whole service)' + '</td><td>day</td></tr>' +
  '<tr><th scope="row">Appeals</th><td class="n">' + '-' + '</td><td class="n" data-limit="disputesNetworkDaily">' + L.disputesNetworkDaily + ' (' + L.disputesDaily + ' for the whole service)' + '</td><td>day</td></tr></tbody></table></div>' +
  '<h3 id="budget">The daily write budget</h3>' +
  '<p>Writes are counted in billed database rows. A stored report costs several rows (the row, its key, its index and the counters), so this is not a count of reports.</p><ul>' +
  '<li>Reports and appeals together may use <span data-budget="service">' + B.all.toLocaleString('en-GB') + '</span> rows a day.</li>' +
  '<li>One network may use ' + part(B.all, B.net) + ' of that (<span data-budget="network">' + B.net.toLocaleString('en-GB') + '</span>) and one allocation ' + part(B.all, B.wide) + ' (<span data-budget="allocation">' + B.wide.toLocaleString('en-GB') + '</span>). An allocation is the block a provider hands one customer: an IPv6 /48 or an IPv4 /24.</li>' +
  '<li>Backups have ' + part(B.all, K.all) + ' of that again (<span data-budget="backups">' + K.all.toLocaleString('en-GB') + '</span>), in their own database, with the same shares.</li>' +
  '<li>Reviewer sign-in with GitHub and applications have an accounts allowance of <span data-budget="accounts">' + A.all.toLocaleString('en-GB') + '</span> rows a day (one network ' + part(A.all, A.net) + ', one allocation ' + part(A.all, A.wide) + ').</li>' +
  '<li>When a share is spent, writes from that source answer <code>429</code> until midnight UTC.</li>' +
  '<li>Reading the list is never limited by the budget, and neither is deleting a backup.</li></ul>' +
  '<p class="callout"><strong>Sending a report again costs nothing.</strong> A report that is already stored, sent again within a day, stores nothing, draws nothing from the budget and counts against no limit. A refused appeal (<code>404</code> or <code>409</code>) uses none of the ' + L.disputesNetworkDaily + ' a day.</p>' +
  '<p class="callout"><strong>Polling.</strong> Ask for <code>/list/manifest.json</code> about every 10 minutes at most (it is cached for that long), and download the list file only when <code>version</code> has changed.</p>' +
  '<p>Every <code>429</code> carries <code>Retry-After</code>.</p>' +
  '<p>The two "not seen before" rows limit how many new channels or videos one network, and the service as a whole, can add to the review queue in a day. Reports about entries the service already knows are not counted there.</p>' +
  '<p>The service also stops taking new backups at ' + L.maxStored.toLocaleString('en-GB') + ' stored.</p>' +
  '<h3 id="sizes">Sizes</h3><ul>' +
  '<li>A report body: ' + MAX_REPORT_BYTES.toLocaleString('en-GB') + ' bytes. A batch counts as the number of reports in it.</li>' +
  '<li>An appeal body: ' + MAX_DISPUTE_BYTES.toLocaleString('en-GB') + ' bytes for an appeal.</li>' +
  '<li>A backup save: about 28,200 bytes. Over a limit the answer is <code>413 {"error":"too large"}</code>.</li>' +
  '<li>A copy of the service that has not been given its secret salt refuses every write with <code>503 {"error":"not configured"}</code>.</li></ul>' +
  '<h2 id="endpoints">Endpoints</h2>' +
  ep('GET', '/api/v1/status', '<p>Is the service up, and what does the list stand at?</p>' +
    pre('{"ok":true,"api":"v1","service":"1.0.0","time":"2026-12-18T08:16:58.149Z","source":null,\n "software":"GuardianSupportBlock","openRegistrations":true,"updatedAt":"2026-12-18T08:10:00.000Z",\n "list":{"version":"pool-456c1c647854","channels":7,"videos":9}}', 'wrap') +
    '<ul><li><code>source</code> is the address of this copy\'s source code, or <code>null</code> when none is published.</li>' +
    '<li><code>software</code> names what the service runs.</li><li><code>openRegistrations</code> says whether reviewer applications are being taken.</li>' +
    '<li><code>updatedAt</code> is when the list was last built.</li><li>Not cached.</li></ul>' +
    '<p>Past health is on <a href="/api-docs/reference#statusHistory"><code>GET /api/v1/status/history</code></a>.</p>' + statusEx) +
  ep('GET', '/list/manifest.json', '<p>The current list\'s version, file name, SHA-256, counts and build time.</p><p>Cached for 10 minutes. It sends an <code>ETag</code>, so <code>If-None-Match</code> gets <code>304</code>.</p>' +
    pre('{"version":"pool-456c1c647854","file":"rules-v1.json","sha256":"<64 hex>","channels":7,"videos":9,"updated":1797560828421,"changed":1797474428421,"licence":"CC BY-SA 4.0","attribution":"GuardianSupportBlock contributors"}', 'wrap')) +
  ep('GET', '/list/rules-v1.json', '<p>The list. The SHA-256 of the exact bytes equals the manifest\'s <code>sha256</code>.</p><p>An entry that is no longer there has been removed, so drop it from your copy.</p>' +
    pre('{"schema":1,"version":"pool-456c1c647854",\n "channels":{"UC...":{"action":"block","categories":["violence_horror"]}},\n "videos":{"VIDEO_ID_11":{"action":"block","categories":["adult_themes"]}}}', 'wrap') +
    '<p>The same data with the licence and attribution inside the file: <code>/list/export.json</code> and <code>/list/export.csv</code>, described on <a href="/data">Open data</a>.</p>') +
  ep('POST', '/api/v1/report', '<p>A parent\'s report that a channel or video is unsuitable, or the withdrawal of one. It joins a reviewer\'s queue; it never lists anything by itself.</p>' +
    pre(reportBody.replace(/,"/g, ',\n "'), 'wrap') +
    '<ul><li>Give <code>channel</code>, <code>video</code> or both. With both, the report is about the channel and the video is its evidence.</li>' +
    '<li><code>vote</code>: <code>1</code> should be listed (needs a <code>category</code>), <code>-1</code> should not be, <code>0</code> withdraws your earlier report about the same subject and deletes it.</li>' +
    '<li><code>VIDEO_ID_11</code> in the examples stands for a real 11-character video ID.</li><li><code>client</code> (up to 32 characters) and <code>version</code> (up to 16) name your software. Optional, but please send them.</li>' +
    '<li><strong>Batch:</strong> <code>{"user","client","version","reports":[...]}</code> with 1 to 10 reports, each shaped like the single body without <code>user</code>. All are checked first: one bad report refuses the whole batch. The answer is <code>{"ok":true,"accepted":N}</code>.</li>' +
    '<li><strong>Word reports:</strong> <code>{"kind":"word","video":"...","vote":1}</code> says that a family\'s own blocked word hid this video. Only the video ID: no channel, no category, never the word. It adds the video to the review queue and counts as no vote.</li></ul>' +
    '<h4>Answers</h4><ul><li><code>200 {"ok":true}</code></li>' +
    '<li><code>400</code> with one of: <code>bad json</code>, <code>bad user</code>, <code>bad client</code>, <code>bad batch</code>, <code>bad report</code>, <code>bad kind</code>, <code>bad word report</code>, <code>bad channel</code>, <code>bad video</code>, <code>need a channel or a video</code>, <code>bad vote</code>, <code>bad category</code></li>' +
    '<li><code>403 origin not allowed</code>, <code>413 too large</code>, <code>415 json only</code>, <code>429 slow down</code></li></ul>' +
    '<p>What each means is under <a href="#errors">Errors</a>.</p>' + reportEx) +
  ep('POST', '/api/v1/count', '<p>An anonymous "count me" from an install of the GuardianTube app, at most once a day. The service only adds to totals and stores nothing about the sender.</p>' +
    pre('{"client":"guardiantube","version":"1.1.0","tizen":"9.0","first":false,"week":true,"month":false}', 'wrap') +
    '<ul><li><code>first</code>, <code>week</code>, <code>month</code>: whether this is the install\'s first count ever, this week, this month. The device works these out itself; send no identifier.</li>' +
    '<li><code>tizen</code> (optional): the TV software version.</li><li><code>features</code> (optional, only when a parent agreed): four yes/no values and a rough block-list size.</li></ul>' +
    '<p>A client must say in the app that it is counted, wait a day before the first count, and offer an off switch. Other apps are not counted.</p>' +
    '<h4>Answers</h4><ul><li><code>200 {"ok":true}</code></li><li><code>400</code> with one of: <code>bad json</code>, <code>bad client</code>, <code>bad version</code>, <code>bad tizen</code>, <code>bad flag</code>, <code>bad features</code></li>' +
    '<li><code>413 too large</code>, <code>415 json only</code>, <code>429 slow down</code></li></ul>') +
  ep('POST', '/api/v1/backup', '<p>Three calls for a client to keep an encrypted copy of its own settings:</p>' +
    '<ul><li><code>/api/v1/backup</code>: save or replace</li><li><code>/api/v1/backup/get</code></li><li><code>/api/v1/backup/delete</code></li></ul>' +
    '<p>The client encrypts before sending and never sends its restore code, so the service stores a blob it cannot read.</p><p>All three are <code>POST</code>, so the id stays out of addresses and logs.</p>' +
    '<ul><li><code>id</code>: 64 lower-case hex characters, derived by the client from the restore code. Anyone who has it can read, replace or delete that backup, so derive it well.</li>' +
    '<li><code>data</code>: base64, up to 28,000 characters.</li><li>A backup that is not saved or fetched for 13 months is deleted.</li></ul>' +
    '<h4>Answers</h4><ul><li><code>200 {"ok":true}</code>; get adds <code>data</code> and <code>updated</code>.</li>' +
    '<li><code>400 bad id</code>, <code>400 bad data</code>, <code>404 not found</code> (get)</li><li><code>413 too large</code>, <code>415 json only</code>, <code>429 slow down</code></li>' +
    '<li><code>503 backups are full</code>, with <code>Retry-After</code>, when the service holds as many backups as it will store.</li></ul>' + backupEx) +
  ep('POST', '/api/v1/disputes', (open ? '' : '<p><strong>Not open on this copy yet.</strong> While it is closed this path answers <code>404</code>.</p>') +
    '<p>An appeal against a listed entry.</p>' +
    pre('{"type":"channel"|"video","id":"...","grounds":"up to 2,000 characters","contact":"optional, up to 200"}', 'wrap') +
    '<p>The answer carries a reference code: <code>{"ok":true,"ref":"..."}</code>.</p>' +
    '<p><code>GET /api/v1/disputes/status?ref=CODE</code> then gives <code>{"state":"open"|"upheld"|"dismissed"}</code>. Once it is decided it adds:</p>' +
    '<ul><li><code>reason</code> (a code) and <code>reasonText</code> (the same in words)</li><li><code>decided</code> (a time)</li>' +
    '<li><code>relisted: true</code>, when an appeal was upheld and the entry has since been listed again</li></ul>' +
    '<p>A code in the wrong shape gets <code>400 {"error":"bad ref"}</code>.</p>' +
    '<h4>Repeat appeals</h4><p>Sending an appeal can also answer <code>409 {"error":"already open"}</code> (' + L.openPerEntry + ' appeals about that entry are already waiting) or <code>409 {"error":"recently decided","reopens":"2027-01-17T10:00:00.000Z","retryAfterDays":12}</code>.</p>' +
    '<ul><li>After a dismissal one further appeal about the same entry is accepted.</li>' +
    '<li>After two dismissals in 30 days the answer says when the entry reopens for appeals (<code>reopens</code>, a time) and how many days that is (<code>retryAfterDays</code>).</li>' +
    '<li>A dismissal with the reason <code>not_an_appeal</code> does not count.</li></ul>' +
    '<h4>Answers</h4><p><code>400 bad subject</code>, <code>400 bad grounds</code>, <code>400 bad contact</code>, <code>404 not listed</code>, <code>429 slow down</code>.</p><p>The page for people is <a href="/appeal">Contest a listing</a>.</p>') +
  ep('GET', '/api/v1/transparency', '<p>Counts of what the reviewers did in the last 90 days. No IDs and no names.</p><ul>' +
    '<li>Decisions by kind, by category and by reason, appeals, active reviewers and the queue.</li>' +
    '<li><code>decisions</code> has <code>blocked</code> (new listings), <code>notBlocked</code>, <code>removed</code>, <code>restored</code>, <code>recategorised</code> and <code>reverted</code>.</li>' +
    '<li><code>reasons</code> counts every reason together. <code>reasonsNotListed</code> and <code>reasonsKept</code> split them into why something is not on the list and why an appealed entry stayed.</li>' +
    '<li><code>oldestAppealDays</code> and <code>oldestApplicationDays</code> are whole days, or <code>null</code> when nothing is waiting.</li></ul>' +
    '<p>The page for people is <a href="/transparency">Transparency</a>.</p>') +
  '<h2 id="client">Writing another client</h2><p>GuardianTube (' + gtLink('/', 'its website') + ') is the first app to use the service, not the only possible one.</p><p>A browser extension, a phone app or a home network filter can use the same list. A good client:</p><ul>' +
  '<li>downloads the manifest, then the file, checks the SHA-256, and keeps its last good copy when anything fails;</li>' +
  '<li>asks no more often than every 10 minutes (GuardianTube asks about every 15), and sends <code>If-None-Match</code>;</li>' +
  '<li>treats an entry that has gone from the file as removed;</li>' +
  '<li>lets the user choose categories, and keeps the user\'s own choices above the list;</li>' +
  '<li>makes its own random install code, never reuses another client\'s, and sends reports only after the user has clearly switched sharing on;</li>' +
  '<li>never sends titles, search words, watch history or anything about a child;</li>' +
  '<li>obeys <code>Retry-After</code>, and names itself in <code>client</code> and in its <code>User-Agent</code>;</li>' +
  '<li>credits the list as the <a href="/data">licence</a> asks.</li></ul>' +
  '<h2 id="host">Running your own copy</h2><p>The service is one Cloudflare Worker with two D1 databases, and fits a free plan. The code and a self-hosting guide are in the ' + out(sourceOf(c.env), 'repository') + '.</p>' +
  '<p>The licence is AGPL-3.0-only: if you run a changed copy for other people, you offer them your changes under the same licence.</p>' +
  '<p>A copy names its own operator, contact and source address through three settings (<code>OPERATOR</code>, <code>CONTACT</code>, <code>SOURCE_URL</code>), so that it never speaks in someone else\'s name.</p>' +
  '<h2 id="contribute">Contributing</h2><p>Bug reports, fixes, tests, translations and wording changes are welcome in the ' + out(sourceOf(c.env), 'repository') + '.</p>' +
  '<ul><li>Open an issue first for anything large. Every change is reviewed before it is merged.</li>' +
  '<li>Please leave out anything personal, and never include a child\'s details.</li>' +
  '<li>The <a href="/code-of-conduct">code of conduct</a> applies everywhere the project is discussed.</li></ul>' +
  '<p>What you can do without the code: use the API, build a client, <a href="/apply">review</a>, or <a href="/security">report a security problem</a>.</p>' +
  '<h2 id="safe">How it is kept safe</h2><ul><li>Every page sends a strict content security policy: scripts and styles only from this site, no outside images, fonts or trackers. The one exception is on signed-in reviewer pages only: a reviewer\'s own GitHub picture, from avatars.githubusercontent.com.</li>' +
  '<li>An install code is stored only as a one-way hash, and a network address only as a salted hash.</li>' +
  '<li>Reviewers sign in with their GitHub account: there are no reviewer passwords to steal or reset.</li>' +
  '<li>Sessions are stored as hashes and end after 12 hours. Sign-in attempts are rate-limited.</li>' +
  '<li>The owner has a break-glass password that works only when GitHub sign-in is switched off.</li>' +
  '<li>Nothing is listed without a person\'s decision, and every decision is logged.</li></ul>' +
  next([['/api-docs/reference', 'Reference'], ['/data', 'Open data'], ['/status', 'Service status'], ['/security', 'Report a security problem']]) + '</div>',
  { here: '/api-docs', head: 'For developers', desc: 'The GuardianSupportBlock API: endpoints, examples in curl, JavaScript and Python, rate limits, CORS, the versioning promise and how to write another client.' });
}

const docsPage = (c, title, here, main, desc, head) => shell(c, title, '<div class="docs-cols">' + docsNav(here) + main + '</div>', { here, head, desc });
async function referencePage(c) {
  const doc = openapi(c.origin, c.env);
  return docsPage(c, 'API reference', '/api-docs/reference', referenceMain({ esc, out }, doc),
    'Every public endpoint of the GuardianSupportBlock API with its parameters, bodies, answers and schemas, drawn from the OpenAPI description.');
}
const typesPage = (c) => docsPage(c, 'Types and codes', '/api-docs/types', typesMain({ esc }),
  'The fixed values the GuardianSupportBlock API uses: identifier formats, categories, reason codes and states.');
const changelogPage = (c) => docsPage(c, 'Changelog', '/api-docs/changelog', changelogMain({ esc, out, sourceUrl: sourceOf(c.env) }),
  'What changed in the GuardianSupportBlock service and its API, release by release.');
const selfHostPage = (c) => docsPage(c, 'Run your own copy', '/api-docs/self-host', selfHostMain({ esc, out, sourceUrl: sourceOf(c.env) }),
  'How to run your own copy of the GuardianSupportBlock service on a free Cloudflare plan, and the rules a copy that other people use keeps.');

function privacy(c) {
  const env = c.env;
  return shell(c, 'Privacy', '<p class="lead">What leaves your device, what this service keeps, for how long, and what it never sees. Last updated ' + UPDATED + '.</p>' +
  '<div class="card"><h2>Who is responsible</h2><p>The service is run by ' + esc(operatorOf(env)) + ', who decides how the information below is used. ' +
  'For any question or request about your information, write to ' + contactHtml(env) + '. No postal address is published. ' +
  'The GuardianTube app has its own ' + gtLink('/privacy', 'privacy page') + ', which says what the app does on your device. This notice has not had a legal review.</p></div>' +
  toc([['leaves', 'What leaves the device'], ['check', 'The list check and the install code'], ['reports', 'Reports'], ['words', 'Word-hidden videos'], ['backups', 'Backups'], ['counts', 'Anonymous counts'], ['health', 'Service health checks'], ['appeals', 'Appeals'], ['applications', 'Applying to be a reviewer'], ['reviewers', 'Reviewer accounts'], ['others', 'Other services involved'], ['choices', 'Your choices']]) +
  '<h2 id="leaves">What leaves the device, and when</h2>' +
  '<div class="scroll"><table class="data stack"><caption>Everything the GuardianTube app sends to this service</caption><thead><tr><th scope="col">What</th><th scope="col">When</th><th scope="col">What is sent</th><th scope="col">Kept for</th></tr></thead><tbody>' +
  '<tr><th scope="row">List check</th><td>Always: when the app starts and about every 15 minutes while it is on, even with all sharing off</td><td>A request for the list file. No install code, nothing about your family.</td><td>Not stored by us</td></tr>' +
  '<tr><th scope="row">Anonymous count</th><td>On by default, at most once a day, starting the day after a parent first opens the app on their own profile. A parent can switch it off at any time under About GuardianTube in the app\'s settings</td><td>The app name and version, the device\'s software version, and whether this is the device\'s first count ever, this week or this month. No install code.</td><td>Added to daily totals, kept for 400 days; the total number of devices is kept with no end date</td></tr>' +
  '<tr><th scope="row">Feature counts</th><td>Part of <strong>Share usage anonymously</strong>, once a month. On a device set up before version 1.2.0: only with <strong>Share feature counts</strong> on, or after a parent switches Share usage anonymously off and on again</td><td>Yes or no for sharing, blocked words, backup and Shorts hiding, and roughly how many blocks the device has (none, 1 to 9, 10 to 49, 50 or more)</td><td>Added to daily totals, kept for 400 days</td></tr>' +
  '<tr><th scope="row">A report</th><td>Only with <strong>Suggest my blocks for review</strong> on (before version 1.2.0: Share my blocks), when you block or unblock</td><td>The install code, a channel ID or video ID, a category, the app name and version</td><td>365 days</td></tr>' +
  '<tr><th scope="row">A word-hidden video</th><td>Only with <strong>Share word-hidden videos</strong> on</td><td>The install code and the 11-character video ID. Never the word.</td><td>365 days</td></tr>' +
  '<tr><th scope="row">A backup</th><td>Only with backup on</td><td>Your blocks, filter settings, blocked words and the channels each profile allows, encrypted on the device with a key the service never has, and an identifier derived from your backup code</td><td>Until you delete it, or 13 months without use</td></tr></tbody></table></div>' +
  '<p>Never sent: your PIN, watch history, a search, a video title, or free text. A blocked word is never sent in readable form: for a word hit the device sends only the 11-character video ID, and a backup carries the words only inside its encrypted data. Families have no accounts, and the pages of this site set no cookies for visitors.</p>' +
  '<h2 id="check">The list check and the install code</h2><p>With every switch off, the app still asks this service for the shared list when it starts and about every 15 minutes while it is on, so that it can tell you whether an update exists. ' +
  'Like any web request, that shows the service a network address and a time, which is enough to tell when a device is in use. We do not store it. It passes through Cloudflare, the company whose network delivers this service, which processes requests, network addresses included, in order to deliver them.</p>' +
  '<p>The install code is 32 random characters that the app makes for itself. It is not tied to a name, an account or a device serial number. It is sent only with reports. The service stores a one-way hash of it, never the code itself, so that one install cannot be counted twice and can withdraw its own reports.</p>' +
  '<h2 id="reports">Reports</h2><p>For each report we store: the one-way hash of the install code, a salted hash of the network address, the channel or video ID, the category, the app name and version, and the time. ' +
  'No names, accounts, profiles, watch history or free text. A set of channels that one family reported, held against one install hash, is still information about that family, which is why it is deleted after 365 days and is never published. ' +
  'The counters that limit how many reports one install or network can send are deleted after about 2 days. Unblocking on the device withdraws the report, which deletes it.</p>' +
  '<h2 id="words">Videos hidden by a blocked word (optional)</h2><p>Off by default, and separate from sharing blocks. If a parent switches on <strong>Share word-hidden videos</strong>, the app sends only the 11-character ID of a video that the family\'s blocked words hid. ' +
  'That can include a video your child tried to open and was refused. It is stored with the one-way hash of the install code and a salted hash of the network address for 365 days, and it only adds the video to a reviewer\'s review queue. Never the word, the title, a profile or the channel.</p>' +
  '<h2 id="backups">Backups (optional)</h2><p>Off unless a parent turns it on, and separate from sharing. The device encrypts the backup (blocked channels and ' +
  'videos with their names, filter settings, blocked words and the channels each profile allows or makes an exception for; never the PIN, the install ID or the restore code) before sending it. The key is made on the device and the service never has it. The backup code is never sent to us, ' +
  'so we cannot read the backup or recover a lost code. Anyone who has the code can restore or delete it.</p>' +
  '<p>We store the encrypted data, a one-way hash of an identifier derived from the code, and the time last saved. A salted hash of the network ' +
  'address is kept in daily limit counters for about 2 days. A backup is kept until you choose Delete backup on the device, which removes it from ' +
  'the database, or until it has not been saved or restored for 13 months, when it is deleted. Cloudflare\'s database recovery history may hold the encrypted copy for up to 30 days after that.</p>' +
  '<h2 id="counts">Anonymous counts</h2><p>We count how many devices use GuardianTube, which versions, and which features are on, for one purpose: to decide what to fix and improve. The counts are used for nothing else, and are not sold or shared. Only the owner of this service sees them.</p>' +
  '<p>The device itself remembers when it was last counted, and tells us only whether this is its first count ever, this week or this month, and once a month the feature counts in the table above. We add one to a few totals and keep nothing else from the message: no install code, no time, and no record of any one device. ' +
  'Like any web request it arrives with a network address. We do not store the address. To stop false counts, a salted hash of it is kept in daily limit counters for about 2 days, apart from the totals.</p>' +
  '<p>The app says this on its About screen and sends the first count the day after a parent first opens it on their own profile. To object, switch off <strong>Share usage anonymously</strong> (before version 1.2.0: Send anonymous counts) in the app\'s settings at any time; nothing else in the app changes. ' +
  'From version 1.2.0 the same switch covers feature counts. Before that they are separate and off unless a parent switches on <strong>Share feature counts</strong>, and a device already counted then sends none after an update until a parent switches Share usage anonymously off and on again. We never count what was watched or searched for, or which channels, videos or words are blocked, and never a profile name. Because the totals hold nothing about any one device, we cannot pick out or remove one device\'s part in them.</p>' +
  '<h2 id="health">Service health checks</h2><p>Every five minutes the service asks its own pages and its database whether they answer. It stores which part, the time, whether it answered and how long it took, and nothing about any visitor. ' +
  'Each check is kept for 7 days, then only as a count per day, for 90 days in all. The service also keeps one number a day for each of a few counts (reports received, decisions made, appeals decided) for 400 days; none of them names a person. Incident notes the owner writes are plain text and are deleted 90 days after they end.</p>' +
  '<h2 id="appeals">Appeals against a listing</h2><p>' + (env.PUBLIC_DISPUTES === '1'
    ? 'When you <a href="/appeal">contest a listing</a> we store the channel or video ID, the reasons you type, and a contact detail if you choose to give one (it is optional). A reviewer reads the reasons; only the owner sees the contact detail. You get a reference code to look up the outcome. A contact detail is cleared 30 days after the decision, and a decided appeal is deleted after 365 days.'
    : 'The appeal form is not open yet, so nothing is collected through it. When it opens, it will store the channel or video ID, the reasons typed, and a contact detail only if one is given; a contact detail will be cleared 30 days after the decision, and a decided appeal will be deleted after 365 days. <a href="/appeal">What exists today</a>.') + '</p>' +
  '<h2 id="applications">Applying to moderate</h2><p>The <a href="/apply">application form</a> stores the username and display name you ask for, your reasons, and a contact detail only if you give one. No email address is asked for, and no network address is stored with the request. ' +
  'Only the owner reads applications. A request is deleted 90 days after the owner decides it, or after 60 days if it is never decided. If you are approved, the contact detail moves to your reviewer account.</p>' +
  '<h2 id="reviewers">Reviewer accounts</h2><p>For each reviewer we store a username and display name (both the GitHub login), the GitHub numeric id, when the account was made and last signed in, and whether it is active or suspended. The contact detail from an approved application is kept on the account while it is active, so that the owner can reach the reviewer; only the owner sees it. It is removed 90 days after the account is paused, or sooner if the reviewer asks. The reason given for a pause is kept. ' +
  'Signing in sets two cookies: one that keeps the reviewer signed in for 12 hours, which scripts cannot read, and a marker that only hints that a session may exist. Sessions are stored as hashes. Reviewers sign in through GitHub, which tells us only their login, numeric id and account age. Sign-in tries are counted against a salted hash of the network address for a short time, to slow guessing. Sign-in records are deleted after 90 days.</p>' +
  '<p>Every moderation decision is kept in a log with the reviewer\'s username, the entry, the action, the reason and the time. Other reviewers and the owner can read that log. This decision history is kept, with no end date, so that decisions can be checked and undone. It is not published: the <a href="/transparency">transparency page</a> shows counts only.</p>' +
  '<h2 id="others">Other services involved</h2><ul><li><strong>Cloudflare</strong> delivers this site and stores its databases. It processes every request, including network addresses, to do that.</li>' +
  '<li><strong>YouTube and Google.</strong> GuardianTube shows YouTube, so the device talks to YouTube as the ordinary app does, under the account you sign in with and Google\'s own privacy policy. This service is not part of that and sees none of it.</li>' +
  '<li><strong>YouTube, for titles in the review queue.</strong> So that a reviewer can see what a report is about, this service can ask YouTube\'s public data service for the title of a reported channel or video. It does so only when the operator has set it up with a YouTube key. The request holds the channel or video ID and nothing about the family that reported it; the title is kept for up to 30 days.</li>' +
  '<li><strong>The app GuardianTube is a fork of</strong> (' + UPSTREAM + ') has features of its own that are separate from GuardianTube, some of which ask other servers about the video being played. They can be switched off in TizenTube Settings on the device, behind the same PIN. This service receives nothing from them.</li>' +
  '<li><strong>GitHub, for a reviewer\'s picture.</strong> While a reviewer is signed in, each page they open loads their GitHub profile picture from avatars.githubusercontent.com, so GitHub sees their network address. Visitors who are not signed in load nothing from GitHub.</li>' +
  '<li>These web pages carry no advertising and no analytics (the counts above come from the app on the device), and load nothing from other sites for visitors who are not signed in.</li></ul>' +
  '<h2 id="choices">Your choices</h2><ul><li>Leave sharing off: the app works fully without it, and only the list check and the anonymous count are sent.</li>' +
  '<li>Switch off <strong>Share usage anonymously</strong> (before version 1.2.0: Send anonymous counts) on the device to stop the count.</li>' +
  '<li>Switch sharing off at any time. Unblocking a channel withdraws and deletes its report.</li>' +
  '<li>Choose <strong>Delete backup</strong> on the device to remove a backup at once.</li>' +
  '<li>' + 'To ask what is held against your install, or to have it deleted, write to ' + contactHtml(env) + '. Because we hold only a hash, you will need to tell us the install code from your device.' + '</li></ul>' +
  next([['/api-docs', 'API and developers'], ['/security', 'Report a security problem'], ['/about', 'About']]),
  { here: '/privacy', desc: 'What the GuardianTube app sends to the GuardianSupportBlock service, what is stored, for how long, and what never leaves the device.' });
}

const disputeForm = () => '<form id="dispute" class="card form-wide"><h3>Send an appeal</h3>' +
  '<label for="d-type">Is it a channel or a video?</label><select id="d-type" name="type"><option value="channel">Channel</option><option value="video">Video</option></select>' +
  '<label for="d-id">Channel or video ID</label><input id="d-id" name="id" required maxlength="24" autocomplete="off" spellcheck="false" aria-describedby="d-id-hint">' +
  '<p class="fhint" id="d-id-hint">A channel ID starts with UC and has 24 characters. A video ID is the 11 characters after "v=" in the video\'s address.</p>' +
  '<label for="d-grounds">Why the entry is wrong</label><textarea id="d-grounds" name="grounds" required maxlength="2000" rows="6" aria-describedby="d-grounds-hint"></textarea>' +
  '<p class="fhint" id="d-grounds-hint">Up to 2,000 characters. Do not include anything about a child.</p>' +
  '<label for="d-contact">How to reach you (optional)</label><input id="d-contact" name="contact" maxlength="200" autocomplete="email" aria-describedby="d-contact-hint">' +
  '<p class="fhint" id="d-contact-hint">You do not have to give one. Without it, your reference code is the only way to learn the outcome. Only the owner sees it.</p>' +
  '<button type="submit" class="primary">Send appeal</button><p id="result" role="status" tabindex="-1"></p></form>' +
  '<form id="lookup" class="card form-wide"><h3>Look up an appeal</h3><label for="l-ref">Reference code</label><input id="l-ref" name="ref" required maxlength="40" autocomplete="off" spellcheck="false">' +
  '<button type="submit">Look up</button><p id="lookup-result" role="status"></p></form>' +
  '<noscript><p class="warn">These forms need JavaScript.</p></noscript>';

function appeal(c) {
  const env = c.env, open = env.PUBLIC_DISPUTES === '1';
  return shell(c, 'Contest a listing', '<p class="lead">For a creator whose channel or video is on the shared list, and for a parent who thinks an entry is wrong.</p>' +
  '<h2 id="meaning">What a listing means</h2><p>' + MEANING + '</p>' +
  '<p>A listing hides the channel or video in the GuardianTube app on devices whose parents use the shared list and have left that category on. It does nothing on YouTube itself, and nothing on any other device or device.</p>' +
  '<h2 id="check">Is my channel or video listed?</h2><p>The whole list is public as a file: <a href="/data">Open data</a> has the downloads. Search the file for your channel ID (it starts with UC) or your video ID. There is no look-up page yet.</p>' +
  '<h2 id="how">How to contest a listing</h2>' +
  (open ? '<p>Use the form below. You do not have to say who you are. A reviewer reads your reasons and checks the entry against the <a href="/guidelines">guidelines</a>. ' +
    'If the appeal is upheld, the entry comes off the list and devices drop it at their next list check. We aim to answer within 14 days; it is one volunteer, so it is an aim and not a promise.</p>' +
    '<p>If an appeal is dismissed, one further appeal about the same entry may be sent. After two dismissals in 30 days, the form gives the date on which the entry reopens for appeals. A dismissal as "not an appeal" (spam, a test, or nothing to answer) does not count towards the two.</p>' + disputeForm()
    : '<p class="early"><strong>The appeal form is not open yet.</strong> It is switched off until this service names who holds the details people type into it.</p>' +
      '<p>What exists today:</p><ul>' +
      '<li>' + 'Write to ' + contactHtml(env) + ' with the channel or video ID and your reasons.' + '</li>' +
      '<li>A reviewer who notices that an entry no longer meets the guidelines can take it off the list; the <a href="/transparency">transparency page</a> counts removals. There is no scheduled re-check of entries.</li>' +
      '<li>A parent can switch off a category, or the whole shared list, on their own device at any time.</li></ul>' +
      '<p>When the form opens it will work like this: contact details optional, a reference code when you send, and a look-up of the outcome with that code. The aim will be an answer within 14 days. After a dismissed appeal one further appeal may be sent; after two dismissals in 30 days the entry reopens for appeals on a date the form gives.</p>') +
  '<h2 id="after">What a reviewer looks at</h2><ul><li>Whether the video, or the pattern across a channel\'s videos, meets the category\'s definition.</li>' +
  '<li>Whether a whole channel was listed where only one video should have been.</li>' +
  '<li>Whether the category is the right one. An entry in the wrong category is taken off the list; it can be listed again under the right category if it is reported and reviewed again.</li>' +
  '<li>If the appeal is dismissed, the outcome carries a reason: "Fits the category it is listed under" or "The channel as a whole fits the category".</li>' +
  '<li>Not looked at: how popular the creator is, who reported it, or how many reports there were.</li></ul>' +
  next([['/guidelines', 'Guidelines'], ['/data', 'Open data'], ['/transparency', 'Transparency']]),
  { here: '/appeal', script: open ? '/assets/dispute.js' : undefined, desc: 'What a listing on the GuardianSupportBlock shared list means, how to check whether a channel or video is listed, and how to contest it.' });
}

function data(c) {
  const o = c.origin;
  return shell(c, 'The list as open data', '<p class="lead">The shared list is free for anyone to read, check and reuse.</p>' +
  '<h2 id="licence">Licence and credit</h2><p>The GuardianSupportBlock shared list is licensed under ' + out('https://creativecommons.org/licenses/by-sa/4.0/', 'Creative Commons Attribution-ShareAlike 4.0 International') + ' (CC BY-SA 4.0). ' +
  'You may copy, share and adapt it, for any purpose, as long as you give credit and share what you make from it under the same licence.</p>' +
  '<p>Credit it like this:</p>' + pre('GuardianSupportBlock shared list, CC BY-SA 4.0, ' + o + '/data', 'wrap') +
  '<h2 id="meaning">What a listing means, and does not mean</h2><p>' + MEANING + '</p>' +
  '<p>If you show the list to people, keep that sentence with it. Please do not present a listing as an accusation, and do not use the list to harass anyone. Listings change: a reviewer can take an entry off the list, and an upheld <a href="/appeal">appeal</a> removes one, so refresh your copy and drop what has gone.</p>' +
  listCard(esc(CATEGORY_NAMES[CATEGORIES[0]])) +
  '<h2 id="downloads">Downloads</h2><div class="scroll"><table class="data"><caption class="sr">Files</caption><thead><tr><th scope="col">File</th><th scope="col">What it is</th></tr></thead><tbody>' +
  '<tr><th scope="row"><a href="/list/export.json">/list/export.json</a></th><td>The list as JSON, with <code>licence</code>, <code>attribution</code> and <code>generated</code> fields inside the file.</td></tr>' +
  '<tr><th scope="row"><a href="/list/export.csv">/list/export.csv</a></th><td>The same as a spreadsheet file, with the licence in a comment at the top.</td></tr>' +
  '<tr><th scope="row"><a href="/list/rules-v1.json">/list/rules-v1.json</a></th><td>The file apps download. Check it against the SHA-256 in <a href="/list/manifest.json">/list/manifest.json</a>.</td></tr>' +
  '<tr><th scope="row"><a href="/openapi.json">/openapi.json</a></th><td>A machine-readable description of the API (OpenAPI 3.1).</td></tr></tbody></table></div>' +
  '<h2 id="fields">What is in it</h2><dl class="kv"><dt>Channel or video ID</dt><dd>YouTube\'s own public identifier. A channel ID starts with UC; a video ID has 11 characters.</dd>' +
  '<dt>Category</dt><dd>One of ' + CATEGORIES.map((k) => '<code>' + k + '</code>').join(', ') + '. Defined in the <a href="/guidelines">guidelines</a>.</dd>' +
  '<dt>Action</dt><dd>Always <code>block</code> today.</dd></dl>' +
  '<p>Not in it: titles, channel names, who reported an entry, how many reports there were, which reviewer decided, or anything about any family. Entries that were removed are simply absent.</p>' +
  '<h2 id="warranty">No warranty</h2><p>The list is made by volunteers and is small. It is offered as it is, with no promise that it is complete or right for your purpose. It is a help for parents, not a rating system.</p>' +
  next([['/api-docs', 'API and developers'], ['/guidelines', 'Guidelines'], ['/appeal', 'Contest a listing']]),
  { here: '/data', head: 'Open data', desc: 'Download the GuardianSupportBlock shared list as JSON or CSV under CC BY-SA 4.0, with the attribution line and what a listing does and does not mean.' });
}

async function statusPage(c) {
  let built = null;
  try { built = await cachedList(c.env, c.origin, c.now, c.ctx); } catch (e) { built = null; }
  const info = VERSION_INFO;
  const m = built ? JSON.parse(built.manifest) : null;
  const data = await cachedStatus(c.env, c.origin, c.now, c.ctx);
  return shell(c, 'Service status', statusSections({ esc, london, plural, out }, data, httpsUrl(c.env.EXTERNAL_STATUS_URL)) +
  '<h2 id="facts">Right now</h2>' +
  '<dl class="kv"><dt>Checked</dt><dd>' + esc(london(c.now)) + '</dd>' +
  (built ? '<dt>List version</dt><dd><code>' + esc(built.counts.version) + '</code></dd>' +
    '<dt>On the list</dt><dd>' + plural(built.counts.channels, 'channel', 'channels') + ' and ' + plural(built.counts.videos, 'video', 'videos') + '</dd>' +
    '<dt>List last built</dt><dd>' + esc(london(m.updated)) + '. The list is rebuilt at most every 10 minutes; its version changes only when an entry does.</dd>' : '') +
  '<dt>API</dt><dd>' + esc(info.api || 'v1') + '</dd>' +
  '<dt>Service version</dt><dd>' + (info.service ? esc(info.service) : 'Not reported by this copy') + '</dd>' +
  '<dt>GuardianTube version described here</dt><dd>' + APP_VERSION + '</dd>' +
  '<dt>Source code</dt><dd>' + out(sourceOf(c.env), sourceOf(c.env)) + '</dd></dl>' +
  (built ? '' : '<p class="note">The shared list could not be read just now. Devices keep the copy they already have.</p>') +
  '<p>The same facts as data: <a href="/api-docs#endpoints"><code>GET /api/v1/status</code></a>, which is the one to use from a script.</p>' +
  '<p class="note">If your device says the service is busy, it has been asked to slow down for a while and will try again by itself. Nothing is lost.</p>' +
  next([['/api-docs', 'API and developers'], ['/transparency', 'Transparency']]),
  { here: '/status', cache: 'public, max-age=60', desc: 'Whether the GuardianSupportBlock service is up: a 90-day history for the website, the API, the shared list and report intake, incident notes, and the current list version.' });
}

async function transparencyPage(c) {
  let t = null;
  try { t = await cachedTransparency(c.env, c.origin, c.now, c.ctx); } catch (e) { console.error(e && e.stack || e); }
  const reasons = REASONS;
  const N = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? Math.floor(x) : 0; };
  const table = (caption, head, rows) => { const most = Math.max(1, ...rows.map((r) => r[1]));
    return '<div class="scroll"><table class="data"><caption>' + caption + '</caption><thead><tr><th scope="col">' + head + '</th><th scope="col" class="n">Count</th><th scope="col"><span class="sr">Share</span></th></tr></thead><tbody>' +
      rows.map(([label, v]) => '<tr><th scope="row">' + esc(label) + '</th><td class="n">' + v + '</td><td>' + bar(v, most) + '</td></tr>').join('') + '</tbody></table></div>'; };
  const notPublished = '<h2 id="not">What is not published, and why</h2><ul>' +
    '<li><strong>Reports that were turned down, by ID.</strong> Publishing them would repeat an accusation that a reviewer did not accept.</li>' +
    '<li><strong>Who reported what.</strong> The service never knows who a family is; it holds only a one-way hash of an install code, and that stays private.</li>' +
    '<li><strong>Reviewers\' names, and counts per reviewer.</strong> They are volunteers. Their names are in the internal log so that decisions can be checked; with a small team, public counts would identify them.</li>' +
    '<li><strong>The text of appeals</strong> and any contact details, which are private to the person who sent them.</li>' +
    '<li><strong>The list as a web page.</strong> The list itself is public as a file on <a href="/data">Open data</a>.</li></ul>';
  let main;
  if (!t) {
    main = '<p class="early">The figures are not available on this copy of the service at the moment. What is on the list today is on the <a href="/stats">Stats page</a>.</p>' +
      '<h2 id="will">What this page shows when they are</h2><ul><li>How many decisions the reviewers made in the last 90 days, and of which kind: listed, not listed, removed, restored.</li>' +
      '<li>Listings by category, and the reasons given when something was not listed or was removed.</li>' +
      '<li>Appeals: waiting, upheld and dismissed.</li><li>How many reviewers are active, and how long the oldest report has waited.</li></ul>' + notPublished;
  } else {
    const d = t.decisions || {}, dq = t.disputes || {}, q = t.queue || {}, days = N(t.days) || 90;
    const decided = [['Listed (new entries)', N(d.blocked)], ['Not listed', N(d.notBlocked)], ['Removed from the list', N(d.removed)], ['Restored to the list', N(d.restored)],
      ['Moved to another category', N(d.recategorised)], ['Put back as it was by the owner', N(d.reverted)]];
    const total = decided.reduce((s, r) => s + r[1], 0);
    const cats = CATEGORIES.map((k) => [CATEGORY_NAMES[k], N((t.byCategory || {})[k])]);
    const split = t.reasonsNotListed && t.reasonsKept;
    const rows = (counts) => Object.keys(counts || {}).map((k) => [reasons[k] || k, N(counts[k])]);
    const why = Object.keys(reasons).map((k) => [reasons[k], N((t.reasons || {})[k])]);
    const appeals = [['Waiting', N(dq.open)], ['Upheld (entry removed)', N(dq.upheld)], ['Dismissed (entry stays)', N(dq.dismissed)]];
    const waited = (v, none) => (v === null || v === undefined ? none : plural(N(v), 'day', 'days'));
    const card = (v, label) => '<div class="card stat"><span class="stat-n">' + v + '</span><p>' + label + '</p></div>';
    main = '<div class="grid">' + card(total, 'decisions in the last ' + days + ' days') + card(N(t.moderators), N(t.moderators) === 1 ? 'active reviewer, the owner included' : 'active reviewers, the owner included') +
      card(N(q.waiting), 'reports waiting for a decision') + card(N(q.waiting) ? plural(N(q.oldestDays), 'day', 'days') : '-', 'the oldest report has waited') + '</div>' +
      (total === 0 ? '<p class="early">No decisions were made in the last ' + days + ' days. The tables below are empty for that reason, not because something is hidden.</p>' : '') +
      '<h2 id="decisions">Decisions</h2><p>Every report is decided by a person. "Not listed" means a reviewer looked and said no. "Listed" counts new entries only: an entry moved to another category is counted on its own line, and so is an entry that the owner put back as it was when undoing one account\'s decisions.</p>' + table('Decisions in the last ' + days + ' days', 'Decision', decided) +
      '<h2 id="categories">Listings by category</h2>' + table('Entries listed in the last ' + days + ' days, by category', 'Category', cats) +
      (split ? '<h2 id="reasons">Reasons for not listing</h2><p>A reviewer gives one of these reasons when a report is turned down or an entry is taken off the list.</p>' + table('Reasons for not listing, last ' + days + ' days', 'Reason', rows(t.reasonsNotListed)) +
        '<h2 id="kept">Reasons for keeping an entry listed</h2><p>Given when an appeal is dismissed and the entry stays on the list.</p>' + table('Reasons for keeping an entry, last ' + days + ' days', 'Reason', rows(t.reasonsKept))
        : '<h2 id="reasons">Reasons for saying no, or for removing</h2><p>A reviewer gives one of these reasons when a report is turned down or an entry is taken off the list.</p>' + table('Reasons given in the last ' + days + ' days', 'Reason', why)) +
      '<h2 id="appeals">Appeals</h2>' + (c.env.PUBLIC_DISPUTES === '1' ? '' : '<p>The appeal form is not open yet, so these are expected to be zero. <a href="/appeal">What exists today</a>.</p>') + table('Appeals in the last ' + days + ' days', 'State', appeals) +
      '<h2 id="waiting">How long people are waiting</h2><dl class="kv"><dt>Oldest appeal still waiting</dt><dd>' + waited(t.oldestAppealDays, 'None waiting') + '</dd><dt>Oldest reviewer application still waiting</dt><dd>' + waited(t.oldestApplicationDays, 'None waiting') + '</dd></dl><p>The aim is an answer within 14 days.</p>' +
      notPublished +
      '<p class="note">Counts only. Figures generated ' + esc(london(t.generated || c.now)) + ' and refreshed about every 10 minutes. The same figures as data: <code>GET /api/v1/transparency</code>.</p>';
  }
  return shell(c, 'Transparency', '<p class="lead">What the reviewers did, in numbers. No names and no IDs.</p>' + main +
    next([['/guidelines', 'Guidelines'], ['/moderators/handbook', 'Reviewer handbook'], ['/stats', 'Stats']]),
  { here: '/transparency', cache: 'public, max-age=300', desc: 'Reviewing in numbers: decisions in the last 90 days by kind, category and reason, appeals, active reviewers and how long reports wait.' });
}

const security = (c) => shell(c, 'Report a security problem', '<p class="lead">If you have found a way to break this service, please tell us privately first. A problem in the GuardianTube app is reported through the GuardianTube site.</p>' +
  '<h2 id="how">How to report</h2><p>Write to ' + contactHtml(c.env) + '. Say what you found, how to reproduce it, and what you think it allows. Please do not put the details in a public place until it is fixed. ' +
    'If the ' + out(sourceOf(c.env), 'repository') + ' offers private vulnerability reporting, you may use that instead. <a href="/.well-known/security.txt">/.well-known/security.txt</a> carries the same address.</p>' +
  '<h2 id="scope">What is in scope</h2><ul><li>This website and its API: reports, the list files, backups, appeals, reviewer sign-in and the reviewer pages.</li>' +
  '<li>The app\'s own code is a separate project: report a problem in GuardianTube at ' + gtLink('/for-developers', 'the GuardianTube site') + '. A weakness in how the app talks to this service, such as backup encryption, is in scope here.</li>' +
  '<li>Anything that would let someone list or unlist entries without being a reviewer, read another family\'s backup or reports, or take over a reviewer\'s account.</li></ul>' +
  '<h2 id="out">What is out of scope</h2><ul><li>YouTube, Google, Samsung and Cloudflare themselves: report those to them.</li>' +
  '<li>Flooding the service, or any test that slows it for other people.</li><li>Tricking or pressuring reviewers or the operator.</li>' +
  '<li>That a child can leave the app, or that the PIN is short: these are known limits, listed in the ' + gtLink('/guide#limits', 'GuardianTube user guide') + '. A way round the PIN that the guide does not list is in scope for the app.</li></ul>' +
  '<h2 id="rules">While you test</h2><ul><li>Use your own install code, your own backups and your own account. Do not read, change or delete anyone else\'s data.</li>' +
  '<li>Stop as soon as you have shown the problem, and do not keep data you came across.</li>' +
  '<li>Stay inside the <a href="/api-docs#limits">rate limits</a>.</li></ul>' +
  '<h2 id="promise">What we promise</h2><ul><li>This is a volunteer project. We aim to acknowledge a report within 7 days, and will tell you if a fix will take longer.</li>' +
  '<li>If you follow the rules above in good faith, we will not make a complaint about you or ask anyone else to.</li>' +
  '<li>We will credit you when the fix is published, if you would like that.</li>' +
  '<li>There is no bounty: nobody here is paid.</li></ul>' +
  next([['/api-docs', 'API and developers'], ['/privacy', 'Privacy']]),
  { here: '/security', desc: 'How to report a security vulnerability in the GuardianSupportBlock service: scope, rules for testing, and what the project promises in return.' });

// Examples for each category: list, do not list, borderline. `band` says which age presets hide the category.
const ALL_PRESETS = 'Hidden by every age preset';
const EXAMPLES = {
  low_quality_synthetic: { band: ALL_PRESETS,
    yes: ['Mass-produced videos with incoherent or looping plots that use well-known children\'s characters to draw a young viewer in.', 'A title and thumbnail that promise a children\'s episode and deliver something else.', 'Machine-made nursery rhyme or "learning" videos with garbled words, wrong facts or disturbing glitches.'],
    no: ['A video only because it was made with AI tools, or cheaply, or by a small creator.', 'Simple, repetitive but coherent videos for toddlers. Repetition is normal at that age.', 'A video you find dull or annoying.'],
    edge: ['One odd upload from an otherwise careful channel: list the video.', 'A channel that uploads many near-identical videos a day: use the channel rule, and save three of them as evidence.'] },
  adult_themes: { band: ALL_PRESETS,
    yes: ['Sexual content, sexualised dancing or sexualised thumbnails.', 'Drug or alcohol use shown as fun or normal.', 'Self-harm, suicide or eating-disorder content, and abuse described or shown.'],
    no: ['Body, puberty or staying-safe education that is made for children.', 'A calm, made-for-children explanation of a hard subject, such as a death in the family.', 'People kissing or holding hands in a family film clip.'],
    edge: ['News or a documentary that handles one of these subjects responsibly: list the video only if a young child would be likely to be upset by it, never the whole news channel.', 'A music video: list the video, not the artist\'s channel, unless the channel rule is met.'] },
  violence_horror: { band: ALL_PRESETS,
    yes: ['Gore or realistic injury shown on screen.', 'Horror versions of children\'s characters, and jump-scare videos.', 'Realistic fights or weapon violence shown as entertainment.'],
    no: ['Cartoon slapstick with no injury detail.', 'Mild adventure peril in a clip from a children\'s film.', 'Friendly Halloween crafts and costumes; calm history made for schools.'],
    edge: ['Block-building and other games with mild, bloodless combat: not by themselves. List a video that adds horror or gore.', 'A channel that mixes ordinary videos with horror ones: list the videos.'] },
  adult_humour_language: { band: 'Hidden by the Under 9 and 9 to 12 presets; shown by 13 and over',
    yes: ['Frequent strong swearing in a video whose title, thumbnail or characters would draw a young child.', 'Sexual jokes or innuendo as the main humour.', 'Crude commentary aimed at teenagers but dressed as a cartoon or a children\'s game video.'],
    no: ['An occasional mild word in an otherwise family video.', 'Toilet humour made for children.', 'A loud or irritating presenter with nothing crude in the video.'],
    edge: ['A gaming channel where some videos swear and most do not: list the videos.', 'Bleeped swearing: list only when it is constant and the meaning is unmistakable.'] },
  dangerous_behaviour: { band: ALL_PRESETS,
    yes: ['Challenges that injure when copied: choking, fire, climbing roofs, swallowing things.', 'Pranks that frighten or hurt someone, above all a child.', 'Cruelty to animals shown as entertainment.'],
    no: ['Science experiments made for children, with the safety steps shown.', 'Ordinary sport, playground play, or skating with protective gear.', 'Cooking with an adult.'],
    edge: ['Stunts by trained people: list the video if it is presented as a dare to the viewer.', 'A prank channel that mixes harmless and frightening pranks: list the videos.'] }
};

function handbook(c) {
  const reasons = REASONS, ML = MOD_LIMITS(c.env);
  const group = (cls, title, items) => '<div class="' + cls + '"><h4>' + title + '</h4><ul>' + items.map((i) => '<li>' + i + '</li>').join('') + '</ul></div>';
  return shell(c, 'Reviewer handbook', '<p class="lead">How to decide, what counts as evidence, what to do with the worst content, and how to look after yourself. Public, so that parents and creators can read the same rules reviewers follow. Last changed ' + UPDATED + '.</p>' +
  toc([['test', 'The test'], ['categories', 'Category by category'], ['channel', 'Channel or video?'], ['evidence', 'Evidence'], ['reasons', 'Reasons for saying no'], ['conflicts', 'Conflicts of interest'], ['second', 'When you are unsure'], ['illegal', 'Illegal content'], ['wellbeing', 'Looking after yourself'], ['suspension', 'Suspension and appeal']]) +
  '<h2 id="test">The test</h2><p>Reviewers sign in with their own GitHub account at <a href="/moderate">the reviewer page</a>; the name next to each decision is the GitHub username. There are no reviewer passwords. <a href="/apply">Apply here</a> if you would like to help.</p><p>Ask one question: would this be unsuitable for a young child, under 9, who met it unsupervised on the family TV? If yes, and it fits a category below, list it. If you are not sure, list less: the video and not the channel, or nothing.</p>' +
  '<p>' + MEANING + ' You are describing what is on the screen, not judging a person. This work is for adults: do not apply if you are under 18.</p>' +
  '<h2 id="categories">Category by category</h2><p>Each category shows what to list, what not to list, and the borderline cases. The examples are types of video, not real channels.</p>' +
  CATEGORIES.map((k) => '<h3 id="cat-' + k + '">' + esc(CATEGORY_NAMES[k]) + ' <span class="band">' + EXAMPLES[k].band + '</span></h3><p>' + esc(DEFINITIONS[k]) + '</p>' +
    '<div class="rules">' + group('yes', 'List', EXAMPLES[k].yes) + group('no', 'Do not list', EXAMPLES[k].no) + group('edge', 'Borderline', EXAMPLES[k].edge) + '</div>').join('') +
  '<p>Never a reason in any category: disliking a creator, politics, religion, an accent or a language, how popular a channel is, how a video was made, or how many people reported it.</p>' +
  '<h2 id="channel">Channel or video?</h2><p>Listing a channel hides everything it has made and everything it will make, so it needs more than one bad video.</p><ul>' +
  '<li><strong>List the channel</strong> only when the problem is a pattern across at least three recent videos, or is the channel\'s own stated purpose (its name, its description, or what nearly every title promises).</li>' +
  '<li><strong>Otherwise list the video.</strong> One bad upload on a mixed channel is a video listing.</li>' +
  '<li>When you list a channel, save the videos you watched with the entry, so that the next person can see why.</li>' +
  '<li>The tool asks for this: listing a channel needs ' + CHANNEL_EVIDENCE + ' of its reported videos ticked as evidence, or a note of ' + CHANNEL_NOTE_MIN + ' characters or more that says in words what you saw.</li>' +
  '<li>In your first 14 days you cannot list a channel that nobody else has reported. Ask the owner to look at it.</li>' +
  '<li>There is no scheduled re-check of entries. ' + (c.env.PUBLIC_DISPUTES === '1' ? 'When a parent or creator <a href="/appeal">appeals</a>, the entry is looked at again.' : 'The public appeal form is not open yet.') + ' If you see that a listed channel has changed, take it off the list.</li></ul>' +
  '<h2 id="evidence">Evidence</h2><ul><li><strong>Counts:</strong> the video itself, at the moment that matters; for a channel, three recent videos or its stated purpose; a thumbnail or title when the problem is that it misleads.</li>' +
  '<li><strong>Does not count:</strong> the number of reports, what commenters say, the creator\'s reputation, something the creator did elsewhere, or a description of the video by someone else.</li>' +
  '<li>Reports sent from your own network do not count: the tool leaves them out of "reported" and out of the videos you can tick as evidence, so that nobody can report something at home and then approve it.</li>' +
  '<li>If you cannot view it (private, removed, blocked where you are), do not guess: say no with the reason "' + esc(reasons.cannot_view) + '".</li></ul>' +
  '<h2 id="reasons">Reasons for saying no, or for removing an entry</h2><p>When you decide not to list something, or take an entry off the list, give one of these reasons. The counts are published on the <a href="/transparency">transparency page</a>.</p><ul>' +
  ['not_unsuitable', 'wrong_category', 'cannot_view', 'duplicate', 'mistake', 'other'].map((k) => '<li><strong>' + esc(reasons[k]) + '</strong>: ' + {
    not_unsuitable: 'you looked, and it does not meet any category.', wrong_category: 'it may be unsuitable, but not in the category it was reported or listed under.',
    cannot_view: 'the video or channel could not be watched.', duplicate: 'it is already listed, or already decided.', mistake: 'an entry that should not have been listed.', other: 'none of the above. The tool asks for a short note saying why.' }[k] + '</li>').join('') + '</ul>' +
  '<p>When an appeal against a listing is dismissed, give one of these two reasons, and write a note of at least 10 characters saying why the entry stays. The person who appealed sees the reason when they look up the outcome; the note stays in the log. For spam, a test, or a message with nothing to answer, use "' + esc(reasons.not_an_appeal) + '", which needs no note.</p>' +
  '<p>After a dismissal the same entry can be appealed once more. After two dismissals in 30 days it is closed to appeals until the date the form gives. A dismissal as "not an appeal" does not count, so junk cannot close the form to the person the entry really concerns.</p><ul>' +
  ['meets_category', 'channel_pattern'].map((k) => '<li><strong>' + esc(reasons[k]) + '</strong>: ' + {
    meets_category: 'you looked again, and the entry meets the definition of its category.', channel_pattern: 'the appeal was about a channel, and the pattern across its videos meets the category, even if single videos do not.' }[k] + '</li>').join('') + '</ul>' +
  '<h3 id="limits">Daily limits</h3><ul><li>Any one reviewer can make ' + ML.decisionsHourly + ' decisions an hour, and take ' + ML.unlistDaily + ' entries off the list a day (moving an entry to another category counts as one).</li><li>In your first 14 days you can list up to ' + ML.newListDaily + ' entries a day; after that, ' + ML.listDaily + ' a day.</li>' +
  '<li>Entries that nobody reported, which you add yourself, are limited to ' + ML.unreportedDaily + ' a day.</li>' +
  '<li>The limits are there to contain a mistake or a hijacked GitHub session, not to measure you.</li></ul>' +
  '<h2 id="conflicts">Conflicts of interest</h2><p>Skip, and leave it to someone else, when the report is about your own channel, a channel run by someone you know, a rival of either, or something you reported from your own device. If a conflict is unavoidable because nobody else is there, tell the owner before you decide.</p>' +
  '<h2 id="second">When you are unsure</h2><ul><li>Skip it. A skip is not a decision and leaves the report for another reviewer.</li>' +
  '<li>Ask the owner for a second opinion before listing a whole channel you are unsure about.</li>' +
  '<li>The tool does not require two reviewers for any decision. The check is that every decision is logged under your name, other reviewers can see the log, and the owner reviews it and can undo anything.</li></ul>' +
  '<div class="urgent" id="illegal"><h2>Illegal content</h2><p>You may, rarely, meet something that is not just unsuitable but illegal: sexual images of children, an adult grooming a child, or a threat to someone\'s life.</p><ol>' +
  '<li><strong>Stop watching.</strong> Do not download it, do not screenshot it, and do not send the link to anyone except through the reports below. Copying such material can itself be an offence.</li>' +
  '<li><strong>Report it to YouTube</strong> with the Report option on the video or channel, and to your national hotline for illegal content online.</li>' +
  '<li><strong>In the UK</strong> that means: child sexual abuse material to the Internet Watch Foundation (' + out('https://report.iwf.org.uk/', 'report.iwf.org.uk') + '), and grooming or sexual approaches to a child to CEOP (' + out('https://www.ceop.police.uk/Safety-Centre/', 'ceop.police.uk') + ').</li>' +
  '<li><strong>If someone is in immediate danger, call 999.</strong> Outside the UK, call your local emergency number and use your country\'s reporting hotline.</li>' +
  '<li>Then list the entry so that it is hidden, and tell the owner that you made a report. Do not describe the content in the note.</li></ol></div>' +
  '<h2 id="wellbeing">Looking after yourself</h2><ul><li><strong>Skip freely.</strong> You never have to review a report you would rather not open, and you do not have to say why.</li>' +
  '<li><strong>You never have to watch to the end.</strong> Watch enough to decide, with the sound low if that helps, and stop.</li>' +
  '<li><strong>Take breaks.</strong> Short sessions are better than long ones. Stop when something stays with you.</li>' +
  '<li>Some categories are harder than others. It is fine to leave those to other reviewers.</li>' +
  '<li>You are a volunteer. You can step back for a while, or for good, at any time: tell the owner so that the queue is covered.</li>' +
  '<li>If something you saw keeps troubling you, talk to someone you trust or to your doctor. This project cannot offer counselling, and says so plainly.</li></ul>' +
  '<h2 id="suspension">Suspension and appeal</h2><ul><li>The owner can pause (suspend) a reviewer\'s account. Accounts are not deleted. The sign-in then stops working; past decisions stay in the log and may be reviewed or undone.</li>' +
  '<li>Reasons for suspension: breaking the <a href="/code-of-conduct">code of conduct</a>, repeated decisions against this handbook, sharing what is in the queue, or deciding where there was a conflict of interest that was not declared.</li>' +
  '<li>The owner tells you the reason, through the contact detail you gave when you applied. That detail is kept while the account is active and only the owner can see it; it is removed 90 days after the account is paused, or sooner if you ask. The reason for the pause is kept. If you gave none, there is no way to tell you, which is a known gap.</li>' +
  '<li>To appeal, reply to the owner by the same route and say what you think was misunderstood. ' + 'You can also write to ' + contactHtml(c.env) + '. ' + 'The owner decides, and says why.</li></ul>' +
  next([['/guidelines', 'Guidelines'], ['/code-of-conduct', 'Code of conduct'], ['/apply', 'Become a reviewer']]),
  { here: '/moderators/handbook', desc: 'The GuardianSupportBlock reviewer handbook: examples for every category, the channel rule, evidence, illegal content, wellbeing, and suspension.' });
}

const conduct = (c) => shell(c, 'Code of conduct', '<p class="lead">For everyone who takes part: reviewers, contributors, and anyone who writes to the project.</p>' +
  '<h2 id="first">Children\'s safety comes first</h2><ul><li>Decisions and discussions are about what a young child would see or hear, not about personal taste.</li>' +
  '<li>Never include a child\'s name, picture or details anywhere: not in a report, an appeal, an issue or a message.</li></ul>' +
  '<h2 id="people">How we treat people</h2><ul><li>Be kind, patient and constructive, and assume good faith.</li>' +
  '<li>A label describes a video or a channel\'s videos. It is never a statement about what a creator is like. Do not name and shame, and do not encourage anyone to contact a creator about a listing.</li>' +
  '<li>No harassment, insults, threats or personal attacks, in any place where the project is discussed.</li>' +
  '<li>No discrimination: a creator\'s or a person\'s race, religion, nationality, sex, sexuality, disability, age or politics is never a reason for anything here.</li></ul>' +
  '<h2 id="reviewers">For reviewers as well</h2><ul><li>Follow the <a href="/guidelines">guidelines</a> and the <a href="/moderators/handbook">handbook</a>, and say no when in doubt.</li>' +
  '<li>What you see in the queue is private. Do not share it or talk about it outside the reviewer pages.</li>' +
  '<li>Declare a conflict of interest and skip the report.</li><li>Keep your GitHub account secure (turn on two-factor sign-in) and never share it.</li></ul>' +
  '<h2 id="contributors">For contributors as well</h2><ul><li>Report security problems <a href="/security">privately</a>, not in public.</li>' +
  '<li>Do not add tracking, advertising or anything that sends more from a family\'s TV than the <a href="/privacy">privacy page</a> says.</li></ul>' +
  '<h2 id="enforce">When this is broken</h2><p>The owner may remove content, undo decisions, and pause (suspend) a reviewer\'s account. Accounts are paused, not deleted, so that the record of past decisions stays whole. The <a href="/moderators/handbook#suspension">handbook</a> says how suspension and appeal work. ' +
  'To raise a concern about someone\'s conduct, write to ' + contactHtml(c.env) + '.' + '</p>' +
  next([['/moderators/handbook', 'Reviewer handbook'], ['/about', 'About']]),
  { here: '/code-of-conduct', desc: 'The GuardianSupportBlock code of conduct for reviewers, contributors and everyone who takes part.' });

const sponsorPage = (c) => shell(c, 'Sponsor', sponsorMain({ env: c.env, esc, out, sourceUrl: sourceOf(c.env) }) +
  next([['/about', 'About'], ['/transparency', 'Transparency']]),
  { here: '/sponsor', heading: false, desc: 'How to support GuardianSupportBlock: what it costs to run, what giving does and does not do, and other ways to help.' });

const NOINDEX = 'A page for reviewers of the GuardianSupportBlock shared list.';
const moderatePage = (c) => shell(c, 'Reviewing', moderateMain(c.me, fallbackOn(c.env)), { heading: false, script: '/assets/moderate.js', cache: 'no-store', kind: 'mod', here: '/moderate', frames: true, noindex: true, desc: NOINDEX });
const applyPage = (c) => shell(c, 'Become a reviewer', APPLY_MAIN, { script: '/assets/accounts.js', kind: 'mod', here: '/apply',
  desc: 'Apply to become a volunteer reviewer of the GuardianSupportBlock shared list: what a reviewer does, the code of conduct and the request form.' });
const accountPage = (c) => shell(c, 'My reviewer profile', ACCOUNT_MAIN, { script: '/assets/accounts.js', kind: 'mod', cache: 'no-store', here: '/moderate/account', noindex: true, desc: NOINDEX });
async function notesPage(c) {
  if (!c.me) return shell(c, 'Notifications', NOTES_SIGNED_OUT, { kind: 'mod', cache: 'no-store', here: '/moderate/notifications', noindex: true, desc: NOINDEX });
  const w = await who(c.request, c.env, c.now);
  const out = await feed(c.env, identity(w), c.now, { fresh: true });
  c.me.unread = out.unread;
  return shell(c, 'Notifications', notesMain(out, c.me), { script: '/assets/notifications.js', kind: 'mod', cache: 'no-store', here: '/moderate/notifications', noindex: true, desc: NOINDEX });
}
async function incidentsPage(c) {
  const kind = { kind: 'mod', cache: 'no-store', here: '/moderate/incidents', noindex: true, desc: NOINDEX };
  if (!c.me || c.me.role !== 'owner') return shell(c, 'Status notes', INCIDENTS_SIGNED_OUT, kind);
  return shell(c, 'Status notes', incidentsMain({ esc, london }, await incidentRows(c.env, 50)), { ...kind, script: '/assets/incidents.js' });
}
async function usagePage(c) {
  const kind = { kind: 'mod', cache: 'no-store', here: '/moderate/usage', noindex: true, desc: NOINDEX };
  if (!c.me || c.me.role !== 'owner') return shell(c, 'App usage', USAGE_SIGNED_OUT, kind);
  const [u, s, d] = await Promise.all([usageData(c.env, c.now).catch(() => null), serviceData(c.env, c.now), downloads(c.env, c.now)]);
  return shell(c, 'App usage', usageMain({ esc, bar }, u, s, d), kind);
}
const moderatorsPage = (c) => shell(c, 'Reviewers', MODERATORS_MAIN, { script: '/assets/accounts.js', kind: 'mod', cache: 'no-store', here: '/moderate/moderators', noindex: true, desc: NOINDEX });

// Full pages for a wrong address and for a fault. The worker serves them to browsers; scripts get JSON.
const HELP = '<ul><li><a href="/">Home</a></li><li><a href="/how-it-works">How it works</a></li><li><a href="/faq">Questions and answers</a></li><li><a href="/api-docs">For developers</a></li></ul>';
export const notFoundPage = async (env, request) => shell({ env: env || {}, origin: '', me: await headerMe(request, env || {}, Date.now()) }, 'Page not found',
  '<p class="lead">There is no page at this address. The link may be mistyped.</p><p>Try one of these:</p>' + HELP,
  { cache: 'no-store', status: 404, noindex: true, desc: 'There is no page at this address.' });
export const errorPage = async (env, request) => shell({ env: env || {}, origin: '', me: await headerMe(request, env || {}, Date.now()) }, 'Something went wrong',
  '<p class="lead">The service hit a fault while making this page. It is not something you did.</p><p>Please try again in a minute. Your device is not affected: it keeps the list it already has. The <a href="/status">status page</a> shows whether the service is answering.</p>' + HELP,
  { cache: 'no-store', status: 500, noindex: true, desc: 'The service hit a fault while making this page.' });

const confirmed = async (env) => (await env.DB.prepare(
  "SELECT type, id, category, evidence, ts FROM labels WHERE state = 'published' ORDER BY ts DESC, id").all()).results;
const evidenceOf = (t) => { try { const v = JSON.parse(t || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const date = (ts) => new Date(ts).toISOString().slice(0, 10);

async function browse(c) {
  const env = c.env, rows = await confirmed(env);
  const body = rows.map((r) => '<tr><td>' + esc(r.type) + '</td><td><code>' + esc(r.id) + '</code></td><td>' + esc(CATEGORY_NAMES[r.category] || r.category) + '</td><td>' +
    evidenceOf(r.evidence).map((v) => '<code>' + esc(v) + '</code>').join(' ') + '</td><td>' + esc(date(r.ts)) + '</td><td>' +
    (env.PUBLIC_DISPUTES === '1' ? '<a href="/appeal?type=' + encodeURIComponent(r.type) + '&amp;id=' + encodeURIComponent(r.id) + '">Appeal</a>' : '') + '</td></tr>').join('');
  return shell(c, 'Browse the list', '<p class="lead">' + plural(rows.length, 'entry', 'entries') + ' on the shared list. <a href="/v1/dumps/labels.json">Download as JSON</a>.</p><p>' + MEANING + '</p>' +
    '<div class="scroll"><table class="data"><caption class="sr">Entries on the shared list</caption><thead><tr><th scope="col">Type</th><th scope="col">ID</th><th scope="col">Category</th><th scope="col">Evidence videos</th><th scope="col">Reviewed</th><th scope="col"><span class="sr">Appeal</span></th></tr></thead>' +
    '<tbody>' + body + '</tbody></table></div>', { here: '/browse', desc: 'Every entry on the GuardianSupportBlock shared list, with its category and the date it was reviewed.' });
}

// Confirmed labels and tombstones (ID and date only). Never reports, hashes, rejections or reasons.
async function dump(env, now) {
  const labels = (await confirmed(env)).map((r) => ({ type: r.type, id: r.id, category: r.category, evidence: evidenceOf(r.evidence), reviewed: date(r.ts) }));
  const removed = (await env.DB.prepare("SELECT type, id, removed_ts FROM labels WHERE state <> 'published' AND removed_ts IS NOT NULL ORDER BY removed_ts DESC").all())
    .results.map((r) => ({ type: r.type, id: r.id, removed: date(r.removed_ts) }));
  return json({ schema: 1, generated: now, licence: 'CC BY-SA 4.0', attribution: 'GuardianSupportBlock contributors', labels, removed },
    200, { 'cache-control': 'public, max-age=600', ...CORS });
}

export async function page(env, path, now, origin, ctx, request) {
  const art = path.match(/^\/assets\/i\/([a-z]+)\.webp$/), bytes = art && picture(art[1]);
  if (bytes) return new Response(bytes, { headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=86400' } });
  if (path === '/assets/i/LICENSE.txt') return text(PICTURE_LICENCE, 'text/plain', 'public, max-age=86400');
  if (path === '/assets/style.css') return text(STYLE + MODERATE_STYLE + ACCOUNTS_STYLE + NOTES_STYLE + DOCS_STYLE + STATUS_STYLE + USAGE_STYLE, 'text/css', 'no-cache');
  if (path === '/assets/site.js') return text(SITE_JS, 'text/javascript');
  if (path === '/assets/accounts.js') return text(ACCOUNTS_JS, 'text/javascript', 'no-cache');
  if (path === '/assets/continue.js') return text(CONTINUE_JS, 'text/javascript');
  if (path === '/assets/notifications.js') return text(NOTES_JS, 'text/javascript', 'no-cache');
  if (path === '/assets/incidents.js') return text(INCIDENTS_JS, 'text/javascript', 'no-cache');
  if (path === '/assets/dispute.js') return text(DISPUTE_JS, 'text/javascript');
  if (path === '/assets/moderate.js') return text(MODERATE_JS, 'text/javascript', 'no-cache');
  // The footer of every page names the service version, when the service reports one.
  serviceVersion = clean(VERSION_INFO.service);
  // Who is signed in (from the session cookie), so every page can show the account menu in its first answer.
  const c = { env, origin, now, ctx, request, me: await headerMe(request, env, now) };
  if (path === '/') return home(c);
  if (path === '/how-it-works') return howItWorks(c);
  if (path === '/faq') return faq(c);
  if (path === '/about') return about(c);
  if (path === '/guidelines') return guidelines(c);
  if (path === '/appeal') return appeal(c);
  if (path === '/transparency') return transparencyPage(c);
  if (path === '/stats') return stats(c);
  if (path === '/data') return data(c);
  if (path === '/privacy') return privacy(c);
  if (path === '/security') return security(c);
  if (path === '/sponsor') return sponsorPage(c);
  if (path === '/status') return statusPage(c);
  if (path === '/api-docs') return apiDocs(c);
  if (path === '/api-docs/reference') return referencePage(c);
  if (path === '/api-docs/types') return typesPage(c);
  if (path === '/api-docs/changelog') return changelogPage(c);
  if (path === '/api-docs/self-host') return selfHostPage(c);
  if (path === '/moderators/handbook') return handbook(c);
  if (path === '/code-of-conduct') return conduct(c);
  if (path === '/moderate') return moderatePage(c);
  if (path === '/apply') return applyPage(c);
  if (path === '/moderate/account') return accountPage(c);
  if (path === '/moderate/moderators') return moderatorsPage(c);
  if (path === '/moderate/incidents') return incidentsPage(c);
  if (path === '/moderate/usage') return usagePage(c);
  if (path === '/moderate/notifications') return notesPage(c);
  if (env.PUBLIC_BROWSE === '1') {
    if (path === '/browse') return browse(c);
    if (path === '/v1/dumps/labels.json') return dump(env, now);
  }
  return null;
}
