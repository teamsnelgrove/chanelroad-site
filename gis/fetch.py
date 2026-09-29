"""Fetch raw GIS sources into raw/ — the only phase that touches the network.

Every source lands as-is: spatial layers as GeoJSON, attribute tables as
NDJSON. No cleaning happens here; build.py loads raw/ into DuckDB and all
shaping is SQL in catalog/. raw/_manifest.json records where each file came
from and when, and build.py carries it into the `source` table.

    uv run fetch.py            # fetch everything
    uv run fetch.py parcels    # refetch named sources only
"""

import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

HERE = Path(__file__).parent
RAW = HERE / "raw"
BOUNDARY = HERE / "boundary.geojson"

MERCATOR = "https://www.fairfaxcounty.gov/mercator/rest/services"
# Fairfax County's ArcGIS Online org (owner FX.AuthData).
AGOL = "https://services1.arcgis.com/ioennV6PpG5Xodq0/arcgis/rest/services"
# VDOT's Land Use Permit System: every permit to dig in a state road.
LUPS = "https://vdotgisportal.vdot.virginia.gov/env/rest/services/LUPS_LU_PROD/LUPS_Permit_View/FeatureServer"
# Washington Gas's project map (activitymaps.washingtongas.com) loads this.
WGL_ACTIVITY = "https://activitymaps.washingtongas.com/api/MapsAPI/mapdata"

# Context margin around the neighborhood boundary, in degrees (~700 m). Maps
# need the surroundings to make the neighborhood legible.
MARGIN = (0.010, 0.0075)

# Spatial layers, fetched by envelope. extent "context" = boundary bbox plus
# MARGIN; "county" = whole layer (small layers used for lookups, e.g. the
# school that serves an attendance area).
LAYERS = {
    # Parcels and what sits on them
    "parcels": (f"{AGOL}/Parcels/FeatureServer/0", "context"),
    "buildings": (f"{AGOL}/Buildings/FeatureServer/0", "context"),
    "subdivisions": (f"{AGOL}/Subdivisions/FeatureServer/0", "context"),
    "zoning": (f"{AGOL}/Zoning/FeatureServer/0", "context"),
    # The overlapping grids government draws over the same ground
    "student_planning_areas": (f"{AGOL}/Student_Planning_Areas/FeatureServer/0", "context"),
    "es_attendance": (f"{AGOL}/Elementary_School_Attendance_Areas/FeatureServer/0", "context"),
    "ms_attendance": (f"{AGOL}/Middle_School_Attendance_Areas/FeatureServer/0", "context"),
    "hs_attendance": (f"{AGOL}/High_School_Attendance_Areas/FeatureServer/0", "context"),
    "supervisor_districts": (f"{AGOL}/Supervisor_Districts/FeatureServer/0", "context"),
    "zip_codes": (f"{AGOL}/ZIP_Codes/FeatureServer/0", "context"),
    "precincts": (f"{MERCATOR}/Elections/PrecinctsLegal/MapServer/1", "context"),
    "planning_sectors": (f"{MERCATOR}/DPZ/CompPlanBaseLayers/MapServer/27", "context"),
    "block_groups": (f"{AGOL}/Vulnerability_Index_Block_Group_2021/FeatureServer/0", "context"),
    # Water
    "floodplain": (f"{MERCATOR}/LDS/WMP100YearFloodplain/MapServer/0", "context"),
    "rpa": (f"{AGOL}/Resource_Protection_Areas/FeatureServer/0", "context"),
    "streams": (f"{AGOL}/Water_Features_lines/FeatureServer/0", "context"),
    # Change
    "site_records": (f"{AGOL}/Site_Records_PLUS/FeatureServer/0", "context"),
    "zoning_applications": (f"{AGOL}/PLUS_Zoning_Applications/FeatureServer/0", "context"),
    # Lookups
    "schools": (f"{AGOL}/School_Facilities/FeatureServer/0", "county"),
}

# Whole layers filtered by attribute instead of place: every VDOT permit
# Washington Gas holds, statewide (about 1,800), so any neighborhood in its
# territory can find its own. LUPS keeps points, lines and polygons as
# separate layers.
FILTERED = {
    f"gas_permit_{kind}": (f"{LUPS}/{i}", "CUSTOMER_NAME LIKE 'Washington Gas%'")
    for i, kind in enumerate(["points", "lines", "polygons"])
}

# Attribute tables fetched for every parcel in raw/parcels.geojson, by the
# field that holds the parcel PIN: (url, key field, fields to keep).
TABLES = {
    "assessments": (f"{AGOL}/Tax_Administration_Real_Estate_Assessed_Values/FeatureServer/0", "PARID", "*"),
    "dwellings": (f"{AGOL}/Tax_Administration_Real_Estate_Dwelling_Data/FeatureServer/0", "PARID", "*"),
    "legal": (f"{AGOL}/Tax_Administration_Real_Estate_Legal_Data/FeatureServer/0", "PARID", "*"),
    # The assessor's land use code (LUC): what the county says a parcel is for.
    "land_use": (f"{MERCATOR}/GIS/ParcelPlusAssessedValues/MapServer/0", "PIN", "PIN,LUC"),
}

PAGE = 1000
PARID_BATCH = 150


def context_envelope():
    ring = json.loads(BOUNDARY.read_text())["features"][0]["geometry"]["coordinates"][0]
    xs, ys = [p[0] for p in ring], [p[1] for p in ring]
    return (min(xs) - MARGIN[0], min(ys) - MARGIN[1], max(xs) + MARGIN[0], max(ys) + MARGIN[1])


def query(url, params):
    for attempt in range(4):
        try:
            resp = requests.post(f"{url}/query", data=params, timeout=120)
            resp.raise_for_status()
            data = resp.json()
            if "error" in data:
                raise requests.RequestException(data["error"])
            return data
        except requests.RequestException:
            if attempt == 3:
                raise
            time.sleep(2**attempt)


def paged(url, params):
    """Yield every feature, paging with resultOffset."""
    offset = 0
    while True:
        data = query(url, {**params, "resultOffset": offset, "resultRecordCount": PAGE})
        feats = data.get("features", [])
        yield from feats
        if len(feats) < PAGE and not data.get("exceededTransferLimit"):
            return
        offset += len(feats)


def fetch_layer(url, extent, where="1=1"):
    params = {"where": where, "outFields": "*", "outSR": "4326", "f": "geojson"}
    if extent == "context":
        params |= {
            "geometry": ",".join(map(str, context_envelope())),
            "geometryType": "esriGeometryEnvelope",
            "inSR": "4326",
            "spatialRel": "esriSpatialRelIntersects",
        }
    return {"type": "FeatureCollection", "features": list(paged(url, params))}


def fetch_table(url, key, fields, pins):
    rows = []
    for i in range(0, len(pins), PARID_BATCH):
        batch = pins[i : i + PARID_BATCH]
        quoted = ",".join("'" + p.replace("'", "''") + "'" for p in batch)
        params = {"where": f"{key} IN ({quoted})", "outFields": fields, "returnGeometry": "false", "f": "json"}
        rows += [f["attributes"] for f in paged(url, params)]
    return rows


def main(only):
    RAW.mkdir(exist_ok=True)
    manifest_path = RAW / "_manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}

    def record(name, url, path, count):
        manifest[name] = {
            "url": url,
            "file": path.name,
            "count": count,
            "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }
        print(f"  {count:>6}  {name}")

    for name, (url, extent) in LAYERS.items():
        if only and name not in only:
            continue
        fc = fetch_layer(url, extent)
        path = RAW / f"{name}.geojson"
        path.write_text(json.dumps(fc))
        record(name, url, path, len(fc["features"]))

    for name, (url, where) in FILTERED.items():
        if only and name not in only:
            continue
        fc = fetch_layer(url, "all", where)
        path = RAW / f"{name}.geojson"
        path.write_text(json.dumps(fc))
        record(name, url, path, len(fc["features"]))

    # Not ArcGIS: one JSON document of states → counties → activities, each
    # activity's outline a "lat,lon" line per vertex. It lists only work that
    # is scheduled or under way; finished projects drop off.
    if not only or "wgl_activity" in only:
        resp = requests.get(WGL_ACTIVITY, timeout=120)
        resp.raise_for_status()
        doc = resp.json()
        path = RAW / "wgl_activity.json"
        path.write_text(json.dumps(doc))
        record("wgl_activity", WGL_ACTIVITY, path, sum(len(c["activities"]) for s in doc["states"] for c in s["counties"]))

    parcels = json.loads((RAW / "parcels.geojson").read_text())["features"]
    parids = sorted({f["properties"]["PIN"] for f in parcels})
    for name, (url, key, fields) in TABLES.items():
        if only and name not in only:
            continue
        rows = fetch_table(url, key, fields, parids)
        path = RAW / f"{name}.ndjson"
        path.write_text("".join(json.dumps(r) + "\n" for r in rows))
        record(name, url, path, len(rows))

    manifest_path.write_text(json.dumps(manifest, indent=2, sort_keys=True))


if __name__ == "__main__":
    main(set(sys.argv[1:]))
