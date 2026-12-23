-- Service health history, hand-written incident notes and daily figures (19 Dec 2026). Applied once by tools/pool-deploy (recorded in `migrations`), after 0009.
-- Everything here can be run again safely: CREATE ... IF NOT EXISTS and INSERT OR IGNORE. Nothing here holds anything about a person.
-- probes: one row per component every five minutes (state 'up', 'degraded' or 'down'), kept 7 days, then rolled into probe_days (kept 90 days).
CREATE TABLE IF NOT EXISTS probes (ts INTEGER NOT NULL, component TEXT NOT NULL, state TEXT NOT NULL, ms INTEGER, code INTEGER, PRIMARY KEY (component, ts));
CREATE INDEX IF NOT EXISTS probes_ts ON probes (ts);
CREATE TABLE IF NOT EXISTS probe_days (day TEXT NOT NULL, component TEXT NOT NULL, up INTEGER NOT NULL DEFAULT 0, degraded INTEGER NOT NULL DEFAULT 0, down INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, component));
-- incidents: written by the owner. kind is 'incident' or 'maintenance'; ended is NULL while it is open.
CREATE TABLE IF NOT EXISTS incidents (id INTEGER PRIMARY KEY AUTOINCREMENT, started INTEGER NOT NULL, ended INTEGER, updated INTEGER NOT NULL, component TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'incident', state TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', author TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS incidents_started ON incidents (started);
-- daily_counts: one number per metric per day, written by the daily clean-up so a chart never has to be worked out again from raw rows.
CREATE TABLE IF NOT EXISTS daily_counts (day TEXT NOT NULL, metric TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, metric));
INSERT OR IGNORE INTO migrations (name, ts) VALUES ('0010_status_stats', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
