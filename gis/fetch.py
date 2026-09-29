"""Fetch raw GIS sources into raw/ — the only phase that touches the network.

Every source lands as-is: spatial layers as GeoJSON, attribute tables as
NDJSON. No cleaning happens here; build.py loads raw/ into DuckDB and all
shaping is SQL in catalog/. raw/_manifest.json records where each file came
from and when, and build.py carries it into the `source` table.

    uv run fetch.py            # fetch everything
    uv run fetch.py parcels    # refetch named sources only
"""

import csv
import io
import json
import re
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

# FCPS's 2024-2026 boundary review, adopted by the School Board on 2026-01-22
# for the 2026-27 school year. The street listings are Google Sheets FCPS
# embeds on fcps.edu: one row per address that changed school, with its SPA
# and its prior and new school. Saved countywide, one row per address.
BOUNDARY_SHEET = "https://docs.google.com/spreadsheets/d/e/{}/pub?output=csv"
SHEETS = {
    "boundary_changes_es": BOUNDARY_SHEET.format("2PACX-1vSNiTtM06UGWoov6OD6D0jO6gszkUUWTCA4Yvs9cFBu4vXZYSqSNKXQ-85pjpF3Etz9rbuK7yhq6H0c"),
    "boundary_changes_ms": BOUNDARY_SHEET.format("2PACX-1vR2vCi5zsXCfIO2j65Q41kusXT6BNVoG4H6ZfOhj4eA4IQ6mP4vsTT9MMqjBHiApuiV_VX7W5Hm8qsD"),
    "boundary_changes_hs": BOUNDARY_SHEET.format("2PACX-1vR5mafeXcH-mDPfkZXwsp-hWCTCF24ABVBccY_E2FAi4kpXWSJDzlB1xqkKljAy651q9YsbzQRnUz8B"),
}

# The boundary review's Scenario Explorer compiles school attendance areas
# into its JavaScript: the lines before the review, and the drafts FCPS
# published as Scenario 4 (fall 2025) and Scenario 5 (superintendent's
# proposal). There is no data URL, so fetch_explorer finds the chunks through
# the app's loaders (see README). Features touching the context area are kept.
EXPLORER = "https://fcpsboundaryreview.org"
EXPLORER_LAYERS = {
    f"explorer_{level}_{plan}": (level, plan) for level in ("es", "ms", "hs") for plan in ("before", "4", "5")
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


def fetch_sheet(url):
    resp = requests.get(url, timeout=120)
    resp.raise_for_status()
    resp.encoding = "utf-8"
    return list(csv.DictReader(io.StringIO(resp.text)))


def explorer_chunks():
    """{(level, plan): chunk url} from the Scenario Explorer's page loaders.
    The 'before' loader is `case"es":return await a.e(221)`; the scenario
    loader is `case"es":switch(r){case"4":return a.e(45)...case"5":return a.e(200)`."""
    html = requests.get(EXPLORER, timeout=60).text
    script = lambda pattern: EXPLORER + re.search(rf'/_next/static/chunks/{pattern}\.js', html).group(0)
    page = requests.get(script(r"app/page-[0-9a-f]+"), timeout=60).text
    runtime = requests.get(script(r"webpack-[0-9a-f]+"), timeout=60).text
    # The runtime maps chunk ids to content hashes: {13:"d79e5b014bf4c0c3",...}
    hashes = dict(re.findall(r'(\d+):"([0-9a-f]{16})"', runtime))
    ids = {}
    for level, chunk in re.findall(r'case"(es|ms|hs)":return await \w+\.e\((\d+)\)', page):
        ids[level, "before"] = chunk
    for level, s4, s5 in re.findall(
        r'case"(es|ms|hs)":switch\(\w+\)\{case"4":return \w+\.e\((\d+)\).{0,80}?case"5":return \w+\.e\((\d+)\)', page
    ):
        ids[level, "4"], ids[level, "5"] = s4, s5
    return {k: f"{EXPLORER}/_next/static/chunks/{c}.{hashes[c]}.js" for k, c in ids.items()}


def fetch_explorer(url):
    js = requests.get(url, timeout=120).text
    # The chunk is `e.exports=JSON.parse('<geojson>')`, a JS string literal.
    fc = json.loads(re.search(r"JSON\.parse\('(.*)'\)", js, re.S).group(1).replace("\\'", "'"))
    x0, y0, x1, y1 = context_envelope()

    def touches(f):
        g = f["geometry"]
        rings = g["coordinates"] if g["type"] == "Polygon" else [r for p in g["coordinates"] for r in p]
        xs, ys = [p[0] for r in rings for p in r], [p[1] for r in rings for p in r]
        return min(xs) <= x1 and max(xs) >= x0 and min(ys) <= y1 and max(ys) >= y0

    return {"type": "FeatureCollection", "name": fc.get("name"), "features": [f for f in fc["features"] if touches(f)]}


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

    for name, url in SHEETS.items():
        if only and name not in only:
            continue
        rows = fetch_sheet(url)
        path = RAW / f"{name}.ndjson"
        path.write_text("".join(json.dumps(r) + "\n" for r in rows))
        record(name, url, path, len(rows))

    wanted = [n for n in EXPLORER_LAYERS if not only or n in only]
    chunks = explorer_chunks() if wanted else {}
    for name in wanted:
        url = chunks[EXPLORER_LAYERS[name]]
        fc = fetch_explorer(url)
        path = RAW / f"{name}.geojson"
        path.write_text(json.dumps(fc))
        record(name, url, path, len(fc["features"]))

    manifest_path.write_text(json.dumps(manifest, indent=2, sort_keys=True))


if __name__ == "__main__":
    main(set(sys.argv[1:]))
