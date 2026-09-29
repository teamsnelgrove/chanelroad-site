# Next actions

Written after the first session (2026-09-29), which built the catalog and five
proof-of-concept views.

## 1. Load the spatial extension in the browser

**Done (branch `next/spatial`).**

- `web/src/spatial.ts`: `useSpatial()` runs `LOAD spatial` once, the first time a chapter asks for it, and returns `loading`, `ready` or `failed`. The only caller is the Draw chapter. The other chapters never load it; checked with `duckdb_extensions()` after a fresh load of `#maps`.
- Mirror: `just map-build` downloads `spatial.duckdb_extension.wasm` for `wasm_eh` and `wasm_mvp` into `web/public/duckdb-ext/v<version>/<platform>/` (gitignored, cached between builds). The version comes from the `duckdb==` pin in `gis/pyproject.toml`, and Vite copies the files into `dist/`. In a production build, the app sets `SET GLOBAL custom_extension_repository` to `<page url>/duckdb-ext`. It has to be an absolute URL because DuckDB fetches from a worker; a relative path fails with "Invalid URL". Dev still fetches from extensions.duckdb.org. Verified against `vite preview`: with the mirror removed, the error names `http://localhost:5182/duckdb-ext/v1.4.3/wasm_eh/...`, and with it in place the page makes no requests off-site except map tiles.
- The DuckDB-WASM bundles are mirrored too: `store.ts` passes `bundles` (Vite `?url` imports of the mvp/eh `.wasm` and worker files) to `createWasmDuckDbConnector`, so jsDelivr is out of the picture in both dev and production. `@duckdb/duckdb-wasm` is now a direct dependency pinned to 1.32.0, the same version `@sqlrooms/duckdb` resolves to. Keep them equal when upgrading.
- The catalog format is unchanged. Queries call `ST_GeomFromWKB(geom)`.
- "Draw your own" chapter (`chapters/Draw.tsx`): tap to add corners, with Undo and Start over. Once there are three corners, the chapter lists every district map with how many ways it splits the homes inside the resident's line, next to the split of the line used on the other pages (`district_piece`). The chosen map's pieces are colored inside the drawn shape. A home counts where its lot's inside point falls, the same rule as `parcel_district`. The recompute query takes about 10 ms.

Left:
- Caddy should serve `duckdb-ext/**/*.wasm` and `assets/*.wasm` precompressed (`.br`/`.gz` next to the file) as `application/wasm`. Nothing generates the compressed copies yet.
- The mirror now adds about 47 MB of extension files to each deploy, plus about 74 MB of DuckDB bundles (mvp and eh). Visitors download only one of each.
- The drawing is lost on reload. It could live in the URL hash so a resident can share it.

Original notes:

The first session did every spatial join at build time, in `derive.sql`, and
shipped only the results. The browser never needed DuckDB's spatial extension,
which removed one download and one outside dependency. It also means the app
can only show questions someone thought of ahead of time. That's the wrong trade
for a project about who gets to draw the lines.

The extension works in our setup today. Tested in the dev app on DuckDB-WASM
1.4.3:

- `LOAD spatial` took about 1 s. DuckDB fetched it from extensions.duckdb.org by itself.
- A point-in-polygon join over every lot and ZIP polygon took 12 ms.
- Buffering the neighborhood and recomputing the pieces of all ten district maps took 22 ms.
- Our WKB columns work with `ST_GeomFromWKB(geom)`. The catalog format doesn't need to change.

The cost is size. `spatial.duckdb_extension.wasm` is 23.5 MB raw and about
6.3 MB gzipped. That's more than DuckDB itself (about 5 MB) and the app bundle
(about 1.1 MB) put together. On a slow connection that is the whole budget.

What I'd do:

1. **Load it lazily.** Only chapters that run spatial SQL call `LOAD spatial`, and they show a loading state while it arrives. Chapters that read precomputed tables stay fast. `derive.sql` becomes a cache of the answers every visitor needs.
2. **Mirror the extension on zoro.** Copy `spatial.duckdb_extension.wasm` (and the DuckDB WASM bundles) into the deploy and point `SET custom_extension_repository` at it. The site then depends on no third party, the extension version is pinned by the deploy, and Caddy can serve it precompressed. `just map-build` should download it for the pinned DuckDB version.
3. **Keep geometry as WKB in the file.** Pages that don't need spatial can still read every table. Native `GEOMETRY` columns would force every page to load the extension.
4. **Build the view that needs it first:** "Draw your neighborhood". A resident traces their own boundary on the map, and the app recomputes live which schools, ZIPs, precincts and plats it crosses. That puts the resident's map next to the county's, which is the whole point of the site. It's the 22 ms query above plus a drawing tool.

Other things spatial in the browser allows: search any address and see its lot file without it being inside the fetched area (needs a wider fetch), and "what's within a quarter mile of my house" filters for filings and water.

Watch for the extension version drifting from the DuckDB-WASM version when sqlrooms is upgraded. Pin the mirror to `SELECT version()`.

## 2. Replace the zine site with the app

Done in the repo on 2026-09-29. The server hasn't been switched yet; see the
cutover steps below.

- The zine files (`content/`, `layouts/`, `assets/`, `zine.ziggy`), the `build`/`deploy` recipes and the `/public/` ignore rule are gone. Git history keeps them. News and the devlog were dropped.
- The reference list is now data in `patch.sql`. `district_contact` is keyed by district (supervisor, School Board member, polling place, the six schools the area touches). The "Your lot" page reads it through `parcel_district` under "Who answers for it". `county_contact` holds the countywide numbers, and the new "Who to call" chapter (`#call`) shows them.
- Every row carries a `source_url` and `checked_on`. All numbers were checked against official pages on 2026-09-29. Three entries in the old zine list were wrong: Fairfax County has no 311 line (it's 703-FAIRFAX, 703-324-7329); the FCPS main number is 571-423-3000, not 571-423-1000; and sewer belongs to the county (703-323-1211), not Fairfax Water.
- `assertions.sql` fails the build if a neighborhood home's supervisor, precinct or school has no contact row, or if a hand-typed supervisor name or phone, polling place, or school phone no longer matches the county layer. The School Board member and the countywide numbers have nothing to check against, so re-check those by hand now and then.
- `deploy/Caddyfile` is the site block. It was tested locally with Caddy 2.11: Range requests on `.duckdb` return 206 and aren't compressed, JS is gzipped, and `.wasm` goes out as `application/wasm`, with a `.wasm.gz` sent in its place when one exists.
- `just map-deploy` now rsyncs to `/srv/html/chanelroad/`.

### Cutover on zoro (manual, not done)

1. `ssh zoro` and back up the current site: `sudo cp -a /srv/html/chanelroad /srv/html/chanelroad.zine-bak`.
2. Keep the published catalogs. If `/srv/html/chanelroad-map/db/` exists, copy it: `rsync -a /srv/html/chanelroad-map/db/ /srv/html/chanelroad/db/`.
3. From the repo: `just map-deploy`. Its `--delete-after` clears out the zine files and leaves `db/` alone.
4. Replace the chanelroad.org block in zoro's Caddyfile with `deploy/Caddyfile` (paste it or `import` it), then `caddy validate` and `sudo systemctl reload caddy`.
5. Check it: open https://chanelroad.org/#lot, pick an address, and confirm "Who answers for it" fills in. `curl -sI -H 'Range: bytes=0-99' https://chanelroad.org/db/chanelroad.duckdb` should return `206` with no `Content-Encoding`.
6. If `chanelroad-map` had its own site block or subdomain, redirect it to chanelroad.org or remove it. Delete `/srv/html/chanelroad-map` and the backup once the new site has run for a while.

## 3. Smaller follow-ups

- ~~Check the minimum lot sizes in `patch.sql` against the Zoning Ordinance.~~ Done. R-2 was wrong: 18,000 is the average a new R-2 subdivision must meet, and the minimum for any one lot is 15,000. R-1 36,000, R-3 10,500 and R-4 8,400 were right. `zoning_code` now cites each district's section and links to it, and the comment above it records the averages, the cluster minimums, and the exemption for older lots (Sect. 5100.2.J). With the fix, no Chanel Road home is below its minimum; the smallest is 16,452 sq ft. The "Your lot" note no longer guesses why a lot is small. It says a lot that met the rules when it was recorded doesn't have to meet today's minimum.
- ~~Show an error when the database fails to load.~~ Done. A failed download or a bad `?db=` name shows a plain-language message and a link back to the current maps, with the technical error behind "Technical details".
- ~~Add a Caddy site block for the app.~~ Done: `deploy/Caddyfile` (see section 2).
- ~~Dark mode.~~ Done. `palette.ts` has a dark set, checked with the dataviz validator against the page and basemap backgrounds in both modes. The theme follows `prefers-color-scheme` when the page loads. Colors are baked into SQL, so an OS switch takes effect on the next reload.
- ~~Remove `gis/fetch_county.py`.~~ Done.
- ~~The FCPS boundary-review scenarios would make a strong chapter.~~ Done: "School lines" (`web/src/chapters/Schools.tsx`). The review was adopted 2026-01-22, so the chapter compares the lines before it, Scenario 4, the superintendent's proposal and the adopted lines. Follow-ups: refetch after the January 2027 follow-up studies; Scenarios 1–3 exist only as PDFs.

## 4. Gas lines and the organizing toolkit

Built in the second session: the Gas lines chapter (Washington Gas project map
plus every Washington Gas VDOT permit statewide), and two research notes in
`docs/research/`: `gas-vs-electrification.md` (costs, with sources and
confidence) and `wgl-contractor.md` (who did the Chanel Rd job, still open).

Next:
- Ask Washington Gas's VA SAVE managers (contacts in `wgl-contractor.md`) which contractor did permit 947-157134, which addresses it served, and whether the older Chanel, Sleepy Hollow and Wyndhill mains were replaced before 2024 or are still due.
- Survey the 64 homes: who was cut off at reconnection, what the repair cost, which appliances still burn gas. It's the biggest gap in the cost note.
- Washington Gas's project map drops finished jobs and nobody archives it. A scheduled `just fetch wgl_activity` that keeps dated copies would build the history.
- Toolkit: the permit data is statewide, so a "find your street" view (address search → open SAVE permits within a quarter mile, with the prep checklist) works for any Virginia neighborhood served by Washington Gas.
