-- Add the built-in Sanity and Cloudflare automation templates.
BEGIN;
ALTER TABLE services DROP CONSTRAINT IF EXISTS services_automation_template_check;
ALTER TABLE services ADD CONSTRAINT services_automation_template_check
  CHECK (automation_template IN ('custom', 'github', 'sanity', 'cloudflare'));
INSERT INTO schema_migrations(version) VALUES ('005_provider_automation_templates')
ON CONFLICT (version) DO NOTHING;
COMMIT;
