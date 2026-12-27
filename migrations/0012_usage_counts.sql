-- Anonymous usage counts. Applied once by tools/pool-deploy (recorded in `migrations`), after 0011. Safe to run again.
-- One number per total per UTC day ('all' = the running total of first-time TVs). Nothing here is about one TV or one person.
CREATE TABLE IF NOT EXISTS usage_counts (day TEXT NOT NULL, metric TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, metric)) WITHOUT ROWID;
INSERT OR IGNORE INTO migrations (name, ts) VALUES ('0012_usage_counts', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
