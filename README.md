<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.svg">
  <img src="docs/images/banner.svg" alt="GuardianSupportBlock: a shared block list for YouTube apps, built by the community." width="880">
</picture>

**A free, community-reviewed block list that YouTube apps can share, so a parent's careful "no" helps every family that uses it.**

**[Visit the GuardianSupportBlock website](https://guardiansupportblock.onedev-uk.workers.dev/)**

[Guidelines](https://guardiansupportblock.onedev-uk.workers.dev/guidelines) ·
[Transparency](https://guardiansupportblock.onedev-uk.workers.dev/transparency) ·
[Stats](https://guardiansupportblock.onedev-uk.workers.dev/stats) ·
[API docs](https://guardiansupportblock.onedev-uk.workers.dev/api-docs)

</div>

## What it is

- **A shared list.** Parents who choose to share what they block send in a channel or video; the list that comes out is available to any app.
- **Checked by people.** Volunteer reviewers decide each report against public guidelines. Nothing is listed until a reviewer approves it, and every decision is logged and can be undone.
- **Open data.** The list is published under CC BY-SA 4.0, with five plain categories (adult humour and language, violence and horror, adult themes, dangerous behaviour, low-quality synthetic videos).
- **Fair to creators.** Each listing is explained on the website, and the [appeals page](https://guardiansupportblock.onedev-uk.workers.dev/appeal) says how contesting one works and whether the form is open yet.
- **Private by design.** No accounts for families. An install is known only by a one-way hash, reports are deleted after 365 days, and the [privacy page](https://guardiansupportblock.onedev-uk.workers.dev/privacy) lists everything kept.
- **Open about itself.** A public [status page](https://guardiansupportblock.onedev-uk.workers.dev/status) and [transparency figures](https://guardiansupportblock.onedev-uk.workers.dev/transparency) show how the service is doing.

[GuardianTube](https://github.com/neil-bh/guardiantube), a parental filter for YouTube, is the first app to use it. The service is separate, and any other app can use it too.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/how-it-works-dark.svg">
  <img src="docs/images/how-it-works.svg" alt="Four steps from left to right: an app reports a channel or video; a volunteer reviewer decides; the approved list is published as two files; apps poll the manifest and download the list when it changes." width="880">
</picture>

Reports only queue an item. A reviewer decides, and the owner can undo any decision. The longer story is on
[How it works](https://guardiansupportblock.onedev-uk.workers.dev/how-it-works) and the [FAQ](https://guardiansupportblock.onedev-uk.workers.dev/faq).

## Use the list, or build on it

No key and no account are needed to read it. The address below is the public service; a copy you run yourself has its own.

| What | Where (under `https://guardiansupportblock.onedev-uk.workers.dev`) |
|---|---|
| Manifest (version, SHA-256, counts, licence) | `/list/manifest.json` |
| The list itself | `/list/rules-v1.json` (check its SHA-256 against the manifest) |
| Downloads with licence details | `/list/export.json`, `/list/export.csv` |
| Service status | `/api/v1/status` |
| OpenAPI 3.1 description | `/openapi.json` |
| Guide for developers | [`/api-docs`](https://guardiansupportblock.onedev-uk.workers.dev/api-docs), [`/data`](https://guardiansupportblock.onedev-uk.workers.dev/data) and [docs/API.md](docs/API.md) |

Reading is open to any origin (CORS `*`) and is never refused by the write limits. Poll the manifest about every ten minutes and
download the list only when its `version` changes. Write routes are rate limited: a refused request answers `429` with `Retry-After`.
The API is `v1` and additive only: ignore fields you do not know.

## Become a reviewer

Reviewers are volunteers who sign in with GitHub (the service reads only your public profile, never your email or repositories).
Read the [reviewer handbook](https://guardiansupportblock.onedev-uk.workers.dev/moderators/handbook), then [apply](https://guardiansupportblock.onedev-uk.workers.dev/apply).
The owner approves each person.

## For developers and contributors

The service is one Cloudflare Worker with two D1 databases. It has no npm dependencies; you need Node 22.13 or newer.

| Path | What is in it |
|---|---|
| `src/` | the Worker: routes, reports, list building, reviewer area, the website pages |
| `migrations/` | database changes, applied once each by the deploy tool |
| `tests/` | the test suite (`node:test`) |
| `tools/` | `check` (the gate), `pool-dev`, `pool-deploy`, `pool-admin`, `make-art` (redraws the logo pictures) |
| `docs/` | architecture, API, operations, security, self-hosting, testing |
| `data/` | the category definitions |

    tools/check                 # the gate: syntax, invariants and every test
    node --test tests/*.test.js # the tests alone
    tools/pool-dev              # run it at http://127.0.0.1:8787 with in-memory databases

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): data flow and what is stored where. [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md): run your own copy.
- The list is not built from this repository: proposing a channel is done through the app and the reviewers, not a pull request.
- The app that uses the list is [GuardianTube](https://github.com/neil-bh/guardiantube).

## Contributing

Volunteers are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md), and please follow the [Code of Conduct](CODE_OF_CONDUCT.md).
Questions and ideas go in [Discussions](https://github.com/neil-bh/guardiansupportblock/discussions) ([SUPPORT.md](SUPPORT.md)); bugs, features and category
proposals use the [issue forms](https://github.com/neil-bh/guardiansupportblock/issues/new/choose). Security problems: [SECURITY.md](SECURITY.md).

## Licence

Code: **AGPL-3.0-only** (see [LICENSE](LICENSE)). The published list: CC BY-SA 4.0, so credit GuardianSupportBlock and share adaptations alike.
The icons on the website and in this page are [Phosphor Icons](https://github.com/phosphor-icons/core), [MIT licence](docs/images/PICTURES-LICENSE.txt); the photographs were made with Google Gemini. Logos drawn from Simple Icons (CC0) belong to their owners.
Not affiliated with YouTube or Google.

© One Development · [Sponsor the project](https://guardiansupportblock.onedev-uk.workers.dev/sponsor)
