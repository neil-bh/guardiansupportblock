-- GitHub sign-in (19 Dec 2026). Applied once by tools/pool-deploy (recorded in `migrations`), after 0006.
-- The columns are nullable and existing rows read NULL: a reviewer made before this has no GitHub id and can sign in only after
-- the owner sends a new invite link (their old password no longer signs anyone in). The ALTERs are not safe to run twice (SQLite
-- has no "ADD COLUMN IF NOT EXISTS"), which is why this is a migration; the tables and indexes below can be made again.
ALTER TABLE moderators ADD COLUMN github_id INTEGER;       -- GitHub's immutable numeric id: what an account is keyed by
ALTER TABLE moderators ADD COLUMN github_login TEXT;       -- the login as of the last sign-in (shown as the username)
ALTER TABLE applications ADD COLUMN github_id INTEGER;
ALTER TABLE applications ADD COLUMN github_login TEXT;
ALTER TABLE sessions ADD COLUMN login TEXT;                -- the owner's GitHub login when they signed in with GitHub
ALTER TABLE sessions ADD COLUMN github_id INTEGER;
ALTER TABLE reset_tokens ADD COLUMN github_login TEXT;     -- an invite link only works for this GitHub login
CREATE UNIQUE INDEX IF NOT EXISTS moderators_github ON moderators (github_id) WHERE github_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS applications_github_pending ON applications (github_id) WHERE github_id IS NOT NULL AND status = 'pending';
-- The owner's GitHub id, pinned on the first sign-in by OWNER_GITHUB's login. One row (id = 1).
CREATE TABLE IF NOT EXISTS owner_link (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  github_id INTEGER NOT NULL UNIQUE,
  github_login TEXT NOT NULL,
  linked INTEGER NOT NULL
);
-- One row per sign-in in progress: only hashes of the state and of the browser's nonce are kept, plus the PKCE verifier. Single use, 10 minutes.
CREATE TABLE IF NOT EXISTS github_states (
  state_hash TEXT PRIMARY KEY,
  nonce_hash TEXT NOT NULL,
  verifier TEXT NOT NULL,
  intent TEXT NOT NULL,                -- signin | apply
  invite_hash TEXT,                    -- sha256 of an invite token carried through the flow
  next TEXT NOT NULL,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
-- Someone who signed in with GitHub to apply: a cookie holds the random id, only its hash is here. One hour.
CREATE TABLE IF NOT EXISTS github_identities (
  id_hash TEXT PRIMARY KEY,
  github_id INTEGER NOT NULL,
  github_login TEXT NOT NULL,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
INSERT OR IGNORE INTO migrations (name, ts) VALUES ('0007_github', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
