import {useMemo} from 'react';
import {AreaMap, type MapLayer} from '../AreaMap';
import {Chart} from '../Chart';
import {useRows} from '../data';
import {CONTEXT, MUTED, RAMP5, SERIES, binIndex, colorColumns} from '../palette';
import {Chapter, Legend, Stat} from '../ui';

// Eras rather than decades: almost everything here went up between 1950
// and 1970, and what came after is mostly one-off rebuilding.
const ERAS = [1950, 1960, 1970, 2000];
const ERA_LABELS = ['Before 1950', '1950s', '1960s', '1970 – 1999', '2000 and later'];

export function Built() {
  const stats = useRows<{area: string; n: number; median: number; rebuilt: number}>(`
    SELECT area, count(*)::INT AS n, median(year_built)::INT AS median,
           count(*) FILTER (year_built >= 2000)::INT AS rebuilt
    FROM home GROUP BY area`);
  const here = stats?.find((s) => s.area === 'Chanel Road');
  const plats = useRows<{name: string; detail: string; lots: number}>(`
    SELECT name, detail, lots::INT AS lots FROM district_piece
    WHERE kind = 'subdivision' ORDER BY lots DESC`);

  const layers = useMemo<MapLayer[]>(
    () => [
      {
        id: 'lots', type: 'fill',
        sql: `SELECT address, year_built, style, is_home,
                     ${colorColumns(`CASE WHEN is_home THEN ${binIndex('year_built', ERAS)} END`, RAMP5, 'CASE WHEN in_neighborhood THEN 235 ELSE 150 END', CONTEXT)},
                     geom FROM lot`,
        tooltip: (r) =>
          r.is_home ? `<b>${String(r.address).toLowerCase()}</b><br>Built ${r.year_built} · ${r.style ?? ''}` : 'Not a house',
      },
    ],
    [],
  );

  return (
    <Chapter
      title="When the houses went up"
      lede={
        <p>
          The tax office records the year each house was built. Read together, those dates tell the
          neighborhood's history: platted and built out in one post-war burst, then rebuilt one lot at a time.
        </p>
      }
      side={
        <>
          <div className="grid grid-cols-2 gap-4">
            <Stat value={here?.median ?? '…'} label="the year the typical Chanel Road house was built" />
            <Stat value={here ? `${here.rebuilt} of ${here.n}` : '…'} label="houses built or rebuilt since 2000" />
          </div>
          <p className="text-[15px] text-muted-foreground">
            Share of houses built in each two-year span: the {here?.n ?? ''} on Chanel Road, and the{' '}
            {stats?.find((s) => s.area === 'Surroundings')?.n.toLocaleString()} around it.
          </p>
          <Chart
            label="Houses built per year, Chanel Road and surroundings"
            deps={[]}
            build={(vg) =>
              vg.plot(
                vg.rectY(vg.from('built_by_year'), {
                  x1: 'year', x2: vg.sql`year + 2`, y: 'pct',
                  fy: 'area', fill: 'area', insetLeft: 0.5, insetRight: 0.5, tip: true, channels: {Houses: 'houses'},
                }),
                vg.colorDomain(['Chanel Road', 'Surroundings']),
                vg.colorRange([SERIES[0], MUTED]),
                vg.fyDomain(['Chanel Road', 'Surroundings']), vg.fyLabel(null),
                vg.xDomain([1935, 2027]), vg.xTickFormat('d'), vg.xLabel('Year built'), vg.yLabel('% of houses'),
                vg.width(390), vg.height(260), vg.marginRight(90), vg.style({fontSize: '13px'}),
              )
            }
          />
          <section>
            <h3 className="mb-1 text-sm font-semibold tracking-wide text-muted-foreground uppercase">The original plats</h3>
            <ul className="divide-y rounded-md border text-[15px]">
              {plats?.map((p) => (
                <li key={p.name} className="flex justify-between px-3 py-2">
                  <span>{p.name}</span>
                  <span className="text-muted-foreground">{p.detail} · {p.lots} lots</span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-sm text-muted-foreground">Recorded subdivision plats covering Chanel Road lots, from the county's land records.</p>
          </section>
        </>
      }
      map={
        <>
          <AreaMap layers={layers} zoom={15.1} />
          <Legend title="Year built" items={ERA_LABELS.map((l, i) => [RAMP5[i], l])} />
        </>
      }
    />
  );
}
