-- Phase: patch. Hand-written knowledge no source publishes: what the codes
-- mean, in plain English. Runs before derive so derived tables can join it.

-- Who draws each grid and what it decides.
CREATE TABLE district_kind (kind VARCHAR PRIMARY KEY, label VARCHAR, agency VARCHAR, decides VARCHAR);
INSERT INTO district_kind VALUES
    ('spa',             'Student Planning Area', 'FCPS',           'The building block FCPS moves between schools in a boundary review'),
    ('es',              'Elementary school',     'FCPS',           'Which elementary school children attend'),
    ('ms',              'Middle school',         'FCPS',           'Which middle school children attend'),
    ('hs',              'High school',           'FCPS',           'Which high school children attend'),
    ('supervisor',      'Supervisor district',   'Fairfax County', 'Who represents you on the Board of Supervisors'),
    ('precinct',        'Voting precinct',       'Office of Elections', 'Where you vote'),
    ('zip',             'ZIP code',              'US Postal Service', 'Mail delivery, and the city name on your address'),
    ('planning_sector', 'Planning sector',       'Fairfax County DPD', 'Which chapter of the Comprehensive Plan governs future land use'),
    ('block_group',     'Census block group',    'US Census Bureau', 'The smallest unit of published census statistics'),
    ('subdivision',     'Subdivision plat',      'Recorded by the developer', 'The original lot layout, deed book and page');

-- Fairfax County Zoning Ordinance district names, and the smallest lot a new
-- conventional subdivision may create (Article 2, Sect. 2102, "Lot area,
-- minimum"), checked against the ordinance as amended through 2026-05-06.
-- - R-2 and up also require new subdivisions to *average* more: R-2 18,000,
--   R-3 11,500, R-4 8,800. The minimum is the floor for any one lot.
-- - Cluster subdivisions allow smaller lots: R-1 25,000, R-2 13,000, R-3 8,500,
--   R-4 6,000 (Sect. 5100.2.O sets when a cluster is allowed).
-- - An existing lot need not meet these: a lot recorded before 1941-03-01, or
--   one that met the ordinance in force when it was recorded, "is not required
--   to meet the minimum lot area" (Sect. 5100.2.J(1)). The 1978 ordinance said
--   the same in Sect. 2-405. So "smaller than the minimum" says nothing about
--   whether a lot is legal.
-- - R-5 and R-8 set minimums per housing type (5,000 for a detached house,
--   none for a townhouse lot), so one number would mislead; left NULL.
-- rule_url opens the district's section in the county's online ordinance.
CREATE TABLE zoning_code (code VARCHAR PRIMARY KEY, label VARCHAR, min_lot_sqft INTEGER, rule VARCHAR, rule_url VARCHAR);
INSERT INTO zoning_code VALUES
    ('R-1',   'Residential, 1 home per acre',       36000, 'Sect. 2102.4', 'https://online.encodeplus.com/regs/fairfaxcounty-va/doc-viewer.aspx?secid=2487'),
    ('R-2',   'Residential, 2 homes per acre',      15000, 'Sect. 2102.5', 'https://online.encodeplus.com/regs/fairfaxcounty-va/doc-viewer.aspx?secid=2488'),
    ('R-3',   'Residential, 3 homes per acre',      10500, 'Sect. 2102.6', 'https://online.encodeplus.com/regs/fairfaxcounty-va/doc-viewer.aspx?secid=2489'),
    ('R-4',   'Residential, 4 homes per acre',       8400, 'Sect. 2102.7', 'https://online.encodeplus.com/regs/fairfaxcounty-va/doc-viewer.aspx?secid=2490'),
    ('R-5',   'Residential, 5 homes per acre',       NULL, 'Sect. 2102.8', 'https://online.encodeplus.com/regs/fairfaxcounty-va/doc-viewer.aspx?secid=2491'),
    ('R-8',   'Residential, 8 homes per acre',       NULL, 'Sect. 2102.9', 'https://online.encodeplus.com/regs/fairfaxcounty-va/doc-viewer.aspx?secid=2492'),
    ('PDH-8', 'Planned development housing, 8 homes per acre', NULL, NULL, NULL),
    ('C-2',   'Limited office',                      NULL, NULL, NULL),
    ('C-3',   'Office',                              NULL, NULL, NULL);

-- Source data is mostly SHOUTING; "BEECH TREE MANOR" → "Beech Tree Manor".
CREATE MACRO initcap(s) AS
    array_to_string(list_transform(string_split(lower(s), ' '), w -> upper(w[1]) || w[2:]), ' ');
