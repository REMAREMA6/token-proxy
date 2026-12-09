CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS proxies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  host TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS secrets (
  proxy_id UUID PRIMARY KEY REFERENCES proxies(id) ON DELETE CASCADE,
  ciphertext BYTEA NOT NULL,
  nonce BYTEA NOT NULL,
  auth_tag BYTEA NOT NULL,
  encrypted_dek BYTEA NOT NULL,
  key_version INT NOT NULL
);

CREATE TABLE IF NOT EXISTS proxy_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proxy_id UUID NOT NULL REFERENCES proxies(id) ON DELETE CASCADE,
  key_hash BYTEA NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  -- Key slot: 'direct' for the normal SKILL.md, 'service:<id>' for an automation skill.
  -- Each slot holds at most one active key; generating a slot's file revokes only that slot.
  scope TEXT NOT NULL DEFAULT 'direct',
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS request_logs (
  id BIGSERIAL PRIMARY KEY,
  proxy_id UUID NOT NULL REFERENCES proxies(id) ON DELETE CASCADE,
  method TEXT,
  path TEXT,
  status INT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS request_logs_proxy_created_idx ON request_logs(proxy_id, created_at DESC);
CREATE INDEX IF NOT EXISTS proxy_keys_proxy_idx ON proxy_keys(proxy_id);
CREATE INDEX IF NOT EXISTS proxies_user_idx ON proxies(user_id);

-- Additive migration: key slots. Safe to re-run; existing keys become 'direct'.
ALTER TABLE proxy_keys ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'direct';
