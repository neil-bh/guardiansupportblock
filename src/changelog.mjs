// SPDX-License-Identifier: AGPL-3.0-only
// What changed, in the order it was released: the data behind /api-docs/changelog. CHANGELOG.md in the repository carries the
// same version headings (tests/pool-extras.test.js keeps the two in step).
export const CHANGELOG = [
  { version: '1.1.0', note: 'Additive: nothing in v1 changed.', items: [
    'POST /api/v1/count: anonymous usage counts from the GuardianTube app, at most once a day per install. Totals only, no identifier, and a parent can switch it off.',
    'The privacy page explains the counts.'
  ] },
  { version: '1.0.0', note: 'The first release. The API is v1 and additive: nothing will be removed or changed in meaning.', items: [
    'The public API under /api/v1: reports, word reports, appeals, optional encrypted backups, status, transparency figures and an OpenAPI description.',
    'The shared list at /list/manifest.json and /list/rules-v1.json, checked by SHA-256, and open data under CC BY-SA 4.0.',
    'Reviewers and the owner sign in with GitHub. Nothing is listed until a reviewer approves it, and every decision is logged.',
    'A Sponsor page. Its link to a funding platform appears only when the operator sets one.',
    'Service status with a 90-day history for the website, the API, the shared list and report intake, written by checks every five minutes, plus incident notes and an Atom feed.',
    'GET /api/v1/status/history, and the extra fields software, openRegistrations and updatedAt in GET /api/v1/status.',
    'A reference rendered from the OpenAPI description, a Types page, a changelog page and a guide to running your own copy.',
    'Stats by week for the last 52 weeks, with handled reports, time to a decision and the share of appeals upheld, as counts only.'
  ] }
];
