default:
    @just --list

# Download raw GIS sources into gis/raw/ (the only step that hits the network).
fetch *sources:
    cd gis && uv run fetch.py {{sources}}

# Build the catalog, gis/dist/chanelroad.duckdb, from gis/raw/.
catalog:
    cd gis && uv run build.py

# Serve the map app locally against the local catalog.
map-serve: catalog
    cd web && npm run dev

# Build the map app plus a dated copy of the catalog into web/dist/.
map-build: catalog
    #!/usr/bin/env bash
    set -euo pipefail
    cd web
    npm ci
    # Mirror the spatial extension for the DuckDB that gis/ writes with, which
    # must match the one in DuckDB-WASM. src/spatial.ts points DuckDB at
    # duckdb-ext/v<version>/<platform>/; public/ is copied into dist/ by vite.
    duckdb=$(sed -n 's/.*"duckdb==\([0-9.]*\)".*/\1/p' ../gis/pyproject.toml)
    for platform in wasm_eh wasm_mvp; do
        file=public/duckdb-ext/v$duckdb/$platform/spatial.duckdb_extension.wasm
        [ -f "$file" ] || curl -fsSL --create-dirs -o "$file" "https://extensions.duckdb.org/v$duckdb/$platform/spatial.duckdb_extension.wasm"
    done
    npm run build
    # Caddy serves foo.wasm.br / foo.wasm.gz in place of foo.wasm (about a
    # quarter of the size), so compress the DuckDB and extension bundles once here.
    # brotli takes about 40 s per file, so run them side by side.
    find dist -name '*.wasm' -print0 | xargs -0 -P4 -n1 sh -c 'gzip -kf9 "$1" && brotli -kf "$1"' _
    # public/db is a dev symlink into gis/dist; ship explicit copies instead.
    rm -rf dist/db && mkdir dist/db
    version=chanelroad-$(date +%F)
    cp ../gis/dist/chanelroad.duckdb "dist/db/$version.duckdb"
    cp ../gis/dist/chanelroad.duckdb dist/db/chanelroad.duckdb
    echo "built web/dist; this catalog is also at ?db=$version"

# Build and rsync the map app to zoro. db/ is never deleted from, so every
# published catalog stays reachable at ?db=chanelroad-<date>.
map-deploy: map-build
    rsync -avz --delete-after --exclude db/ web/dist/ peter@zoro:/srv/html/chanelroad/
    rsync -avz web/dist/db/ peter@zoro:/srv/html/chanelroad/db/
