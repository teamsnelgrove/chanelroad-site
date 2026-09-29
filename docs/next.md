# Next actions

Written after the first session (2026-09-29), which built the catalog and five
proof-of-concept views.

## 1. Load the spatial extension in the browser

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

The zine site is 139 lines of content: a list of county phone numbers and
links, one devlog entry from 2025, and an empty news page. Keeping it means a
second toolchain (Zig + zine), a second deploy that runs `rsync --delete` over
the web root, and two visual styles.

I'd replace it:

- Serve the app at the root of chanelroad.org. Point Caddy at `/srv/html/chanelroad-map/` (or rename that to `/srv/html/chanelroad/`) and drop the zine `build`/`deploy` recipes.
- Turn the reference list into data. Put the contacts in a `patch.sql` table keyed by district (supervisor office, school, polling place, county services). Then the "Your lot" page can say "your supervisor is Andres Jimenez (Mason District); you vote at Parish Hall, Saint Albans Church". That's the reference material, fetched through the same GIS joins as everything else. The countywide numbers (police non-emergency, 311, utilities) become a plain "Who to call" chapter.
- Drop news and the devlog until there's something to post. If they come back, a Markdown folder rendered by the app is enough. RSS for one entry isn't worth a static site generator.
- Keep the zine files in git history. Delete `content/`, `layouts/`, `assets/` and `zine.ziggy` in the same commit that switches Caddy, so there's never a moment with two sites.

If you want to keep the zine site for a while, the other option is app at `/`,
zine at `/reference/`. That needs zine built with that path prefix, and the two
deploys merged into one `rsync` so neither `--delete` wipes the other.

## 3. Smaller follow-ups

- ~~Check the minimum lot sizes in `patch.sql` against the Zoning Ordinance.~~ Done. R-2 was wrong: 18,000 is the average a new R-2 subdivision must meet, and the minimum for any one lot is 15,000. R-1 36,000, R-3 10,500 and R-4 8,400 were right. `zoning_code` now cites each district's section and links to it, and the comment above it records the averages, the cluster minimums, and the exemption for older lots (Sect. 5100.2.J). With the fix, no Chanel Road home is below its minimum; the smallest is 16,452 sq ft. The "Your lot" note no longer guesses why a lot is small. It says a lot that met the rules when it was recorded doesn't have to meet today's minimum.
- ~~Show an error when the database fails to load.~~ Done. A failed download or a bad `?db=` name shows a plain-language message and a link back to the current maps, with the technical error behind "Technical details".
- Add a Caddy site block for the app. Don't put the `.duckdb` files behind `encode`; the browser reads them with Range requests. Serve `.wasm` as `application/wasm`.
- ~~Dark mode.~~ Done. `palette.ts` has a dark set, checked with the dataviz validator against the page and basemap backgrounds in both modes. The theme follows `prefers-color-scheme` when the page loads. Colors are baked into SQL, so an OS switch takes effect on the next reload.
- ~~Remove `gis/fetch_county.py`.~~ Done.
- The FCPS boundary-review scenarios (see `gis/README.md`) would make a strong chapter: the current school pyramid next to the proposed one, lot by lot.
