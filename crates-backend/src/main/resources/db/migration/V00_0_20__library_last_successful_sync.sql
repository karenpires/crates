ALTER TABLE library ADD COLUMN last_successful_sync_at TIMESTAMP WITH TIME ZONE;

UPDATE library
SET last_successful_sync_at = updated_at AT TIME ZONE 'UTC'
WHERE state IN ('IMPORTED', 'UPDATED');
