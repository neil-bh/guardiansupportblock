-- Notifications for reviewers (19 Dec 2026). Applied once by tools/pool-deploy (recorded in `migrations`), after 0007.
-- Everything here can be run again safely: no ALTER, only CREATE ... IF NOT EXISTS.
-- Owner announcements: plain text, shown to every signed-in reviewer until they expire. At most 20 are live at once (the Worker checks).
CREATE TABLE IF NOT EXISTS announcements (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  title   TEXT NOT NULL,            -- up to 80 characters
  body    TEXT NOT NULL,            -- up to 280 characters
  created INTEGER NOT NULL,
  expires INTEGER,                  -- NULL: until the owner removes it (or 90 days, whichever is first)
  author  TEXT NOT NULL             -- the owner's login
);
-- Read and dismissed state, per reviewer. `who` is 'm:<moderators.id>' for a reviewer and 'o:<login>' for the owner;
-- `nkey` names the item ('a:<id>' for an announcement, 'weekly:<week>' and the like for the computed ones).
CREATE TABLE IF NOT EXISTS notification_state (
  who   TEXT NOT NULL,
  nkey  TEXT NOT NULL,
  state TEXT NOT NULL,              -- read | dismissed
  ts    INTEGER NOT NULL,
  PRIMARY KEY (who, nkey)
);
CREATE INDEX IF NOT EXISTS notification_state_ts ON notification_state (ts);
INSERT OR IGNORE INTO migrations (name, ts) VALUES ('0008_notifications', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
