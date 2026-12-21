-- Add the built-in Gemini, Groq, Kilo Code and NVIDIA automation templates.
-- This file runs again on every start, so it must list every template that exists
-- (see migrations 005 and 006).
BEGIN;
ALTER TABLE services DROP CONSTRAINT IF EXISTS services_automation_template_check;
ALTER TABLE services ADD CONSTRAINT services_automation_template_check
  CHECK (automation_template IN ('custom', 'github', 'sanity', 'cloudflare', 'oracle', 'ssh', 'gemini', 'groq', 'kilo', 'nvidia', 'google', 'instabox'));
INSERT INTO schema_migrations(version) VALUES ('008_ai_provider_automation_templates')
ON CONFLICT (version) DO NOTHING;
COMMIT;
