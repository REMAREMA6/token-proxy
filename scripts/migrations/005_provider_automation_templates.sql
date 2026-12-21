-- Add the built-in Sanity and Cloudflare automation templates.
-- This file runs again on every start (see Dockerfile CMD), after later migrations
-- may already have widened the list. It must therefore list every template that
-- exists, including ones added later (oracle, ssh, gemini, groq, kilo, nvidia, google:
-- migrations 006, 007 and 008); otherwise it fails as soon as such a row exists
-- and the server cannot start.
BEGIN;
ALTER TABLE services DROP CONSTRAINT IF EXISTS services_automation_template_check;
ALTER TABLE services ADD CONSTRAINT services_automation_template_check
  CHECK (automation_template IN ('custom', 'github', 'sanity', 'cloudflare', 'oracle', 'ssh', 'gemini', 'groq', 'kilo', 'nvidia', 'google', 'instabox'));
INSERT INTO schema_migrations(version) VALUES ('005_provider_automation_templates')
ON CONFLICT (version) DO NOTHING;
COMMIT;
