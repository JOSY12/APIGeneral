-- REVIEWED MANUAL OPERATION ONLY. Disable all MisfitGames capabilities before any rollback.
-- This rollback deliberately refuses to delete an application which has accepted any data.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM misfitgames.accounts LIMIT 1)
     OR EXISTS (SELECT 1 FROM misfitgames.request_limits LIMIT 1) THEN
    RAISE EXCEPTION 'MisfitGames has records: retain the schema and prepare a separate data-preserving rollback.';
  END IF;
END $$;
DROP SCHEMA misfitgames CASCADE;
-- Keep existing migration records/checksums unchanged. Coordinate any future schema migration explicitly.
