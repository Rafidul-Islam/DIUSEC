-- 003_admin_dashboard.sql — indexes for dashboard list queries.
-- Backward compatible: additive only. The dashboard filters registrations by
-- status with ORDER BY created_at DESC, and counts upcoming published events.

CREATE INDEX IF NOT EXISTS idx_registrations_status_created
  ON registrations(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_events_published_upcoming
  ON events(event_date) WHERE status = 'PUBLISHED';

CREATE INDEX IF NOT EXISTS idx_members_status ON members(status);
