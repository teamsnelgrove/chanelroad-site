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
