# chanelroad.org

A map-first look at how Fairfax County and FCPS classify one neighborhood.
Readers are residents, mostly older, not GIS people. Write every label for them.

- `gis/` fetches public sources and builds `gis/dist/chanelroad.duckdb` (see `gis/README.md`).
- `web/` is a React + sqlrooms app that opens that file in DuckDB-WASM.
- `deploy/Caddyfile` serves `web/dist` at the root of chanelroad.org. The old zine site (`content/`, `layouts/`, `zine.ziggy`) is only in git history.

```sh
just fetch        # network: refresh gis/raw/
just catalog      # rebuild the DuckDB file (about 1 s)
just map-serve    # dev server; web/public/db symlinks to gis/dist
just map-build    # web/dist with a dated copy of the catalog
just map-deploy   # rsync web/dist to zoro:/srv/html/chanelroad/
```

In a dev build, `window.roomStore` is exposed. From the browser console (or
`agent-browser eval`), `await roomStore.getState().db.connector.query(sql)`
runs SQL against the live in-browser database.

## Footguns

Every one of these cost time in the first session.

### DuckDB versions and the browser

- `gis/pyproject.toml` pins `duckdb==1.4.3` because `@sqlrooms/duckdb` 0.29 ships DuckDB-WASM 1.32, which is DuckDB 1.4.3. A file written by a newer DuckDB may not open in the browser. Bump both together, and check `SELECT version()` in the browser.
- `ST_AsWKB` returns the type `WKB_BLOB`, which belongs to the spatial extension. `build.py` casts to plain `BLOB` so the browser can read the column without spatial loaded.
- `SET search_path` only lasts for one connection, and the WASM connector runs the init query on a different connection from later queries. That's why `store.ts` creates one view per attached table after startup. Don't `USE src` either, because Mosaic writes its cache tables into the default database and the attached file is read-only.
- `custom_extension_repository` must be an absolute URL. DuckDB fetches extensions from a worker, and a relative path fails with "Invalid URL". A missing file shows up as a signature error, because the dev server answers with index.html.
- DuckDB-WASM doesn't load ICU, so `strftime` on a `TIMESTAMPTZ` fails in the browser. Publish `DATE` or `TIMESTAMP`.
- `BIGINT` columns arrive in JS as `bigint`, and `n / 1e6` then throws. `useRows` converts them to numbers. Anything reading Arrow directly must do the same, or cast to `INT`/`DOUBLE` in SQL.

### deck.gl through `@sqlrooms/deck`

- npm resolves some `@deck.gl/*` packages to 9.3.x and `@luma.gl/*` to 9.4, and the app breaks with `MISSING_EXPORT` or "Found luma.gl 9.3.6 while initializing 9.4.2". The `overrides` block in `web/package.json` pins them. After changing it, delete `node_modules` and `package-lock.json`, reinstall, and restart the browser: agent-browser keeps serving stale Vite prebundles across reloads.
- `DeckJsonMap` gives `GeoJsonLayer` binary data. A click or hover reports `info.index` and `info.object` is null. `AreaMap` keeps the Arrow table and looks the row up by index.
- An Arrow list column (`[r, g, b]`) reaches deck as a vector and draws black. Select separate `r, g, b, a` integer columns (`palette.ts` `colorColumns`) and use `'@@=[properties.r, properties.g, properties.b, properties.a]'`.
- The built-in `colorScale` only takes d3 scheme names, so it can't use our validated palette. Colors are computed in SQL.
- Don't write hex colors in chapters. Import the roles from `palette.ts` (`SERIES`, `INK`, `SURFACE`, `LINE`, …), which switch to the dark set when the OS asks for dark mode. A literal `#0b0b0b` disappears on the dark background.

### Mosaic / vgplot

- `vg.from(table)` reads the whole table and has no WHERE. The subsets a chart plots are tables or views: `home` (a browser view) and `built_by_year`, `filing_by_year` (built in `derive.sql`).
- This vgplot has no `vg.agg`. Channels built from `vg.sql` expressions over aggregates or windows crash the chart. Precompute the table in the catalog.
- React swallows chart errors ("An error occurred in the <Chart> component") and the real message never reaches the console. Run the query by hand through `window.roomStore` to see it.

### Data

- "Lot" and "home" differ. Outlots, common land, churches and schools all have parcels, and churches and Belvedere Elementary even have dwelling records (a caretaker's house). `lot.is_home` requires a residential land-use code (`LUC` starting `0`) plus a dwelling on file. The county publishes no LUC list; the `0xx` reading came from the data (011 detached, 031 townhouse, 092 vacant).
- `FLAG4_DESC = 'Tax Exempt'` also marks ordinary houses, likely elderly or disability relief. Don't use it to detect institutions.
- Before any claim like "this map splits the neighborhood", count homes, not lots. The school maps looked like a split until the one "lot" in Mason Crest turned out to be outlot A with no house.
- `boundary.geojson` is hand-drawn and loose, so clipping districts to it produces slivers. `district_piece` keeps only pieces that hold at least one lot.
- ArcGIS `/query` with a long `IN (...)` list returns 404 over GET. `fetch.py` POSTs.
- Contacts (`district_contact`, `county_contact` in `patch.sql`) are typed by hand from the page in `source_url`. Assertions compare supervisor name and phone, polling place, and school phones with the county layers, so a refetch after an election fails the build. The School Board member and the countywide numbers have no layer to check against; re-check them by hand and bump `checked_on`.
- Some county district and filing polygons are invalid (self-intersecting). `derive.sql` wraps them in `ST_MakeValid` before `ST_Intersection` and `ST_Intersects`.

### Browser testing with agent-browser

- `agent-browser console` keeps messages from before a reload. Close the session for a clean read. `close --all` also closes every other agent's session, so use `agent-browser --session <name> close`.
- `click canvas` doesn't reach deck's picking. Use `mouse move x y`, `mouse down`, `mouse up`.
- To test dark mode, use `agent-browser --session <name> set media dark`, then `reload`. `--color-scheme dark` only applies when a new browser launches.
- `python -m http.server` doesn't support HTTP Range, and the app needs it to read the database. Use `vite preview` or Caddy.
