-- Phase: unpack. Shape raw_* (loaded verbatim from raw/ by build.py) into the
-- published tables. Plain-English names; ArcGIS epoch-millisecond dates become
-- DATEs; every geometry is EPSG:4326 lon/lat.

-- The neighborhood as residents draw it: the one boundary on the map that no
-- agency made.
CREATE TABLE neighborhood AS
SELECT 'Chanel Road' AS name, geom FROM raw_boundary;

CREATE TABLE parcel AS
SELECT
    p.PIN                                   AS pin,
    p.PARCEL_TYPE                           AS parcel_type,
    trim(concat_ws(' ', l.ADRNO, l.ADRADD, l.ADRDIR, l.ADRSTR, l.ADRSUF)) AS address,
    l.ZIP1                                  AS zip,
    l.SQFT                                  AS lot_sqft,
    trim(l.LEGAL1)                          AS legal_subdivision,
    trim(l.LEGAL2)                          AS legal_lot,
    l.TAXDIST                               AS tax_district,
    u.LUC                                   AS land_use_code,
    ST_Intersects(ST_PointOnSurface(p.geom), (SELECT geom FROM raw_boundary)) AS in_neighborhood,
    p.geom
FROM raw_parcels p
LEFT JOIN raw_legal l ON l.PARID = p.PIN
LEFT JOIN raw_land_use u ON u.PIN = p.PIN;

CREATE TABLE assessment AS
SELECT
    PARID       AS pin,
    TAXYR       AS tax_year,
    APRLAND     AS land,
    APRBLDG     AS building,
    APRTOT      AS total,
    PRILAND     AS prior_land,
    PRIBLDG     AS prior_building,
    PRITOT      AS prior_total,
    FLAG4_DESC  AS exemption
FROM raw_assessments;

CREATE TABLE dwelling AS
SELECT
    PARID                     AS pin,
    STYLE_DESC                AS style,
    YRBLT                     AS year_built,
    nullif(YRREMOD, 0)        AS year_remodeled,
    RMBED                     AS bedrooms,
    FIXBATH                   AS full_baths,
    FIXHALF                   AS half_baths,
    SFLA                      AS living_sqft,
    GRADE_DESC                AS grade,
    CDU_DESC                  AS condition,
    EXTWALL_DESC              AS exterior,
    BSMT_DESC                 AS basement
FROM raw_dwellings;

CREATE TABLE building AS
SELECT TYPE AS kind, BLDG_HEIGHT AS height_ft, geom FROM raw_buildings;

CREATE TABLE zoning AS
SELECT ZONECODE AS code, ZONETYPE AS zone_type, PROFFER AS proffer, geom FROM raw_zoning;

-- Every grid an agency lays over the same ground, in one table. `kind` joins
-- to district_kind (patch) for who draws it and what it decides.
CREATE TABLE district AS
SELECT 'spa' AS kind, STUDENT_PLANNING_AREAS::VARCHAR AS id,
       'SPA ' || STUDENT_PLANNING_AREAS AS name,
       ES_NAME || ' ES → ' || MS_NAME || ' MS → ' || HS_NAME || ' HS' AS detail, geom
FROM raw_student_planning_areas
UNION ALL
SELECT 'es', SCHID_3::VARCHAR, SCHOOL_NAME || ' Elementary', ADDRESS, geom FROM raw_es_attendance
UNION ALL
SELECT 'ms', SCHID_3::VARCHAR, SCHOOL_NAME || ' Middle', ADDRESS, geom FROM raw_ms_attendance
UNION ALL
SELECT 'hs', SCHID_3::VARCHAR, SCHOOL_NAME || ' High', ADDRESS, geom FROM raw_hs_attendance
UNION ALL
SELECT 'supervisor', DISTRICT, initcap(DISTRICT) || ' District', 'Supervisor ' || NAME, geom FROM raw_supervisor_districts
UNION ALL
SELECT 'zip', ZIPCODE, ZIPCODE, initcap(ZIPCITY), geom FROM raw_zip_codes
UNION ALL
SELECT 'precinct', PREC_IDENT::VARCHAR, initcap(PREC_NAME) || ' precinct',
       'Votes at ' || POLLING_PLACE, geom FROM raw_precincts
UNION ALL
SELECT 'planning_sector', SECTOR_ID, initcap(SECTORNAME) || ' sector',
       initcap(DISTNAME) || ' planning district', geom FROM raw_planning_sectors
UNION ALL
SELECT 'block_group', GEOID, 'Block group ' || GEOID,
       'Vulnerability: ' || VULN_INDEX_DESCRIPTION || ', median income $' || format('{:,}', MED_HH_INCOME), geom
FROM raw_block_groups
UNION ALL
SELECT 'subdivision', OBJECTID::VARCHAR,
       coalesce(initcap(SUB_NAME), 'Unnamed plat') || coalesce(' sec. ' || SUB_SECTION, ''),
       'Platted ' || coalesce(strftime(make_timestamp(RECORD_DATE::BIGINT * 1000), '%Y'), 'date unknown'), geom
FROM raw_subdivisions;

CREATE TABLE school AS
SELECT SCHID_3::VARCHAR AS id, SCHOOL_NAME AS name, SCHOOL_TYPE AS school_type,
       ADDRESS AS address, geom
FROM raw_schools;

CREATE TABLE water AS
SELECT 'floodplain' AS kind, NULL AS name, geom FROM raw_floodplain
UNION ALL
SELECT 'rpa', TYPE, geom FROM raw_rpa
UNION ALL
SELECT 'stream', NAME, geom FROM raw_streams;

-- The paper trail: plans, plats, permits and zoning cases filed on land here.
CREATE TABLE filing AS
SELECT
    'site' AS source, RECORDID AS id, APPTYPEALIAS AS filing_type,
    PROJECT_NAME AS title, RECORD_STATUS AS status,
    make_timestamp(SUBMITTED_DATE::BIGINT * 1000)::DATE AS submitted,
    LINK_URL AS url, geom
FROM raw_site_records
UNION ALL
SELECT
    'zoning', RECORDID, APPTYPEALIAS, WORK_DESCRIPTION, RECORD_STATUS,
    make_timestamp(SUBMITTED_DATE::BIGINT * 1000)::DATE, LINK_URL, geom
FROM raw_zoning_applications;

-- School attendance areas under each stage of the 2024-2026 boundary review
-- (school_plan in patch). School names are bare ('Glasgow'), as FCPS's street
-- listings write them.
CREATE TABLE school_area AS
SELECT 'before' AS plan, 'es' AS level, regexp_replace(name, ' ES$', '') AS school, geom FROM raw_explorer_es_before
UNION ALL SELECT 'scenario_4', 'es', regexp_replace(name, ' ES$', ''), geom FROM raw_explorer_es_4
UNION ALL SELECT 'scenario_5', 'es', regexp_replace(name, ' ES$', ''), geom FROM raw_explorer_es_5
UNION ALL SELECT 'before', 'ms', regexp_replace(name, ' MS$', ''), geom FROM raw_explorer_ms_before
UNION ALL SELECT 'scenario_4', 'ms', regexp_replace(name, ' MS$', ''), geom FROM raw_explorer_ms_4
UNION ALL SELECT 'scenario_5', 'ms', regexp_replace(name, ' MS$', ''), geom FROM raw_explorer_ms_5
UNION ALL SELECT 'before', 'hs', regexp_replace(name, ' HS$', ''), geom FROM raw_explorer_hs_before
UNION ALL SELECT 'scenario_4', 'hs', regexp_replace(name, ' HS$', ''), geom FROM raw_explorer_hs_4
UNION ALL SELECT 'scenario_5', 'hs', regexp_replace(name, ' HS$', ''), geom FROM raw_explorer_hs_5
UNION ALL SELECT 'adopted', 'es', SCHOOL_NAME, geom FROM raw_es_attendance
UNION ALL SELECT 'adopted', 'ms', SCHOOL_NAME, geom FROM raw_ms_attendance
UNION ALL SELECT 'adopted', 'hs', SCHOOL_NAME, geom FROM raw_hs_attendance;

-- FCPS's list of every address the adopted plan moves to a new school, kept
-- for the Student Planning Areas on our map.
CREATE TABLE school_change AS
SELECT * FROM (
    SELECT 'es' AS level, "Full Address" AS address, SPA AS spa, "Prior Assigned ES" AS prior_school, "New Assigned ES" AS new_school FROM raw_boundary_changes_es
    UNION ALL
    SELECT 'ms', "Full Address", SPA, "Prior Assigned MS", "New Assigned MS" FROM raw_boundary_changes_ms
    UNION ALL
    SELECT 'hs', "Full Address", SPA, "Prior Assigned HS", "New Assigned HS" FROM raw_boundary_changes_hs
)
WHERE spa::VARCHAR IN (SELECT STUDENT_PLANNING_AREAS::VARCHAR FROM raw_student_planning_areas);

-- Gas lines. Two sources: Washington Gas's own project map, which shows only
-- work scheduled or under way, and VDOT's permits to dig in state roads,
-- which keep about two years of history (finished jobs included) but draw
-- some permits in the wrong place.

-- The project map's outlines arrive as "lat,lon" lines, one per corner.
CREATE TABLE gas_project AS
WITH a AS (
    SELECT s.stateAbbreviation AS state, trim(c.countyName) AS county, unnest(c.activities) AS a
    FROM (SELECT unnest(states) AS s FROM raw_wgl_activity), unnest(s.counties) AS t(c)
), ring AS (
    SELECT a.id, list_transform(string_split(trim(a.points), chr(10)),
                                p -> split_part(p, ',', 2) || ' ' || split_part(p, ',', 1)) AS pts
    FROM a
)
SELECT
    a.id, a.activityName AS name, a.activityType AS activity_type, a.label AS work,
    trim(a.address) AS streets, trim(a.reason) AS program, a.status,
    a.estimatedStart::DATE AS starts, a.estimatedEnd::DATE AS ends,
    a.lastUpdatedDate::TIMESTAMP::DATE AS updated,
    state, county,
    ST_MakeValid(ST_GeomFromText('POLYGON((' || array_to_string(ring.pts || [ring.pts[1]], ', ') || '))')) AS geom
FROM a JOIN ring ON ring.id = a.id;

-- LUPS dates come in three shapes: "8/6/2025 4:00:00 AM", "06/02/2025
-- 00:00:00", and spreadsheet day numbers like "45887".
CREATE MACRO lups_date(s) AS CASE
    WHEN regexp_full_match(trim(s), '\d{5}(\.\d+)?') THEN DATE '1899-12-30' + floor(trim(s)::DOUBLE)::INT
    ELSE try_strptime(split_part(trim(s), ' ', 1), '%m/%d/%Y')::DATE
END;

-- One row per permit (a permit can have several shapes and a row per status
-- change; keep the latest). SAVE jobs spell out their size in the work
-- description: "VA SAVE-INSTALL & ABANDON 1144' OF 2" PLASTIC MAIN, REPLACE
-- 10 GAS SERVICES ... AT 6545 MAPLEDALE CT".
CREATE TABLE gas_permit AS
WITH raw AS (
    SELECT * FROM raw_gas_permit_points
    UNION ALL BY NAME SELECT * FROM raw_gas_permit_lines
    UNION ALL BY NAME SELECT * FROM raw_gas_permit_polygons
), latest AS (
    SELECT * FROM raw
    QUALIFY row_number() OVER (PARTITION BY PERMIT_NUMBER ORDER BY PERMITCHANGEDATE DESC NULLS LAST, OBJECTID DESC) = 1
), d AS (
    SELECT *, regexp_replace(upper(WORK_DESCRIPTION), '\s+', ' ', 'g') AS w FROM latest
)
SELECT
    PERMIT_NUMBER AS permit,
    PERMITSTATUS  AS permit_status,
    CASE
        WHEN PERMITSTATUS IN ('COMPLETED', 'EXPIRED') THEN 'closed'
        WHEN PERMITSTATUS IN ('APPROVED', 'EXTENDED', 'REINSTATED') THEN 'approved'
        WHEN PERMITSTATUS IN ('CANCELED', 'DENIED') THEN 'dropped'
        ELSE 'applied'
    END AS stage,
    regexp_matches(w, '\bSAVE\b') AS is_save,
    CASE
        WHEN NOT regexp_matches(w, '\bSAVE\b') THEN 'other'
        WHEN regexp_matches(w, 'PAVING|RESTORATION ONLY') AND NOT regexp_matches(w, 'MAIN|SERVICE') THEN 'restoration'
        WHEN regexp_matches(w, '[0-9,]+ *'' *(OF )?[^,.]*MAIN|MAIN[^,.]*[0-9,]+ *''') THEN 'main'
        ELSE 'services'
    END AS kind,
    -- Feet of new main: the INSTALL figure when given, else the first one.
    CASE WHEN regexp_matches(w, '\bSAVE\b') THEN nullif(replace(coalesce(
        nullif(regexp_extract(w, 'INS[A-Z]*[^0-9]{0,20}([0-9][0-9,]*) *''', 1), ''),
        regexp_extract(w, '([0-9][0-9,]*) *'' *(OF )?[^,.]*MAIN', 1)), ',', ''), '')::INT END AS main_ft,
    coalesce(
        nullif(regexp_extract(w, 'REPL(?:ACE)? (\d+) (GAS )?SERV', 1), ''),
        nullif(regexp_extract(w, '(\d+) REPLACEMENTS?', 1), '')
    )::INT AS services_replaced,
    -- The one address a permit names: where the crew starts, not every house.
    nullif(trim(regexp_extract(w, '(?:@|\bAT) +(\d+ [A-Z0-9 ]+?) *(?:[.,*(-]|$|\bALL\b|\bOPEN\b|\bCOMPACTION\b|\bPLEASE\b)', 1)), '') AS address,
    trim(LOCATION_NAME) AS locality,
    trim(ROUTE_NUMBER)  AS route,
    WORK_DESCRIPTION    AS description,
    lups_date(RECEIVED_DATE)       AS received,
    lups_date(APPROVALDATE)        AS approved,
    lups_date(ANTICIPATEDSTART)    AS starts,
    lups_date(ANTICIPATEDCOMPLETE) AS ends,
    lups_date(COMPLETEDDATE)       AS completed,
    -- Some permits are parked on one spot in Louisa County, far outside
    -- Washington Gas territory: no location at all.
    CASE WHEN ST_DWithin(geom, ST_Point(-78.0, 38.0), 0.02) THEN NULL ELSE ST_MakeValid(geom) END AS geom
FROM d;
