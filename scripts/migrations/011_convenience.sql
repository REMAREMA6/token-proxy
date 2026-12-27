-- Named service keys, in-app OAuth app settings and a shared refresh lock.
-- Runs on every start, so every statement is idempotent.
BEGIN;
ALTER TABLE service_keys ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE secrets ADD COLUMN IF NOT EXISTS refresh_lock_until TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS user_oauth_clients (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  client_id TEXT NOT NULL,
  extra TEXT,
  ciphertext BYTEA NOT NULL,
  nonce BYTEA NOT NULL,
  auth_tag BYTEA NOT NULL,
  encrypted_dek BYTEA NOT NULL,
  key_version INT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);
INSERT INTO schema_migrations(version) VALUES ('011_convenience')
ON CONFLICT (version) DO NOTHING;
COMMIT;
