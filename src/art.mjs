// SPDX-License-Identifier: AGPL-3.0-only
// Pictures for the public pages: inline SVG and plain markup, drawn here (nothing is loaded from anywhere).
// Colours come from the stylesheet's classes, so they follow light and dark.
const svg = (cls, view, inner, label) => '<svg class="' + cls + '" viewBox="' + view + '" ' + (label ? 'role="img" aria-label="' + label + '"' : 'aria-hidden="true"') + ' focusable="false">' + inner + '</svg>';

// Our mark: a hexagon with three linked nodes (a community, joined up); GuardianTube's is a shield with a tick. Header-sized, filled with the page accent.
export const mark = () => '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2l8.5 5v10L12 22l-8.5-5V7z" stroke-linejoin="round"/>' +
  '<path class="s-on" d="M12 8.6l-3.4 5.6h6.8z" fill="none" stroke-width="1.4" stroke-linejoin="round"/>' +
  '<g class="f-on"><circle cx="12" cy="8.4" r="1.9"/><circle cx="8.5" cy="14.3" r="1.9"/><circle cx="15.5" cy="14.3" r="1.9"/></g></svg>';

// The GitHub mark (Octicon mark-github, MIT licence), drawn inline so nothing is fetched from another site.
export const githubMark = (cls) => '<svg class="' + cls + '" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>';

// A stack of blocks, one of them linked to a ring of others: the big picture on the home page.
export const blocks = () => svg('art blocks', '0 0 360 250',
  '<rect class="f-raised s-line" x="10" y="10" width="340" height="230" rx="18" stroke-width="3"/>' +
  [[44, 150], [136, 150], [228, 150], [90, 98], [182, 98], [136, 46]].map(([x, y], i) =>
    '<rect class="' + (i === 5 ? 'f-accent' : 'f-surface s-accent') + '" x="' + x + '" y="' + y + '" width="84" height="44" rx="8" stroke-width="2.5"/>' +
    '<rect class="' + (i === 5 ? 'f-on' : 'f-line') + '" x="' + (x + 14) + '" y="' + (y + 14) + '" width="' + (i % 2 ? 40 : 54) + '" height="7" rx="3.5"/>' +
    '<rect class="' + (i === 5 ? 'f-on' : 'f-line') + '" x="' + (x + 14) + '" y="' + (y + 27) + '" width="28" height="6" rx="3"/>').join('') +
  '<path class="s-accent" d="M178 90l0 8M132 142l0 8M224 142l0 8M132 142l-20-0M224 142l20 0" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="3 5"/>',
  'A stack of blocks, each one a listed entry, with the top block highlighted');

// Four step icons, all the same size and drawing style: a 64 x 64 tile, a 2.5px line, the accent for the main shape.
const icon = (inner) => svg('step-ico', '0 0 64 64', inner);
const ICONS = {
  parent: icon('<rect class="f-tile" x="2" y="2" width="60" height="60" rx="16"/><circle class="f-accent" cx="32" cy="23" r="8"/><path class="f-accent" d="M17 49c0-9 6.7-14 15-14s15 5 15 14z"/><path class="s-block" d="M44 14l8 8M52 14l-8 8" fill="none" stroke-width="3" stroke-linecap="round"/>'),
  review: icon('<rect class="f-tile" x="2" y="2" width="60" height="60" rx="16"/><rect class="f-surface s-accent" x="16" y="13" width="26" height="34" rx="4" stroke-width="2.5"/><path class="s-accent" d="M22 22h14M22 29h14M22 36h8" stroke-width="2.5" stroke-linecap="round" fill="none"/><circle class="f-keep" cx="44" cy="44" r="10"/><path class="s-on" d="M39.5 44l3.4 3.4 6-7" fill="none" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>'),
  list: icon('<rect class="f-tile" x="2" y="2" width="60" height="60" rx="16"/><rect class="f-surface s-accent" x="17" y="11" width="30" height="42" rx="5" stroke-width="2.5"/><path class="s-accent" d="M24 23h16M24 32h16M24 41h10" stroke-width="2.5" stroke-linecap="round" fill="none"/><path class="f-accent" d="M44 6v12l-5-3-5 3V6z" transform="translate(4 0)"/>'),
  apps: icon('<rect class="f-tile" x="2" y="2" width="60" height="60" rx="16"/><rect class="f-surface s-accent" x="11" y="15" width="42" height="28" rx="4" stroke-width="2.5"/><path class="s-accent" d="M24 50h16M32 43v7" stroke-width="2.5" stroke-linecap="round"/><path class="f-accent" d="M28 23v12l11-6z"/>')
};

// The four-step journey: a parent blocks a channel, a person reviews it, it joins the shared list, apps hide it.
export const flow = () => '<ol class="flow" aria-label="From one parent\'s block to every app that uses the list">' +
  [['parent', 'A parent blocks a channel', 'In an app such as GuardianTube. Telling other families is a separate switch (Suggest my blocks for review), off until they turn it on.', 'Sends an ID and a category'],
    ['review', 'A person reviews it', 'A volunteer reviewer checks the report against the guidelines. More reports move it up the queue. Reports never list anything by themselves.', 'A human decision, every time'],
    ['list', 'It joins the shared list', 'A small file of channel and video IDs, each with a category. Apps check that the file arrived undamaged before they use it.', 'IDs and categories only'],
    ['apps', 'Apps that use the list hide it', 'An app such as GuardianTube hides listed entries in the categories a parent has left on. A parent can switch off a category, or the whole shared list, at any time.', 'Your switches decide']]
    .map(([k, t, p, tag], i) => '<li class="step s' + (i + 1) + '"><span class="num" aria-hidden="true">' + (i + 1) + '</span>' + ICONS[k] +
      '<strong>' + t + '</strong><span class="why">' + p + '</span><span class="tag">' + tag + '</span></li>').join('') + '</ol>';

// Three privacy promises, each one true as written (the privacy page has the detail).
export const promises = () => '<div class="panel tint"><h2>Your privacy</h2><ul class="promises">' +
  [['No accounts for families, no names', 'The app makes a random install code for itself. The service keeps only a one-way hash of it, and only once you share something.'],
    ['Never a watch history', 'What your child watches is not sent to us. When you share a block, the channel or video ID, a category and the app version are sent with the install code.'],
    ['Your words stay on your TV', 'A blocked word is never sent. Sharing is off until you switch it on, and you can switch it off again at any time.']]
    .map(([t, p]) => '<li>' + svg('tick', '0 0 24 24', '<circle class="f-keep" cx="12" cy="12" r="11"/><path class="s-on" d="M7 12.5l3.2 3.2L17 9" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>') +
      '<span><strong>' + t + '</strong><span class="why">' + p + '</span></span></li>').join('') +
  '</ul><p class="note"><a href="/privacy">Read exactly what leaves the TV, and when</a></p></div>';

// What one entry on the shared list looks like.
export const listCard = (category) => '<figure class="mock" aria-label="Example of an entry on the shared list"><div class="entry">' +
  '<div class="entry-top"><span class="entry-ico">' + svg('', '0 0 24 24', '<path d="M4 9h16v11H4z M7 6h10 M9.5 3.5h5 M10.5 12.3v4.4l3.8-2.2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>') + '</span>' +
  '<div><strong>Example channel</strong><div class="muted">Channel</div></div><span class="pill block">Listed</span></div>' +
  '<div class="entry-meta"><span class="pill">' + category + '</span><span class="muted">Checked by a person</span></div>' +
  '<p class="muted">What the list holds: an ID and a category. Not who reported it, not who decided, and not what anyone watched.</p></div>' +
  '<figcaption>Example of an entry on the shared list.</figcaption></figure>';
