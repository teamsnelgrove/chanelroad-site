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

SELECT 'lot in two attendance areas at one stage', l.pin, a.plan, a.level
FROM lot l JOIN school_area a ON ST_Intersects(a.geom, ST_PointOnSurface(l.geom))
GROUP BY ALL HAVING count(*) > 1;

SELECT 'lot missing a school', pin, level FROM lot_school
WHERE before IS NULL OR scenario_4 IS NULL OR scenario_5 IS NULL OR adopted IS NULL;

SELECT 'every plan is described', plan FROM school_area ANTI JOIN school_plan USING (plan);

-- The maps and FCPS's street listing agree: a home changes school exactly
-- when its address is on the list, and to the school listed. The county
-- writes '4014 A RIDGE RD' where FCPS writes '4014A RIDGE RD'.
SELECT 'school maps disagree with FCPS street listing', l.address, s.level, s.before, s.adopted, c.prior_school, c.new_school
FROM lot_school s JOIN lot l USING (pin)
LEFT JOIN school_change c ON c.level = s.level AND c.address = regexp_replace(l.address, '^(\d+) ([A-Z]) ', '\1\2 ')
WHERE l.is_home
  AND ((s.before <> s.adopted) <> (c.address IS NOT NULL)
       OR c.prior_school <> s.before OR c.new_school <> s.adopted);
