ALTER TABLE library ADD COLUMN last_successful_sync_at INTEGER;

UPDATE library
SET last_successful_sync_at = updated_at
WHERE state IN ('IMPORTED', 'UPDATED');
