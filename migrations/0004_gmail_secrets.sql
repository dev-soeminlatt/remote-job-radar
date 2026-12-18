-- Secrets are encrypted with a local key outside D1 and never included in exports.
CREATE TABLE IF NOT EXISTS gmail_secrets (id TEXT PRIMARY KEY, data TEXT NOT NULL);
