# Contributing

Thank you for helping. GuardianSupportBlock is the shared block list and service behind GuardianTube, a child-safety
tool, so changes are reviewed carefully and small, well-tested changes are welcome most. Please read the
[Code of Conduct](CODE_OF_CONDUCT.md). The TV app is a separate project and repository (GuardianTube); app changes go there.

## Set up

Prerequisites and commands are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): Node 22.13+, Python 3, `curl`. There are no npm
dependencies to install.

    git clone <your fork> && cd <it>
    tools/check                       # must pass before and after your change
    node --test --test-name-pattern="part of a test name" tests/pool-api.test.js    # one test

## The gate

`tools/check` is the only gate. It checks the syntax of our scripts, a set of hard invariants (no secret-looking
files, no private hostnames or paths, deploy settings never tracked) and runs every test. CI runs it on each push and
pull request. A change is ready when the gate passes.

## Code style

- ES modules in `src/` (`.mjs`), CommonJS in `tests/` and `tools/`; two-space indent, double quotes where the surrounding file uses them, semicolons. Follow the file you are editing; `.editorconfig` covers whitespace.
- Every file starts with the SPDX line, then at most a one-line note on what the module is for.
- Comments explain why, not what, and never record history: git does that. No commented-out code.
- Prefer small functions and plain names. No new dependencies without discussing it first.

## Proposing a change

Open an issue first for anything large, so effort is not wasted. Then fork, branch, make the change with a test, and
open a pull request using the template. Reviewers are chosen as described on the service's `/moderators/handbook` page.

## Pull requests

- One logical change per pull request, with a test.
- Update the docs and `CHANGELOG.md` when behaviour, settings or API routes change. The API is `v1`, additive
  only: do not rename or remove a field (see [docs/API.md](docs/API.md)).
- New source files carry a licence line: `// SPDX-License-Identifier: AGPL-3.0-only`.
- Never commit secrets, family data, PINs, restore codes, install IDs, children's details, database ids
  (`wrangler.toml`) or private hostnames and paths.
- Commit messages say what and why, in the present tense.

## Licence of contributions

By contributing you agree that your contribution is licensed under AGPL-3.0-only (the service) and, for list data,
CC BY-SA 4.0. You keep your copyright; the project's notice is "GuardianSupportBlock contributors".

## Proposing a channel for the list: not through a pull request

The block list that TVs download is built by the service, not from this repository. Parents opt in to share what
they block from the app (only a channel or video ID and a category are sent); approved **reviewers** review each
item and decide, and every decision is recorded and can be appealed. To help review, apply on the service's
`/apply` page. To contest an entry, use its `/appeal` page, or the "listing" issue form.
Evidence rules for reviewers are on the service's `/guidelines` and `/moderators/handbook` pages.

## Security problems

Do not open a public issue. See [SECURITY.md](SECURITY.md).
