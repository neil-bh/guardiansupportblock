// SPDX-License-Identifier: AGPL-3.0-only
// The developer pages beyond the main guide: the reference (drawn from the OpenAPI description, so it cannot drift from it),
// the types, the changelog, and running your own copy. No scripts; every value is escaped where it is shown.
import { CATEGORIES, CATEGORY_NAMES } from './common.mjs';
import { REASONS, REASONS_FOR } from './public.mjs';
import { CHANGELOG } from './changelog.mjs';

// The strip of links shown at the top of every developer page.
export const DOCS_PAGES = [['/api-docs', 'Guide'], ['/api-docs/reference', 'Reference'], ['/api-docs/types', 'Types'], ['/api-docs/self-host', 'Run your own'],
  ['/api-docs/changelog', 'Changelog'], ['/status', 'Status']];
export const docsNav = (here) => '<nav class="docs-nav" aria-label="Developer pages">' + DOCS_PAGES.map(([h, n]) =>
  '<a href="' + h + '"' + (h === here ? ' aria-current="page"' : '') + '>' + n + '</a>').join('') + '<a href="/api-docs#contribute">Contributing</a></nav>';

// `code` spans in the descriptions the OpenAPI document carries: escaped first, then the backticks made into <code>.
const words = (esc, t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>');

// A short name for the shape of a schema: "string", "integer or null", "array of Entry", "one of a, b".
export function shape(s) {
  if (!s || typeof s !== 'object') return 'any';
  if (s.$ref) return String(s.$ref).split('/').pop();
  if (s.const !== undefined) return JSON.stringify(s.const);
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join(' | ');
  if (Array.isArray(s.type)) return s.type.join(' or ');
  if (s.type === 'array') return 'array of ' + shape(s.items);
  if (s.allOf) return s.allOf.map(shape).join(' + ');
  if (s.oneOf || s.anyOf) return (s.oneOf || s.anyOf).map(shape).join(' or ');
  if (s.type === 'object' && s.additionalProperties && typeof s.additionalProperties === 'object') return 'map of ' + shape(s.additionalProperties);
  return s.type || 'any';
}

// The same short name, with each schema's name made a link to its entry in the Schemas section of the reference page.
export function shapeHtml(h, s) {
  const go = (x) => shapeHtml(h, x);
  if (!s || typeof s !== 'object') return 'any';
  if (s.$ref) { const n = String(s.$ref).split('/').pop(); return '<a href="#schema-' + h.esc(n) + '">' + h.esc(n) + '</a>'; }
  if (s.type === 'array') return 'array of ' + go(s.items);
  if (s.allOf) return s.allOf.map(go).join(' + ');
  if (s.oneOf || s.anyOf) return (s.oneOf || s.anyOf).map(go).join(' or ');
  if (s.type === 'object' && s.additionalProperties && typeof s.additionalProperties === 'object') return 'map of ' + go(s.additionalProperties);
  return h.esc(shape(s));
}

function props(h, schema) {
  const own = schema && schema.properties;
  if (!own) return '';
  const need = new Set(schema.required || []);
  return '<div class="scroll"><table class="data"><thead><tr><th scope="col">Field</th><th scope="col">Type</th><th scope="col">What it is</th></tr></thead><tbody>' +
    Object.keys(own).map((k) => '<tr><th scope="row"><code>' + h.esc(k) + (need.has(k) ? '' : '?') + '</code></th><td>' + shapeHtml(h, own[k]) + '</td><td>' + words(h.esc, own[k].description || '') + '</td></tr>').join('') +
    '</tbody></table></div>';
}

// Split at `sep`, but not inside brackets or backticks.
function splitTop(text, sep) {
  const out = [];
  let depth = 0, tick = false, from = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '`') tick = !tick;
    else if (!tick && ch === '(') depth++;
    else if (!tick && ch === ')') depth = Math.max(0, depth - 1);
    else if (!tick && depth === 0 && ch === sep) { out.push(text.slice(from, i)); from = i + 1; }
  }
  out.push(text.slice(from));
  return out.map((x) => x.trim()).filter(Boolean);
}

// A description as short paragraphs: sentences are grouped into paragraphs of about three lines, and a long sentence that is a
// list ("Limits: a; b; c.") becomes bullets. The words are the description's own.
export function paras(esc, text) {
  if (!text) return '';
  const out = [];
  let cur = '';
  const flush = () => { if (cur) out.push('<p>' + words(esc, cur) + '</p>'); cur = ''; };
  for (const sentence of String(text).split(/(?<=[.!?])\s+(?=[A-Z`"])/)) {
    const colon = sentence.indexOf(': ');
    const items = sentence.length > 220 && colon > 0 && colon < 200 ? splitTop(sentence.slice(colon + 2).replace(/\.$/, ''), ';') : [];
    if (items.length >= 3) {
      flush();
      out.push('<p>' + words(esc, sentence.slice(0, colon + 1)) + '</p><ul>' + items.map((i) => '<li>' + words(esc, i) + '</li>').join('') + '</ul>');
    } else if (cur && cur.length + sentence.length > 210) { flush(); cur = sentence; } else cur = cur ? cur + ' ' + sentence : sentence;
  }
  flush();
  return out.join('');
}

// ---- examples: drawn from the `example` / `examples` values of the OpenAPI document, nothing else ----
const quote = (t) => "'" + String(t).replace(/'/g, "'\\''") + "'";
const code = (h, text, label) => '<pre tabindex="0"' + (label ? ' aria-label="' + h.esc(label) + '"' : '') + '><code>' + h.esc(text) + '</code></pre>';
const bodyOf = (op) => { const m = op.requestBody && op.requestBody.content && op.requestBody.content['application/json']; return m || null; };

// Each example request as a curl command: [{ label, text }].
export function requestExamples(origin, path, verb, op) {
  const url = origin + path;
  if (verb === 'get') {
    const q = (op.parameters || []).filter((p) => p.in === 'query' && p.required && p.example !== undefined);
    const query = q.length ? '?' + q.map((p) => encodeURIComponent(p.name) + '=' + encodeURIComponent(p.example)).join('&') : '';
    return [{ label: '', text: 'curl -s ' + url + query }];
  }
  const m = bodyOf(op);
  if (!m) return [];
  const list = m.examples ? Object.values(m.examples).map((e) => ({ label: e.summary || '', value: e.value })) : m.example !== undefined ? [{ label: '', value: m.example }] : [];
  return list.map((e) => ({ label: e.label, value: e.value,
    text: 'curl -s -X POST ' + url + " \\\n  -H 'content-type: application/json' \\\n  -d " + quote(JSON.stringify(e.value, null, 2)) }));
}

// The first successful answer that carries an example: { status, type, text, value } or null.
export function responseExample(op) {
  for (const status of Object.keys(op.responses || {})) {
    if (!/^2/.test(status)) continue;
    const content = op.responses[status].content || {};
    for (const type of Object.keys(content)) {
      const ex = content[type].example;
      if (ex !== undefined) return { status, type, value: ex, text: typeof ex === 'string' ? ex : JSON.stringify(ex, null, 2) };
    }
  }
  return null;
}

// The reference: every path and method of the OpenAPI document, then the schemas. A field marked ? is optional.
export function referenceMain(h, doc) {
  const origin = (doc.servers && doc.servers[0] && doc.servers[0].url) || '';
  const out = ['<p class="lead">Every public endpoint, drawn from <a href="/openapi.json">the OpenAPI description</a> the service itself serves, so the two always agree.</p>' +
    '<ul class="lead-list"><li>A field marked <code>?</code> is optional.</li><li>Each endpoint has an example request and an example response.</li><li>The guide has worked examples in three languages.</li></ul>'];
  const paths = doc.paths || {};
  const groups = {};
  for (const path of Object.keys(paths)) for (const verb of Object.keys(paths[path])) {
    const op = paths[path][verb], tag = (op.tags && op.tags[0]) || 'Other';
    (groups[tag] = groups[tag] || []).push([path, verb, op]);
  }
  const order = (doc.tags || []).map((t) => t.name).filter((n) => groups[n]).concat(Object.keys(groups).filter((n) => !(doc.tags || []).some((t) => t.name === n)));
  const schemas = (doc.components && doc.components.schemas) || {};
  const idOf = (verb, path, op) => op.operationId || verb.toUpperCase() + path;
  // The contents: the topics, and under each the endpoints or schemas. The inner lists show only beside the page (see DOCS_STYLE).
  out.push('<nav class="toc" aria-label="On this page"><h2>On this page</h2><ol>' + order.map((t) => '<li><a href="#tag-' + h.esc(t.toLowerCase()) + '">' + h.esc(t) + '</a><ol>' +
    groups[t].map(([path, verb, op]) => '<li><a href="#' + h.esc(idOf(verb, path, op)) + '"><span class="verb' + (verb === 'post' ? ' post' : '') + '">' + h.esc(verb.toUpperCase()) + '</span> ' + h.esc(path) + '</a></li>').join('') + '</ol></li>').join('') +
    '<li><a href="#schemas">Schemas</a><ol>' + Object.keys(schemas).map((n) => '<li><a href="#schema-' + h.esc(n) + '">' + h.esc(n) + '</a></li>').join('') + '</ol></li></ol></nav>');
  for (const tag of order) {
    out.push('<h2 id="tag-' + h.esc(tag.toLowerCase()) + '">' + h.esc(tag) + '</h2>');
    for (const [path, verb, op] of groups[tag]) {
      const V = verb.toUpperCase();
      let body = '<p>' + words(h.esc, op.summary || '') + '</p>' + paras(h.esc, op.description);
      if (op.parameters && op.parameters.length) {
        body += '<h4>Parameters</h4><ul>' + op.parameters.map((p) => '<li><code>' + h.esc(p.name) + (p.required ? '' : '?') + '</code> (' + h.esc(p.in) + ', ' + shapeHtml(h, p.schema) + ')' +
          (p.description ? ': ' + words(h.esc, p.description) : '') + '</li>').join('') + '</ul>';
      }
      const sent = bodyOf(op);
      if (sent) body += '<h4>Request body</h4><p>JSON: ' + shapeHtml(h, sent.schema) + '.</p>' + (sent.schema && sent.schema.properties ? props(h, sent.schema) : '');
      body += '<h4>Answers</h4><ul>' + Object.keys(op.responses || {}).map((c) => {
        const r = op.responses[c], media = r.content && Object.keys(r.content)[0], sch = media && r.content[media].schema;
        return '<li><code>' + h.esc(c) + '</code> ' + words(h.esc, r.description || '') + (sch ? ' <span class="note">(' + shapeHtml(h, sch) + ')</span>' : '') + '</li>';
      }).join('') + '</ul>';
      const reqs = requestExamples(origin, path, verb, op);
      if (reqs.length) {
        body += '<h4>Example request</h4>' + (reqs.length === 1 ? code(h, reqs[0].text, 'Example request') :
          reqs.map((r, i) => '<details class="ex"' + (i === 0 ? ' open' : '') + '><summary>' + h.esc(r.label || 'Example ' + (i + 1)) + '</summary>' + code(h, r.text) + '</details>').join(''));
      }
      const res = responseExample(op);
      if (res) body += '<h4>Example response</h4><p class="note">Status <code>' + h.esc(res.status) + '</code>, <code>' + h.esc(res.type) + '</code>.</p>' + code(h, res.text, 'Example response');
      out.push('<section class="endpoint" id="' + h.esc(idOf(verb, path, op)) + '"><h3><span class="verb' + (V === 'POST' ? ' post' : '') + '">' + h.esc(V) + '</span><code>' + h.esc(path) + '</code></h3>' + body + '</section>');
    }
  }
  out.push('<h2 id="schemas">Schemas</h2><p>The shape of each body the endpoints above send or answer with.</p>');
  for (const name of Object.keys(schemas)) {
    const s = schemas[name];
    out.push('<section class="endpoint" id="schema-' + h.esc(name) + '"><h3><code>' + h.esc(name) + '</code></h3>' + paras(h.esc, s.description) +
      (s.properties ? props(h, s) : '<p>' + shapeHtml(h, s) + '</p>') + '</section>');
  }
  return out.join('');
}

// Categories, reason codes, identifiers and the like, each in one place.
export function typesMain(h) {
  const row = (k, v) => '<tr><th scope="row"><code>' + h.esc(k) + '</code></th><td>' + h.esc(v) + '</td></tr>';
  const table = (cap, head, rows) => '<div class="scroll"><table class="data"><caption>' + cap + '</caption><thead><tr><th scope="col">' + head[0] + '</th><th scope="col">' + head[1] + '</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  return '<p class="lead">The fixed values and formats the API uses. They do not change within v1.</p>' +
    '<h2 id="ids">Identifiers</h2>' + table('Identifier formats', ['Name', 'Format'], [
      row('channel', 'UC followed by 22 characters from A-Z a-z 0-9 _ -'), row('video', '11 characters from A-Z a-z 0-9 _ -'),
      row('user (install code)', '32 lower-case hex characters, made by the client at random once'), row('backup id', '64 lower-case hex characters derived by the client'),
      row('sha256', '64 lower-case hex characters'), row('times', 'Unix milliseconds in UTC, unless a field says ISO 8601')]) +
    '<h2 id="categories">Categories</h2>' + table('Categories', ['Code', 'Name shown to parents'], CATEGORIES.map((k) => row(k, CATEGORY_NAMES[k]))) +
    '<h2 id="reasons">Reason codes</h2><p>Given when a report is turned down, an entry is taken off the list or an appeal is decided.</p>' +
    table('Reason codes', ['Code', 'Meaning'], Object.keys(REASONS).map((k) => row(k, REASONS[k]))) +
    '<p>Which codes go with which decision:</p><ul>' + Object.keys(REASONS_FOR).map((a) => '<li><strong>' + h.esc(a) + '</strong>: ' + REASONS_FOR[a].map((r) => '<code>' + h.esc(r) + '</code>').join(', ') + '</li>').join('') + '</ul>' +
    '<h2 id="states">States</h2>' + table('States', ['Where', 'Values'], [row('appeal', 'open, upheld, dismissed'), row('component status', 'up, degraded, down, no data'),
      row('incident', 'investigating, identified, monitoring, resolved')]) +
    '<h2 id="errors">Errors</h2><p>Every error is <code>{"error":"fixed string"}</code>.</p><p>Every status, string and what to do about it is in the <a href="/api-docs#errors">Errors table in the guide</a>. The strings for each endpoint are in the <a href="/api-docs/reference">reference</a>.</p>' +
    '<p class="note">The schemas of every response are in the <a href="/api-docs/reference#schemas">reference</a>.</p>';
}

export function changelogMain(h) {
  return '<p class="lead">What changed in the service and its API. The API is <code>v1</code> and additive: a field may be added, and nothing is removed or changes meaning.</p>' +
    CHANGELOG.map((r) => '<h2 id="v-' + h.esc(r.version.toLowerCase()) + '">' + h.esc(r.version) + '</h2><p>' + h.esc(r.note) + '</p><ul>' + r.items.map((i) => '<li>' + h.esc(i) + '</li>').join('') + '</ul>').join('') +
    '<p>The same list is <code>CHANGELOG.md</code> in the ' + h.out(h.sourceUrl, 'repository') + '.</p>';
}

// Running a copy: the short version, the rules a public copy keeps, and where the long guides are. No list of copies is kept.
export function selfHostMain(h) {
  return '<p class="lead">The service is one Cloudflare Worker and two D1 databases, and it fits the free plan. Anyone may run a copy.</p>' +
    '<h2 id="why">Download the list, or run a copy</h2><ul><li>Most apps need only the <a href="/data">list file</a>: download it, check its SHA-256, and serve it yourself. That uses nothing of ours.</li>' +
    '<li>Run a whole copy if you want your own reviewers, your own reports and your own decisions.</li></ul>' +
    '<h2 id="steps">The steps in short</h2><ol><li>Clone the ' + h.out(h.sourceUrl, 'repository') + ' and copy <code>wrangler.example.toml</code> to <code>wrangler.toml</code>.</li>' +
    '<li>Run <code>tools/pool-dev</code> to try it on your own machine first.</li>' +
    '<li>Run <code>tools/pool-deploy</code>: it makes the databases, applies <code>schema.sql</code> and each migration once, and deploys the Worker.</li>' +
    '<li>Set <code>OPERATOR</code>, <code>CONTACT</code> and <code>SOURCE_URL</code> so that your copy never speaks in someone else\'s name, and set up GitHub sign-in for reviewers.</li>' +
    '<li>Add an outside monitor (a free plan at any uptime service is enough) pointed at <code>/api/v1/status</code>, and set <code>EXTERNAL_STATUS_URL</code> to its public page if it has one.</li></ol>' +
    '<p>The long guides are <code>docs/SELF-HOSTING.md</code> (set-up, variables, free-plan limits) and <code>docs/OPERATIONS.md</code> (deploy checks, roll-back, backups, quotas) in the repository.</p>' +
    '<h2 id="rules">Rules for a copy that other people use</h2><ul>' +
    '<li><strong>Say who runs it</strong> and how to reach them, and do not use the name or mark of this service as if it were this one.</li>' +
    '<li><strong>No tracking and no advertising.</strong> No family, device or visitor may be followed. The app\'s anonymous counts are totals only: tell people about them, honour the off switch, and use them for nothing but improving the app.</li>' +
    '<li><strong>Link to the source.</strong> The licence is AGPL-3.0-only: offer the code of what you run, changes included, to the people who use it.</li>' +
    '<li><strong>Keep the same promises</strong> or state yours plainly: a person decides every entry, and entries are removable.</li>' +
    '<li><strong>Credit the list</strong> as CC BY-SA 4.0 asks, and share what you make from it the same way.</li>' +
    '<li><strong>Say when it is down.</strong> Keep a status page, and tell people if you stop running it.</li></ul>' +
    '<p>This site keeps no list of other copies and does not vouch for any.</p>' +
    '<h2 id="trouble">When something goes wrong</h2><ul><li>A deploy that stops before it changes anything is working as intended: read its message, it names the problem.</li>' +
    '<li>A migration that stopped part-way, a roll-back and a restore from backup are covered in <code>docs/OPERATIONS.md</code>.</li>' +
    '<li>Python\'s default script agent is refused by some hosts: send a <code>User-Agent</code> that names your client.</li></ul>' +
    '<h2 id="mirrors">Source and mirrors</h2><p>The code is at ' + h.out(h.sourceUrl, h.sourceUrl) + '. A mirror is welcome: keep the licence file and the history.</p>';
}

export const DOCS_STYLE = String.raw`
/* developer pages (outside the shared base) */
/* the opening line is an intro, not a headline: body size, muted */
.docs-nav ~ .lead { font-size: 1rem; line-height: 1.6; color: var(--muted); max-width: 46rem; margin: 0 0 var(--sp-4); }
/* tab strip: pills with a clear current state */
.docs-nav { display: flex; flex-wrap: wrap; gap: .4rem; margin: .9rem 0 1.2rem; padding: 0 0 .9rem; border-bottom: 1px solid var(--border); }
.docs-nav a { display: inline-flex; align-items: center; min-height: 2.75rem; padding: 0 1rem; border: 1px solid var(--border); border-radius: 999px; background: var(--surface); color: var(--text); font-weight: 600; font-size: .95rem; text-decoration: none; }
.docs-nav a:hover { border-color: var(--accent); background: var(--accent-tint); }
.docs-nav a:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.docs-nav a[aria-current="page"] { background: var(--accent); border-color: var(--accent); color: var(--on-accent); text-decoration: none; }
/* who this is for: equal cards */
.audience { display: grid; gap: .7rem; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); padding: 0; margin: 1rem 0; list-style: none; }
.audience li { margin: 0; padding: .85rem 1rem; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); font-size: .95rem; line-height: 1.5; }
.audience strong { display: block; margin-bottom: .15rem; font-size: 1rem; }
/* contents */
.docs-nav ~ .toc { padding: .9rem 1.2rem; border-color: var(--border); background: var(--accent-tint); }
.docs-nav ~ .toc h2 { margin: 0 0 .4rem; font-size: .85rem; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.docs-nav ~ .toc ol { columns: 2; column-gap: 2rem; }
.docs-nav ~ .toc li::marker { color: var(--muted); }
/* the guide's sections: a quiet rule above each heading */
.docs-nav ~ h2 { margin-top: 2.6rem; padding-top: 1.2rem; border-top: 1px solid var(--border); font-size: 1.45rem; }
/* quick start facts as a card */
.docs-nav ~ .kv { margin: .8rem 0 1rem; padding: .3rem 1.1rem; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); }
.docs-nav ~ .kv dt:first-child, .docs-nav ~ .kv dt:first-child + dd { border-top: 0; }
/* code blocks */
.docs-nav ~ pre, .docs-nav ~ .endpoint pre, .docs-nav ~ .ex pre { border: 1px solid var(--border); border-left: 3px solid var(--accent); border-radius: var(--radius); background: var(--raised); font: .9rem/1.55 ui-monospace, "Cascadia Mono", "SF Mono", Consolas, monospace; }
.docs-nav ~ pre:focus-visible, .docs-nav ~ .endpoint pre:focus-visible, .docs-nav ~ .ex pre:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
/* the three language examples read as one card with a labelled header each */
.docs-nav ~ .ex { margin: .6rem 0; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); overflow: hidden; }
.docs-nav ~ .ex > summary { display: flex; align-items: center; padding: 0 1rem; background: var(--raised); font-size: .85rem; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.docs-nav ~ .ex[open] > summary { border-bottom: 1px solid var(--border); color: var(--text); }
.docs-nav ~ .ex > summary:focus-visible { outline: 3px solid var(--accent); outline-offset: -3px; }
.docs-nav ~ .ex pre { margin: 0; border: 0; border-radius: 0; background: var(--surface); }
/* endpoint cards */
.docs-nav ~ .endpoint { margin: 1.2rem 0; padding: 0 1.2rem 1rem; border-color: var(--border); overflow: hidden; }
.docs-nav ~ .endpoint > h3 { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .6rem; margin: 0 -1.2rem .8rem; padding: .7rem 1.2rem; border-bottom: 1px solid var(--border); background: var(--raised); font-size: 1.05rem; }
.docs-nav ~ .endpoint > h3 code { padding: 0; background: none; font-size: 1.05rem; font-weight: 650; }
.docs-nav ~ .endpoint > h3 .verb { margin: 0; }
.docs-nav ~ .endpoint h4 { margin: 1rem 0 .25rem; font-size: .8rem; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
/* tables */
.docs-nav ~ .scroll { margin: .8rem 0; border: 1px solid var(--border); border-radius: var(--radius); overflow-x: auto; background: var(--surface); }
.docs-nav ~ .scroll:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.docs-nav ~ .endpoint .scroll { margin: .5rem 0; border: 1px solid var(--border); border-radius: var(--radius); overflow-x: auto; }
table.data tbody tr:nth-child(even) { background: color-mix(in srgb, var(--accent) 4%, var(--surface)); }
table.data tbody tr:hover { background: var(--accent-tint); }
table.data tbody th, table.data tbody td { border-top: 1px solid var(--border); vertical-align: top; text-align: left; }
table.data td.n, table.data th.n { text-align: right; }
table.data thead th { text-align: left; background: var(--raised); }
table.data thead th.n { text-align: right; }
table.data caption { padding: .6rem .6rem .4rem; }
/* callouts */
.callout { margin: 1rem 0; padding: .7rem 1rem; border: 1px solid var(--border); border-left: 4px solid var(--accent); border-radius: 0 var(--radius) var(--radius) 0; background: var(--accent-tint); }
.docs-nav ~ ul, .docs-nav ~ ol { line-height: 1.6; }
.docs-nav ~ ul li, .docs-nav ~ .endpoint li { margin: .3rem 0; }
.docs-nav ~ .next { margin-top: 2.4rem; padding-top: 1rem; border-top: 1px solid var(--border); }
/* examples inside an endpoint card: the same labelled-card look as the guide's */
.docs-nav ~ .endpoint .ex { margin: .5rem 0; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); overflow: hidden; }
.docs-nav ~ .endpoint .ex > summary { display: flex; align-items: center; min-height: 2.5rem; padding: 0 1rem; background: var(--raised); font-size: .85rem; letter-spacing: .04em; color: var(--muted); cursor: pointer; }
.docs-nav ~ .endpoint .ex[open] > summary { border-bottom: 1px solid var(--border); color: var(--text); }
.docs-nav ~ .endpoint .ex > summary:focus-visible { outline: 3px solid var(--accent); outline-offset: -3px; }
.docs-nav ~ .endpoint .ex pre { margin: 0; border: 0; border-radius: 0; background: var(--surface); }
.docs-nav ~ .endpoint p.note { margin: .1rem 0 .4rem; }
.docs-nav ~ .endpoint p { margin: .5rem 0; max-width: 62ch; }
.docs-nav ~ .endpoint > p:first-of-type { font-weight: 600; }
.docs-nav ~ .lead-list { margin: 0 0 var(--sp-4); color: var(--muted); }
/* the guide's tables and error shapes */
.docs-nav ~ p, .docs-nav ~ .callout { max-width: 62rem; }
.docs-nav ~ .scroll td code, .docs-nav ~ .scroll th code { white-space: nowrap; }
.docs-nav ~ .scroll td ul { margin: 0; padding-left: 1.1rem; }
/* contents: the endpoints and schemas under each topic are listed only in the side column */
.docs-nav ~ .toc ol ol { display: none; columns: 1; }
.docs-nav ~ .toc a:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
.docs-nav ~ .toc .verb { min-width: 0; padding: 0 .3rem; font-size: .65rem; }
@media (min-width: 72rem) {
  /* side contents: sticky beside the page, with its own scroll when it is taller than the window. No script. */
  .docs-cols { display: grid; grid-template-columns: 15.5rem minmax(0, 1fr); column-gap: 2.5rem; row-gap: 0; align-items: start; }
  .docs-cols > * { grid-column: 2; min-width: 0; }
  .docs-cols > .docs-nav { grid-column: 1 / -1; }
  .docs-cols > .toc { grid-column: 1; grid-row: 2 / span 2000; position: sticky; top: 1rem; align-self: start; max-height: calc(100vh - 2rem); overflow-y: auto; margin: 0; padding: .8rem .9rem; }
  .docs-cols > .toc ol { columns: 1; list-style: none; padding: 0; }
  .docs-cols > .toc > ol > li { margin: .5rem 0 0; font-weight: 600; }
  .docs-cols > .toc > ol > li > a { min-height: 2rem; }
  .docs-cols > .toc ol ol { display: block; margin: .1rem 0 0; padding-left: .4rem; font-weight: 400; font-size: .85rem; }
  .docs-cols > .toc ol ol li { margin: 0; }
  .docs-cols > .toc ol ol a { min-height: 1.7rem; }
  .docs-cols > .toc li::marker { content: ""; }
}
@media (max-width: 56.25rem) { .docs-nav ~ .toc ol { columns: 1; } }
@media (max-width: 40rem) {
  /* the errors table reads as one card per error on a phone, not a sideways scroll */
  table.errors, table.errors tbody, table.errors tr, table.errors th, table.errors td { display: block; }
  table.errors caption { display: block; }
  table.errors thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  table.errors tr { padding: .6rem .8rem; border-top: 1px solid var(--border); }
  table.errors tbody th, table.errors tbody td { padding: .15rem 0; border: 0; text-align: left; }
  table.errors tbody th, table.errors tbody th.n { font-size: 1.05rem; text-align: left; }
  table.errors td[data-label]::before { content: attr(data-label) ": "; display: block; color: var(--muted); font-size: .75rem; letter-spacing: .06em; text-transform: uppercase; margin-top: .3rem; }
  .docs-nav { gap: .35rem; }
  .docs-nav a { padding: 0 .8rem; }
  .docs-nav ~ .toc ol { columns: 1; }
  .docs-nav ~ .endpoint { padding: 0 .8rem .8rem; }
  .docs-nav ~ .endpoint > h3 { margin: 0 -.8rem .7rem; padding: .6rem .8rem; }
  .docs-nav ~ h2 { margin-top: 2rem; font-size: 1.35rem; }
}
`;
