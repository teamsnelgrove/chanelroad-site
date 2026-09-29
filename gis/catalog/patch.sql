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

-- Fairfax County Zoning Ordinance district names. Minimum lot sizes are the
-- conventional-subdivision figures; cluster subdivisions allow smaller lots.
CREATE TABLE zoning_code (code VARCHAR PRIMARY KEY, label VARCHAR, min_lot_sqft INTEGER);
INSERT INTO zoning_code VALUES
    ('R-1',   'Residential, 1 home per acre',       36000),
    ('R-2',   'Residential, 2 homes per acre',      18000),
    ('R-3',   'Residential, 3 homes per acre',      10500),
    ('R-4',   'Residential, 4 homes per acre',       8400),
    ('R-5',   'Residential, 5 homes per acre',       NULL),
    ('R-8',   'Residential, 8 homes per acre',       NULL),
    ('PDH-8', 'Planned development housing, 8 homes per acre', NULL),
    ('C-2',   'Limited office',                      NULL),
    ('C-3',   'Office',                              NULL);

-- Source data is mostly SHOUTING; "BEECH TREE MANOR" → "Beech Tree Manor".
CREATE MACRO initcap(s) AS
    array_to_string(list_transform(string_split(lower(s), ' '), w -> upper(w[1]) || w[2:]), ' ');

-- The stages of FCPS's 2024-2026 boundary review, in order. The Scenario
-- Explorer (fcpsboundaryreview.org) publishes maps for 'before', Scenario 4
-- and Scenario 5; the adopted lines are the county's current attendance areas.
-- Scenarios 1-3 (spring 2025) were published only as PDFs.
CREATE TABLE school_plan (plan VARCHAR PRIMARY KEY, ord INTEGER, label VARCHAR, status VARCHAR, dated VARCHAR);
INSERT INTO school_plan VALUES
    ('before',     0, 'Before the review',         'The lines in use until the new ones took effect', '2025-26 school year'),
    ('scenario_4', 1, 'Scenario 4',                'A draft, shown at community meetings',            'October 2025'),
    ('scenario_5', 2, 'Superintendent''s proposal', 'Recommended to the School Board, then amended',    'January 8, 2026'),
    ('adopted',    3, 'Adopted',                   'Approved by the School Board, 8 votes to 3, and in use since August 24, 2026', 'January 22, 2026');
