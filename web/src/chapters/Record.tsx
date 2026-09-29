import {useMemo} from 'react';
import {AreaMap, type MapLayer} from '../AreaMap';
import {Chart} from '../Chart';
import {useRows} from '../data';
import {CONTEXT, OTHER, SERIES, STREAM, colorColumns} from '../palette';
import {Chapter, Legend, Stat} from '../ui';

type Filing = {filing_type: string; title: string; status: string; submitted: string | null; url: string | null};

const WATER = SERIES[2];

export function Record() {
  const filings = useRows<Filing>(`
    SELECT filing_type, title, status, strftime(submitted, '%b %Y') AS submitted, url
    FROM filing WHERE in_neighborhood ORDER BY filing.submitted DESC NULLS LAST`);
  const rpaLots = useRows<{n: number}>(`
    SELECT count(DISTINCT pin)::INT AS n FROM lot_water JOIN lot USING (pin) WHERE in_neighborhood AND kind = 'rpa'`)?.[0];

  const layers = useMemo<MapLayer[]>(
    () => [
      {id: 'lots', type: 'fill', sql: `SELECT ${colorColumns('0', [CONTEXT], 120)}, geom FROM parcel`},
      {id: 'rpa', type: 'fill', sql: `SELECT ${colorColumns('0', [WATER], 110)}, name, geom FROM water WHERE kind IN ('rpa', 'floodplain')`, tooltip: (r) => `Resource Protection Area${r.name ? ` (${r.name})` : ''}`},
      {id: 'streams', type: 'line', color: STREAM, width: 1.5, sql: `SELECT geom FROM water WHERE kind = 'stream'`},
      {id: 'filings', type: 'line', color: SERIES[1], width: 2, sql: `SELECT geom FROM filing WHERE in_neighborhood`},
    ],
    [],
  );

  return (
    <Chapter
      title="The paper trail"
      lede={
        <>
          <p>
            Every grading plan, lot-line change, bond and zoning case leaves a record. The county's
            permitting system has kept them since the 1970s, drawn as shapes on the map.
          </p>
          <p>
            Water leaves its own mark. The county protects land along streams as <b>Resource Protection
            Areas</b>, and building there takes special approval.
          </p>
        </>
      }
      side={
        <>
          <div className="grid grid-cols-2 gap-4">
            <Stat value={filings?.length ?? '…'} label="filings touching Chanel Road lots" />
            <Stat value={rpaLots?.n ?? '…'} label="Chanel Road lots partly inside a Resource Protection Area" />
          </div>
          <p className="text-[15px] text-muted-foreground">Filings per year across the whole map area. Orange ones touch Chanel Road.</p>
          <Chart
            label="Land-use filings per year"
            deps={[]}
            build={(vg) =>
              vg.plot(
                vg.rectY(vg.from('filing_by_year'), {
                  x1: 'year', x2: vg.sql`year + 1`, y: 'filings', fill: 'area',
                  insetLeft: 0.5, insetRight: 0.5, tip: true,
                }),
                vg.colorDomain(['Chanel Road', 'Elsewhere']),
                vg.colorRange([SERIES[1], OTHER]),
                vg.xTickFormat('d'), vg.style({fontSize: '13px'}), vg.xLabel(null), vg.yLabel('Filings'),
                vg.width(390), vg.height(190),
              )
            }
          />
          <section>
            <h3 className="mb-1 text-sm font-semibold tracking-wide text-muted-foreground uppercase">Filed on Chanel Road</h3>
            <ul className="divide-y rounded-md border text-[15px]">
              {filings?.map((f, i) => (
                <li key={i} className="px-3 py-2">
                  <div className="flex justify-between gap-2">
                    <b>{f.filing_type}</b>
                    <span className="shrink-0 text-muted-foreground">{f.submitted ?? 'undated'}</span>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {f.title?.toLowerCase()} · {f.status}
                    {f.url && (
                      <>
                        {' · '}
                        <a className="underline" href={f.url} target="_blank" rel="noreferrer">county record</a>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      }
      map={
        <>
          <AreaMap layers={layers} zoom={15.1} />
          <Legend
            items={[
              [SERIES[1], 'Filing touching Chanel Road', true],
              [WATER, 'Resource Protection Area / floodplain'],
              [STREAM, 'Stream', true],
            ]}
          />
        </>
      }
    />
  );
}
