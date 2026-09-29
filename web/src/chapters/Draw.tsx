import {useMemo, useState} from 'react';
import {AreaMap, type MapLayer} from '../AreaMap';
import {num, q, useRows} from '../data';
import {OTHER, SERIES, colorColumns, rgb} from '../palette';
import {useSpatial} from '../spatial';
import {Chapter, Legend, Stat, Swatch} from '../ui';

type Pt = [number, number];
type Crossed = {kind: string; label: string; id: string; name: string; detail: string; homes: number};
type Kind = {kind: string; label: string; ours: number};

const DRAWN = '#7b3fbf';

// Every district the drawn shape touches, with the homes it holds inside the
// shape. A home counts where its lot's inside point falls, the same rule
// parcel_district uses, so the counts line up with the other chapters.
const crossedSql = (shape: string) => `
  WITH drawn AS (SELECT ST_MakeValid(ST_GeomFromText(${q(shape)})) AS g),
  inside AS (SELECT pin FROM lot, drawn WHERE is_home AND ST_Contains(g, ST_Point(lon, lat))),
  homes AS (
    SELECT pd.kind, pd.district_id AS id, count(*)::INT AS homes
    FROM parcel_district pd JOIN inside USING (pin) GROUP BY ALL
  )
  SELECT d.kind, d.id, d.name, d.detail, coalesce(h.homes, 0)::INT AS homes,
         ST_Intersection(ST_MakeValid(ST_GeomFromWKB(d.geom)), g) AS geom
  FROM district d LEFT JOIN homes h USING (kind, id), drawn
  WHERE ST_Intersects(ST_MakeValid(ST_GeomFromWKB(d.geom)), g)`;

const polygon = (pts: Pt[]) => `POLYGON((${[...pts, pts[0]].map(([x, y]) => `${x.toFixed(6)} ${y.toFixed(6)}`).join(', ')}))`;

export function Draw() {
  const spatial = useSpatial();
  const [pts, setPts] = useState<Pt[]>([]);
  const [kind, setKind] = useState('es');
  const shape = pts.length >= 3 ? polygon(pts) : undefined;
  const live = spatial.status === 'ready' && !!shape;

  const crossed = useRows<Crossed>(
    `SELECT c.kind, k.label, c.id, c.name, c.detail, c.homes
     FROM (${crossedSql(shape ?? '')}) c JOIN district_kind k USING (kind)
     ORDER BY c.homes DESC, c.name`,
    live,
  );
  const inside = useRows<{n: number}>(
    `SELECT count(*)::INT AS n FROM lot WHERE is_home AND ST_Contains(ST_MakeValid(ST_GeomFromText(${q(shape ?? '')})), ST_Point(lon, lat))`,
    live,
  )?.[0]?.n;
  const ourHomes = useRows<{n: number}>(`SELECT count(*)::INT AS n FROM lot WHERE in_neighborhood AND is_home`)?.[0]?.n;
  // How many ways the neighborhood line used on the other pages is split.
  const kinds = useRows<Kind>(`
    SELECT k.kind, k.label, count(p.district_id) FILTER (p.homes > 0)::INT AS ours
    FROM district_kind k LEFT JOIN district_piece p USING (kind)
    GROUP BY ALL ORDER BY k.label`);

  const byKind = useMemo(() => {
    const m = new Map<string, Crossed[]>();
    for (const c of live ? (crossed ?? []) : []) m.set(c.kind, [...(m.get(c.kind) ?? []), c]);
    return m;
  }, [crossed, live]);
  const current = kinds?.find((k) => k.kind === kind);
  const pieces = byKind.get(kind) ?? [];

  const layers = useMemo<MapLayer[]>(
    () => [
      ...(live
        ? ([
            {
              id: 'pieces', type: 'fill',
              sql: `SELECT name, homes, ${colorColumns('rank', SERIES, 150)}, ST_AsWKB(geom)::BLOB AS geom
                    FROM (SELECT *, row_number() OVER (ORDER BY homes DESC, name) - 1 AS rank
                          FROM (${crossedSql(shape ?? '')}) WHERE kind = ${q(kind)})`,
              tooltip: (r) => `<b>${r.name}</b><br>${r.homes} ${r.homes === 1 ? 'home' : 'homes'} inside your line`,
            },
          ] satisfies MapLayer[])
        : []),
      {id: 'lots', type: 'line', color: '#ffffff', width: 1, sql: `SELECT geom FROM parcel`},
      {id: 'districts', type: 'line', color: '#6f6e69', width: 1.5, sql: `SELECT geom FROM district WHERE kind = ${q(kind)}`},
      ...(live
        ? ([
            {
              id: 'labels', type: 'label',
              sql: `SELECT ST_AsWKB(ST_PointOnSurface(geom))::BLOB AS geom, name AS label
                    FROM (${crossedSql(shape ?? '')}) WHERE kind = ${q(kind)} AND homes > 0`,
            },
          ] satisfies MapLayer[])
        : []),
    ],
    [live, shape, kind],
  );

  // The shape being drawn: corners as dots, joined by a line, closed once
  // there are three.
  const overlay = useMemo(() => {
    const line = pts.length >= 3 ? {type: 'Polygon', coordinates: [[...pts, pts[0]]]} : {type: 'LineString', coordinates: pts};
    const features = [
      ...(pts.length >= 2 ? [{type: 'Feature', geometry: line, properties: {fill: [255, 255, 255, 0]}}] : []),
      ...pts.map((p) => ({type: 'Feature', geometry: {type: 'Point', coordinates: p}, properties: {fill: [255, 255, 255, 255]}})),
    ];
    return [
      {
        '@@type': 'GeoJsonLayer', id: 'drawn', data: {type: 'FeatureCollection', features},
        filled: true, stroked: true, getFillColor: '@@=properties.fill', getLineColor: [...rgb(DRAWN), 255],
        lineWidthUnits: 'pixels', getLineWidth: 3,
        pointType: 'circle', pointRadiusUnits: 'pixels', getPointRadius: 6,
      },
    ];
  }, [pts]);

  return (
    <Chapter
      title="Draw your own"
      lede={
        <>
          <p>
            Every office draws its own lines. Here you draw yours. Tap the map at each corner of the neighborhood
            as you see it. After three corners the map shows how each office's lines divide the homes inside.
          </p>
          <p className="text-[15px] text-muted-foreground">Drag to move the map. Scroll or pinch to zoom.</p>
        </>
      }
      side={
        <>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setPts(pts.slice(0, -1))}
              disabled={!pts.length}
              className="rounded-full border px-4 py-2 text-[15px] hover:bg-muted disabled:opacity-40"
            >
              Undo last corner
            </button>
            <button
              onClick={() => setPts([])}
              disabled={!pts.length}
              className="rounded-full border px-4 py-2 text-[15px] hover:bg-muted disabled:opacity-40"
            >
              Start over
            </button>
          </div>

          {spatial.status === 'loading' && (
            <p className="text-[15px] text-muted-foreground">Getting the map tools ready. The first time takes a few seconds.</p>
          )}
          {spatial.status === 'failed' && (
            <p className="text-[15px] text-red-700">The map tools didn't load, so the counts can't be worked out. ({spatial.error})</p>
          )}

          {!shape ? (
            <p className="rounded-md border border-dashed p-3 text-[15px] text-muted-foreground">
              {pts.length === 0 ? 'Tap the map to place your first corner.' : `${pts.length} ${pts.length === 1 ? 'corner' : 'corners'} so far. Keep going.`}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <Stat value={live ? num(inside) : '…'} label="homes inside your line" />
              <Stat value={num(ourHomes)} label="homes inside the line on the other pages" />
            </div>
          )}

          {kinds && (
            <div className="divide-y rounded-md border">
              <div className="grid grid-cols-[1fr_6rem_6rem] gap-2 px-3 py-2 text-sm text-muted-foreground">
                <span>Map</span>
                <span className="text-right">Your line</span>
                <span className="text-right">Other pages</span>
              </div>
              {kinds.map((k) => {
                const yours = byKind.get(k.kind)?.filter((c) => c.homes > 0).length;
                return (
                  <button
                    key={k.kind}
                    onClick={() => setKind(k.kind)}
                    aria-pressed={k.kind === kind}
                    className={`grid w-full grid-cols-[1fr_6rem_6rem] gap-2 px-3 py-2 text-left text-[15px] ${k.kind === kind ? 'bg-muted font-semibold' : 'hover:bg-muted/50'}`}
                  >
                    <span>{k.label}</span>
                    <span className="text-right">{live && crossed ? ways(yours ?? 0) : '—'}</span>
                    <span className="text-right text-muted-foreground">{ways(k.ours)}</span>
                  </button>
                );
              })}
            </div>
          )}

          {live && current && (
            <section className="space-y-2">
              <h3 className="text-lg font-semibold">{current.label}: inside your line</h3>
              <ul className="space-y-2">
                {pieces.filter((p) => p.homes > 0).map((p, i) => (
                  <li key={p.id} className="flex gap-2 text-[15px]">
                    <Swatch color={SERIES[i] ?? OTHER} />
                    <span>
                      <b>{p.name}</b> · {p.homes} {p.homes === 1 ? 'home' : 'homes'}
                      {p.detail && <span className="block text-sm text-muted-foreground">{p.detail}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {pieces.some((p) => p.homes === 0) && (
                <p className="text-sm text-muted-foreground">
                  Your line also touches {pieces.filter((p) => p.homes === 0).map((p) => p.name).join(', ')}, but no homes
                  there.
                </p>
              )}
            </section>
          )}
        </>
      }
      map={
        <>
          <AreaMap layers={layers} overlay={overlay} onMapClick={(p) => setPts((prev) => [...prev, p])} zoom={15.3} />
          <Legend
            items={[
              [DRAWN, 'Your line', true],
              ['#0b0b0b', 'The line on the other pages', true],
              ['#6f6e69', `${current?.label ?? ''} lines`, true],
            ]}
          />
        </>
      }
    />
  );
}

const ways = (n: number) => (n === 0 ? 'none' : n === 1 ? 'whole' : `split ${n} ways`);
