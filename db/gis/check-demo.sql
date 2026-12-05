-- Execute after seed.sql. Roll back the direct-FPO and missing-health test fixtures.
BEGIN;
SET LOCAL search_path = gis, public;
DO $$
DECLARE
  expected_health numeric;
  actual_health numeric;
BEGIN
  IF (SELECT count(*) FROM farmer) <> 240 OR (SELECT count(*) FROM farm_plot) <> 264
    OR (SELECT count(*) FROM latest_health) <> 263 THEN RAISE EXCEPTION 'Unexpected demo counts'; END IF;
  IF EXISTS (SELECT FROM latest_health WHERE observed_on <> CURRENT_DATE)
    THEN RAISE EXCEPTION 'Latest observation selection failed'; END IF;
  INSERT INTO farmer VALUES ('direct-test',NULL,'Direct farmer',NULL,'ngo-1','fpo-1',NULL);
  BEGIN
    UPDATE farmer SET crp_id='crp-5' WHERE portal_farmer_id='direct-test';
    RAISE EXCEPTION 'Cross-FPO CRP assignment accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  SELECT sum(h.score*p.area_acre)/sum(p.area_acre) INTO expected_health
    FROM farm_plot p JOIN latest_health h ON h.plot_id=p.id
    JOIN farmer f ON f.portal_farmer_id=p.farmer_id WHERE f.ngo_id='ngo-1';
  SELECT weighted_health INTO STRICT actual_health FROM scope_summary
    WHERE ngo_id='ngo-1' AND grouping_mask=15;
  IF expected_health IS NULL OR actual_health IS DISTINCT FROM expected_health
    THEN RAISE EXCEPTION 'Incorrect weighted health'; END IF;
END $$;
ROLLBACK;
