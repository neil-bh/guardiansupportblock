# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/). Dates are Europe/London. The API is `v1`, additive only (see docs/API.md).

## [Unreleased]

### Added
- `COFFEE_URL`, an optional second address for giving. The Sponsor page shows a button for each address set, `COFFEE_URL` first, then one for
  starring the repository on GitHub. A Buy Me a Coffee address gets that site's own button picture, drawn in the page.

### Changed
- A calmer, neutral look for the website and the README pictures, with violet kept for buttons, links and the logo; photographs and coloured icons
  (Phosphor Icons, MIT) in place of the line drawings, served by the service itself; GitHub, OpenAPI and Creative Commons logos, credited in the footer.
- The social preview picture is redrawn in the same look.
- New logo: a violet hexagon holding three linked rings and a tick. The website, the browser-tab icon, the README banner and the social
  preview all draw it from `src/mark.mjs`; `tools/make-art` redraws the pictures.
- The review queue shows more of each title, on up to two lines (three on a phone): Watch, Block, Don't block and Skip are icons
  (phones keep the words), the Key explains them, and dates have a two-digit year. Don't block is now a tick, so it does not look like Block.

### Fixed
- Migration `0008_notifications` records itself, so a deploy no longer runs it, and saves a copy of the database, every time.

## [1.1.0]

### Added
- Anonymous usage counts: `POST /api/v1/count`, for the GuardianTube app. A TV says at most once a day whether it is its first count ever,
  this week or this month, and the service adds to totals. No identifier and no record per TV. New migration `0012_usage_counts.sql`.
- App usage, an owner-only page (`/moderate/usage`): active and first-time TVs, app and TV software versions, features in use where a parent
  agreed, the service's own counts, and download counts read from GitHub.

### Changed
- The privacy page explains the counts and how to switch them off. "No analytics" on the home page now says "no tracking".

## [1.0.0] - first release

GuardianSupportBlock is a community-reviewed shared block list for GuardianTube and any other app that wants it.

### Service
- Public API (`/api/v1`): reports of channels and videos under a random install ID (only a one-way SHA-256 hash is kept), word reports,
  appeals, optional encrypted backups, status, transparency figures and an OpenAPI description.
- Nothing is listed until a reviewer approves it. Every decision is logged and the owner can revert it.
- The published list at `/list/manifest.json` and `/list/rules-v1.json` (SHA-256 checked) and open data under CC BY-SA 4.0.
- Limits on every public write route, a shared daily write budget, and a daily tidy-up that deletes data on a schedule.

### Also in 1.0.0
The API stays `v1` and additive.
- GitHub sign-in: bursts from one network are turned away by Cloudflare's rate limiter before the database is touched (the optional
  `SIGNIN_RATE` binding, see `wrangler.example.toml`).
- A Sponsor page (`/sponsor`). Its link to a funding platform appears only when the operator sets `FUNDING_URL`.
- Service status: checks every five minutes (a second cron), a 90-day history per component on `/status`, incident notes the owner writes by hand,
  `GET /api/v1/status/history` and an Atom feed at `/status.atom`. New migration `0010_status_stats.sql`.
- `GET /api/v1/status` also carries `software`, `openRegistrations` and `updatedAt`.
- Docs: a reference rendered from the OpenAPI description (`/api-docs/reference`), a Types page, a changelog page and a guide to running your own copy.
- Stats: the last 52 weeks, reports handled, time to a decision and the share of appeals upheld, as counts only, with a "data last updated" line.

### Reviewers
- Reviewers and the owner sign in with GitHub (OAuth web flow, PKCE, scope `read:user` only). Applying needs a GitHub account of a minimum age.
  The owner can also invite a reviewer by GitHub username with a one-time link.
- Review queue, history, appeals, per-reviewer limits, second look at new whole-channel listings, bulk undo by reviewer.
- Notifications: a bell, owner announcements and computed items.
- An owner break-glass password and a bearer token for the tools, used only while GitHub sign-in is not set up or the fallback is switched on.

### Website
- Home, how it works, FAQ, about, guidelines, appeal, transparency, stats, open data, privacy, security, status, API docs, apply, reviewer handbook
  and code of conduct, with the GuardianTube app's own pages on its own site.

### Tools
- `tools/pool-deploy`, `tools/pool-dev`, `tools/pool-admin`, `tools/pool-set-password` and the gate `tools/check`.
