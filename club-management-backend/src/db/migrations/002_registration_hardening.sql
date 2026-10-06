-- 002_registration_hardening.sql — institutional_id column + duplicate-check indexes
-- Backward compatible: additive only, no drops/renames. Existing 001 rows keep working.

ALTER TABLE registrations ADD COLUMN IF NOT EXISTS institutional_id TEXT;

-- Backfill from snapshot for rows created before this column existed.
UPDATE registrations
SET institutional_id = snapshot ->> 'institutionalId'
WHERE institutional_id IS NULL AND (snapshot ->> 'institutionalId') IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_registrations_institutional ON registrations(institutional_id);
CREATE INDEX IF NOT EXISTS idx_registrations_pending_email
  ON registrations(email) WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_registrations_pending_institutional
  ON registrations(institutional_id) WHERE status = 'PENDING';

-- Members: institutional lookups used by duplicate-member guard.
CREATE INDEX IF NOT EXISTS idx_members_institutional ON members(institutional_id);
