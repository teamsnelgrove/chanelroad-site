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

Downloads layers from the Fairfax County ArcGIS REST API, clipped to the
boundary polygon. Default layers:

| Output file | Source |
|---|---|
| `parcels.geojson` | Parcel boundaries & ownership |
| `zoning.geojson` | Zoning districts |
| `floodplain.geojson` | 100-year floodplain |
| `stormwater.geojson` | Stormwater infrastructure |
| `development.geojson` | Active development projects |

```sh
uv run fetch_county.py
```

Edit the `LAYERS` dict in `fetch_county.py` to add or remove layers.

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
