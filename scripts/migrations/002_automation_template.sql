-- Add a stable marker for the fixed built-in GitHub automation template.
-- Existing direct and user-created automation services remain custom.
BEGIN;
ALTER TABLE services ADD COLUMN IF NOT EXISTS automation_template TEXT NOT NULL DEFAULT 'custom';
DO $constraint$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'services_automation_template_check') THEN
    ALTER TABLE services ADD CONSTRAINT services_automation_template_check
      CHECK (automation_template IN ('custom', 'github'));
  END IF;
END
$constraint$;
INSERT INTO schema_migrations(version) VALUES ('002_automation_template') ON CONFLICT (version) DO NOTHING;
COMMIT;
