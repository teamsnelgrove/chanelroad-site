-- Phase: assertions. Every statement must return zero rows; the first column
-- labels the violation.

SELECT 'neighborhood has parcels', count(*) FROM parcel WHERE in_neighborhood HAVING count(*) < 50;

SELECT 'parcel pin unique', pin FROM parcel GROUP BY pin HAVING count(*) > 1;

SELECT 'every assessment has a parcel', pin FROM assessment ANTI JOIN parcel USING (pin);

SELECT 'every zoning code has a label', code FROM zoning ANTI JOIN zoning_code USING (code);

SELECT 'every district kind is described', kind FROM district ANTI JOIN district_kind USING (kind);

-- Each neighborhood parcel falls in exactly one district of each countywide
-- kind. (Subdivisions don't cover common land and roads, so they're exempt.)
SELECT 'neighborhood parcel missing a district', p.pin, k.kind
FROM parcel p CROSS JOIN district_kind k
WHERE p.in_neighborhood AND k.kind <> 'subdivision'
  AND NOT EXISTS (SELECT 1 FROM parcel_district pd WHERE pd.pin = p.pin AND pd.kind = k.kind);

SELECT 'parcel in two districts of one kind', pin, kind FROM parcel_district GROUP BY pin, kind HAVING count(*) > 1;

SELECT 'invalid geometry', 'parcel', pin FROM parcel WHERE NOT ST_IsValid(geom);

SELECT 'district pieces account for every neighborhood lot', kind, sum(lots)
FROM district_piece WHERE kind <> 'subdivision' GROUP BY kind
HAVING sum(lots) <> (SELECT count(*) FROM parcel WHERE in_neighborhood);

SELECT 'every parcel has a land use code', pin FROM parcel WHERE land_use_code IS NULL;

-- Contacts: every office that answers for a neighborhood home is listed, and
-- the hand-typed rows still agree with what the county's layers publish.
SELECT 'neighborhood district has no contact', pd.kind, pd.district_id
FROM parcel_district pd JOIN lot USING (pin)
WHERE lot.is_home AND lot.in_neighborhood AND pd.kind IN ('supervisor', 'precinct', 'es', 'ms', 'hs')
  AND NOT EXISTS (SELECT 1 FROM district_contact c WHERE c.kind = pd.kind AND c.district_id = pd.district_id)
GROUP BY ALL;

SELECT 'contact names a district that does not exist', c.kind, c.district_id
FROM district_contact c ANTI JOIN district d ON d.kind = c.kind AND d.id = c.district_id;

SELECT 'supervisor contact disagrees with county layer', c.name, s.NAME, c.phone, s.PHONE_NUMBER
FROM district_contact c JOIN raw_supervisor_districts s ON s.DISTRICT = c.district_id
WHERE c.kind = 'supervisor' AND c.role = 'Supervisor' AND (c.name <> s.NAME OR c.phone <> s.PHONE_NUMBER);

SELECT 'polling place disagrees with county layer', c.name, p.POLLING_PLACE
FROM district_contact c JOIN raw_precincts p ON p.PREC_IDENT::VARCHAR = c.district_id
WHERE c.kind = 'precinct' AND c.name <> p.POLLING_PLACE;

SELECT 'school phone disagrees with FCPS layer', c.name, c.phone, s.PHONE
FROM district_contact c JOIN raw_schools s ON s.SCHID_3::VARCHAR = c.district_id
WHERE c.role = 'School' AND replace(c.phone, '-', '') <> s.PHONE::VARCHAR;

-- Gas lines
SELECT 'gas permits look truncated', count(*) FROM gas_permit HAVING count(*) < 1000;

SELECT 'gas permit number unique', permit FROM gas_permit GROUP BY permit HAVING count(*) > 1;

SELECT 'gas permit parked at the placeholder spot', permit FROM gas_permit WHERE ST_DWithin(geom, ST_Point(-78.0, 38.0), 0.02);

SELECT 'SAVE main job without its footage', permit FROM gas_permit WHERE kind = 'main' AND main_ft IS NULL;

SELECT 'gas project outline invalid', id FROM gas_project WHERE geom IS NULL OR NOT ST_IsValid(geom) OR ST_Dimension(geom) <> 2;

-- The chapter tells this permit's story; if VDOT drops it, the text is stale.
SELECT 'Chanel Road SAVE permit missing', 947157134 FROM (SELECT 1)
WHERE NOT EXISTS (SELECT 1 FROM gas_permit WHERE permit = '947-157134' AND in_neighborhood AND main_ft = 605 AND services_replaced = 10);
