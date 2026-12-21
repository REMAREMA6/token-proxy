-- Add the built-in Google automation template.
-- This file runs again on every start, so it must list every template that exists
-- (see migrations 005 to 008).
BEGIN;
ALTER TABLE services DROP CONSTRAINT IF EXISTS services_automation_template_check;
ALTER TABLE services ADD CONSTRAINT services_automation_template_check
  CHECK (automation_template IN ('custom', 'github', 'sanity', 'cloudflare', 'oracle', 'ssh', 'gemini', 'groq', 'kilo', 'nvidia', 'google', 'instabox'));
INSERT INTO schema_migrations(version) VALUES ('009_google_automation_template')
ON CONFLICT (version) DO NOTHING;
COMMIT;
