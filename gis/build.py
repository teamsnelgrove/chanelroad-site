"""Build the chanelroad DuckDB catalog from raw/.

The database is a reproducible artifact: rebuilt from scratch on every run,
never migrated. Phases run in a fixed order:

    load        raw/ files → raw_* tables, raw/_manifest.json → source   (here)
    patch       hand-written code translations                     catalog/patch.sql
    unpack      raw_* → published tables                           catalog/unpack.sql
    derive      spatial correlation across layers                  catalog/derive.sql
    assertions  every query must return zero rows                  catalog/assertions.sql
    publish     copy every non-raw table into the output file, geometry as WKB  (here)

    uv run build.py [out.duckdb]
"""

import json
import sys
from pathlib import Path

import duckdb

HERE = Path(__file__).parent
RAW = HERE / "raw"
CATALOG = HERE / "catalog"
DEFAULT_OUT = HERE / "dist" / "chanelroad.duckdb"


def load(con):
    con.execute(f"CREATE TABLE raw_boundary AS SELECT geom FROM ST_Read('{HERE / 'boundary.geojson'}')")
    manifest = json.loads((RAW / "_manifest.json").read_text())
    for name, meta in manifest.items():
        path = RAW / meta["file"]
        if path.suffix == ".geojson":
            con.execute(f"CREATE TABLE raw_{name} AS SELECT * FROM ST_Read('{path}')")
        else:
            con.execute(f"CREATE TABLE raw_{name} AS SELECT * FROM read_json('{path}')")
    # A DATE, not a TIMESTAMPTZ: formatting time zones needs ICU, which
    # DuckDB-WASM doesn't load by default.
    con.execute("CREATE TABLE source (name VARCHAR PRIMARY KEY, url VARCHAR, fetched_on DATE, count INTEGER)")
    con.executemany(
        "INSERT INTO source VALUES (?, ?, ?, ?)",
        [(n, m["url"], m["fetched_at"][:10], m["count"]) for n, m in manifest.items()],
    )


def run(con, phase):
    con.execute((CATALOG / f"{phase}.sql").read_text())


def assertions(con):
    failures = []
    text = (CATALOG / "assertions.sql").read_text()
    code = "\n".join(l for l in text.splitlines() if not l.strip().startswith("--"))
    for body in filter(None, (s.strip() for s in code.split(";"))):
        rows = con.execute(body).fetchall()
        if rows:
            failures.append(f"{rows[0][0]}: {len(rows)} violation(s)\n  " + "\n  ".join(map(str, rows[:10])))
    if failures:
        raise SystemExit("assertions failed:\n" + "\n".join(failures))


def publish(con, out):
    """Copy published tables into a fresh file. The build runs in memory, so
    raw_* intermediates never reach disk and the output needs no compaction."""
    out.parent.mkdir(parents=True, exist_ok=True)
    out.unlink(missing_ok=True)
    con.execute(f"ATTACH '{out}' AS out")
    tables = [t for (t,) in con.execute(
        "SELECT table_name FROM duckdb_tables() WHERE database_name = 'memory' AND NOT starts_with(table_name, 'raw_') ORDER BY 1"
    ).fetchall()]
    for t in tables:
        # Geometry ships as WKB: the browser draws it with deck.gl and never
        # needs the spatial extension (all spatial joins happen here, in derive).
        geoms = [c for (c,) in con.execute(
            "SELECT column_name FROM duckdb_columns() WHERE database_name = 'memory' AND table_name = ? AND data_type = 'GEOMETRY'", [t]
        ).fetchall()]
        select = f"* REPLACE ({', '.join(f'ST_AsWKB({c})::BLOB AS {c}' for c in geoms)})" if geoms else "*"
        con.execute(f"CREATE TABLE out.{t} AS SELECT {select} FROM {t}")
    con.execute("DETACH out")


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_OUT
    con = duckdb.connect()
    con.execute("INSTALL spatial; LOAD spatial;")
    load(con)
    for phase in ("patch", "unpack", "derive"):
        run(con, phase)
    assertions(con)
    publish(con, out)
    print(f"wrote {out} ({out.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
