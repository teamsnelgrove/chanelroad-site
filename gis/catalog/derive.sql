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

-- Gas lines. Distances in meters, measured in UTM zone 18N.
CREATE MACRO utm(g) AS ST_Transform(g, 'EPSG:4326', 'EPSG:32618', always_xy := true);

-- Tie each permit to the parcel at the address it names ("3700 CHANEL RD"),
-- matched on house number and the first word of the street name. That places
-- permits VDOT's map leaves unlocated, when the address is in our map area.
CREATE OR REPLACE TABLE gas_permit AS
WITH named AS (
    SELECT g.permit, any_value(p.pin) AS pin, bool_or(p.in_neighborhood) AS in_neighborhood,
           any_value(ST_PointOnSurface(p.geom)) AS point
    FROM gas_permit g
    JOIN parcel p ON split_part(p.address, ' ', 1) = split_part(g.address, ' ', 1)
                 AND split_part(p.address, ' ', 2) = split_part(g.address, ' ', 2)
    GROUP BY g.permit
    HAVING count(*) = 1
), placed AS (
    SELECT g.* REPLACE (coalesce(g.geom, n.point) AS geom),
           n.pin, coalesce(n.in_neighborhood, false) AS in_neighborhood,
           CASE WHEN g.geom IS NOT NULL THEN 'VDOT map' WHEN n.point IS NOT NULL THEN 'address' END AS located_by
    FROM gas_permit g LEFT JOIN named n USING (permit)
)
SELECT placed.*,
       -- The browser has no spatial extension, so it can't ask a shape's type.
       CASE ST_Dimension(placed.geom) WHEN 0 THEN 'point' WHEN 1 THEN 'line' WHEN 2 THEN 'area' END AS shape,
       round(ST_Distance(utm(placed.geom), utm(n.geom)))::INT AS meters_away
FROM placed, neighborhood n;

CREATE OR REPLACE TABLE gas_project AS
SELECT g.*, round(ST_Distance(utm(g.geom), utm(n.geom)))::INT AS meters_away
FROM gas_project g, neighborhood n;

-- Homes near SAVE work: the parcel a permit names, or any home within 30 m
-- (about 100 feet) of the work VDOT drew. A permit's drawing is rough, so this
-- reads "on a street that had work", not "this house got a new line".
CREATE TABLE lot_gas_permit AS
WITH g AS (
    SELECT permit, pin, located_by, geom, utm(geom) AS m FROM gas_permit
    WHERE is_save AND kind IN ('main', 'services') AND geom IS NOT NULL
)
SELECT DISTINCT l.pin, g.permit
FROM lot l JOIN g
  ON g.pin = l.pin
  -- a cheap box test in degrees first; 0.001° is over 80 m here
  OR (g.located_by = 'VDOT map' AND ST_DWithin(l.geom, g.geom, 0.001) AND ST_DWithin(utm(l.geom), g.m, 30))
WHERE l.is_home;
