-- The owner's decisions made before sign-in was by GitHub were logged under the placeholder 'owner'. Name them by the owner's GitHub
-- login (owner_link) so the History shows a person. Applied once by tools/pool-deploy (recorded in `migrations`), after 0010.
-- Safe to run again: it only touches rows still saying 'owner', and does nothing until an owner login is linked. 'owner (token)' (the
-- break-glass bearer token) is a different actor and stays as it is.
UPDATE audit SET actor = (SELECT github_login FROM owner_link WHERE id = 1) WHERE actor = 'owner' AND (SELECT github_login FROM owner_link WHERE id = 1) <> '';
UPDATE labels SET decided_by = (SELECT github_login FROM owner_link WHERE id = 1) WHERE decided_by = 'owner' AND (SELECT github_login FROM owner_link WHERE id = 1) <> '';
UPDATE disputes SET decided_by = (SELECT github_login FROM owner_link WHERE id = 1) WHERE decided_by = 'owner' AND (SELECT github_login FROM owner_link WHERE id = 1) <> '';
INSERT OR IGNORE INTO migrations (name, ts) VALUES ('0011_owner_name', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
