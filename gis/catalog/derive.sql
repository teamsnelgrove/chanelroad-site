-- Phase: derive. Correlate layers that share no key, only ground.

-- Which district of each kind holds each parcel. A parcel is assigned by a
-- point inside it, so a parcel straddling a line lands on exactly one side.
CREATE TABLE parcel_district AS
SELECT p.pin, d.kind, d.id AS district_id
FROM parcel p
JOIN district d ON ST_Intersects(d.geom, ST_PointOnSurface(p.geom));

-- One row per parcel with the facts a resident would look up.
CREATE TABLE lot AS
SELECT
    p.pin, p.address, p.in_neighborhood, p.lot_sqft, p.parcel_type, p.land_use_code,
    z.code          AS zoning,
    zc.label        AS zoning_label,
    zc.min_lot_sqft AS zoning_min_lot_sqft,
    zc.rule         AS zoning_rule,
    zc.rule_url     AS zoning_rule_url,
    a.land, a.building, a.total, a.prior_total, a.exemption,
    round(100.0 * (a.total - a.prior_total) / nullif(a.prior_total, 0), 2) AS change_pct,
    round(100.0 * a.land / nullif(a.total, 0), 1) AS land_pct,
    CASE WHEN p.in_neighborhood THEN 'Chanel Road' ELSE 'Surroundings' END AS area,
    -- A house: a residential land use code (0xx) with a dwelling on file and
    -- a value history. Churches and schools also carry dwelling records (a
    -- caretaker's house), and outlots, common land and condos would skew every
    -- per-home figure. The county publishes no code list; the 0xx reading is
    -- from the data (011 detached, 031 townhouse, 092 vacant lot).
    p.land_use_code LIKE '0%' AND w.pin IS NOT NULL AND a.total > 0 AND a.prior_total > 0 AS is_home,
    w.year_built, w.style, w.living_sqft, w.bedrooms,
    ST_X(ST_PointOnSurface(p.geom)) AS lon,
    ST_Y(ST_PointOnSurface(p.geom)) AS lat,
    p.geom
FROM parcel p
LEFT JOIN zoning z ON ST_Intersects(z.geom, ST_PointOnSurface(p.geom))
LEFT JOIN zoning_code zc ON zc.code = z.code
LEFT JOIN assessment a USING (pin)
LEFT JOIN dwelling w USING (pin);

-- Parcels that fall in a floodplain or Resource Protection Area, and how much.
CREATE TABLE lot_water AS
SELECT p.pin, w.kind,
       round(100 * sum(ST_Area(ST_Intersection(p.geom, w.geom))) / ST_Area(p.geom)) AS pct_of_lot
FROM parcel p
JOIN water w ON w.kind IN ('floodplain', 'rpa') AND ST_Intersects(p.geom, w.geom)
GROUP BY p.pin, w.kind, p.geom
HAVING pct_of_lot >= 1;

-- Each district's share of the neighborhood: the piece of it inside the
-- boundary, a point to hang its label on, and how many lots and homes it
-- holds. The boundary is hand-drawn, so pieces holding no lot are slivers and
-- dropped. A piece can hold lots but no homes (an outlot, common land).
CREATE TABLE district_piece AS
WITH piece AS (
    SELECT d.kind, d.id AS district_id, d.name, d.detail,
           ST_Intersection(ST_MakeValid(d.geom), n.geom) AS geom
    FROM district d, neighborhood n
    WHERE ST_Intersects(d.geom, n.geom)
)
SELECT * FROM (
    SELECT piece.*, ST_PointOnSurface(piece.geom) AS label_point,
           count(l.pin) AS lots, count(l.pin) FILTER (l.is_home) AS homes
    FROM piece
    LEFT JOIN parcel_district pd ON pd.kind = piece.kind AND pd.district_id = piece.district_id
    LEFT JOIN lot l ON l.pin = pd.pin AND l.in_neighborhood
    GROUP BY ALL
)
WHERE lots > 0;

-- Plans, plats and cases filed on or across each lot.
CREATE TABLE lot_filing AS
SELECT p.pin, f.source, f.id
FROM parcel p JOIN filing f ON ST_Intersects(p.geom, ST_MakeValid(f.geom));

-- Mark the filings that touch a Chanel Road lot.
CREATE OR REPLACE TABLE filing AS
SELECT f.*, f.id IN (SELECT lf.id FROM lot_filing lf JOIN parcel p USING (pin) WHERE p.in_neighborhood) AS in_neighborhood
FROM filing f;

-- Houses built per two-year span, as a share of each area's houses, so 64
-- houses and 2,000 can share a chart scale.
CREATE TABLE built_by_year AS
SELECT area, (floor(year_built / 2) * 2)::INT AS year, count(*)::INT AS houses,
       round(100.0 * count(*) / sum(count(*)) OVER (PARTITION BY area), 2) AS pct
FROM lot WHERE is_home
GROUP BY area, year;

-- Filings per year, split by whether they touch Chanel Road.
CREATE TABLE filing_by_year AS
SELECT year(submitted)::INT AS year,
       CASE WHEN in_neighborhood THEN 'Chanel Road' ELSE 'Elsewhere' END AS area,
       count(*)::INT AS filings
FROM filing WHERE submitted IS NOT NULL
GROUP BY year, area;

-- The school each lot is zoned for at each level, at each stage of the
-- boundary review. One row per lot and level; a column per stage.
CREATE TABLE lot_school AS
PIVOT (
    SELECT l.pin, a.level, a.plan, a.school
    FROM lot l JOIN school_area a ON ST_Intersects(a.geom, ST_PointOnSurface(l.geom))
)
ON plan IN ('before', 'scenario_4', 'scenario_5', 'adopted')
USING first(school)
GROUP BY pin, level;

-- A point to hang each school's name on, at each stage: on the band of its
-- lots nearest the neighborhood (within ~300 m of its closest lot), so the
-- label shows up on a map centered here.
CREATE TABLE school_label AS
WITH s AS (
    SELECT s.plan, s.level, s.school, l.geom,
           ST_Distance(ST_Centroid(l.geom), (SELECT ST_Centroid(geom) FROM neighborhood)) AS dist
    FROM (UNPIVOT lot_school ON before, scenario_4, scenario_5, adopted INTO NAME plan VALUE school) s
    JOIN lot l USING (pin)
)
SELECT plan, level, school, ST_PointOnSurface(ST_Union_Agg(geom)) AS geom
FROM (FROM s QUALIFY dist <= min(dist) OVER (PARTITION BY plan, level, school) + 0.003)
GROUP BY ALL;
