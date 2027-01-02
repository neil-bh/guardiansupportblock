# Architecture

> This document describes the service in this repository. The TV app has its own repository
> ([GuardianTube](https://github.com/neil-bh/guardiantube)), which holds the authoritative app detail; the app is described
> here only from the service's point of view.

GuardianTube has two halves that talk over HTTPS only when a parent allows it.

- **The TV app**: ES5 JavaScript (`core/`, `clients/tizen/`) bundled in front of TizenTube, of which GuardianTube is a fork. It
  filters YouTube's own TV responses on the device. It works fully offline and without the service.
- **The service, GuardianSupportBlock** (`src/`): a Cloudflare Worker with two D1 (SQLite) databases. It takes
  opt-in reports, lets reviewers review them, publishes the reviewed list, stores encrypted backups and serves the
  website and the API.

## Data flow

```mermaid
flowchart LR
  TV["TV app<br/>(a parent turned sharing on)"] -- "POST /api/v1/report<br/>channel or video ID + category" --> API["Worker<br/>report.mjs"]
  API --> Q[("D1 DB<br/>review queue:<br/>concerns, word_hits")]
  Q --> MOD["Reviewer<br/>/moderate (admin.mjs)"]
  MOD -- "block / don't block,<br/>reason + audit row" --> L[("D1 DB<br/>labels + audit")]
  L --> PUB["list.mjs<br/>manifest + rules-v1.json<br/>edge cache 10 min"]
  PUB -- "GET /list/*, SHA-256 checked,<br/>last good list kept" --> TVS["Every TV with<br/>'Use the shared block list' on"]
  TV -. "encrypted blob<br/>/api/v1/backup" .-> BK[("D1 DB BACKUPS<br/>ciphertext only")]
  BK -. "restore code on another TV" .-> TV
  L --> SITE["Public pages and downloads<br/>/stats /data /list/export.*"]
```

The service never lists anything on votes alone (`AUTO_PUBLISH` stays off). Reports only queue an item; a
person decides, and every decision is written to an audit log that can be reverted.

## What is stored where

| Data | Where | Notes |
|---|---|---|
| PIN, a parent's blocks and allows, profiles, word list, mode | the TV's browser storage (`yt-guardian-settings`, etc.), over the built-in `family.json` | never leaves the TV except in an encrypted backup the parent turns on |
| The downloaded shared list | TV storage `yt-guardian-list`, with its manifest version | replaced only when its SHA-256 matches |
| Random install ID | TV storage | the service stores only its one-way (SHA-256) hash |
| Reports (channel or video ID, category, vote) | service DB `DB`, tables for concerns and word hits | channels and videos only; deleted after a year; no names, titles, words or profiles |
| Decisions and the published list | service DB `DB`, labels and audit tables | the audit row stores the before-state so a decision can be reverted |
| Reviewer accounts, sessions, applications | service DB `DB` | no reviewer passwords (GitHub numeric id and login only); sessions only as SHA-256; applications deleted 90 days after a decision |
| Rate-limit counters | service DB `DB`, `rate` table | keyed by salted network hashes; pruned daily |
| Encrypted backups | service DB `BACKUPS` | ciphertext keyed by an id derived from the restore code; the service cannot read them |
| Secrets | Worker secret store | `ADMIN_TOKEN`, `SALT`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, optional `ADMIN_PASSWORD_HASH` (owner break-glass) and `YOUTUBE_API_KEY` |
| Operator deployment settings | `wrangler.toml` (git-ignored; template `wrangler.example.toml`) and `pool.url` | |

## Backups of the service itself

Both D1 databases can be exported with `wrangler d1 export`, and `tools/pool-deploy` saves a copy of the main
database before every migration. See [OPERATIONS.md](OPERATIONS.md). The TV's own backup (encrypted block list) is a
separate, opt-in feature described in [API.md](API.md#backup-format).

## How filtering works (TV)

`hook.js` wraps `JSON.parse` before TizenTube does, so TizenTube only sees filtered data. `core/youtube-tv.js` removes
blocked tiles from a TV response and refuses the player response of a blocked channel; `core/rules.js` decides
`allow` / `warn` / `block` for one ID (a parent's allow beats everything). Filtering is on the data, not the page, so
layout changes do not matter. A failed update keeps the last good list; a filter error removes the tiles it could not judge
and counts it (fail closed: a tile that cannot be checked is not shown).

**Modes.** *Approved* shows only listed channels; *blocklist* hides listed channels and categories.
**Names as well as IDs.** Signed-in tiles often carry no channel ID, so a parent's choice stores the name as well;
playback refusal is by ID once learned. **Profiles.** Every profile is filtered; a grown-up can pause filtering for
everyone on the TV for a limited time (15 minutes to 2 hours; changing profile ends it).

## Module map

### `src/` (the service, AGPL-3.0-only, modern JavaScript)
| File | Job |
|---|---|
| `worker.mjs` | routes, caching, the daily prune and the status cron (`scheduled`) |
| `common.mjs` | shared helpers: validation, hashing, rate limiting, JSON replies |
| `report.mjs` | public report and dispute routes |
| `backup.mjs` | the three backup routes |
| `list.mjs` | builds, caches and serves the manifest and the list |
| `admin.mjs` | reviewer and owner API (`/admin/*`): queue, decide, history, disputes |
| `session.mjs`, `password.mjs`, `github.mjs` | sessions, the owner's break-glass password, GitHub sign-in |
| `moderators.mjs`, `accounts.mjs` | reviewer accounts, applications, invites; their pages |
| `header.mjs`, `notifications.mjs` | the signed-in header (bell and account menu, made on the server) and the notification system (computed items, owner announcements, per-person state; table `announcements`, `notification_state`, migration 0008) |
| `moderate.mjs` | the `/moderate` queue page |
| `usage.mjs` | anonymous usage counts from the app (`/api/v1/count`) and the owner's App usage page |
| `stats.mjs`, `status.mjs`, `titles.mjs`, `links.mjs` | aggregate counts; service status checks and history; video titles via the YouTube API (optional); evidence links |
| `pages.mjs`, `docs.mjs`, `sponsor.mjs`, `changelog.mjs`, `assets.mjs`, `art.mjs`, `pictures.mjs` (the icons and photographs), `mark.mjs` (the logo), `site.mjs` | the public website (the service only: the app has its own site), the API pages, the Sponsor page, the changelog data, stylesheet and scripts, inline artwork, the site's constants. `pages.mjs` is known to be too large: a split is a welcome contribution, for instance the shared layout and helpers in one file and the reviewer pages in another |
| `public.mjs` | transparency data and the OpenAPI document |

### Databases and configuration
| File | Job |
|---|---|
| `schema.sql`, `backups-schema.sql`, `migrations/` | the two databases; migrations carry older ones forward |
| `wrangler.example.toml` | template configuration |

### `tools/`
| File | Job |
|---|---|
| `check` | the gate |
| `pool-dev` | run the service locally on `node:sqlite` |
| `make-art`, `wordmark.mjs` | redraw the logo pictures in `docs/images` from `src/mark.mjs` |
| `pool-deploy`, `pool-set-password`, `pool-admin` | deploy, set the owner's break-glass password, command-line moderation |

### `data/`
`categories.json`: the category definitions shared with the app (a copy of the app repository's file).
