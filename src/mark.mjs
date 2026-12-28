// SPDX-License-Identifier: AGPL-3.0-only
// The GuardianSupportBlock mark, in one place: a rounded violet hexagon, three linked rings (a community, joined up) and
// a tick in the middle (checked by a person). The pages, the browser-tab icon and the pictures in docs/images are all
// drawn from here (tools/make-art).
import { ACCENT } from './site.mjs';

export const BOX = 440; // the mark is drawn in a 440 x 440 box, its centre at (220, 220)

// Colours for pictures. On a dark background the hexagon is lighter, so its edge still shows and the white rings stay clear.
export const ON_LIGHT = { hex: ACCENT, disc: '#8f73ea' };
export const ON_DARK = { hex: '#7459e6', disc: '#a78ff5' };

// A pointy-top hexagon with rounded corners: R from centre to (unrounded) corner, t from corner to where the curve starts.
function hexagon(R, t) {
  const at = (a, r) => [220 + r * Math.sin(a), 220 - r * Math.cos(a)];
  const n = (v) => String(Math.round(v * 10) / 10), k = t / R;
  let d = '';
  for (let i = 0; i < 6; i++) {
    const c = at(i * Math.PI / 3, R), before = at((i - 1) * Math.PI / 3, R), after = at((i + 1) * Math.PI / 3, R);
    const toward = (p) => n(c[0] + (p[0] - c[0]) * k) + ' ' + n(c[1] + (p[1] - c[1]) * k);
    d += (i ? 'L' : 'M') + toward(before) + 'A' + n(t * Math.sqrt(3)) + ' ' + n(t * Math.sqrt(3)) + ' 0 0 1 ' + toward(after);
  }
  return d + 'z';
}
const HEX = hexagon(221.7, 36.4);
// `paint` is a colour (#...), or a class name for the pages, where the stylesheet follows light and dark.
const fill = (paint) => (paint[0] === '#' ? 'fill' : 'class') + '="' + paint + '"';
const ring = (c, [x, y], r, w, more) => '<circle ' + (more || '') + fill(c.hex) + ' cx="' + x + '" cy="' + y + '" r="' + r + '" stroke="#fff" stroke-width="' + w + '"/>';

/** The whole mark. `move` (three attribute strings) lets a picture animate its rings. */
export const mark = (c, move = []) => '<path ' + fill(c.hex) + ' d="' + HEX + '"/>' +
  '<path fill="none" stroke="#fff" stroke-width="21" d="M220 98 107.5 281h225z"/>' +
  [[220, 98], [107.5, 281], [332.5, 281]].map((p, i) => ring(c, p, 35, 23.5, move[i])).join('') +
  '<circle ' + fill(c.disc) + ' cx="220" cy="219" r="48"/>' +
  '<path fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" d="M197 223l16 14 31-34"/>';

/** For small sizes (a browser tab, the site header): bigger rings and no tick, which would only blur. */
export const small = (c) => '<path ' + fill(c.hex) + ' d="' + HEX + '"/>' +
  '<path fill="none" stroke="#fff" stroke-width="28" d="M220 106 112 284h216z"/>' +
  [[220, 106], [112, 284], [328, 284]].map((p) => ring(c, p, 40, 30)).join('');
