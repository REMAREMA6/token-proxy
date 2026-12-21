-- Add the built-in Oracle Cloud (OCI) automation template.
-- This file runs again on every start, so it must list every template that exists (see 005).
BEGIN;
ALTER TABLE services DROP CONSTRAINT IF EXISTS services_automation_template_check;
ALTER TABLE services ADD CONSTRAINT services_automation_template_check
  CHECK (automation_template IN ('custom', 'github', 'sanity', 'cloudflare', 'oracle', 'ssh', 'gemini', 'groq', 'kilo', 'nvidia', 'google', 'instabox'));
INSERT INTO schema_migrations(version) VALUES ('006_oracle_automation_template')
ON CONFLICT (version) DO NOTHING;
COMMIT;
