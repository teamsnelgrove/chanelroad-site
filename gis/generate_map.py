"""Generate a minimal line-art map and GeoJSON exports from OpenStreetMap data."""

from pathlib import Path

import geopandas as gpd
import matplotlib.pyplot as plt
import osmnx as ox

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

# Neighborhood boundary polygon (draw at geojson.io, save here)
BOUNDARY_FILE = Path(__file__).parent / "boundary.geojson"

OUTPUT_DIR = Path(__file__).parent / "output"

# Style
BG_COLOR = "none"  # transparent background
STREET_COLOR = "#333333"
STREET_WIDTH = 0.8
BUILDING_COLOR = "#666666"
BUILDING_EDGE = "#444444"
PARK_COLOR = "#aaccaa"
WATER_COLOR = "#aaccdd"
FIG_SIZE = (12, 12)
DPI = 300

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def load_boundary():
    """Load the boundary polygon from GeoJSON."""
    if not BOUNDARY_FILE.exists():
        raise SystemExit(f"Boundary file not found: {BOUNDARY_FILE}")
    return gpd.read_file(BOUNDARY_FILE).union_all()


def download_features(polygon, tags):
    try:
        return ox.features_from_polygon(polygon, tags=tags)
    except ox._errors.InsufficientResponseError:
        return gpd.GeoDataFrame()


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    polygon = load_boundary()

    # --- Download OSM data ---------------------------------------------------
    print("Downloading street network…")
    graph = ox.graph_from_polygon(polygon, network_type="all", simplify=True)

    print("Downloading buildings…")
    buildings = download_features(polygon, {"building": True})

    print("Downloading parks…")
    parks = download_features(polygon, {"leisure": "park", "landuse": "grass"})

    print("Downloading water features…")
    water = download_features(polygon, {"natural": "water"})

    # --- Export GeoJSON ------------------------------------------------------
    print("Exporting GeoJSON…")
    _, edges = ox.graph_to_gdfs(graph)
    edges.to_file(OUTPUT_DIR / "streets.geojson", driver="GeoJSON")

    for gdf, name in [(buildings, "buildings"), (parks, "parks"), (water, "water")]:
        if not gdf.empty:
            # Keep only columns that are JSON-serializable (drop lists/dicts)
            drop = [c for c in gdf.columns if c != "geometry" and gdf[c].apply(lambda v: isinstance(v, (list, dict))).any()]
            serializable = gdf.drop(columns=drop)
            serializable.to_file(OUTPUT_DIR / f"{name}.geojson", driver="GeoJSON")
        else:
            print(f"  No {name} features found — skipping.")

    # --- Render line-art map -------------------------------------------------
    print("Rendering map…")
    fig, ax = plt.subplots(figsize=FIG_SIZE)
    fig.patch.set_alpha(0)
    ax.set_facecolor(BG_COLOR)
    ax.set_axis_off()

    # Parks (draw first so they sit behind streets)
    if not parks.empty:
        parks.plot(ax=ax, color=PARK_COLOR, alpha=0.5)

    # Water
    if not water.empty:
        water.plot(ax=ax, color=WATER_COLOR, alpha=0.5)

    # Buildings
    if not buildings.empty:
        buildings.plot(
            ax=ax,
            facecolor=BUILDING_COLOR,
            edgecolor=BUILDING_EDGE,
            linewidth=0.3,
            alpha=0.6,
        )

    # Streets
    edges.plot(ax=ax, color=STREET_COLOR, linewidth=STREET_WIDTH)

    # Save PNG and SVG
    fig.savefig(
        OUTPUT_DIR / "neighborhood_map.png",
        dpi=DPI,
        bbox_inches="tight",
        transparent=True,
    )
    fig.savefig(
        OUTPUT_DIR / "neighborhood_map.svg",
        bbox_inches="tight",
        transparent=True,
    )
    plt.close(fig)

    print(f"Done — outputs in {OUTPUT_DIR.resolve()}")


if __name__ == "__main__":
    main()
