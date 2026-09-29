# Chanelroad GIS

Generate a neighborhood line-art map and download GIS data from OpenStreetMap
and Fairfax County open data services.

## Setup

```sh
cd chanelroad/gis        # direnv activates the Nix devshell
uv sync                  # install Python dependencies
```

## Boundary

Both scripts read `boundary.geojson` — a polygon defining the neighborhood
boundary. Draw or edit one at [geojson.io](https://geojson.io) and save it
here.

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

### `fetch_county.py` — Fairfax County ArcGIS layers

Superseded by `fetch.py` and the catalog pipeline above.

Downloads layers from Fairfax County ArcGIS REST services, clipped to the
boundary polygon. A layer that fails to fetch is reported and skipped. Default
layers:

| Output file | Source |
|---|---|
| `parcels.geojson` | Parcel boundaries & ownership |
| `zoning.geojson` | Zoning districts |
| `floodplain.geojson` | 100-year floodplain |
| `stormwater.geojson` | Stormwater infrastructure |
| `development.geojson` | Active development projects |
| `student_planning_areas.geojson` | FCPS Student Planning Areas |

```sh
uv run fetch_county.py
```

Edit the `LAYERS` dict in `fetch_county.py` to add or remove layers. Each
entry is a full ArcGIS REST layer URL.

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
   `JSON.parse('...')`. Hashes change on every deploy, so this is a one-off
   snapshot.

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
and `resultRecordCount` to page through large datasets. `fetch_county.py`
handles this automatically.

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

Proposed boundaries from the 2024–2026 boundary review are only viewable in the
[Scenario Explorer](https://fcpsboundaryreview.org). It has no API and no
stable data URL (see step 5 above), so the script doesn't include it.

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

Dominion Energy and Washington Gas do not publish downloadable GIS data.

- **Dominion** has an interactive [service area locator](https://www.dominionenergy.com/economic-development/virginia/service-area-locator) and an [EV capacity map](https://www.dominionenergy.com/about/delivering-energy/electric-projects/ev-capacity-map) showing distribution lines.
- **PHMSA** has a [pipeline viewer](https://pvnpms.phmsa.dot.gov/PublicViewer/) for gas transmission lines (view-only; downloads require a government account).
