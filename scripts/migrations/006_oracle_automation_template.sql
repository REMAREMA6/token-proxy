-- Add the built-in Oracle Cloud (OCI) automation template.
BEGIN;
ALTER TABLE services DROP CONSTRAINT IF EXISTS services_automation_template_check;
ALTER TABLE services ADD CONSTRAINT services_automation_template_check
  CHECK (automation_template IN ('custom', 'github', 'sanity', 'cloudflare', 'oracle'));
INSERT INTO schema_migrations(version) VALUES ('006_oracle_automation_template')
ON CONFLICT (version) DO NOTHING;
COMMIT;
