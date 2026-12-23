# Testing

Evidence levels used across the project: **E1** read the code · **E2** a test · **E3** the gate · **E4** seen running
(headless TV, a live request) · **E5** a person used it on a real TV.

## Running

    tools/check                                   # gate + all tests (about 10 s)
    node --test tests/*.test.js                   # tests only
    node --test --test-name-pattern="429" tests/pool-api.test.js    # one file, tests whose name matches

Tests use only Node's built-in runner and `node:sqlite` (Node >= 22.13). The service tests run `src/worker.mjs`
directly against an in-memory SQLite database that stands in for D1; no network and no Cloudflare account.

## What the files cover

| Files | Area |
|---|---|
| `pool` | the service's core routes and limits |
| `pool-api` | the public API contract, including what the TV app sends (those tests skip when the app repository is not next to this one) |
| `pool-extras` | status, stats and the other later additions |
| `pool-moderators` | reviewer accounts, applications, invites and sign-in |
| `pool-notifications` | the notification system |
| `pool-pages` | the public pages and their wording |
| `pool-service` | migrations, deploy tools, reports, reviewing, the list and the daily prune |

## What only a real TV can show

The tests here cover the service only. How a Tizen TV draws a screen, what Family Link does to a supervised profile and
how YouTube changes its pages are tested in the GuardianTube repository, and only a real TV can show them. What the
service gets from a real TV is the app's reports, list checks and backups: treat anything the app repository does not list
as seen on a TV as unverified.

## Gate invariants

`tools/check` also proves: the syntax of the project's own scripts; no secret-looking files; deployment settings
(`wrangler.toml`, `pool.url`) are git-ignored and the example keeps its placeholder; no private hostnames or home paths in
tracked files; the Worker entry point exists; every source file has a licence line; nothing tracked mentions an ignored
working file; every test passes, with its output shown on failure.
Each invariant was shown to fail once by planting the thing it forbids. When you add one, do the same.

## Writing tests

Put a test beside its area in `tests/`, keep it deterministic (inject the time, do not wait), and use invented IDs
(`'UC' + 'a'.repeat(22)`). Never put real family, child or credential data in a fixture.
