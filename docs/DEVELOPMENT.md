# Development

## Prerequisites

| Need | Version | For |
|---|---|---|
| Node.js | **>= 22.13** | tests and the local stand-in use `node:sqlite`, unflagged from 22.13 |
| Python 3 | 3.8+ | the gate's syntax pass |
| `curl`, `bash`, `git` | any | the tools and the gate |

There is nothing to `npm install`; `package.json` has scripts and an engines line only.

## Commands

| Command | Does |
|---|---|
| `tools/check` (`npm run check`) | the gate: syntax, invariants, every test |
| `node --test tests/*.test.js` (`npm test`) | the tests only |
| `tools/pool-dev [--port N] [--disputes]` (`npm run dev`) | the service on <http://127.0.0.1:8787> with in-memory databases; `--disputes` opens the appeal routes. It prints a mode-600 token file path and a ready-to-copy `GSB_URL=... GSB_ADMIN_TOKEN_FILE=... tools/pool-admin pending` command |
| `tools/pool-deploy` | create/update the Cloudflare databases and deploy the Worker (needs a mode-600 token file, see docs/OPERATIONS.md) |
| `tools/pool-admin ...` | moderate from a terminal |
| `tools/pool-set-password` | set the owner's break-glass password hash (reviewers sign in with GitHub and have no password) |

## Layout

`src/` the Worker modules (`worker.mjs` is the entry point named in `wrangler.toml`) · `schema.sql`, `backups-schema.sql`,
`migrations/` the databases · `data/categories.json` the category definitions (a copy of the app repository's file; the
test `pool-service` keeps the service's definitions equal to it) · `APP_VERSION` the GuardianTube version the pages describe
· `tests/` · `tools/` · `docs/`.

## The app repository

GuardianTube (the TV app) is a sibling repository, `../yt-guardian` on the owner's machine (override with `GT_APP_DIR`).
Two contract tests read the app's client code (`clients/tizen/pool.js`, `loader.js`) to prove the service accepts what the
app sends; they skip when the app is not next to this repository. When the app's `VERSION` or `data/categories.json`
changes, copy the new value to `APP_VERSION` / `data/categories.json` here and bump `APP_VERSION` in `src/pages.mjs`.

## `pool.url` and `wrangler.toml`

Both are git-ignored and hold this deployment's address and database ids. `tools/pool-deploy` writes them. The app builds
its own `pool.url` (a one-line https address) from the same value: copy it into the app repository by hand after a first deploy.
