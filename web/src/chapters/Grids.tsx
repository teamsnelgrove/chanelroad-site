import {useMemo, useState} from 'react';
import {AreaMap, type MapLayer} from '../AreaMap';
import {q, useRows} from '../data';
import {INK, LINE, OTHER, SERIES, SURFACE, colorColumns} from '../palette';
import {Chapter, Legend, Swatch} from '../ui';

type Kind = {kind: string; label: string; agency: string; decides: string; pieces: number; home_pieces: number};
type Piece = {district_id: string; name: string; detail: string; lots: number; homes: number; rank: number};

// Pieces ranked by size; the three largest get a color, the rest are gray
// and identified by their map label.
const piecesSql = (kind: string) => `
  SELECT district_id, name, detail, lots::INT AS lots, homes::INT AS homes,
         (row_number() OVER (ORDER BY lots DESC, name) - 1)::INT AS rank
  FROM district_piece WHERE kind = ${q(kind)}`;

export function Grids() {
  const [kind, setKind] = useState('zip');
  const kinds = useRows<Kind>(`
    SELECT k.kind, k.label, k.agency, k.decides, count(p.district_id)::INT AS pieces,
           count(p.district_id) FILTER (p.homes > 0)::INT AS home_pieces
    FROM district_kind k JOIN district_piece p USING (kind)
    GROUP BY ALL ORDER BY home_pieces DESC, pieces DESC, k.label`);
  const homes = useRows<{n: number}>(`SELECT count(*)::INT AS n FROM lot WHERE in_neighborhood AND is_home`)?.[0]?.n;
  const pieces = useRows<Piece>(piecesSql(kind));
  const current = kinds?.find((k) => k.kind === kind);
  const splitters = kinds?.filter((k) => k.home_pieces > 1);
  const clippers = kinds?.filter((k) => k.home_pieces <= 1 && k.pieces > 1);

  const layers = useMemo<MapLayer[]>(
    () => [
      {
        id: 'pieces', type: 'fill',
        sql: `SELECT name, lots::INT AS lots, homes::INT AS homes, ${colorColumns('rank', SERIES, 150)}, geom
              FROM (SELECT *, row_number() OVER (ORDER BY lots DESC, name) - 1 AS rank FROM district_piece WHERE kind = ${q(kind)})`,
        tooltip: (r) => `<b>${r.name}</b><br>${r.homes} homes${r.lots !== r.homes ? `, ${Number(r.lots) - Number(r.homes)} other lots` : ''}`,
      },
      {id: 'lots', type: 'line', color: SURFACE, width: 1, sql: `SELECT geom FROM parcel WHERE in_neighborhood`},
      {id: 'districts', type: 'line', color: LINE, width: 1.5, sql: `SELECT geom FROM district WHERE kind = ${q(kind)}`},
      {id: 'labels', type: 'label', sql: `SELECT label_point AS geom, name AS label FROM district_piece WHERE kind = ${q(kind)}`},
    ],
    [kind],
  );

  return (
    <Chapter
      title="Ten ways to draw Chanel Road"
      lede={
        <>
          <p>
            Residents know where the neighborhood starts and ends. Government doesn't use that line. Ten
            offices each draw their own map over the same {homes ?? '…'} homes.
          </p>
          <p>
            <b>{splitters?.length ?? '…'} of them split the neighbors apart</b>
            {splitters && `: the ${splitters.map((k) => k.label.replace(/^[A-Z][a-z]/, (c) => c.toLowerCase())).join(' and the ')}`}. {clippers?.length ?? '…'} more
            keep every home together, but their lines don't follow lot lines and clip a strip of common land.
          </p>
        </>
      }
      side={
        <>
          <div className="divide-y rounded-md border">
            {kinds?.map((k) => (
              <button
                key={k.kind}
                onClick={() => setKind(k.kind)}
                aria-pressed={k.kind === kind}
                className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[15px] ${k.kind === kind ? 'bg-muted font-semibold' : 'hover:bg-muted/50'}`}
              >
                <span>
                  {k.label}
                  <span className="block text-sm font-normal text-muted-foreground">{k.agency}</span>
                </span>
                <span className={`shrink-0 text-right ${k.home_pieces > 1 ? '' : 'text-muted-foreground'}`}>
                  {k.home_pieces > 1 ? `splits homes ${k.home_pieces} ways` : k.pieces > 1 ? 'clips common land' : 'whole'}
                </span>
              </button>
            ))}
          </div>
          {current && (
            <section className="space-y-2">
              <h3 className="text-lg font-semibold">{current.label}</h3>
              <p className="text-[15px] text-muted-foreground">Decides: {current.decides.toLowerCase()}.</p>
              <ul className="space-y-2">
                {pieces?.map((p) => (
                  <li key={p.district_id} className="flex gap-2 text-[15px]">
                    <Swatch color={SERIES[p.rank] ?? OTHER} />
                    <span>
                      <b>{p.name}</b> · {p.homes ? `${p.homes} ${p.homes === 1 ? 'home' : 'homes'}` : `no homes, ${p.lots} ${p.lots === 1 ? 'lot' : 'lots'} of common land`}
                      <span className="block text-sm text-muted-foreground">{p.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      }
      map={
        <>
          <AreaMap layers={layers} zoom={15.3} />
          <Legend
            items={[
              [INK, 'Chanel Road, as residents draw it', true],
              [LINE, `${current?.label ?? ''} lines`, true],
            ]}
          />
        </>
      }
    />
  );
}
