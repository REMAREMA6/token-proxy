-- One encrypted AI provider configuration per account. The credential never leaves the server.
BEGIN;
CREATE TABLE IF NOT EXISTS user_ai_providers (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('openai','anthropic','gemini','openrouter','kilo','openai-compatible')),
  model TEXT NOT NULL CHECK (length(model) BETWEEN 1 AND 160),
  endpoint TEXT,
  ciphertext BYTEA NOT NULL,
  nonce BYTEA NOT NULL,
  auth_tag BYTEA NOT NULL,
  encrypted_dek BYTEA NOT NULL,
  key_version INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((provider = 'openai-compatible' AND endpoint IS NOT NULL) OR (provider <> 'openai-compatible' AND endpoint IS NULL))
);
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO schema_migrations(version) VALUES ('003_user_ai_providers') ON CONFLICT (version) DO NOTHING;
COMMIT;
