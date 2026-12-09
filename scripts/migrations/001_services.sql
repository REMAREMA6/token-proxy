-- Add independent services, allowed hosts and per-service credentials.
-- The ledger and backfill are committed atomically. A later rerun never
-- recreates a service that an owner has renamed or deleted.
BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE proxies ALTER COLUMN host DROP NOT NULL;

CREATE TABLE IF NOT EXISTS services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('direct', 'automation')),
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

ALTER TABLE request_logs
  ADD COLUMN IF NOT EXISTS service_id UUID REFERENCES services(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS request_logs_service_created_idx ON request_logs(service_id, created_at DESC);
CREATE INDEX IF NOT EXISTS service_keys_service_idx ON service_keys(service_id);
CREATE INDEX IF NOT EXISTS services_user_idx ON services(user_id);
CREATE INDEX IF NOT EXISTS services_proxy_idx ON services(proxy_id);

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM schema_migrations WHERE version = '001_services'
  ) THEN
    WITH inserted_services AS (
      INSERT INTO services (user_id, name, type, proxy_id)
      SELECT p.user_id, p.name, 'direct', p.id
      FROM proxies p
      WHERE p.host IS NOT NULL
      RETURNING id, proxy_id
    )
    INSERT INTO service_hosts (service_id, host)
    SELECT inserted_services.id, p.host
    FROM inserted_services
    JOIN proxies p ON p.id = inserted_services.proxy_id
    ON CONFLICT (service_id, host) DO NOTHING;

    INSERT INTO schema_migrations (version) VALUES ('001_services');
  END IF;
END
$migration$;

COMMIT;
