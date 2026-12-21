-- Add the built-in SSH automation template.
BEGIN;
ALTER TABLE services DROP CONSTRAINT IF EXISTS services_automation_template_check;
ALTER TABLE services ADD CONSTRAINT services_automation_template_check
  CHECK (automation_template IN ('custom', 'github', 'sanity', 'cloudflare', 'oracle', 'ssh', 'gemini', 'groq', 'kilo', 'nvidia', 'google', 'instabox'));
-- One-time rename of the owner's SSH service. The name is fixed in the UI for built-in
-- templates. This runs on every start, so it only touches that one row while it still has
-- the old name and never overwrites a later name.
UPDATE services SET name = 'Uppcoder ssh automation'
WHERE id = '974d2a91-d621-4ff3-b2cf-81aa949b0dcf'
  AND automation_template = 'ssh'
  AND name = 'SSH automation';
INSERT INTO schema_migrations(version) VALUES ('007_ssh_automation_template')
ON CONFLICT (version) DO NOTHING;
COMMIT;
