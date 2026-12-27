// SPDX-License-Identifier: AGPL-3.0-only
// The signed-in part of the header: a bell (Notifications, with an unread count) and a round avatar button that opens a
// small account menu. Rendered on the server from the session on every page, so it is there in the first answer after a
// sign-in. The behaviour (open, close, Esc, outside click, focus) is in /assets/site.js. No inline style anywhere (the
// content security policy forbids it): the avatar colour is one of twelve classes.

export const esc = (v) => String(v === null || v === undefined ? '' : v)
  .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 24 x 24 line icons, one path each, drawn with a stroke.
const PATHS = {
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 21h4',
  user: 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8z M4.5 20a7.5 7.5 0 0 1 15 0z',
  queue: 'M4 6h16 M4 12h16 M4 18h10',
  chart: 'M4 20h16 M7 20v-6 M12 20V6 M17 20v-9',
  people: 'M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M3 20v-1a5 5 0 0 1 10 0v1 M16 5.5a3 3 0 0 1 0 5.5 M18 14a5 5 0 0 1 3 5v1',
  history: 'M4 12a8 8 0 1 0 2.5-5.8 M4 4v4h4 M12 8v4l3 2',
  help: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8 M12 17v.01',
  out: 'M10 4H5v16h5 M15 8l4 4-4 4 M19 12H9',
  check: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M8 12.5l3 3 5-6'
};
export const icon = (name) => '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' + PATHS[name] + '"/></svg>';

// Two letters from the login (for "sam-b" that is "SB"), and one of twelve colours picked by a hash of it: the same person
// always gets the same colour. A reviewer who signed in with GitHub also gets their GitHub picture, derived from the numeric id (no
// URL is stored); the initials sit underneath it and show again if the picture fails to load (site.js swaps it out).
export function initials(name) {
  const parts = String(name || '?').trim().split(/[^a-zA-Z0-9]+/).filter(Boolean);
  if (!parts.length) return '?';
  return ((parts[0][0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : (parts[0][1] || ''))).toUpperCase();
}
export function hue(name) {
  let h = 5381;
  for (const ch of String(name || '')) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0;
  return h % 12;
}
export const AVATAR_HOST = 'https://avatars.githubusercontent.com';
export const avatarUrl = (id) => (/^[1-9][0-9]{0,14}$/.test(String(id)) ? AVATAR_HOST + '/u/' + id + '?s=64' : null);
export function avatar(name, big, githubId) {
  const url = avatarUrl(githubId), px = big ? 45 : 34;
  const img = url ? '<img class="avimg" src="' + url + '" alt="' + esc(name) + '" width="' + px + '" height="' + px + '" referrerpolicy="no-referrer" loading="lazy" decoding="async">' : '';
  return '<span class="avatar hue' + hue(name) + (big ? ' big' : '') + '"' + (url ? '' : ' aria-hidden="true"') + '>' + (url ? '<span class="avtxt" aria-hidden="true">' + esc(initials(name)) + '</span>' : esc(initials(name))) + img + '</span>';
}

const roleName = (me) => (me.role === 'owner' ? 'Owner' : 'Reviewer');
const countText = (n) => (n > 99 ? '99+' : String(n));

// `me`: { role: 'owner' | 'moderator', username, displayName, unread }. Returns the markup for the right-hand end of the header.
export function headerEnd(me, here) {
  const name = me.displayName || me.username, n = Math.max(0, Number(me.unread) || 0);
  const cur = (href) => (href === here ? ' aria-current="page"' : '');
  const row = (href, label, ico, extra) => '<a role="menuitem" class="mi" href="' + href + '"' + cur(href) + '>' + icon(ico) + '<span>' + label + '</span>' + (extra || '') + '</a>';
  // The bell is a real link to the full page (it works without script); with script the same element opens the panel below it.
  const bell = '<div class="bellwrap"><a class="bell" id="bell" href="/moderate/notifications"' + cur('/moderate/notifications') + ' aria-haspopup="dialog" aria-expanded="false" aria-controls="bellpanel" aria-label="Notifications' + (n ? ', ' + n + ' unread' : '') + '">' + icon('bell') +
    '<span class="bell-n" data-unread' + (n ? '' : ' hidden') + '>' + (n ? countText(n) : '') + '</span></a>' +
    '<div class="bellpanel" id="bellpanel" role="dialog" aria-label="Notifications" tabindex="-1" hidden>' +
    '<div class="bp-head"><h2 class="bp-title">Notifications</h2><button type="button" class="bp-all" id="bp-all" disabled>Mark all as read</button></div>' +
    '<div class="bp-body" id="bp-body" aria-live="polite"></div>' +
    '<div class="bp-foot"><a href="/moderate/notifications">See all notifications</a></div></div></div>';
  const menu = '<div class="avwrap"><button type="button" class="avbtn" id="avbtn" aria-haspopup="menu" aria-expanded="false" aria-controls="avmenu" aria-label="Account menu for ' + esc(name) + '">' + avatar(name, false, me.githubId) + '</button>' +
    '<div class="avmenu" id="avmenu" role="menu" aria-label="Account" hidden>' +
    '<div class="avhead">' + avatar(name, true, me.githubId) + '<div class="avwho"><span class="avsub">Signed in as</span><strong class="avname">' + esc(name) + '</strong><span class="avrole ' + (me.role === 'owner' ? 'owner' : 'rev') + '">' + roleName(me) + '</span></div></div>' +
    row('/moderate', 'Review queue', 'queue') +
    row('/moderate/account', 'My reviewer profile', 'user') +
    row('/moderate/notifications', 'Notifications', 'bell', '<span class="mi-n" data-unread' + (n ? '' : ' hidden') + '>' + (n ? countText(n) : '') + '</span>') +
    (me.role === 'owner' ? row('/moderate/moderators', 'Reviewers', 'people') + row('/moderate/usage', 'App usage', 'chart') + row('/moderate/incidents', 'Status notes', 'history') : '') +
    row('/moderate#history', 'History', 'history') +
    row('/moderators/handbook', 'Help and handbook', 'help') +
    '<hr class="avsep">' +
    '<button type="button" role="menuitem" class="mi out" id="signout">' + icon('out') + '<span>Sign out</span></button>' +
    '</div></div>';
  return '<div class="hdr-end" id="hdr-end">' + bell + menu + '</div>';
}
