-- Add the built-in SSH automation template.
BEGIN;
ALTER TABLE services DROP CONSTRAINT IF EXISTS services_automation_template_check;
ALTER TABLE services ADD CONSTRAINT services_automation_template_check
  CHECK (automation_template IN ('custom', 'github', 'sanity', 'cloudflare', 'oracle', 'ssh'));
INSERT INTO schema_migrations(version) VALUES ('007_ssh_automation_template')
ON CONFLICT (version) DO NOTHING;
COMMIT;
