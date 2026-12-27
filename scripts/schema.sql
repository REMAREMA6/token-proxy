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
  host TEXT,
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
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('direct', 'automation')),
  automation_template TEXT NOT NULL DEFAULT 'custom' CHECK (automation_template IN ('custom', 'github', 'sanity', 'cloudflare', 'oracle', 'ssh', 'gemini', 'groq', 'kilo', 'nvidia', 'google', 'instabox')),
  proxy_id UUID NOT NULL REFERENCES proxies(id) ON DELETE CASCADE,
  user_instructions TEXT,
  extra_info TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS service_hosts (
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  host TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (service_id, host)
);

CREATE TABLE IF NOT EXISTS service_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  key_hash BYTEA NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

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

INSERT INTO schema_migrations (version)
VALUES ('001_services'), ('003_user_ai_providers'), ('004_helper_chats'), ('005_provider_automation_templates'), ('006_oracle_automation_template'), ('007_ssh_automation_template'), ('008_ai_provider_automation_templates'), ('009_google_automation_template'), ('010_instabox_automation_template')
ON CONFLICT (version) DO NOTHING;

CREATE TABLE IF NOT EXISTS request_logs (
  id BIGSERIAL PRIMARY KEY,
  proxy_id UUID NOT NULL REFERENCES proxies(id) ON DELETE CASCADE,
  service_id UUID REFERENCES services(id) ON DELETE SET NULL,
  method TEXT,
  path TEXT,
  status INT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS request_logs_proxy_created_idx ON request_logs(proxy_id, created_at DESC);
CREATE INDEX IF NOT EXISTS request_logs_service_created_idx ON request_logs(service_id, created_at DESC);
CREATE INDEX IF NOT EXISTS proxy_keys_proxy_idx ON proxy_keys(proxy_id);
CREATE INDEX IF NOT EXISTS service_keys_service_idx ON service_keys(service_id);
CREATE INDEX IF NOT EXISTS services_user_idx ON services(user_id);
CREATE INDEX IF NOT EXISTS services_proxy_idx ON services(proxy_id);
CREATE INDEX IF NOT EXISTS proxies_user_idx ON proxies(user_id);

CREATE TABLE IF NOT EXISTS helper_chats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS helper_chats_user_updated_idx ON helper_chats(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS helper_messages (
  id BIGSERIAL PRIMARY KEY,
  chat_id UUID NOT NULL REFERENCES helper_chats(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS helper_messages_chat_idx ON helper_messages(chat_id, id);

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
INSERT INTO schema_migrations (version) VALUES ('011_convenience') ON CONFLICT (version) DO NOTHING;
