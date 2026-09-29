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

-- Who answers for each district a lot falls in. Typed by hand from the page
-- in source_url on checked_on. Where a GIS layer also publishes the name,
-- phone or polling place, assertions.sql checks the two still agree, so a
-- refetch after an election or a move fails the build instead of going stale.
-- School Board districts are the supervisor districts, so the School Board
-- member hangs off the supervisor district too.
CREATE TABLE district_contact (
    kind VARCHAR, district_id VARCHAR, role VARCHAR,
    name VARCHAR NOT NULL, address VARCHAR, phone VARCHAR, url VARCHAR,
    source_url VARCHAR NOT NULL, checked_on DATE NOT NULL,
    PRIMARY KEY (kind, district_id, role));
INSERT INTO district_contact VALUES
    ('supervisor', 'MASON', 'Supervisor', 'Andres F. Jimenez', 'Mason Governmental Center, 6507 Columbia Pike, Annandale, VA 22003', '703-256-7717', 'https://www.fairfaxcounty.gov/mason/', 'https://www.fairfaxcounty.gov/mason/', '2026-09-29'),
    ('supervisor', 'MASON', 'School Board member', 'Ricardy Anderson', NULL, '571-423-1083', 'https://www.fcps.edu/staff/ricardy-anderson', 'https://www.fcps.edu/staff/ricardy-anderson', '2026-09-29'),
    ('precinct', '513', 'Polling place', 'Parish Hall, Saint Albans Church', '6800 Columbia Pike, Annandale, VA 22003', NULL, 'https://www.fairfaxcounty.gov/elections/election-day', 'https://www.fairfaxcounty.gov/elections/sites/elections/files/Assets/Documents/PDF/6_PrecinctLocator_Rev_07222025.pdf', '2026-09-29'),
    ('es', '456', 'School', 'Belvedere Elementary', '6540 Columbia Pike, Falls Church, VA 22041', '703-916-6800', 'https://belvederees.fcps.edu/', 'https://belvederees.fcps.edu/', '2026-09-29'),
    ('es', '453', 'School', 'Mason Crest Elementary', '3705 Crest Drive, Annandale, VA 22003', '571-226-2600', 'https://masoncrestes.fcps.edu/', 'https://masoncrestes.fcps.edu/', '2026-09-29'),
    ('ms', '101', 'School', 'Glasgow Middle', '4101 Fairfax Parkway, Alexandria, VA 22312', '703-813-8700', 'https://glasgowms.fcps.edu/', 'https://glasgowms.fcps.edu/', '2026-09-29'),
    ('ms', '141', 'School', 'Poe Middle', '7000 Cindy Lane, Annandale, VA 22003', '703-813-3800', 'https://poems.fcps.edu/', 'https://poems.fcps.edu/', '2026-09-29'),
    ('hs', '100', 'School', 'Justice High', '3301 Peace Valley Lane, Falls Church, VA 22044', '703-824-3900', 'https://justicehs.fcps.edu/', 'https://justicehs.fcps.edu/', '2026-09-29'),
    ('hs', '90',  'School', 'Falls Church High', '7521 Jaguar Trail, Falls Church, VA 22042', '703-207-4000', 'https://fallschurchhs.fcps.edu/', 'https://fallschurchhs.fcps.edu/', '2026-09-29');

-- Countywide numbers for the "Who to call" chapter, in reading order.
CREATE TABLE county_contact (
    seq INTEGER PRIMARY KEY, heading VARCHAR NOT NULL, name VARCHAR NOT NULL,
    phone VARCHAR NOT NULL, hours VARCHAR, for_what VARCHAR NOT NULL, url VARCHAR,
    source_url VARCHAR NOT NULL, checked_on DATE NOT NULL);
INSERT INTO county_contact VALUES
    (1,  'Emergencies', 'Police, fire, ambulance', '911', '24 hours', 'Anything dangerous happening now. You can also text 911.', NULL, 'https://www.fairfaxcounty.gov/topics/contact/hotlines-and-emergency-numbers', '2026-09-29'),
    (2,  'Emergencies', 'Washington Gas, emergency line', '844-927-4427', '24 hours', 'If you smell gas, leave the house first. From outside, call 911, then this number and press 1.', 'https://www.washingtongas.com/get-assistance/contact', 'https://www.washingtongas.com/get-assistance/contact', '2026-09-29'),
    (3,  'Emergencies', 'Dominion Energy, outages', '866-366-4357', '24 hours', 'Power out, or a wire down. Stay at least 30 feet from a downed line.', 'https://www.dominionenergy.com/virginia/report-outage-or-emergency', 'https://www.dominionenergy.com/virginia/report-outage-or-emergency', '2026-09-29'),
    (4,  'Emergencies', 'Fairfax Water, after hours', '703-698-5613', 'Nights and weekends', 'A water main break or no water.', 'https://www.fairfaxwater.org/', 'https://www.fairfaxcounty.gov/emergency/readyfairfax/emergencycontacts', '2026-09-29'),
    (5,  'Emergencies', 'County sewer and storm line', '703-323-1211', '24 hours', 'Sewage backing up, a broken sewer line, or flooding from a storm drain after hours. Call the county before a plumber.', 'https://www.fairfaxcounty.gov/publicworks/wastewater', 'https://www.fairfaxcounty.gov/publicworks/wastewater', '2026-09-29'),
    (6,  'Police and animals', 'Police non-emergency', '703-691-2131', '24 hours', 'Noise, a dispute with a neighbor, a fender-bender with no one hurt, dumped trash, a loose, hurt or sick animal, or following up on a report.', 'https://www.fairfaxcounty.gov/911/calling-non-emergency', 'https://www.fairfaxcounty.gov/911/calling-non-emergency', '2026-09-29'),
    (7,  'The county', '703-FAIRFAX', '703-324-7329', 'Weekdays 8 a.m. to 4:30 p.m.', 'Any question about a county service. Fairfax County has no 311 line; this is the number to call instead.', 'https://www.fairfaxcounty.gov/topics/contact-us', 'https://www.fairfaxcounty.gov/topics/contact-us', '2026-09-29'),
    (8,  'The county', 'Code Compliance', '703-324-1300', 'Mon–Thu 8 a.m. to 4 p.m., Fri 9:15 a.m. to 4 p.m.', 'Overgrown or junk-filled yards, too many people living in a house, building without a permit.', 'https://www.fairfaxcounty.gov/code/how-report-violation-dcc', 'https://www.fairfaxcounty.gov/code/how-report-violation-dcc', '2026-09-29'),
    (9,  'The county', 'Stormwater Management', '703-877-2800', 'Weekdays 7:30 a.m. to 4 p.m.', 'A clogged storm drain, a washed-out ditch, or finding out who maintains a drain.', 'https://www.fairfaxcounty.gov/publicworks/stormwater', 'https://www.fairfaxcounty.gov/publicworks/stormwater/faqs', '2026-09-29'),
    (10, 'The county', 'Trash and recycling', '703-324-5230', 'Weekdays 8 a.m. to 4:30 p.m.', 'County trash and recycling questions. If a private company collects your trash, call them first.', 'https://www.fairfaxcounty.gov/publicworks/recycling-trash/residents', 'https://www.fairfaxcounty.gov/publicworks/recycling-trash/residents', '2026-09-29'),
    (11, 'The county', 'Office of Elections', '703-222-0776', 'Weekdays 8 a.m. to 4:30 p.m.', 'Registering to vote, voting by mail, or checking where you vote.', 'https://www.fairfaxcounty.gov/elections/', 'https://www.fairfaxcounty.gov/elections/about-us', '2026-09-29'),
    (12, 'Water and roads', 'Fairfax Water', '703-698-5800', 'Business hours', 'Water bills and water service. Sewer is the county, not Fairfax Water.', 'https://www.fairfaxwater.org/', 'https://www.fairfaxcounty.gov/emergency/readyfairfax/emergencycontacts', '2026-09-29'),
    (13, 'Water and roads', 'VDOT', '800-367-7623', '24 hours', 'Potholes, a tree across the road, snow plowing, a broken sign. In Fairfax County the state, not the county, maintains public streets.', 'https://my.vdot.virginia.gov/', 'https://www.vdot.virginia.gov/contact/', '2026-09-29'),
    (14, 'Schools', 'FCPS, general information', '571-423-3000', NULL, 'Any question about the school system.', 'https://www.fcps.edu/about-fcps/contact-us', 'https://www.fcps.edu/about-fcps/contact-us', '2026-09-29'),
    (15, 'Schools', 'FCPS boundary questions', '571-423-2320', NULL, 'Which school an address is assigned to, and the boundary review.', 'https://www.fcps.edu/about-fcps/contact-us', 'https://www.fcps.edu/about-fcps/contact-us', '2026-09-29'),
    (16, 'Schools', 'FCPS bus transportation', '703-446-2000', NULL, 'Bus stops, routes and late buses.', 'https://www.fcps.edu/about-fcps/contact-us', 'https://www.fcps.edu/about-fcps/contact-us', '2026-09-29');
