# Chanelroad GIS

Generate a neighborhood line-art map and download GIS data from OpenStreetMap
and Fairfax County open data services.

## Setup

```sh
cd chanelroad/gis        # direnv activates the Nix devshell
uv sync                  # install Python dependencies
```

## Boundary

`fetch.py`, `build.py` and `generate_map.py` read `boundary.geojson`, a
polygon defining the neighborhood boundary. Draw or edit one at
[geojson.io](https://geojson.io) and save it here.

## Catalog pipeline

The map app (`../web`) reads one DuckDB file, `dist/chanelroad.duckdb`. It is
a build artifact, rebuilt from scratch every time and never edited in place:

```sh
just fetch      # fetch.py → raw/      (the only step that hits the network)
just catalog    # build.py → dist/chanelroad.duckdb
```

`fetch.py` saves each source as-is: map layers as GeoJSON for the boundary's
bounding box plus a margin, and tax tables as NDJSON for every parcel in that
area. `raw/_manifest.json` records the URL and date of each file. `build.py`
then runs the SQL phases in `catalog/` in order:

| Phase | File | Does |
|---|---|---|
| load | `build.py` | `raw/*` → `raw_*` tables; manifest → `source` |
| patch | `patch.sql` | Hand-written meanings: zoning codes, who draws each district |
| unpack | `unpack.sql` | `raw_*` → clean tables (`parcel`, `district`, `filing`, …) |
| derive | `derive.sql` | Spatial joins between layers (`lot`, `parcel_district`, `district_piece`, …) |
| assertions | `assertions.sql` | Every query must return zero rows, or the build fails |
| publish | `build.py` | Copy all non-`raw_` tables to the output, geometry as WKB |

Geometry is published as plain WKB blobs. The browser draws WKB directly, so
most pages never load the spatial extension, and the joins every visitor needs
happen here at build time. Chapters that run spatial SQL live (Draw your own)
load it on demand; see `web/src/spatial.ts`. `duckdb` is pinned to the version inside the `@sqlrooms/duckdb`
WASM build (1.4.3) so the browser can open the file.

## Scripts

### `generate_map.py` — OSM map & GeoJSON

Downloads OpenStreetMap data within the boundary and produces:

- `output/neighborhood_map.svg` and `.png` — minimal line-art map
- `output/streets.geojson` — street network
- `output/buildings.geojson` — building footprints
- `output/parks.geojson` — parks and green spaces
- `output/water.geojson` — water features

```sh
uv run generate_map.py
```

## How the SPA source was found

The general procedure for hunting down a GIS source, and scripts that automate
each step, live in the `gis-sources` Claude skill
(`modules/llm-agents/skills/gis-sources` and `modules/gis-sources` in
teamsnelgrove/nixos-config). This section records the chain for the FCPS
Student Planning Areas, with plain `curl` commands so it works without those
scripts.

1. **FCPS boundary review FAQ.** The
   [FAQ](https://www.fcps.edu/about-fcps/maps/2024-2026-boundary-review/frequently-asked-questions-faqs)
   defines SPAs and links a PDF map, the Scenario Explorer, and the address
   locator. It has no GIS data.

2. **County ArcGIS server.** Crawling every layer on
   `https://www.fairfaxcounty.gov/mercator/rest/services` found school
   locations (`DPZ/CompPlanBaseLayers` layers 13–15) but no SPA polygons.

3. **ArcGIS Online search.** The public item index had it:

   ```sh
   curl -s "https://www.arcgis.com/sharing/rest/search?f=json&num=30&q=student+planning+area" \
     | jq -r '.results[] | [.type, .title, .owner, .url] | @tsv'
   ```

   The top hit is `Student Planning Areas`, owned by `FX.AuthData`.

4. **Owner check.** The org ID in the service URL resolves to the county:

   ```sh
   curl -s "https://www.arcgis.com/sharing/rest/portals/ioennV6PpG5Xodq0?f=json" | jq '.name, .urlKey'
   # "County of Fairfax"  "Fairfaxcountygis"
   ```

   Querying `STUDENT_PLANNING_AREAS=6015` returns Belvedere ES, Glasgow MS, and
   Justice HS, which match the FCPS locator. A lookalike to avoid: the
   `FCPS_Scenario_*` services owned by MGT Impact Solutions cover Fayette
   County Public Schools in Kentucky.

   NOTE: [Office of Chief of Facility Services](https://www.fcps.edu/department/office-chief-facilities-services-and-capital-programs) run by [Erik Gordon](https://www.fcps.edu/staff/erik-gordon) is the office in charge of boundary analysis.

5. **Scenario Explorer.** [fcpsboundaryreview.org](https://fcpsboundaryreview.org)
   is a Next.js app that calls no GIS service. Its school-level boundary GeoJSON
   (existing, Scenario 4, and Scenario 5 "Superintendent Proposed") is compiled
   into webpack chunks. The app chunk's loaders map each level and scenario to a
   chunk id, and the `webpack-*.js` runtime maps chunk ids to content hashes.
   The data is at `/_next/static/chunks/<id>.<hash>.js`, wrapped in
   `JSON.parse('...')`. Hashes change on every deploy, so `fetch.py` reads the
   loaders and the runtime fresh each time (`explorer_chunks`). If FCPS takes
   the app down, the last fetch in `raw/` is the only copy.

6. **Adopted street listings.** The
   [adopted review page](https://www.fcps.edu/about-fcps/maps/boundary-adjustments-information/adopted-2024-2026-boundary-review)
   links one street-listing page per level
   (`/comprehensive-boundary-review-changes-street-listing-{elementary,middle,high}-schools`).
   Each page embeds a published Google Sheet in an iframe
   (`docs.google.com/spreadsheets/d/e/<key>/pubhtml`). Swapping `pubhtml`
   for `pub?output=csv` downloads it.

## Data Sources

### OpenStreetMap (via osmnx)

Crowd-sourced global map data. Streets, buildings, parks, water, and many
other feature types. Used by `generate_map.py`.

- Data: [openstreetmap.org](https://www.openstreetmap.org)
- License: ODbL

### Fairfax County Open Data

The county publishes 120+ GIS layers. Browse and preview them at:

- **Open Data Hub:** https://data-fairfaxcountygis.opendata.arcgis.com/
- **Interactive Viewer (Jade):** https://www.fairfaxcounty.gov/maps/
- **REST API root:** https://www.fairfaxcounty.gov/mercator/rest/services

#### Useful REST service paths

| Category | Service path | Layers |
|---|---|---|
| **Parcels** | `OpenData/OpenData_A9/MapServer` | 0 = Parcels, 1 = Zoning |
| **Tax assessments** | `GIS/ParcelPlusAssessedValues/MapServer` | 0 |
| **Recent sales** | `GIS/ParcelPlusSales/MapServer` | 0 |
| **Roads** | `GIS/AddressesRoadwaysQuery/MapServer` | Multiple |
| **Stormwater infra** | `DPWES/StwFieldMap/MapServer` | Multiple |
| **Stormwater projects** | `DPWES/StormwaterCapitalProjects/MapServer` | 0 |
| **Flood zones / watersheds** | `DPWES/Watersheds_SFHA_RPA/MapServer` | Multiple |
| **100-yr floodplain** | `LDS/WMP100YearFloodplain/MapServer` | 0 |
| **Stream network** | `LDS/70AcreStreamNetwork/MapServer` | 0 |
| **Development tracker** | `LDS/DevelopmentTracker/MapServer` | 0 |
| **Dam breach zones** | `LDS/Dam_Break_Inundation_Zones/MapServer` | 0 |
| **Comprehensive plan** | `DPZ/CompPlanBaseLayers/MapServer` | Multiple |
| **Street lights** | `DPWES/StreetLightReporter/MapServer` | 0 |

#### How to query the REST API

Every MapServer layer supports a `/query` endpoint that returns GeoJSON:

```
https://www.fairfaxcounty.gov/mercator/rest/services/{service}/{layer}/query
  ?geometry={xmin},{ymin},{xmax},{ymax}
  &geometryType=esriGeometryEnvelope
  &inSR=4326
  &outSR=4326
  &spatialRel=esriSpatialRelIntersects
  &outFields=*
  &returnGeometry=true
  &f=geojson
```

**Important:** The server stores data in Virginia State Plane coordinates
(EPSG:2283). You must pass `inSR=4326` and `outSR=4326` to send and receive
standard WGS84 lat/lng coordinates.

To discover layers in a service, visit its URL in a browser, e.g.:

```
https://www.fairfaxcounty.gov/mercator/rest/services/OpenData/OpenData_A9/MapServer
```

Results are paginated (typically 1000 features per page). Use `resultOffset`
and `resultRecordCount` to page through large datasets. `fetch.py` handles
this automatically.

### FCPS Student Planning Areas

Student Planning Areas (SPAs) are the small polygons FCPS reassigns between
schools during a boundary study. The county's ArcGIS Online org publishes them.
The county `mercator` server has no SPA layer. See
[How the SPA source was found](#how-the-spa-source-was-found):

```
https://services1.arcgis.com/ioennV6PpG5Xodq0/arcgis/rest/services/Student_Planning_Areas/FeatureServer/0
```

Each SPA has a `STUDENT_PLANNING_AREAS` id plus its current ES, upper ES, MS,
HS, and ES/MS AAP center assignments. Our neighborhood is mostly SPA 6015
(Belvedere ES → Glasgow MS → Justice HS), with a sliver in 6014 (Mason Crest ES
→ Poe MS → Falls Church HS).

The same org hosts `Elementary_School_Attendance_Areas`,
`Middle_School_Attendance_Areas`, `High_School_Attendance_Areas`, and the AAP
attendance-area layers.

The county's school layers (SPAs and the three attendance-area layers) carry
`SCH_YR = 2026` and were last edited 2026-08-26: they show the lines adopted in
the boundary review, not the ones before it.

### FCPS 2024–2026 boundary review

The School Board adopted new boundaries on 2026-01-22 (8 to 3), in effect from
2026-08-24. About 1,700 students at 46 schools changed schools. Follow-up
studies (Rolling Valley, Keene Mill and Bren Mar Park areas) are due in January
2027. `fetch.py` saves two kinds of source (steps 5 and 6 above):

| Source | What |
|---|---|
| `boundary_changes_{es,ms,hs}` | FCPS's adopted street listings: every address that changed school, with SPA, prior and new school. Countywide. |
| `explorer_{es,ms,hs}_{before,4,5}` | Scenario Explorer school areas: before the review, Scenario 4 (October 2025), Scenario 5 (superintendent's proposal). Features touching the context area. |

Scenarios 1–3 (spring 2025) exist only as PDFs, and the explorer's address API
(`/api/address?address=...`) returns only the current assignment and Scenario 5.

The catalog puts the stages in `school_plan` (patch), their areas in
`school_area` (unpack, with the county layers as `adopted`), and each lot's
school per level and stage in `lot_school` (derive). An assertion checks the
maps against the street listings: a home changes school exactly when its
address is listed, and to the listed school.

Result for our map: every stage draws the same line here. None of the 64
Chanel Road homes change school. SPA 6014 next door to the west (579 homes,
Mason Crest ES) moved from Glasgow MS / Justice HS to Poe MS / Falls Church HS,
so every Mason Crest home on our map now feeds Poe and Falls Church.

### Virginia State (VGIN)

Statewide layers updated quarterly — road centerlines, address points, parcels,
building footprints, and administrative boundaries.

- **Data downloads:** https://vgin.vdem.virginia.gov/pages/cl-data-download
- **REST services:** https://vginmaps.vdem.virginia.gov/arcgis/rest/services/

### Federal

| Source | What | URL |
|---|---|---|
| FEMA NFHL | Flood hazard zones | https://msc.fema.gov/ |
| Census TIGER/Line | Roads, tracts, blocks, hydrography | https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html |
| USGS National Map | Elevation, streams (NHD), land cover | https://www.usgs.gov/tools/download-data-maps-national-map |

### Utilities

Dominion Energy and Washington Gas do not publish downloadable GIS data of
their networks. Washington Gas's pipe replacement work is public, though; see
[Washington Gas pipe replacement](#washington-gas-pipe-replacement-save).

- **Dominion** has an interactive [service area locator](https://www.dominionenergy.com/economic-development/virginia/service-area-locator) and an [EV capacity map](https://www.dominionenergy.com/about/delivering-energy/electric-projects/ev-capacity-map) showing distribution lines.
- **PHMSA** has a [pipeline viewer](https://pvnpms.phmsa.dot.gov/PublicViewer/) for gas transmission lines (view-only; downloads require a government account).

### Washington Gas pipe replacement (SAVE)

Two sources, fetched whole rather than by bounding box so any neighborhood in
Washington Gas territory can find its own work:

| Raw file | Source | What it holds |
|---|---|---|
| `wgl_activity.json` | `https://activitymaps.washingtongas.com/api/MapsAPI/mapdata` | Washington Gas's project map: DC, MD and VA projects scheduled or under way, with outlines, streets, status and estimated dates. About 50 rows. |
| `gas_permit_{points,lines,polygons}.geojson` | `https://vdotgisportal.vdot.virginia.gov/env/rest/services/LUPS_LU_PROD/LUPS_Permit_View/FeatureServer/{0,1,2}` | Every VDOT land use permit held by Washington Gas statewide, `CUSTOMER_NAME LIKE 'Washington Gas%'`. About 1,700 permits, 2024 on. |

Caveats, all handled in `unpack.sql` / `derive.sql`:

- **The project map forgets.** Finished projects drop off it, and nobody
  archives it (the Wayback Machine has no copy of the API). `raw/` is
  gitignored, so each `just fetch` overwrites the last snapshot. The VDOT
  permits are the history: Chanel Road's 2025 job is only there.
- **Permit dates come in three formats** (`8/6/2025 4:00:00 AM`,
  `06/02/2025 00:00:00`, spreadsheet day numbers like `45887`). The
  `lups_date` macro reads all three.
- **Some permits are drawn in the wrong place.** About 35 Fairfax permits sit
  on one point in Louisa County (-78.0, 38.0), including Chanel Road's. Those
  get no geometry, then `derive.sql` places a permit at the parcel matching the
  address in its description (`... AT 3700 CHANEL RD`) when that parcel is in
  our map area. Search by description, not by envelope, when looking for a
  street's permits.
- **SAVE jobs describe themselves in text**: `VA SAVE-INSTALL & ABANDON 1144'
  OF 2" PLASTIC MAIN, REPLACE 10 GAS SERVICES ...`. `gas_permit.main_ft`,
  `services_replaced` and `address` are parsed from it. The "customer affected
  list" the permits mention is an attachment VDOT doesn't publish.
- `AGENTNAME` (the contractor filing for the permittee) is empty on every
  Washington Gas permit, so the permits don't name contractors.

How they were found:

1. The [VA SAVE page](https://www.washingtongas.com/safety-education/safety/pipe-replacement-projects/va-save)
   links an "Interactive Project Map", `activitymaps.washingtongas.com`.
2. `web-requests` on that app shows a Google Maps page fed by
   `/api/MapsAPI/mapdata` (plus `/content/{Map,Safety,Resources}` for the
   side panels). No ArcGIS behind it.
3. That feed only covers current work, so for history:
   `arcgis-search 'land use permit VDOT'` found the public *LUPS Permit Public
   App* (item `0beffbbe69f443d187d123814e815395` on
   `vdotgisportal.vdot.virginia.gov/portalx`). Its web map data lists the three
   `LUPS_Permit_View` layers.
4. Check: `PERMIT_NUMBER = '947-157134'` returns Washington Gas's SAVE job at
   3700 Chanel Rd (605 ft of main, 10 services, approved June 29, 2025).

The same VDOT portal hosts the statewide paving status maps (2017 to 2026),
e.g. `services.arcgis.com/p5v98VHDX9Atv3l7/arcgis/rest/services/Statewide_Paving_Status_Map_(Public_View)_2026/FeatureServer/0`,
which show when a street was last repaved.
