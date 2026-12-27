// SPDX-License-Identifier: AGPL-3.0-only
// The Sponsor page. Giving is a plain link to a platform the owner has chosen: COFFEE_URL (shown first) and FUNDING_URL,
// each optional and https only. Nothing here takes payment details, loads a payment script or counts clicks. With no
// address set, the page says plainly that there is nothing to give yet and where help is useful.

// The address when it is a plain https one (no credentials in it, no spaces), else ''. Used for EXTERNAL_STATUS_URL too.
export function httpsUrl(value) {
  const v = String(value || '').trim();
  if (!/^https:\/\/[^\s"'<>]+$/.test(v)) return '';
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password ? u.href : '';
  } catch (e) { return ''; }
}

// The places to give that are set to a usable address, the preferred one first. Empty: nothing to give to.
export const fundingUrls = (env) => [...new Set([env && env.COFFEE_URL, env && env.FUNDING_URL].map(httpsUrl).filter(Boolean))];

const heartPath = (cx, cy, k) => {
  const f = (x, y) => (cx + x * k).toFixed(1) + ' ' + (cy + y * k).toFixed(1);
  return 'M' + f(0, 4) + 'C' + f(-6, -1) + ' ' + f(-6, -6) + ' ' + f(-3, -6) + 'C' + f(-1.5, -6) + ' ' + f(0, -4.5) + ' ' + f(0, -4.5) +
    'C' + f(0, -4.5) + ' ' + f(1.5, -6) + ' ' + f(3, -6) + 'C' + f(6, -6) + ' ' + f(6, -1) + ' ' + f(0, 4) + 'Z';
};
const ICON = (d) => '<span class="sp-ico"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + d + '</svg></span>';
const ICONS = {
  cloud: '<path d="M7 18a4 4 0 0 1-.6-7.95A6 6 0 0 1 18 9.5 4.3 4.3 0 0 1 17.5 18z"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 5.3a3 3 0 0 1 0 5.4M17.5 14a5.5 5.5 0 0 1 3 5"/>',
  code: '<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 5l-3 14"/>',
  tick: '<path d="M4 12.5l5 5L20 6.5"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
};
// Decorative picture: a shield held up by a heart, with small hearts rising. Moves only for visitors who have not asked for less motion.
const art = () => '<svg class="sp-art" viewBox="0 0 240 240" aria-hidden="true" focusable="false">' +
  '<circle class="sp-ring" cx="120" cy="124" r="108"/>' +
  '<g class="sp-bob"><path class="sp-shield" transform="translate(36 28) scale(7)" d="M12 2l8 3v6c0 5-3.4 9.2-8 11-4.6-1.8-8-6-8-11V5z"/>' +
  '<path class="sp-hold" d="' + heartPath(120, 108, 7) + '"/></g>' +
  '<g class="sp-hearts">' + [[48, 190, .8], [190, 200, 1], [30, 120, .6], [205, 130, .7], [150, 215, .6]].map(([x, y, k]) => '<path class="sp-float" d="' + heartPath(x, y, k) + '"/>').join('') + '</g></svg>';
const card = (icon, title, text, href) => (href ? '<a class="sp-card" href="' + href + '">' : '<div class="sp-card">') + ICON(ICONS[icon]) + '<h3>' + title + '</h3><p>' + text + '</p>' + (href ? '</a>' : '</div>');

const HEART_SVG = '<svg class="sp-heart" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 14.5C-4 7 2.5-.5 8 4.2 13.5-.5 20 7 8 14.5z"/></svg>';
const STAR_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 1l2.1 4.4 4.9.7-3.5 3.4.8 4.8L8 12l-4.3 2.3.8-4.8L1 6.1l4.9-.7z"/></svg>';
const PLATFORMS = {
  'buymeacoffee.com': { label: 'Buy me a coffee', heart: '', icon: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M2 5h10v1h.5a2.5 2.5 0 0 1 0 5h-.8A4 4 0 0 1 8 13.5H6a4 4 0 0 1-4-4zm10 2.5v2h.5a1 1 0 0 0 0-2zM4.3 1h1.4v2.6H4.3zm3.5 0h1.4v2.6H7.8z"/></svg>' },
  'github.com': { label: 'Sponsor on GitHub', icon: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>' },
};

export function sponsorMain({ env, esc, out, sourceUrl }) {
  const urls = fundingUrls(env);
  const url = urls.length > 0;
  const hosts = [...new Set(urls.map((u) => new URL(u).hostname))];
  // The first button is the filled one; a second is outlined, so the preferred way stands out.
  const button = urls.map((u, i) => {
    const host = new URL(u).hostname;
    const p = PLATFORMS[host.replace(/^www\./, '')] || { label: 'Sponsor on ' + host, icon: '' };
    const heart = p.heart === undefined ? HEART_SVG : p.heart;
    return '<a class="btn' + (i ? ' ghost' : '') + '" href="' + esc(u) + '" rel="noopener noreferrer">' + p.icon + '<span>' + esc(p.label) + '</span>' + heart + '</a>';
  }).join('');
  // A star costs nothing, so it is offered with or without a place to give. A copy whose source is not on GitHub has none.
  const star = /^https:\/\/github\.com\//.test(sourceUrl) ? '<a class="btn ghost" href="' + esc(sourceUrl) + '" rel="noopener noreferrer">' + STAR_SVG + '<span>Star it on GitHub</span></a>' : '';
  const hero = '<section class="sp-hero"><div><p class="sp-eyebrow">Sponsor</p><h1>Help keep it free</h1>' +
    '<p class="lead">GuardianSupportBlock is a free, open block list for YouTube apps, run by volunteers. Sponsors help keep it that way.' +
    (url ? '' : ' There is nothing to pay for today.') + (star ? ' A star on GitHub costs nothing and helps others find it.' : '') + '</p></div>' +
    '<div class="sp-give"><div class="sp-actions">' + button + star + '</div><a class="sp-quiet" href="#help">Other ways to help</a>' +
    (url ? '<p class="note">' + (urls.length > 1 ? 'These open ' : 'This opens ') + esc(hosts.join(' and ')) + ' in your browser. Payment is handled there, never on this site.</p>' : '') +
    '</div>' + art() + '</section>';
  const goes = '<h2 class="sp-h2" id="goes">Where your support goes</h2><div class="sp-cards">' +
    card('cloud', 'Running costs', 'Today the service runs on Cloudflare\'s free tier, so there is little to pay. Support helps if usage outgrows it.') +
    card('people', 'Reviewers\' tools and time', 'Reviewers are volunteers and are not paid. Sponsorship does not pay for decisions or influence what is listed.') +
    card('code', 'Keeping it open', 'Documentation, tests and public source, so anyone can check the work and run their own copy.') + '</div>';
  const help = '<h2 class="sp-h2" id="help">Other ways to help</h2><p class="sp-sub">Money is not the only way, and it is not needed first.</p><div class="sp-cards">' +
    card('tick', 'Become a reviewer', 'Read the handbook, then help check reports.', '/apply') +
    card('chat', 'Report a problem', 'Found a mistake or have an idea? Open an issue in the ' + out(sourceUrl + '/issues', 'repository') + '.') +
    card('share', 'Tell other parents', 'Pass it on, or build an app on the list using the <a href="/api-docs">API</a>.') + '</div>';
  const know = '<div class="sp-know" id="rules"><h2>Good to know</h2><ul>' +
    (url ? '' : '<li>There is nothing to donate to at the moment, and no money is being asked for.</li>') +
    '<li>Sponsoring buys no features, no priority and no say over what is listed.</li>' +
    (url ? '<li>Payments are handled by ' + esc(hosts.join(' or ')) + (hosts.length > 1 ? ', separate sites with their own privacy policies.' : ', a separate site with its own privacy policy.') + '</li>' : '<li>If that changes, giving would be a plain link to a page run by the platform, never a form on this site.</li>') +
    '<li>Nothing is tracked on this site, and there are no ads.</li></ul></div>';
  return hero + goes + help + know;
}
