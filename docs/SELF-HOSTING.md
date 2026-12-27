# Self-hosting the service

You can run your own copy of GuardianSupportBlock for your own community. The code is **AGPL-3.0-only**: if you run
a modified copy for other people you must offer them your source (set `SOURCE_URL`, below). No licence stops
you running a copy; this one asks that it stays open. The published list is CC BY-SA 4.0, and your own list is yours.

You need a Cloudflare account (the free plan is enough to start), Node >= 22.13 and `npx`.

## Try it locally first

    tools/pool-dev

Starts the service on <http://127.0.0.1:8787> with in-memory databases (empty at every start), prints the
path of a mode-600 file holding the admin token for that run (and the `tools/pool-admin` command that uses it) and answers `GET /api/v1/status`. Nothing leaves your machine. See `docs/DEVELOPMENT.md`.

## Deploy

1. **Create a Cloudflare API token** with permissions "Workers Scripts: Edit" and "D1: Edit" (account level), and put
   it in a mode-600 file: `~/.config/guardiantube/cloudflare.token` (override the path with `CF_TOKEN_FILE`). Never put
   it in git, a chat or a command line.
2. **Copy the configuration:** `cp wrangler.example.toml wrangler.toml`. It is git-ignored. Edit `[vars]`: at
   least `SOURCE_URL` (your fork's address), `OPERATOR` and `CONTACT` if you want pages to name them.
3. **Run `tools/pool-deploy`.** On the first run it sees the `REPLACE_AT_DEPLOY` and `REPLACE_BACKUPS_AT_DEPLOY`
   markers, creates the two D1 databases (`yt-guardian-pool`, `yt-guardian-backups`), writes their ids into your
   `wrangler.toml`, applies the schemas and migrations (saving a copy of the database before each migration),
   deploys the Worker, sets the secrets `ADMIN_TOKEN` and `SALT` (random, kept in mode-600 files under
   `~/.config/guardiantube/`) and writes the Worker's address to `pool.url`.
   If `wrangler.toml` is missing, the script copies the example first, so step 2 is only needed to edit `[vars]`.
   Before the Worker goes out the tool compares the live database's columns with what the code expects and stops if
   one is missing (the old Worker keeps running). On a service that is already live, a missing
   `~/.config/guardiantube/pool-salt` stops the deploy rather than make a new salt (a new one changes every stored
   household hash): restore the file, or set `GSB_NEW_SALT=1` on purpose. If you serve the Worker on your own domain
   it prints no `workers.dev` address: run it as `GSB_URL=https://your.domain tools/pool-deploy`. Every migration is applied once (a saved copy of the database is made first). Details:
   [OPERATIONS.md](OPERATIONS.md).
4. **Optional secret `YOUTUBE_API_KEY`:** a YouTube Data API key in `~/.config/guardiantube/youtube-api.key` (mode 600)
   gives the reviewer page video titles. Without it everything works; titles are missing.
5. **Set up GitHub sign-in.** The owner and every reviewer sign in at `/moderate` with their GitHub account: there are no
   reviewer passwords. Register the GitHub OAuth app and set its two secrets and `SITE_URL`, as "GitHub sign-in" below says, then sign in as the owner (the login you set in `OWNER_GITHUB`, which is required and has no default) once; that pins the owner.
   Reviewers apply at `/apply` with GitHub, or the owner invites them by GitHub username.
   **Break-glass only:** an owner password is optional, for when GitHub sign-in is down or not set up yet. Put a password
   of at least 10 characters in a mode-600 file (`~/.config/guardiantube/pool-password`, or `GSB_PASSWORD_FILE`), run
   `tools/pool-set-password`, then delete the file. Only a salted hash is sent to the Worker (secret
   `ADMIN_PASSWORD_HASH`). The password form is shown at `/moderate` only while GitHub sign-in is not set up, or when
   `ALLOW_PASSWORD_FALLBACK=1`. The optional `GSB_ITERATIONS` (10,000 to 100,000, default 20,000) trades strength
   against the free plan's per-request CPU limit; set the same number as the Worker variable in `wrangler.toml`.
6. **Point the app at it:** `pool.url` holds the address. `tools/build` bakes it into the TV app. See
   `docs/DEVELOPMENT.md`.
7. **Check it:** `curl -s https://<your-worker>/api/v1/status`. See `docs/OPERATIONS.md`.

## Variables and secrets

All `[vars]` are optional and documented in `wrangler.example.toml`. The limits:
`WORD_USER_HOURLY` (60) and `WORD_HOUSEHOLD_HOURLY` (200) for word reports per hour; `NEW_SUBJECTS_WIDE_DAILY` (90, per
IPv4 /24 or IPv6 /48); `BACKUP_NEW_DAILY` (100), `BACKUP_NEW_NETWORK_DAILY` (3 per /48 or /24), `BACKUP_MAX_STORED`
(15,000); `MOD_DECISIONS_HOURLY` (120), `MOD_UNLIST_DAILY` (40), `MOD_LIST_DAILY` (200), `MOD_NEW_LIST_DAILY` (25),
`MOD_UNREPORTED_DAILY` (20); `WRITE_BUDGET_DAILY` (30,000 rows a day for the public routes; past it they answer 429
until 00:00 UTC); `COUNT_BUDGET_DAILY` (10,000 rows a day for the app's anonymous counts); `REREPORT_HOUSEHOLDS` (5). The rules behind the reviewer ones are in OPERATIONS. `COFFEE_URL` and `FUNDING_URL` (https addresses of the pages where people can give, such as Buy Me a Coffee and GitHub Sponsors; `/sponsor` shows a button for each one set, `COFFEE_URL` first; with both empty the Sponsor link is hidden and `/sponsor` says there is nothing to give yet) and `EXTERNAL_STATUS_URL` (an outside monitor's public page, linked from `/status`) are optional too. The second cron entry in `wrangler.example.toml` (every five minutes) runs the service's self-checks and must be kept. Secrets are never
in that file:

| Secret | Set by | Purpose |
|---|---|---|
| `ADMIN_TOKEN` | `tools/pool-deploy` | owner's bearer token for `tools/pool-admin` and a break-glass sign-in |
| `SALT` | `tools/pool-deploy` | salts the hashes of installs and networks. **Do not change it casually**: see OPERATIONS |
| `ADMIN_PASSWORD_HASH` | `tools/pool-set-password` | the owner's break-glass password hash (optional; reviewers have no passwords) |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `wrangler secret put` | the GitHub OAuth app that reviewers and the owner sign in with |
| `YOUTUBE_API_KEY` | `tools/pool-deploy` (optional) | video titles for reviewers |

## GitHub sign-in

Reviewers, the owner and applicants sign in with **GitHub** (OAuth web flow with a one-time `state` and PKCE; scope `read:user` only: no email, no repositories).

- `GET /auth/github` starts it (`?intent=apply` for an application, `?invite=<token>` for an owner's invite link). `GET /auth/github/callback` finishes it: the Worker exchanges the code and reads `/user`; the browser never sees GitHub's token, and it is revoked at GitHub after that one read (best effort) and never stored.
- An account is the GitHub **numeric id**. A reviewer's username is fixed when the account is made or approved; the current GitHub login is only a label, refreshed at each sign-in, so a renamed account keeps its reviewer account and a stranger who takes a freed login gets a new, different one. The first owner sign-in pins the owner's numeric id.
- A GitHub account that is not a reviewer is sent to apply (an account at least `MIN_GITHUB_AGE_DAYS`, default 30, old; one waiting request per account). The owner can also add a reviewer by GitHub username with a one-time invite link, valid 3 days for that login only.
- **Register the OAuth app** (GitHub, Settings, Developer settings, OAuth Apps, New OAuth App): Homepage URL = `SITE_URL`, Authorization callback URL = `SITE_URL/auth/github/callback`. Then `wrangler secret put GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, set `SITE_URL` and `OWNER_GITHUB` (required, no default: unset or invalid, sign-in answers `not_configured`), deploy, and sign in as the owner once.
- **Break-glass:** the owner's password or token form (`POST /admin/login`) works only while `GITHUB_CLIENT_ID` is unset, or when `ALLOW_PASSWORD_FALLBACK=1`. Its PBKDF2 setting is 20,000 iterations by default because the free plan allows about 10 ms of CPU a request.
- Source link, contact and author default to `src/site.mjs` and are set by `SOURCE_URL`, `CONTACT` and `OPERATOR`, so a fork can meet section 13 of the AGPL (offer the running copy's source) without changing code.

## Notifications for reviewers

A bell in the reviewer header and `/moderate/notifications`. The owner can post plain-text announcements (title up to 80 characters, text up to 280, optional expiry of 1, 7, 30 or 90 days; at most 20 live, 10 posts an hour). Read and dismissed state is kept per person in the `announcements` and `notification_state` tables (migration `0008_notifications.sql`, safe to run again).

## Free plan limits, honestly

Workers free: 100,000 requests a day, about 10 ms CPU per request. D1 free: 5 million row reads and 100,000 row writes a
day across both databases, 500 MB per database. The list is cached at the edge for 10 minutes, so TV traffic is cheap;
reports and reviewing are small. A large community should expect to move to the paid plan. Watch the Cloudflare
dashboard (see OPERATIONS).

## Reviewers, appeals and the public face

Nothing is listed until a reviewer approves it. Add reviewers from `/moderate/moderators` (owner only); they apply at
`/apply`. Leave `PUBLIC_DISPUTES` at `0` until your `/privacy` page truthfully names who holds contact details.
Leave `PUBLIC_BROWSE` at `0` until you have taken your own legal advice about publishing what you list.
