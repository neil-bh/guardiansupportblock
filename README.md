# GuardianSupportBlock

A Cloudflare Worker with two D1 databases. It is the shared, community-reviewed block list for
[GuardianTube](https://github.com/neil-bh/guardiantube) and any other app that wants it. GuardianSupportBlock is a **separate, community-driven
project** with its own repository and its own website (indigo/violet); GuardianTube (the app: Samsung TVs today,
Android, Fire TV, Roku and others planned) has its own repository and website (teal/green), and each links to the other.
This repository serves the service's website and the API. Author: One Development; contact
onedevelopment.uk+guardiansupportblock@gmail.com; source: https://github.com/neil-bh/guardiansupportblock.
The website's constants (author, contact, source link, the GuardianTube site address) are in `src/site.mjs`. Licence: **AGPL-3.0-only** (see `LICENSE`); the published list is CC BY-SA 4.0. The app is GPL-3.0-only.

How it works: a parent who switches on sharing in the app sends a channel or video ID and a category under a random
install ID (the service keeps only a one-way SHA-256 hash). Reports only queue the item. **Nothing is listed until a reviewer
approves it**, every decision is logged and can be reverted, and the list is published at `/list/manifest.json` and
`/list/rules-v1.json`. Optional encrypted backups are stored separately and cannot be read by the service.

## Read next

| Doc | For |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | data flow, what is stored where, module map |
| [docs/API.md](docs/API.md) | the API, versioning policy, writing a client |
| [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md) | running your own copy |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | deploy, verify, roll back, back up, incidents |
| [docs/SECURITY.md](docs/SECURITY.md) | security notes |

## Run it locally

    tools/pool-dev     # http://127.0.0.1:8787, in-memory databases
    tools/check        # the gate: syntax, invariants, tests

## Tests

    node --test tests/*.test.js

## Files

Source is in `src/`: `worker.mjs` routes and the daily prune; `report.mjs`, `backup.mjs`, `list.mjs`, `admin.mjs`, `session.mjs`,
`password.mjs` (the owner's break-glass password only), `header.mjs`, `notifications.mjs`, `moderators.mjs`, `accounts.mjs`, `moderate.mjs`, `stats.mjs`, `titles.mjs`, `links.mjs`, `common.mjs`, `public.mjs` (open data, OpenAPI, transparency figures);
website: `pages.mjs`, `assets.mjs`, `art.mjs`, `site.mjs` (its constants); databases: `schema.sql`, `backups-schema.sql`,
`migrations/`; configuration template: `wrangler.example.toml` (copy to the git-ignored `wrangler.toml`).

## Configuration summary

Variables are listed with comments in `wrangler.example.toml`. Secrets (`ADMIN_TOKEN`, `SALT`,
`ADMIN_PASSWORD_HASH`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, optional `YOUTUBE_API_KEY`) are set by the deploy tools or `wrangler secret put`, never committed.
Source link, contact and author default to `src/site.mjs` and are configurable (`SOURCE_URL`, `CONTACT`, `OPERATOR`) so a fork can meet the
AGPL's section 13 without changing code.

## Sign-in

Reviewers, the owner and applicants sign in with **GitHub** (OAuth web flow with a one-time `state` and PKCE; scope `read:user` only: no email, no repositories).

- `GET /auth/github` starts it (`?intent=apply` for an application, `?invite=<token>` for an owner's invite link, `?next=` only a page of ours). `GET /auth/github/callback` finishes it:
  the Worker exchanges the code with GitHub and reads `/user`; the browser never sees GitHub's token, and nothing of it is stored.
- An account is the GitHub **numeric id**. A reviewer's **username is fixed** when the account is made or approved (limits, the log and "who listed it" are keyed on it); their current GitHub login is only a label, refreshed at each sign-in, so a renamed GitHub account keeps the account and a stranger who takes a freed login gets a different, new one (a name clash is refused at approval). The owner is the login in `OWNER_GITHUB`
  (**required, no default**: with GitHub configured but `OWNER_GITHUB` unset or not a valid login, sign-in answers `not_configured` and the break-glass form stays shut); the first owner sign-in pins their numeric id, so a renamed or re-registered login cannot take it over, and every login the owner has used is kept and closed to reviewers.
- A GitHub account that is not a reviewer is sent to apply. Applying needs the GitHub sign-in first (an account at least `MIN_GITHUB_AGE_DAYS`, default 30, old; one waiting
  request per account); approving gives the account at once, with no link and no password. The owner can also add a reviewer by GitHub username: the invite link works once, for 3 days, for that login only.
- **Break-glass:** the owner password / token form (`POST /admin/login`) works only while `GITHUB_CLIENT_ID` is not set, or when `ALLOW_PASSWORD_FALLBACK=1`. The sign-in page says when GitHub sign-in is not set up.
- Variables: `SITE_URL`, `OWNER_GITHUB` (required), `MIN_GITHUB_AGE_DAYS`, `ALLOW_PASSWORD_FALLBACK`; secrets: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` (names only here, values never in git).
- **Register the GitHub OAuth app** (GitHub, Settings, Developer settings, OAuth Apps, New OAuth App): Homepage URL = the service's address (`SITE_URL`), Authorization callback URL = `SITE_URL/auth/github/callback`.
  Then `wrangler secret put GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, set `SITE_URL` and `OWNER_GITHUB`, deploy, and sign in as the owner once.
- GitHub's token is used for one `/user` read and then revoked at GitHub (best effort), as well as dropped.
- To invite a reviewer, use "New invite link": the owner types the person's GitHub username (the account's username may not be a valid GitHub login, for example one with an underscore); the link works only for that login and the username stays as it is.

## Notifications (reviewer area)

A bell in the header (with an unread count) and `/moderate/notifications`; the top unread item also shows as a slim, dismissible strip on the review home.
Computed items: the week's listings, reports waiting, appeals and applications waiting (owner), your decisions that someone else changed (reviewer).
Owner announcements: plain text, a title of up to 80 and text of up to 280 characters, optional expiry (1, 7, 30 or 90 days), at most 20 live, 10 posts an hour.
Read and dismissed state is kept on the server per person (tables `announcements` and `notification_state`, migration `0008_notifications.sql`, safe to run again).
Routes: `GET /admin/notifications[?top=1]`, `POST /admin/notifications/read|dismiss` (any signed-in person) and `/post|remove` (owner); every POST needs `X-GSB: 1` and our own origin.

## Limits worth knowing

- The owner's break-glass password uses PBKDF2 at 20,000 iterations by default because the free Workers plan allows about
  10 ms of CPU per request; stronger settings may fail there (error 1102). Reviewers have no password (see Sign-in above).
- Break-glass sign-in (the owner's password form) is limited per 15 minutes, one row per try: 10 per network, 30 per IPv6 /48 or IPv4 /24, 200 for the whole
  service and 100 per reviewer name; a network under its own limits still gets 2 slow tries when the service or name
  cap is used up, with a ceiling of 40 slow tries for the service. A flood from about 40 separate allocations can still
  make cookie sign-in wait until the window passes; the bearer token used by the tools is not affected.
- Public writes share a daily budget of 30,000 rows (`WRITE_BUDGET_DAILY`); past it they answer 429 until 00:00 UTC.
  Word reports are limited to 60 per install and 200 per network an hour, and a /48 or /24 may bring only 90 never-seen
  subjects a day. New backups: 3 per /48 or /24 a day, 100 for the service.
- Deploying: `tools/pool-deploy` saves a copy before each migration (including `0005_round2.sql`), compares the live
  columns before the Worker goes out, stops if the salt file is missing on a live service (unless `GSB_NEW_SALT=1`) and
  takes `GSB_URL` for a custom domain. See [docs/OPERATIONS.md](docs/OPERATIONS.md).
- There is no email and there are no reviewer passwords: reviewers sign in with GitHub. The owner's invite links are one-time links.
