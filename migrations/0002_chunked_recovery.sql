-- Preserve any existing recovery snapshot while allowing snapshots larger than
-- D1's per-value size limit. Each row stores a JSON-encoded string fragment.
ALTER TABLE recovery RENAME TO recovery_legacy;
CREATE TABLE recovery (id INTEGER PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)));
INSERT INTO recovery SELECT id,json_quote(data) FROM recovery_legacy;
DROP TABLE recovery_legacy;
