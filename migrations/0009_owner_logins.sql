-- Reviewer names fixed, owner names remembered (19 Dec 2026). Applied once by tools/pool-deploy (recorded in `migrations`), after 0008.
-- Everything here can be run again safely: CREATE ... IF NOT EXISTS, INSERT OR IGNORE, and DELETEs that only end sign-ins.
-- A reviewer's username is fixed from the day the account is made or approved; moderators.github_login is only a label (see src/github.mjs).
-- The owner's logins are kept so a login the owner gave up can never become a reviewer's name or be mistaken for another person's work.
CREATE TABLE IF NOT EXISTS owner_logins (login TEXT PRIMARY KEY, seen INTEGER NOT NULL);
INSERT OR IGNORE INTO owner_logins (login, seen) SELECT github_login, linked FROM owner_link;
-- Everyone signs in again once, with GitHub: a session that began before the switch to GitHub-only sign-in (a password or token session) ends here.
DELETE FROM sessions;
DELETE FROM mod_sessions;
INSERT OR IGNORE INTO migrations (name, ts) VALUES ('0009_owner_logins', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
