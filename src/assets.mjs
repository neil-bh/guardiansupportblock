// SPDX-License-Identifier: AGPL-3.0-only
// The stylesheet, the appeal form's script and the small script every page loads (the reviewer page's script is in moderate.mjs), served from our own origin (the pages allow no inline code).
// Scripts are plain text here: no backticks or dollar-braces inside them, and only textContent, never HTML.
import { ON_LIGHT, ON_DARK } from './mark.mjs';

export const STYLE = String.raw`
/* One design for every page: public pages, the reviewer page and the sign-in. The shared base comes first, then this site's palette, then what only this site has. */
/* ONE-DEV-BASE START */
/* Shared base: the same in both One Development sites. Only the accent variables and the mark differ. Keep the two copies identical. */
:root {
  color-scheme: light dark;
  --font: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --container: 72rem; --gutter: 1.25rem; --prose: none;
  --radius: 10px; --radius-card: 14px; --radius-lg: 18px;
  --sp-1: .25rem; --sp-2: .5rem; --sp-3: .75rem; --sp-4: 1rem; --sp-5: 1.5rem; --sp-6: 2.5rem;
  --ink: var(--text); --line: var(--border);
  --accent-tint: color-mix(in srgb, var(--accent) 10%, var(--surface));
  --lift: 0 1px 2px rgb(0 0 0 / .05), 0 8px 24px rgb(0 0 0 / .05);
}
* { box-sizing: border-box; }
html { font-size: 17px; -webkit-text-size-adjust: 100%; background: var(--bg); color: var(--text); scroll-padding-top: var(--sp-4); }
body { margin: 0 auto; max-width: var(--container); padding: 0 var(--gutter) var(--sp-6); font: 1rem/1.6 var(--font); overflow-wrap: anywhere; }
/* "anywhere" lets a narrow table column cut words in two */
th { overflow-wrap: break-word; }
a { color: var(--accent); text-underline-offset: 3px; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.skip { position: absolute; left: .5rem; top: -4rem; padding: .5rem .8rem; background: var(--surface); border: 2px solid var(--accent); border-radius: var(--radius); z-index: 10; }
.skip:focus { top: .5rem; }
[hidden] { display: none !important; }
/* Header: brand left, plain links, a divider and the secondary links on the right, a hairline underneath. */
header.top { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-1) var(--sp-4); min-height: 64px; padding: var(--sp-1) 0; border-bottom: 1px solid var(--border); }
.brand { display: inline-flex; align-items: center; gap: .55rem; min-height: 2.75rem; font-size: 1.15rem; font-weight: 700; letter-spacing: -.01em; color: var(--text); text-decoration: none; white-space: nowrap; }
.brand svg { width: 2rem; height: 2rem; } .brand .tube { color: var(--red); }
header.top nav { flex: 1; display: flex; align-items: center; gap: var(--sp-1) var(--sp-3); min-width: 0; }
header.top .nav-l, header.top .nav-r { display: flex; align-items: center; gap: .1rem; }
header.top .nav-r { margin-left: auto; padding-left: var(--sp-3); border-left: 1px solid var(--border); }
header.top nav a { display: inline-flex; align-items: center; min-height: 2.75rem; padding: .4rem .65rem; border-radius: var(--radius); color: var(--muted); font-size: .95rem; font-weight: 500; text-decoration: none; white-space: nowrap; }
header.top nav a:hover { background: var(--raised); color: var(--text); }
header.top nav a[aria-current="page"] { background: var(--raised); color: var(--text); font-weight: 650; }
header.top .acct { display: flex; align-items: center; margin: 0; }
header.top .acct a, header.top .acct a:hover, header.top .acct a[aria-current="page"] { background: none; }
header.top .acct a { color: var(--text); }
header.top .acct a:hover { text-decoration: underline; }
header.top .acct a[aria-current="page"] { font-weight: 650; }
/* The phone menu. With script: a button (aria-expanded) that opens it. Without: the checkbox and its label do the same. */
.nav-toggle { display: none; position: absolute; opacity: 0; width: 2.75rem; height: 2.75rem; right: 0; margin: 0; }
.nav-btn, button.nav-open { display: none; position: relative; width: 2.75rem; height: 2.75rem; min-height: 0; margin: 0 0 0 auto; padding: 0; border: 1px solid var(--edge); border-radius: var(--radius); background: var(--surface); cursor: pointer; place-items: center; }
.nav-btn::before, button.nav-open::before { content: ""; width: 1.1rem; height: 2px; background: var(--text); box-shadow: 0 -6px var(--text), 0 6px var(--text); }
button.nav-open[aria-expanded="true"]::before { box-shadow: none; transform: rotate(45deg); }
button.nav-open[aria-expanded="true"]::after { content: ""; position: absolute; width: 1.1rem; height: 2px; background: var(--text); transform: rotate(-45deg); }
.nav-toggle:focus-visible + .nav-btn { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (max-width: 66rem) {
  .nav-btn { display: grid; } .nav-toggle { display: block; }
  html.js .nav-toggle, html.js .nav-btn { display: none; }
  html.js button.nav-open { display: grid; }
  header.top nav { display: none; order: 5; flex-basis: 100%; flex-direction: column; align-items: stretch; gap: var(--sp-2); padding: .4rem 0 var(--sp-3); }
  .nav-toggle:checked ~ nav, header.top nav.open { display: flex; }
  header.top .nav-l, header.top .nav-r { flex-direction: column; align-items: stretch; }
  header.top .nav-r { margin: 0; padding: var(--sp-2) 0 0; border-left: 0; border-top: 1px solid var(--border); }
  header.top nav a { display: flex; padding: .6rem .7rem; }
}
@media (max-width: 72rem) and (min-width: 66.01rem) { header.top { column-gap: .6rem; } header.top nav { gap: .3rem; } header.top nav a { padding: .4rem .45rem; font-size: .9rem; } header.top .nav-r { padding-left: .4rem; } }
@media (max-width: 34rem) { .brand { font-size: 1rem; gap: .4rem; } header.top { column-gap: .3rem; } }
/* Type */
main { min-width: 0; padding-top: var(--sp-2); }
h1 { margin: var(--sp-5) 0 .6rem; font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.15; font-weight: 700; letter-spacing: -.02em; }
h2 { margin: 2.2rem 0 .6rem; font-size: 1.6rem; line-height: 1.25; font-weight: 700; }
h3 { margin: 1.4rem 0 .4rem; font-size: 1.2rem; line-height: 1.3; font-weight: 700; }
h2[id], h3[id], section[id] { scroll-margin-top: var(--sp-4); }
.lead { font-size: 1.2rem; color: var(--muted); }
main > p, main > ul, main > ol:not(.flow):not(.big3):not(.todo):not(.steps), main > dl, main > pre, main > noscript, main > .faq { max-width: var(--prose); }
.muted { color: var(--muted); }
.note { color: var(--muted); font-size: .95rem; }
pre { overflow-x: auto; padding: .8rem 1rem; border-radius: var(--radius); background: var(--raised); font-size: .9rem; white-space: pre-wrap; }
code { padding: .05rem .35rem; border-radius: 5px; background: var(--raised); font-size: .9em; }
pre code { padding: 0; background: none; }
/* Buttons: primary, and ghost for the second action. */
.btn { display: inline-flex; align-items: center; min-height: 2.75rem; margin: .3rem .5rem .3rem 0; padding: .7rem 1.2rem; border: 2px solid var(--accent); border-radius: var(--radius); background: var(--accent); color: var(--on-accent); font-weight: 600; text-decoration: none; cursor: pointer; }
.btn:hover { background: var(--accent-strong); border-color: var(--accent-strong); }
.btn.ghost { background: transparent; color: var(--accent); }
.btn.ghost:hover { background: var(--accent-tint); border-color: var(--accent); }
/* Cards, panels, grids and the callout */
.card { margin: var(--sp-4) 0; padding: 1.25rem; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); box-shadow: var(--lift); }
.panel { margin: 1.25rem 0; padding: 1.25rem; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); }
.card > :first-child, .panel > :first-child { margin-top: 0; }
.card > :last-child, .panel > :last-child { margin-bottom: 0; }
.card h2, .card h3 { margin: 0 0 .4rem; font-size: 1.2rem; line-height: 1.3; }
.card p, .panel p { margin: .4rem 0; }
.card.warn { border-left: 4px solid var(--warn); background: color-mix(in srgb, var(--warn) 8%, var(--surface)); }
.panel.tint { background: var(--raised); }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr)); gap: var(--sp-4); margin: var(--sp-4) 0; }
.grid .card { margin: 0; }
.two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(20rem, 100%), 1fr)); gap: var(--sp-4) var(--sp-5); align-items: stretch; margin: 1.25rem 0; }
.two > * { min-width: 0; }
.two .panel, .two .card { margin: 0; }
.callout { margin: var(--sp-4) 0; padding: .7rem var(--sp-4); border-left: 4px solid var(--accent); border-radius: 0 var(--radius) var(--radius) 0; background: var(--accent-tint); }
/* Hero: text left, picture right. */
.hero { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.12fr); gap: var(--sp-5) var(--sp-6); align-items: center; padding: 2rem 0 var(--sp-4); }
.hero > * { min-width: 0; }
.hero h1 { margin-top: 0; }
.hero .lead { margin-top: 0; }
.hero .art { max-width: 26rem; margin: 0 auto; }
@media (max-width: 56.25rem) { .hero { grid-template-columns: minmax(0, 1fr); padding-top: var(--sp-4); } }
/* Lists, tables, details */
.steps { counter-reset: s; list-style: none; padding: 0; }
.steps li { counter-increment: s; position: relative; margin: .7rem 0; padding-left: 2.6rem; }
.steps li::before { content: counter(s); position: absolute; left: 0; top: .05rem; width: 1.9rem; height: 1.9rem; border-radius: 50%; background: var(--text); color: var(--bg); font-weight: 700; text-align: center; line-height: 1.9rem; }
.scroll { position: relative; overflow-x: auto; min-width: 0; max-width: 100%; }
/* Keep words whole in a table of file names */
table.whole td, table.whole th { overflow-wrap: normal; }
table { border-collapse: collapse; width: 100%; }
th, td { padding: .55rem .6rem; border-bottom: 1px solid var(--border); text-align: left; vertical-align: top; }
thead th { background: var(--raised); }
caption { padding: .4rem 0; text-align: left; font-weight: 600; }
.faq details { margin: .6rem 0; padding: 0 1.1rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
.faq summary { padding: .85rem 0; cursor: pointer; font-weight: 600; }
.faq details[open] summary { color: var(--accent-strong); }
.faq details p { margin: 0 0 var(--sp-4); }
.toc { margin: var(--sp-4) 0 var(--sp-5); padding: .8rem 1.1rem; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); }
.toc h2 { margin: 0 0 .3rem; font-size: 1rem; }
.toc ol, .toc ul { margin: 0; padding-left: 1.3rem; columns: 2; column-gap: 2rem; }
.toc li { break-inside: avoid; }
.toc a { display: inline-flex; align-items: center; min-height: 2rem; }
.todo { list-style: none; margin: var(--sp-4) 0; padding: 0; display: grid; gap: .7rem; }
.todo > li { position: relative; padding: .9rem 1.1rem .9rem 3.2rem; border: 1px solid var(--edge); border-radius: var(--radius-card); background: var(--surface); }
.todo > li::before { content: ""; position: absolute; left: var(--sp-4); top: var(--sp-4); width: 1.3rem; height: 1.3rem; border: 2px solid var(--edge); border-radius: 5px; }
.todo strong, .todo .gap, .todo .do { display: block; }
.todo .gap { margin: .15rem 0 .3rem; color: var(--muted); }
.todo .do b { color: var(--keep); }
.next { margin-top: 2rem; padding-top: var(--sp-4); border-top: 1px solid var(--border); }
@media (max-width: 56.25rem) { .toc ol, .toc ul { columns: 1; } }
@media (max-width: 40rem) { .todo > li { padding: .8rem .8rem .8rem 2.8rem; } .todo > li::before { left: .8rem; } }
/* Picture helpers: colours come from the variables, so pictures follow light and dark. */
.art { display: block; width: 100%; height: auto; }
.f-accent { fill: var(--accent); } .f-raised { fill: var(--raised); } .f-surface { fill: var(--surface); } .f-line { fill: var(--border); }
.f-on { fill: var(--on-accent); } .s-on { stroke: var(--on-accent); } .s-accent { stroke: var(--accent); }
/* Icons on coloured tiles, photographs, and a row of other projects' logos. */
.i3 { display: grid; place-items: center; flex: none; width: 2.9rem; height: 2.9rem; border-radius: 27%; }
.i3 svg { width: 62%; height: 62%; fill: currentColor; }
.card > .i3 { margin: 0 0 .8rem; }
.scene { position: relative; container-type: inline-size; overflow: hidden; border-radius: 20px; box-shadow: 0 24px 50px -24px rgb(0 0 0 / .45); }
.scene .room { display: block; width: 100%; height: auto; }
.scene .screen { position: absolute; }
@media (prefers-color-scheme: dark) { .scene .room { filter: brightness(.78); } }
.logos { display: flex; flex-wrap: wrap; align-items: center; gap: .8rem 2.4rem; margin: var(--sp-5) 0 var(--sp-4); padding: 1.1rem 1.4rem; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); list-style: none; }
.logos li { display: flex; align-items: center; gap: .65rem; font-weight: 600; line-height: 1.3; }
.logos small { display: block; color: var(--muted); font-size: .82rem; font-weight: 400; }
.logos li > svg { width: 2rem; height: 2rem; flex: none; } .logos .i3 { width: 2.4rem; height: 2.4rem; }
/* Footer: tagline, one row of links (with the GitHub mark), small print. */
footer.bottom { margin-top: 3rem; padding-top: var(--sp-4); border-top: 1px solid var(--border); text-align: center; font-size: .9rem; color: var(--muted); }
footer.bottom a { color: var(--muted); }
footer.bottom p { max-width: none; margin: .4rem 0; }
footer.bottom .foot-small { font-size: .82rem; }
footer.bottom .foot-credit { max-width: 52rem; margin: .8rem auto 0; font-size: .78rem; line-height: 1.55; }
footer.bottom .foot-links { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 0 .2rem; margin: .4rem 0; }
footer.bottom .foot-links a { display: inline-flex; align-items: center; gap: .35rem; min-height: 2.75rem; padding: 0 .35rem; }
footer.bottom .gh { width: 1rem; height: 1rem; fill: currentColor; }
/* Questions: a chevron at the right, so a long question wraps in line with itself. */
.faq summary { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-4); list-style: none; }
.faq summary::-webkit-details-marker { display: none; }
.faq summary::after { content: ""; flex: none; width: .5rem; height: .5rem; margin-right: .2rem; border-right: 2px solid var(--muted); border-bottom: 2px solid var(--muted); transform: translateY(-.15rem) rotate(45deg); }
.faq details[open] summary::after { transform: translateY(.1rem) rotate(225deg); }
.grid .panel { margin: 0; }
/* Phones */
@media (max-width: 40rem) {
  html { scroll-padding-top: 5rem; }
  /* The menu stays in reach; opened, it scrolls inside the window. */
  header.top { position: sticky; top: 0; z-index: 20; margin: 0 calc(-1 * var(--gutter)); padding: var(--sp-1) var(--gutter); background: var(--bg); }
  header.top nav { max-height: calc(100vh - 5rem); overflow-y: auto; }
  h1, h2, h3 { text-wrap: balance; }
  h1 { margin-top: var(--sp-5); font-size: 1.85rem; }
  h2 { margin-top: 2rem; font-size: 1.4rem; }
  .lead { font-size: 1.1rem; line-height: 1.5; }
  .hero { gap: var(--sp-4); padding-top: var(--sp-5); }
  ul, ol { padding-left: 1.2rem; }
  /* Buttons fill the width, one under the other. */
  .btn { display: flex; justify-content: center; margin: .6rem 0; text-align: center; }
  /* A card with an icon: the icon beside its title, the words underneath. */
  .grid { gap: .8rem; }
  .card, .panel { padding: 1rem 1.1rem; }
  .card:has(> .i3) { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: .6rem .8rem; }
  .card:has(> .i3) > * { grid-column: 1 / -1; margin: 0; }
  .card:has(> .i3) > .i3 { grid-column: 1; width: 2.4rem; height: 2.4rem; }
  .card:has(> .i3) > .i3 + * { grid-column: 2; }
  .logos { display: grid; gap: .9rem; margin: var(--sp-4) 0; padding: 1rem 1.1rem; }
  /* A wide table read as one card for each row, every value under its column's name. */
  table.stack, table.stack tbody, table.stack tr, table.stack th, table.stack td { display: block; }
  table.stack caption { display: block; }
  table.stack thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  table.stack tr { margin: 0 0 .8rem; padding: .8rem 1rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  table.data.stack tbody th, table.data.stack tbody td { padding: 0; border: 0; text-align: left; white-space: normal; }
  table.data.stack tbody th { font-size: 1.08rem; }
  table.stack td::before { content: attr(data-label); display: block; margin-top: .55rem; color: var(--muted); font-size: .82rem; font-weight: 600; }
  .todo > li { border-color: var(--border); }
  /* Where to go next: small buttons, without the dots between them. */
  .next:has(> a) { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; }
  .next > strong { flex-basis: 100%; }
  .next > span { display: none; }
  .next > a { display: inline-flex; align-items: center; min-height: 2.75rem; padding: 0 1rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); font-weight: 600; text-decoration: none; }
  footer.bottom { margin-top: 2.2rem; }
  footer.bottom .foot-links { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 .4rem; margin: .8rem 0; }
  footer.bottom .foot-links > span { display: none; }
  footer.bottom .foot-links a { justify-content: center; padding: 0; white-space: nowrap; }
  footer.bottom .foot-credit { text-align: left; }
}
@media (max-width: 22rem) { .brand { font-size: .9rem; } .brand svg { width: 1.7rem; height: 1.7rem; } }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
/* ONE-DEV-BASE END */

/* GuardianSupportBlock's accent (violet) on the neutral palette both sites share. The two sites differ only here and in the mark. */
:root {
  --bg: #ffffff; --surface: #ffffff; --raised: #f3f4f6;
  --text: #15171c; --muted: #555b66; --border: #e2e5ea; --edge: #7d8490;
  --accent: #5b3fd1; --accent-strong: #3f27a8; --on-accent: #ffffff;
  --mark: ${ON_LIGHT.hex}; --mark-disc: ${ON_LIGHT.disc};
  --keep: #0d6537; --block: #b3261e; --block-solid: #b3261e;
  --warn: #7a4f00; --shadow: 0 6px 24px #1a1f2e1f;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #101216; --surface: #181b21; --raised: #23272f;
    --text: #eef0f4; --muted: #aab1bd; --border: #2e333d; --edge: #858d9b;
    --accent: #b9a8ff; --accent-strong: #d6ccff; --on-accent: #14101f;
    --mark: ${ON_DARK.hex}; --mark-disc: ${ON_DARK.disc};
    --keep: #74d6a0; --block: #ff9d93; --block-solid: #c4372d;
    --warn: #f1c56a; --shadow: 0 6px 24px #00000080;
  }
}

/* This site only */
.brand-2 { color: var(--accent); }
.m-hex { fill: var(--mark); } .m-disc { fill: var(--mark-disc); }
label { display: block; margin: .8rem 0; font-weight: 550; }
input, select, textarea, button { font: inherit; padding: .5rem .7rem; max-width: 100%; color: var(--ink); }
input, select, textarea { width: 100%; margin-top: .25rem; background: var(--surface); border: 1px solid var(--edge); border-radius: 8px; font-weight: 400; }
button { cursor: pointer; margin: .2rem .4rem .2rem 0; min-height: 2.75rem; border: 1px solid var(--edge); border-radius: 8px; background: var(--surface); }
button.primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); font-weight: 600; }
button[aria-current="true"] { font-weight: bold; text-decoration: underline; }
.stat-n { display: block; font-size: 2.2rem; font-weight: 750; line-height: 1.1; letter-spacing: -.02em; color: var(--ink); font-variant-numeric: tabular-nums; }
.bar { display: block; height: .6rem; border-radius: 1rem; background: var(--raised); overflow: hidden; }
.bar > span { display: block; height: 100%; background: var(--accent); }
.w0 { width: 0 } .w10 { width: 10% } .w20 { width: 20% } .w30 { width: 30% } .w40 { width: 40% } .w50 { width: 50% }
.w60 { width: 60% } .w70 { width: 70% } .w80 { width: 80% } .w90 { width: 90% } .w100 { width: 100% }
.warn { border-left: 4px solid var(--warn); padding-left: .8rem; }
th { white-space: nowrap; }
dt { margin-top: .8rem; } dd { margin-left: 0; color: var(--muted); }

/* account control in the header: plain text links, never a pill */
header.top .acct { gap: .4rem; margin-left: .4rem; }
header.top .acct a { margin: 0; font-weight: 500; }
header.top .acct button { min-height: 2.5rem; margin: 0; padding: .35rem 1rem; border: 1px solid var(--edge); border-radius: 999px; background: var(--surface); color: var(--text); font-size: .92rem; font-weight: 600; display: inline-flex; align-items: center; }
header.top .acct button:hover { background: var(--raised); }
/* signed-in end of the header: a bell and a round avatar button that opens the account menu (src/header.mjs, behaviour in site.js) */
header.top .hdr-end { display: flex; align-items: center; gap: .35rem; order: 3; margin-left: .4rem; }
header.top nav { order: 2; }
header.top .hdr-end .bell, header.top .hdr-end button.avbtn { position: relative; display: inline-grid; place-items: center; width: 2.75rem; height: 2.75rem; min-height: 2.75rem; margin: 0; padding: 0; border: 1px solid transparent; border-radius: 50%; background: none; color: var(--muted); cursor: pointer; text-decoration: none; }
header.top .hdr-end .bell:hover, header.top .hdr-end button.avbtn:hover { background: var(--raised); color: var(--ink); }
header.top .hdr-end .bell[aria-current="page"] { color: var(--accent); background: var(--raised); }
header.top .hdr-end button.avbtn[aria-expanded="true"] { background: var(--raised); border-color: var(--line); }
header.top .hdr-end .ico { width: 1.25rem; height: 1.25rem; flex: none; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
header.top .hdr-end .bell-n { position: absolute; top: .15rem; right: .05rem; min-width: 1.15rem; height: 1.15rem; padding: 0 .3rem; border-radius: 999px; background: var(--block-solid); color: #fff; font-size: .7rem; font-weight: 700; line-height: 1.15rem; text-align: center; font-variant-numeric: tabular-nums; }
header.top .hdr-end [hidden] { display: none; }
.avatar { display: grid; place-items: center; width: 2.1rem; height: 2.1rem; border-radius: 50%; color: #fff; font-size: .8rem; font-weight: 700; letter-spacing: .02em; flex: none; }
.avatar.big { width: 2.8rem; height: 2.8rem; font-size: 1rem; }
.avatar { position: relative; overflow: hidden; }
.avatar .avimg { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 50%; object-fit: cover; background: #fff; }
.avatar.noimg .avimg { display: none; }
.avatar.hue0 { background: hsl(0 55% 33%); }
.avatar.hue1 { background: hsl(30 55% 33%); }
.avatar.hue2 { background: hsl(60 55% 33%); }
.avatar.hue3 { background: hsl(90 55% 33%); }
.avatar.hue4 { background: hsl(120 55% 33%); }
.avatar.hue5 { background: hsl(150 55% 33%); }
.avatar.hue6 { background: hsl(180 55% 33%); }
.avatar.hue7 { background: hsl(210 55% 33%); }
.avatar.hue8 { background: hsl(240 55% 33%); }
.avatar.hue9 { background: hsl(270 55% 33%); }
.avatar.hue10 { background: hsl(300 55% 33%); }
.avatar.hue11 { background: hsl(330 55% 33%); }
header.top .hdr-end .avwrap { position: relative; }
header.top .hdr-end .avmenu { position: absolute; right: 0; top: calc(100% + .35rem); z-index: 30; width: 17.5rem; max-width: calc(100vw - 1.5rem); padding: .4rem; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); box-shadow: var(--shadow); }
header.top .hdr-end .avhead { display: flex; align-items: center; gap: .75rem; padding: .5rem .5rem .4rem; }
header.top .hdr-end .avwho { display: grid; min-width: 0; line-height: 1.25; }
header.top .hdr-end .avname { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
header.top .hdr-end .avrole { justify-self: start; margin-top: .15rem; padding: 0 .55rem; border-radius: 999px; background: var(--raised); color: var(--ink); font-size: .72rem; font-weight: 700; }
header.top .hdr-end .avrole.owner { background: var(--accent); color: var(--on-accent); }
header.top .hdr-end .avsub { color: var(--muted); font-size: .75rem; }
header.top .hdr-end .avsep { margin: .3rem .2rem; border: 0; border-top: 1px solid var(--line); }
header.top .hdr-end .mi { display: flex; align-items: center; gap: .7rem; width: 100%; min-height: 2.75rem; margin: 0; padding: .4rem .6rem; border: 0; border-radius: 9px; background: none; color: var(--ink); font-size: .95rem; font-weight: 550; text-align: left; text-decoration: none; cursor: pointer; justify-content: flex-start; }
header.top .hdr-end .mi:hover, header.top .hdr-end .mi:focus-visible { background: var(--raised); color: var(--ink); }
header.top .hdr-end .mi[aria-current="page"] { color: var(--accent); }
header.top .hdr-end .mi .ico { color: var(--muted); }
header.top .hdr-end .mi-n { margin-left: auto; min-width: 1.4rem; padding: 0 .4rem; border-radius: 999px; background: var(--block-solid); color: #fff; font-size: .75rem; font-weight: 700; line-height: 1.4rem; text-align: center; }
.pill { display: inline-block; padding: .1rem .65rem; border-radius: 999px; background: var(--raised); color: var(--ink); font-size: .82rem; font-weight: 600; }
.pill.block { background: color-mix(in srgb, var(--block) 14%, var(--surface)); color: var(--block); }

/* pictures */
.f-keep { fill: var(--keep); } .s-line { stroke: var(--border); } .s-block { stroke: var(--block); }
/* The icon tiles: the same colours in light and dark, with a white drawing. */
.i3 { color: #fff; }
.t-sky { background: linear-gradient(160deg, #3b9bea, #1f6fd0); } .t-leaf { background: linear-gradient(160deg, #35a877, #15805a); } .t-sun { background: linear-gradient(160deg, #e8973a, #c76a12); }
.t-rose { background: linear-gradient(160deg, #ec6a7c, #cf3a55); } .t-plum { background: linear-gradient(160deg, #8a78dd, #6650c4); }
.flow { list-style: none; padding: 0; margin: 2rem 0 2.5rem; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1.6rem; counter-reset: f; }
.step { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: .55rem; padding: 1.6rem 1.3rem 1.3rem; background: var(--surface); border: 1px solid var(--border); border-radius: 18px; box-shadow: 0 1px 0 var(--line); }
.step .num { position: absolute; top: -.8rem; left: 1.2rem; display: grid; place-items: center; width: 1.9rem; height: 1.9rem; border-radius: 50%; background: var(--text); color: var(--bg); font-weight: 750; font-size: .95rem; line-height: 1; box-shadow: 0 0 0 4px var(--bg); }
.step + .step::before { content: ""; position: absolute; left: -1.45rem; top: 3.2rem; width: 1.3rem; height: 2px; background: var(--accent); opacity: .55; }
.step + .step::after { content: ""; position: absolute; left: -.55rem; top: calc(3.2rem - 4px); width: 9px; height: 9px; border-top: 2px solid var(--accent); border-right: 2px solid var(--accent); transform: rotate(45deg); opacity: .8; }
.step strong { font-size: 1.08rem; line-height: 1.3; }
.step .why { color: var(--muted); font-size: .93rem; line-height: 1.5; flex: 1; }
.step .tag { margin-top: .3rem; padding: .2rem .65rem; border-radius: 10px; background: var(--raised); color: var(--ink); font-size: .8rem; font-weight: 650; }
.step-ico { width: 3.3rem; height: 3.3rem; margin-top: .3rem; }
/* The step pictures lift once, one after the other, when the page opens. Nothing on these pages moves for ever. */
.step .step-ico { animation: lift 1.2s ease-in-out 1 both; transform-origin: 50% 60%; }
.s2 .step-ico { animation-delay: .5s; } .s3 .step-ico { animation-delay: 1s; } .s4 .step-ico { animation-delay: 1.5s; }
@keyframes lift { 0%, 100% { transform: none; } 40%, 60% { transform: translateY(-4px) scale(1.06); } }
@media (prefers-reduced-motion: reduce) { .step .step-ico { animation: none !important; } }
.two > *, .hero > * { min-width: 0; }
/* the home page's picture: three reports on a reviewer's desk */
.scene .screen { left: 15.6%; top: 11.5%; width: 65.2%; height: 54.7%; display: grid; align-content: center; gap: .9cqw; padding: 0 2.4cqw; background: #f4f5f7; color: #15171c; }
.screen-top { font-size: 2.3cqw; font-weight: 700; line-height: 1.3; }
.screen-row { display: grid; grid-template-columns: 12cqw minmax(0, 1fr) auto; align-items: center; gap: 1.8cqw; padding: .85cqw; border: 1px solid #e2e5ea; border-radius: 1.4cqw; background: #fff; }
.screen-row img { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; border-radius: .9cqw; object-fit: cover; }
.screen-row strong, .screen-row small { display: block; overflow: hidden; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.screen-row strong { font-size: 2.15cqw; } .screen-row small { color: #555b66; font-size: 1.8cqw; }
.screen .say { padding: .35cqw 1.3cqw; border-radius: 2cqw; color: #fff; font-size: 1.75cqw; font-weight: 700; line-height: 1.5; white-space: nowrap; }
.say.block { background: #b91c1c; } .say.keep { background: #166534; } .say.wait { background: #8a4b00; }
.logos .l-openapi { fill: #6ba539; } .logos .l-cc { fill: #ef9421; } .logos .l-github { fill: var(--text); }
a.card { color: var(--text); text-decoration: none; } a.card:hover { border-color: var(--accent); } a.card h3 { color: var(--accent-strong); }
.mock { margin: 1.2rem 0; }
.mock figcaption { margin-top: .5rem; font-size: .88rem; color: var(--muted); }
.entry { max-width: 30rem; padding: 1rem 1.2rem; background: var(--surface); border: 1px solid var(--edge); border-radius: 14px; }
.entry-top { display: flex; align-items: center; gap: .8rem; }
.entry-top > div { flex: 1; min-width: 0; }
.entry-ico { display: grid; place-items: center; width: 2.6rem; height: 2.6rem; border-radius: 10px; background: var(--raised); color: var(--accent); }
.entry-ico svg { width: 1.5rem; height: 1.5rem; }
.entry-meta { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .8rem; margin: .7rem 0 .2rem; }
.entry p { margin: .3rem 0 0; font-size: .92rem; }
@media (max-width: 56.25rem) {
  .flow { grid-template-columns: 1fr 1fr; }
  .step + .step::before, .step + .step::after { display: none; }
}
@media (max-width: 66rem) {
  header.top .acct { margin: .3rem 0 0; }
  header.top .acct a, header.top .acct button { justify-content: center; }
  header.top .hdr-end { margin-left: auto; order: 1; }
  .nav-btn, button.nav-open { order: 2; }
  .hdr-end ~ .nav-btn, .hdr-end ~ button.nav-open { margin-left: .2rem; }
}
@media (max-width: 34rem) { .flow { grid-template-columns: 1fr; }
  header.top .hdr-end { gap: 0; margin-left: auto; } header.top .hdr-end .bell, header.top .hdr-end button.avbtn { width: 2.6rem; height: 2.6rem; min-height: 2.6rem; }
  .nav-btn, button.nav-open { width: 2.6rem; height: 2.6rem; } }

/* the bell's pull-out panel (src/header.mjs; behaviour in site.js) */
header.top .hdr-end .bellwrap { position: relative; }
header.top .hdr-end .bell[aria-expanded="true"] { background: var(--raised); color: var(--accent); }
header.top .hdr-end .bellpanel { position: absolute; right: 0; top: calc(100% + .35rem); z-index: 31; display: flex; flex-direction: column; width: 22rem; max-width: calc(100vw - 1.5rem); max-height: 70vh; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); box-shadow: var(--shadow); color: var(--ink); animation: bp-in .16s ease-out; }
header.top .hdr-end .bellpanel[hidden] { display: none; }
header.top .hdr-end .bellpanel:focus { outline: none; }
@keyframes bp-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { header.top .hdr-end .bellpanel { animation: none; } }
.bp-head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; padding: .35rem .5rem .35rem 1rem; border-bottom: 1px solid var(--line); }
.bp-title { margin: 0; font-size: 1.05rem; font-weight: 700; }
header.top .hdr-end .bp-all, header.top .hdr-end .bp-retry { min-height: 2.75rem; margin: 0; padding: 0 .7rem; border: 0; border-radius: 9px; background: none; color: var(--accent); font-size: .88rem; font-weight: 650; cursor: pointer; }
header.top .hdr-end .bp-all:hover:not(:disabled), header.top .hdr-end .bp-retry:hover { background: var(--raised); }
header.top .hdr-end .bp-all:disabled { color: var(--muted); opacity: .6; cursor: default; }
.bp-body { overflow-y: auto; overscroll-behavior: contain; padding: .3rem; min-height: 4rem; }
.bp-list { list-style: none; margin: 0; padding: 0; }
.bp-item { display: grid; grid-template-columns: 2.2rem minmax(0, 1fr) .6rem; gap: .2rem .7rem; align-items: start; width: 100%; min-height: 2.75rem; margin: 0; padding: .65rem .6rem; border: 0; border-radius: 10px; background: none; color: var(--ink); font: inherit; text-align: left; text-decoration: none; cursor: pointer; }
.bp-item:hover, .bp-item:focus-visible { background: var(--raised); color: var(--ink); }
.bp-item.unread { background: color-mix(in srgb, var(--accent) 8%, transparent); }
.bp-item.unread:hover, .bp-item.unread:focus-visible { background: color-mix(in srgb, var(--accent) 15%, var(--raised)); }
.bp-ico { display: grid; place-items: center; width: 2.2rem; height: 2.2rem; border-radius: 50%; background: var(--raised); color: var(--accent); }
.bp-item.tone-action .bp-ico { background: var(--accent); color: var(--on-accent); }
header.top .hdr-end .bp-ico .ico { width: 1.1rem; height: 1.1rem; }
.bp-txt { display: grid; gap: .1rem; min-width: 0; }
.bp-t { font-weight: 700; font-size: .93rem; line-height: 1.3; overflow-wrap: anywhere; }
.bp-item:not(.unread) .bp-t { font-weight: 600; color: var(--muted); }
.bp-x { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; color: var(--muted); font-size: .86rem; line-height: 1.35; overflow-wrap: anywhere; }
.bp-when { color: var(--muted); font-size: .78rem; }
.bp-dot { width: .6rem; height: .6rem; margin-top: .35rem; border-radius: 50%; background: var(--accent); }
.bp-item:not(.unread) .bp-dot { visibility: hidden; }
.bp-earlier { margin: .2rem 0 0; border-top: 1px solid var(--line); }
.bp-earlier summary { display: flex; align-items: center; gap: .55rem; min-height: 2.75rem; padding: 0 .6rem; color: var(--muted); font-size: .85rem; font-weight: 650; cursor: pointer; list-style: none; }
.bp-earlier summary::-webkit-details-marker { display: none; }
.bp-earlier summary::before { content: ""; flex: none; width: .5rem; height: .5rem; margin: 0 .15rem; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: rotate(-45deg); transition: transform .15s; }
.bp-earlier[open] summary::before { transform: rotate(45deg); }
@media (prefers-reduced-motion: reduce) { .bp-earlier summary::before { transition: none; } }
.bp-earlier summary:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: 9px; }
.bp-state { display: grid; justify-items: center; gap: .5rem; padding: 1.6rem 1rem; color: var(--muted); font-size: .92rem; text-align: center; }
header.top .hdr-end .bp-state .ico { width: 2rem; height: 2rem; color: var(--accent); }
.bp-state strong { color: var(--ink); }
.bp-foot { border-top: 1px solid var(--line); padding: .25rem; }
header.top .hdr-end .bp-foot a { display: flex; align-items: center; justify-content: center; min-height: 2.75rem; border-radius: 9px; color: var(--accent); font-size: .92rem; font-weight: 650; text-decoration: none; }
header.top .hdr-end .bp-foot a:hover { background: var(--raised); }
@media (max-width: 34rem) {
  header.top .hdr-end .bellwrap { position: static; }
  header.top .hdr-end .bellpanel { left: .5rem; right: .5rem; top: calc(100% + .1rem); width: auto; max-width: none; max-height: 75vh; }
}

/* tints and soft gradients */
.stat-n.small { font-size: 1.15rem; line-height: 1.6; }
.community { text-align: left; }
.see { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 1.5rem 2.5rem; align-items: center; margin: 1.5rem 0; }
.see h2 { margin-top: 0; }
.ticks { list-style: none; padding: 0; margin: .8rem 0; }
.ticks li { position: relative; padding-left: 1.8rem; margin: .45rem 0; }
.ticks li::before { content: ""; position: absolute; left: .15rem; top: .35rem; width: .7rem; height: .4rem; border-left: 2.5px solid var(--keep); border-bottom: 2.5px solid var(--keep); transform: rotate(-45deg); }
.facts { margin: .6rem 0 0; display: grid; grid-template-columns: 8rem minmax(0, 1fr); gap: .5rem 1.2rem; }
.facts dt { margin: 0; font-weight: 650; }
.facts dd { margin: 0; color: var(--muted); }
.promises { list-style: none; margin: 0; padding: 0; display: grid; gap: .9rem; }
.promises li { display: flex; gap: .8rem; align-items: flex-start; }
.promises svg { flex: none; width: 1.7rem; height: 1.7rem; margin-top: .1rem; }
.promises strong { display: block; }
.promises .why { display: block; color: var(--muted); font-size: .93rem; line-height: 1.5; }
.card.stat { text-align: left; }
.cats { list-style: none; margin: 0; padding: 0; display: grid; gap: .8rem; }
.cats li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .25rem .8rem; align-items: baseline; }
.cats .cnt { font-weight: 700; font-variant-numeric: tabular-nums; }
.cats .bar { grid-column: 1 / -1; }
.splitbar { display: block; height: 1.1rem; border-radius: 1rem; background: color-mix(in srgb, var(--keep) 35%, var(--raised)); overflow: hidden; }
.splitbar > span { display: block; height: 100%; background: var(--accent); transform-origin: left; animation: grow 1s ease-out both; }
.chart { max-width: 100%; }
.chart .axis { stroke: var(--line); stroke-width: 1; fill: none; }
.chart .col { fill: var(--accent); opacity: .85; transform-box: fill-box; transform-origin: bottom; animation: rise .8s ease-out both; }
.chart .spark { fill: none; stroke: var(--accent); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 100; stroke-dashoffset: 0; animation: draw 1.4s ease-out both; }
.bar > span { transform-origin: left; animation: grow 1s ease-out both; }
.cats li:nth-child(2) .bar > span { animation-delay: .1s; } .cats li:nth-child(3) .bar > span { animation-delay: .2s; }
.cats li:nth-child(4) .bar > span { animation-delay: .3s; } .cats li:nth-child(5) .bar > span { animation-delay: .4s; }
@keyframes grow { from { transform: scaleX(0); } to { transform: none; } }
@keyframes rise { from { transform: scaleY(0); } to { transform: none; } }
@keyframes draw { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }
@media (prefers-reduced-motion: reduce) { .bar > span, .splitbar > span, .chart .col, .chart .spark { animation: none !important; } }
@media (max-width: 52rem) { .see { grid-template-columns: 1fr; } .facts { grid-template-columns: 1fr; gap: .1rem; } .facts dd { margin-bottom: .6rem; } }
/* TV pictures sit on a light backdrop so the black bezel stands out; paragraphs in panels fill the panel */
.panel p, .panel dl, .panel ul, .card p { max-width: none; }
@media (max-width: 40rem) {
  /* The steps run down the page, each with its icon at the left. */
  .flow { grid-template-columns: minmax(0, 1fr); gap: .8rem; margin: 1.2rem 0 1.5rem; }
  .step { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: .3rem .9rem; padding: 1rem 1.1rem; border-radius: var(--radius-card); }
  .step .num { top: .55rem; left: .6rem; z-index: 1; width: 1.5rem; height: 1.5rem; font-size: .8rem; box-shadow: 0 0 0 3px var(--surface); }
  .step .step-ico { grid-row: 1 / span 3; align-self: start; width: 2.9rem; height: 2.9rem; margin: .2rem 0 0 .2rem; }
  .step strong { grid-column: 2; }
  .step .why, .step .tag { grid-column: 2; }
  .step .tag { justify-self: start; }
  .see { gap: .8rem; margin: 1rem 0; }
}

.w5 { width: 5% } .w15 { width: 15% } .w25 { width: 25% } .w35 { width: 35% } .w45 { width: 45% } .w55 { width: 55% } .w65 { width: 65% } .w75 { width: 75% } .w85 { width: 85% } .w95 { width: 95% }

.early { border-left: 4px solid var(--warn); padding: .6rem .9rem; background: color-mix(in srgb, var(--warn) 8%, var(--surface)); border-radius: 0 10px 10px 0; }
main > table, main > .scroll { max-width: none; }
table.data th, table.data td { padding: .55rem .6rem; }
table.data thead th { border-bottom: 2px solid var(--edge); font-size: .9rem; }
table.data td.n, table.data th.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
table.data td .bar { min-width: 6rem; }
@media (max-width: 40rem) { table.data td .bar { min-width: 4rem; } table.data th, table.data td { padding: .5rem .35rem; } table.data tbody th { white-space: normal; } }
table.data caption { text-align: left; font-weight: 650; padding: .3rem 0; }
.kv { display: grid; grid-template-columns: minmax(8rem, 14rem) minmax(0, 1fr); gap: .1rem 1.2rem; margin: .8rem 0; }
.kv dt { margin: 0; padding: .45rem 0; font-weight: 650; border-top: 1px solid var(--line); }
.kv dd { margin: 0; padding: .45rem 0; color: var(--ink); border-top: 1px solid var(--line); }
.ok-dot { display: inline-block; width: .7rem; height: .7rem; margin-right: .45rem; border-radius: 50%; background: var(--keep); }
.ok-dot.bad { background: var(--block-solid); border-radius: 2px; }
.endpoint { margin: 1.4rem 0; padding: 1rem 1.2rem; border: 1px solid var(--edge); border-radius: 14px; background: var(--surface); }
.endpoint h3 { margin: 0 0 .4rem; font-size: 1.05rem; }
.endpoint h4 { margin: .9rem 0 .2rem; font-size: .92rem; }
.endpoint p, .endpoint ul { margin: .3rem 0; }
.verb { display: inline-block; min-width: 3.2rem; margin-right: .4rem; padding: .05rem .45rem; border-radius: 6px; background: var(--accent); color: var(--on-accent); font-size: .8rem; font-weight: 700; text-align: center; letter-spacing: .03em; }
.verb.post { background: var(--keep); }
pre { white-space: pre; tab-size: 2; }
pre.wrap { white-space: pre-wrap; }
.ex { margin: .5rem 0; }
.ex > summary { cursor: pointer; padding: .55rem 0; min-height: 2.75rem; font-weight: 650; }
.ex pre { margin: .2rem 0 .6rem; }
.rules { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .8rem; margin: .6rem 0 1.2rem; }
.rules > div { padding: .8rem 1rem; border: 1px solid var(--edge); border-radius: 12px; background: var(--surface); }
.rules h4 { margin: 0 0 .3rem; font-size: .9rem; text-transform: uppercase; letter-spacing: .04em; }
.rules .yes h4 { color: var(--block); } .rules .no h4 { color: var(--keep); } .rules .edge h4 { color: var(--warn); }
.rules ul { margin: 0; padding-left: 1.1rem; } .rules li { margin: .25rem 0; }
.urgent { padding: 1rem 1.2rem; border: 2px solid var(--block); border-radius: 14px; background: color-mix(in srgb, var(--block) 6%, var(--surface)); }
.urgent h3 { margin-top: 0; }
.band { display: inline-block; margin-left: .4rem; padding: .05rem .55rem; border-radius: 999px; background: var(--raised); font-size: .8rem; font-weight: 600; max-width: 100%; }
.fhint { display: block; margin: .2rem 0 .8rem; color: var(--muted); font-size: .9rem; font-weight: 400; }
label + .fhint { margin-top: -.5rem; }
.form-wide { max-width: 40rem; }
.ref { font-size: 1.3rem; font-weight: 750; letter-spacing: .08em; font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; }
@media (max-width: 56.25rem) { .rules { grid-template-columns: 1fr; } .kv { grid-template-columns: 1fr; } .kv dd { border-top: 0; padding-top: 0; } }
@media (max-width: 40rem) { .endpoint { padding: .8rem; } pre { font-size: .8rem; padding: .7rem; } }
/* SPONSOR-PAGE START */
/* The Sponsor page only. Colours come only from the shared variables. */
.sp-hero { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: var(--sp-5) var(--sp-6); align-items: center; margin: var(--sp-4) 0; padding: 2rem clamp(1rem, 4vw, 2.5rem); border: 1px solid var(--border); border-radius: var(--radius-lg); background: linear-gradient(145deg, var(--raised), var(--surface)); }
.sp-hero > * { min-width: 0; }
.sp-eyebrow { margin: 0 0 .4rem; font-size: .85rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: var(--accent-strong); }
.sp-hero h1 { margin: 0 0 .6rem; }
.sp-hero .lead { margin: 0 0 var(--sp-4); color: var(--text); }
.sp-actions { display: grid; width: fit-content; max-width: 100%; gap: var(--sp-2); }
.sp-actions .btn { margin: 0; justify-content: center; padding: .85rem 1.5rem; font-size: 1.1rem; gap: .6rem; }
.sp-actions .btn svg { width: 1.25rem; height: 1.25rem; flex: none; fill: currentColor; }
.sp-actions .btn .sp-bmc { width: auto; height: 1.9em; margin: -.2em 0; }
.sp-actions .btn .sp-heart { width: .95rem; height: .95rem; }
.sp-give .note { margin-bottom: 0; }
.sp-give a.sp-quiet { display: inline-block; margin-top: var(--sp-4); color: var(--accent-strong); font-weight: 500; }
.sp-art { width: 100%; max-width: 22rem; height: auto; margin: 0 auto; overflow: visible; }
.sp-art .sp-ring { fill: none; stroke: var(--border); stroke-width: 2; stroke-dasharray: 3 8; stroke-linecap: round; }
.sp-art .sp-hold { fill: var(--accent); stroke: var(--bg); stroke-width: 7; paint-order: stroke; }
.sp-art .sp-float { fill: var(--accent); opacity: 0; }
.sp-art .sp-bob { animation: sp-bob 5s ease-in-out infinite; }
.sp-art .sp-float { animation: sp-rise 7s ease-in infinite; }
.sp-art .sp-float:nth-of-type(2) { animation-duration: 8s; animation-delay: 1.2s; }
.sp-art .sp-float:nth-of-type(3) { animation-duration: 6s; animation-delay: 2.4s; }
.sp-art .sp-float:nth-of-type(4) { animation-duration: 9s; animation-delay: 3.6s; }
.sp-art .sp-float:nth-of-type(5) { animation-duration: 7.5s; animation-delay: 4.8s; }
@keyframes sp-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
@keyframes sp-rise { 0% { opacity: 0; transform: translateY(0); } 15% { opacity: .85; } 100% { opacity: 0; transform: translateY(-90px); } }
.sp-h2 { margin: 2.5rem 0 .4rem; }
.sp-sub { margin: 0 0 var(--sp-4); color: var(--muted); }
.sp-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr)); gap: var(--sp-4); margin: var(--sp-4) 0; }
.sp-card { display: flex; flex-direction: column; gap: .35rem; margin: 0; padding: 1.25rem; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); color: var(--text); text-decoration: none; }
.sp-card h3 { margin: 0; font-size: 1.15rem; }
.sp-card p { margin: 0; color: var(--muted); }
a.sp-card:hover { border-color: var(--accent); background: var(--accent-tint); }
a.sp-card h3 { color: var(--accent-strong); }
.sp-ico { margin-bottom: .3rem; }
.sp-know { margin: 2.5rem 0 var(--sp-4); padding: 1.25rem; border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--raised); }
.sp-know h2 { margin: 0 0 .5rem; font-size: 1.2rem; }
.sp-know ul { margin: 0; padding-left: 1.2rem; }
.sp-know li { margin: .3rem 0; }
/* Wide: words and picture side by side, the buttons in one row under both, each as wide as its words. Narrower: one column, buttons stacked at one width. */
@media (min-width: 64rem) { .sp-give { grid-row: 2; grid-column: 1 / -1; } .sp-actions { grid-auto-flow: column; gap: var(--sp-4); } .sp-actions .btn { font-size: 1rem; padding: .85rem 1.25rem; } .sp-hero .sp-art { max-width: 17rem; } }
@media (max-width: 63.99rem) { .sp-hero .lead { margin-bottom: 0; } .sp-hero { grid-template-columns: minmax(0, 1fr); padding-top: var(--sp-5); } .sp-art { max-width: 15rem; } }
@media (prefers-reduced-motion: reduce) { .sp-art .sp-bob, .sp-art .sp-float { animation: none !important; } .sp-art .sp-float { opacity: .6; } }
/* SPONSOR-PAGE END */
/* Phones, this site only */
table.data td:has(> .bar) { vertical-align: middle; }
@media (max-width: 40rem) {
  .grid:has(> .card.stat) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .card.stat { padding: .9rem 1rem; } .card.stat p { font-size: .92rem; line-height: 1.4; } .stat-n { font-size: 1.9rem; }
  .logos li { display: grid; grid-template-columns: 2.4rem minmax(0, 1fr); } .logos li > svg { justify-self: center; }
  .facts dd { margin-bottom: .6rem; }
  .band { margin-left: 0; }
  .sp-actions { width: 100%; }
  .sp-card { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: .5rem .8rem; padding: 1rem 1.1rem; }
  .sp-card > * { grid-column: 1 / -1; } .sp-card > .sp-ico { grid-column: 1; width: 2.4rem; height: 2.4rem; margin: 0; } .sp-card > .sp-ico + * { grid-column: 2; }
  main table.data caption { padding-left: 0; }
}
@media print { header.top nav, .nav-btn, .nav-open, .skip, footer.bottom .foot-links { display: none !important; } body { max-width: none; } .todo > li::before { border-color: #000; } }
`;

// The appeal form (/appeal, when disputes are open): send an appeal, show its reference code, look one up later.
export const DISPUTE_JS = String.raw`'use strict';
(function () {
  var form = document.getElementById('dispute'), result = document.getElementById('result');
  var look = document.getElementById('lookup'), found = document.getElementById('lookup-result');
  var query = new URLSearchParams(location.search);
  var STATES = { open: 'Waiting for a reviewer.', upheld: 'Upheld: the entry was taken off the list.', dismissed: 'Dismissed: the entry stays on the list.' };
  function say(box, lines) {
    while (box.firstChild) box.removeChild(box.firstChild);
    lines.forEach(function (line) {
      var p = document.createElement(line.code ? 'strong' : 'span');
      if (line.code) p.className = 'ref';
      p.textContent = line.text;
      box.appendChild(p);
      box.appendChild(document.createElement('br'));
    });
  }
  if (form) {
    if (query.get('type') === 'video') form.elements.type.value = 'video';
    if (query.get('id')) form.elements.id.value = query.get('id');
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = form.elements, body = { type: f.type.value, id: f.id.value.trim(), grounds: f.grounds.value };
      if (f.contact.value.trim()) body.contact = f.contact.value.trim();
      say(result, [{ text: 'Sending...' }]);
      fetch('/api/v1/disputes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (r.ok) {
              var ref = d.ref || d.reference || d.code;
              form.reset();
              if (ref) {
                say(result, [{ text: 'Received. Your reference code is:' }, { text: String(ref), code: true },
                  { text: 'Write it down now. It is the only way to look up the outcome, and it is not shown again.' }]);
                if (look) look.elements.ref.value = String(ref);
              } else say(result, [{ text: 'Received. A reviewer will look at it.' }]);
              result.focus();
              return;
            }
            say(result, [{ text: r.status === 404 ? 'That ID is not on the list, so there is nothing to appeal.'
              : r.status === 409 && d.error === 'already open' ? 'Not sent. Appeals about this entry are already waiting for a decision.'
              : r.status === 409 ? 'Not sent. An appeal about this entry was decided recently, and one more has already been sent.' + (d.reopens ? ' It reopens for appeals on ' + new Date(d.reopens).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }) + '.' : '')
              : r.status === 429 ? 'Too many appeals from this network today. Please try again tomorrow.'
              : d.error === 'bad contact' ? 'Not sent. The contact detail is too long, or this copy of the service still needs one.'
              : d.error === 'bad grounds' ? 'Not sent. Please say why the entry is wrong, in up to 2,000 characters.'
              : 'Not sent. Check the ID: a channel ID starts with UC and has 24 characters; a video ID has 11.' }]);
          });
        })
        .catch(function () { say(result, [{ text: 'Not sent: no connection.' }]); });
    });
  }
  if (look) {
    if (query.get('ref')) look.elements.ref.value = query.get('ref');
    look.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var ref = look.elements.ref.value.trim();
      if (!ref) return;
      say(found, [{ text: 'Looking...' }]);
      fetch('/api/v1/disputes/status?ref=' + encodeURIComponent(ref), { headers: { accept: 'application/json' } })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (!r.ok) {
              say(found, [{ text: r.status === 404 ? 'No appeal has that code. Check it, or it may have been deleted (closed appeals are deleted after a year).'
                : r.status === 429 ? 'Too many look-ups. Try again later.' : 'The look-up did not work. Try again later.' }]);
              return;
            }
            var state = d.state || d.status;
            var lines = [{ text: state === 'upheld' && d.relisted === true ? 'This entry was put back on the list after your appeal was upheld. You can appeal again.' : STATES[state] || ('State: ' + String(state || 'unknown')) }];
            if (d.reasonText || d.reason || d.note) lines.push({ text: 'Reason given: ' + [d.reasonText || d.reason, d.note].filter(function (x) { return typeof x === 'string' && x; }).join('. ') });
            say(found, lines);
          });
        })
        .catch(function () { say(found, [{ text: 'The look-up did not work: no connection.' }]); });
    });
  }
})();
`;

// On every page: the phone menu button; and when this browser holds a sign-in, the header's sign-in link becomes a small profile card (initials and
// name) with a menu. The marker is a plain cookie that grants nothing; the real session cookie is HttpOnly and only the
// server reads it. The name comes from the server; a failed look-up leaves the plain Sign in link as it was.
export const SITE_JS = String.raw`'use strict';
// The phone menu: with script, a real button says whether the menu is open (the checkbox is the no-script fallback).
(function () {
  var btn = document.getElementById('nav-open'), nav = document.getElementById('nav');
  document.documentElement.className = 'js';
  if (!btn || !nav) return;
  btn.hidden = false;
  function set(open) {
    nav.className = open ? 'open' : '';
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  btn.addEventListener('click', function () { set(btn.getAttribute('aria-expanded') !== 'true'); });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') { set(false); btn.focus(); }
  });
})();
// A GitHub picture that fails to load (blocked, offline, removed) is dropped so the initials underneath show. An error does not bubble,
// so it is heard in the capture phase; an inline onerror is not allowed by the content security policy.
if (document.addEventListener) document.addEventListener('error', function (ev) {
  var t = ev.target;
  if (t && t.tagName === 'IMG' && t.className === 'avimg' && t.parentNode) { t.parentNode.className += ' noimg'; t.parentNode.removeAttribute('aria-hidden'); }
}, true);
// A picture that failed before this script ran has already fired its error, so look at the ones on the page now.
(function () {
  var imgs = document.querySelectorAll ? document.querySelectorAll('img.avimg') : [];
  for (var i = 0; i < imgs.length; i++) {
    var im = imgs[i];
    if (im.complete && !im.naturalWidth && im.parentNode) { im.parentNode.className += ' noimg'; im.parentNode.removeAttribute('aria-hidden'); }
  }
})();
// The account menu (made by the server, see src/header.mjs): a button that opens a panel. Esc and a click outside close it,
// arrow keys move between the rows, and focus goes back to the button. Sign out is a POST, then the reviewer page.
(function () {
  var btn = document.getElementById('avbtn'), menu = document.getElementById('avmenu');
  if (!btn || !menu) return;
  function rows() { return Array.prototype.slice.call(menu.querySelectorAll('[role="menuitem"]')); }
  function set(open, focus) {
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open && focus) { var r = rows(); if (r.length) r[0].focus(); }
  }
  btn.addEventListener('click', function (ev) { ev.stopPropagation(); set(menu.hidden, false); });
  btn.addEventListener('keydown', function (ev) {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); set(true, true); }
  });
  menu.addEventListener('keydown', function (ev) {
    var r = rows(), i = r.indexOf(document.activeElement);
    if (ev.key === 'ArrowDown') { ev.preventDefault(); r[(i + 1) % r.length].focus(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); r[(i - 1 + r.length) % r.length].focus(); }
    else if (ev.key === 'Home') { ev.preventDefault(); r[0].focus(); }
    else if (ev.key === 'End') { ev.preventDefault(); r[r.length - 1].focus(); }
    else if (ev.key === 'Tab') { set(false); }
  });
  document.addEventListener('click', function (ev) { if (!menu.hidden && !menu.contains(ev.target) && ev.target !== btn) set(false); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !menu.hidden) { set(false); btn.focus(); } });
  var out = document.getElementById('signout');
  if (out) out.addEventListener('click', function () {
    out.disabled = true;
    fetch('/admin/logout', { method: 'POST', headers: { 'x-gsb': '1' } }).then(function () { location.assign('/moderate'); }, function () { out.disabled = false; });
  });
  // Opening the menu closes the phone's main menu, and the other way round.
  var nav = document.getElementById('nav'), nb = document.getElementById('nav-open');
  if (nb) nb.addEventListener('click', function () { set(false); });
  btn.addEventListener('click', function () { if (nav && nb && nb.getAttribute('aria-expanded') === 'true') { nav.className = ''; nb.setAttribute('aria-expanded', 'false'); } });
})();

// The bell's pull-out panel (made by the server, see src/header.mjs). Without script the bell is a plain link to the full page;
// with script the same link opens a panel under it with the unread notifications. Everything shown is put in with textContent.
(function () {
  function ago(ts, now) {
    var s = Math.max(0, Math.round(((now === undefined ? Date.now() : now) - ts) / 1000));
    if (s < 60) return 'Just now';
    var m = Math.floor(s / 60); if (m < 60) return m + ' min ago';
    var h = Math.floor(m / 60); if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
    var d = Math.floor(h / 24); if (d < 30) return d + (d === 1 ? ' day ago' : ' days ago');
    if (d < 365) return Math.floor(d / 30) + (Math.floor(d / 30) === 1 ? ' month ago' : ' months ago');
    return Math.floor(d / 365) + (Math.floor(d / 365) === 1 ? ' year ago' : ' years ago');
  }
  if (typeof window !== 'undefined') window.gsbAgo = ago;
  var bell = document.getElementById('bell'), panel = document.getElementById('bellpanel');
  if (!bell || !panel) return;
  var body = document.getElementById('bp-body'), all = document.getElementById('bp-all');
  var NS = 'http://www.w3.org/2000/svg', seq = 0;
  var ICONS = { bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 21h4', history: 'M4 12a8 8 0 1 0 2.5-5.8 M4 4v4h4 M12 8v4l3 2', queue: 'M4 6h16 M4 12h16 M4 18h10',
    help: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8 M12 17v.01',
    people: 'M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M3 20v-1a5 5 0 0 1 10 0v1 M16 5.5a3 3 0 0 1 0 5.5 M18 14a5 5 0 0 1 3 5v1', user: 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8z M4.5 20a7.5 7.5 0 0 1 15 0z',
    check: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M8 12.5l3 3 5-6' };
  var KIND = { announcement: 'bell', weekly: 'history', queue: 'queue', appeals: 'help', applications: 'people', overturned: 'user' };
  function svg(name) {
    var s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('class', 'ico'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    p.setAttribute('d', ICONS[name] || ICONS.bell); s.appendChild(p); return s;
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function clear() { while (body.firstChild) body.removeChild(body.firstChild); }
  function setCount(n) {
    n = Number(n) || 0;
    Array.prototype.forEach.call(document.querySelectorAll('[data-unread]'), function (e) { e.textContent = n > 99 ? '99+' : String(n); e.hidden = n === 0; });
    bell.setAttribute('aria-label', 'Notifications' + (n ? ', ' + n + ' unread' : ''));
    all.disabled = n === 0;
  }
  function post(path, data) {
    return fetch(path, { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'x-gsb': '1', 'content-type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (o) { if (!r.ok) throw new Error(o.error || 'error ' + r.status); return o; }); });
  }
  function state(small) {
    clear();
    var d = el('div', 'bp-state'); d.setAttribute('role', 'status'); d.appendChild(el('span', '', small)); body.appendChild(d);
  }
  function failed(signedOut) {
    clear();
    var d = el('div', 'bp-state'), b; d.setAttribute('role', 'alert');
    if (signedOut) { b = el('a', 'bp-retry', 'Signed out. Sign in again'); b.href = '/moderate'; }
    else { b = el('button', 'bp-retry', 'Could not load. Try again'); b.type = 'button'; b.addEventListener('click', load); }
    d.appendChild(b); body.appendChild(d); b.focus();
  }
  // After a redraw the focused row may be gone: put focus on the first row, or on the panel itself.
  function refocus() {
    var a = document.activeElement;
    if (a && a !== document.body && a !== document.documentElement) return;
    var first = panel.querySelector('.bp-item');
    (first || panel).focus();
  }
  function item(it) {
    var link = !!it.href, e = el(link ? 'a' : 'button', 'bp-item tone-' + (it.tone === 'action' ? 'action' : 'info') + (it.read ? '' : ' unread'));
    if (link) e.href = it.href; else e.type = 'button';
    e.setAttribute('data-key', it.key);
    var ic = el('span', 'bp-ico'); ic.appendChild(svg(KIND[it.kind])); e.appendChild(ic);
    var t = el('span', 'bp-txt'); t.appendChild(el('span', 'bp-t', it.title));
    if (it.text) t.appendChild(el('span', 'bp-x', it.text));
    if (it.kind === 'announcement' && it.ts) t.appendChild(el('span', 'bp-when', ago(it.ts)));
    e.appendChild(t); e.appendChild(el('span', 'bp-dot'));
    if (!it.read) e.setAttribute('aria-label', 'Unread: ' + it.title);
    e.addEventListener('click', function (ev) {
      if (e.classList.contains('unread')) {
        e.classList.remove('unread'); e.removeAttribute('aria-label');
        post('/admin/notifications/read', { key: it.key }).then(function (o) { setCount(o.unread); }, function () {});
      }
      // A link to another part of this same page only changes the hash: set it (the page listens) and close the panel.
      if (link && !(ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey || ev.button) && e.pathname === location.pathname && e.hash) { ev.preventDefault(); location.hash = e.hash; }
      set(false);
    });
    return e;
  }
  function list(items) { var ul = el('ul', 'bp-list'); items.forEach(function (it) { var li = el('li'); li.appendChild(item(it)); ul.appendChild(li); }); return ul; }
  function render(out) {
    clear();
    var unread = out.items.filter(function (i) { return !i.read; }), read = out.items.filter(function (i) { return i.read; });
    unread.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); }); read.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); }); read = read.slice(0, 3);
    setCount(out.unread);
    if (!unread.length) {
      var d = el('div', 'bp-state'); d.setAttribute('role', 'status'); d.appendChild(svg('check')); d.appendChild(el('strong', '', 'You are all caught up')); d.appendChild(el('span', '', 'Nothing new is waiting for you.')); body.appendChild(d);
    } else body.appendChild(list(unread));
    if (read.length) {
      var det = el('details', 'bp-earlier'); det.appendChild(el('summary', '', 'Earlier (' + read.length + ')')); det.appendChild(list(read)); body.appendChild(det);
    }
    refocus();
  }
  function load() {
    var mine = ++seq;
    state('Loading...');
    fetch('/admin/notifications', { credentials: 'same-origin', headers: { 'x-gsb': '1', accept: 'application/json' }, cache: 'no-store' })
      .then(function (r) { if (!r.ok) { var er = new Error('error ' + r.status); er.status = r.status; throw er; } return r.json(); })
      .then(function (o) { if (mine === seq && !panel.hidden) render({ items: o.items || [], unread: o.unread }); },
        function (er) { if (mine === seq && !panel.hidden) failed(er && er.status === 401); });
  }
  function set(open, focus) {
    panel.hidden = !open; bell.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      var av = document.getElementById('avbtn'), menu = document.getElementById('avmenu');
      if (av && menu) { menu.hidden = true; av.setAttribute('aria-expanded', 'false'); }
      var nav = document.getElementById('nav'), nb = document.getElementById('nav-open');
      if (nav && nb && nb.getAttribute('aria-expanded') === 'true') { nav.className = ''; nb.setAttribute('aria-expanded', 'false'); }
      load(); panel.focus();
    } else { seq++; if (focus) bell.focus(); }
  }
  bell.addEventListener('click', function (ev) {
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey || ev.button) return;
    ev.preventDefault(); set(panel.hidden);
  });
  all.addEventListener('click', function () {
    all.disabled = true;
    post('/admin/notifications/read', { all: true }).then(function (o) {
      Array.prototype.forEach.call(panel.querySelectorAll('.bp-item.unread'), function (e) { e.classList.remove('unread'); e.removeAttribute('aria-label'); });
      setCount(o.unread); load();
    }, function () { all.disabled = false; });
  });
  panel.addEventListener('keydown', function (ev) {
    var rows = Array.prototype.slice.call(panel.querySelectorAll('.bp-item')), i = rows.indexOf(document.activeElement);
    if (ev.key === 'ArrowDown' && rows.length) { ev.preventDefault(); rows[i < 0 ? 0 : Math.min(i + 1, rows.length - 1)].focus(); }
    else if (ev.key === 'ArrowUp' && rows.length) { ev.preventDefault(); rows[i <= 0 ? 0 : i - 1].focus(); }
  });
  document.addEventListener('click', function (ev) { if (!panel.hidden && !panel.contains(ev.target) && !bell.contains(ev.target)) set(false); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !panel.hidden) { set(false, true); } });
  document.addEventListener('focusin', function (ev) { if (!panel.hidden && !panel.contains(ev.target) && !bell.contains(ev.target)) set(false); });
  var av2 = document.getElementById('avbtn'), nb2 = document.getElementById('nav-open');
  if (av2) av2.addEventListener('click', function () { if (!panel.hidden) set(false); });
  if (nb2) nb2.addEventListener('click', function () { if (!panel.hidden) set(false); });
})();

// Numbers with data-count count up from zero once, unless the visitor prefers less motion.
(function () {
  var items = document.querySelectorAll('[data-count]');
  if (!items.length || !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  Array.prototype.forEach.call(items, function (el) {
    var end = Number(el.getAttribute('data-count'));
    if (!isFinite(end) || end <= 0) return;
    var t0 = null;
    function step(t) {
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / 900);
      el.textContent = String(Math.round(end * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step); else el.textContent = String(end);
    }
    el.textContent = '0';
    requestAnimationFrame(step);
  });
})();
`;

// The page that follows a GitHub sign-in: carries the next local page in data-next and goes there at once, replacing itself in the
// history (so Back does not return to it). Only a local path is followed.
export const CONTINUE_JS = String.raw`'use strict';
(function () {
  var next = document.body && document.body.getAttribute('data-next');
  if (next && /^\/(?!\/)[A-Za-z0-9\/?&=_.#-]*$/.test(next)) location.replace(next);
})();
`;
