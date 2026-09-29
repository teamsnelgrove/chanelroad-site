"""Fetch GIS layers from Fairfax County ArcGIS REST services as GeoJSON."""

import json
from pathlib import Path

import geopandas as gpd
import requests
from shapely.geometry import shape

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

BOUNDARY_FILE = Path(__file__).parent / "boundary.geojson"
OUTPUT_DIR = Path(__file__).parent / "output"

MERCATOR = "https://www.fairfaxcounty.gov/mercator/rest/services"
# Fairfax County's ArcGIS Online org (owner FX.AuthData); hosts FCPS layers.
AGOL = "https://services1.arcgis.com/ioennV6PpG5Xodq0/arcgis/rest/services"

# Layers to fetch. Each entry maps an output filename to an ArcGIS REST
# layer URL. Browse available services at:
#   https://www.fairfaxcounty.gov/mercator/rest/services
#   https://services1.arcgis.com/ioennV6PpG5Xodq0/arcgis/rest/services
LAYERS = {
    "parcels": f"{MERCATOR}/OpenData/OpenData_A9/MapServer/0",
    "addresses": f"{MERCATOR}/GIS/AddressesRoadwaysQuery/MapServer/0",
    "zoning": f"{MERCATOR}/OpenData/OpenData_A9/MapServer/1",
    "floodplain": f"{MERCATOR}/LDS/WMP100YearFloodplain/MapServer/0",
    "development": f"{MERCATOR}/LDS/DevelopmentTracker/MapServer/0",
    # FCPS Student Planning Areas: the unit boundary studies reassign.
    # Each SPA carries its ES/MS/HS and AAP center assignments.
    "student_planning_areas": f"{AGOL}/Student_Planning_Areas/FeatureServer/0",
}

# ArcGIS REST API caps results per request (usually 1000–2000).
MAX_RECORD_COUNT = 1000

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def load_boundary_envelope():
    """Return the bounding box of the boundary polygon as (xmin, ymin, xmax, ymax)."""
    gdf = gpd.read_file(BOUNDARY_FILE)
    return gdf.total_bounds  # (minx, miny, maxx, maxy)


def load_boundary_polygon():
    """Return the boundary as a Shapely geometry for clipping."""
    return gpd.read_file(BOUNDARY_FILE).union_all()


def query_layer(layer_url, envelope, offset=0):
    """Query a single page of features from an ArcGIS REST endpoint."""
    url = f"{layer_url}/query"
    params = {
        "geometry": f"{envelope[0]},{envelope[1]},{envelope[2]},{envelope[3]}",
        "geometryType": "esriGeometryEnvelope",
        "inSR": "4326",
        "outSR": "4326",
        "spatialRel": "esriSpatialRelIntersects",
        "outFields": "*",
        "returnGeometry": "true",
        "resultOffset": offset,
        "resultRecordCount": MAX_RECORD_COUNT,
        "f": "geojson",
    }
    resp = requests.get(url, params=params, timeout=60)
    resp.raise_for_status()
    return resp.json()


def fetch_all_features(layer_url, envelope):
    """Page through all results for a layer and return a combined GeoDataFrame."""
    all_features = []
    offset = 0

    while True:
        data = query_layer(layer_url, envelope, offset=offset)
        features = data.get("features", [])
        if not features:
            break
        all_features.extend(features)
        # If fewer than max returned, we've reached the last page
        if len(features) < MAX_RECORD_COUNT:
            break
        offset += len(features)

    if not all_features:
        return gpd.GeoDataFrame()

    geojson = {"type": "FeatureCollection", "features": all_features}
    return gpd.GeoDataFrame.from_features(geojson, crs="EPSG:4326")


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    if not BOUNDARY_FILE.exists():
        raise SystemExit(f"Boundary file not found: {BOUNDARY_FILE}")

    envelope = load_boundary_envelope()
    polygon = load_boundary_polygon()

    for name, layer_url in LAYERS.items():
        print(f"Fetching {name}…")
        try:
            gdf = fetch_all_features(layer_url, envelope)
        except requests.RequestException as e:
            print(f"  Failed to fetch {name}: {e}")
            continue

        if gdf.empty:
            print(f"  No {name} features found — skipping.")
            continue

        # Clip to the exact boundary polygon
        gdf = gpd.clip(gdf, polygon)

        if gdf.empty:
            print(f"  No {name} features within boundary — skipping.")
            continue

        out_path = OUTPUT_DIR / f"{name}.geojson"
        gdf.to_file(out_path, driver="GeoJSON")
        print(f"  {len(gdf)} features → {out_path.name}")

    print(f"Done — outputs in {OUTPUT_DIR.resolve()}")


if __name__ == "__main__":
    main()
