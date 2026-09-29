import {useMemo, useState} from 'react';
import {AreaMap, type MapLayer} from '../AreaMap';
import {Chart} from '../Chart';
import {money, pct, useRows} from '../data';
import {CONTEXT, INK, MUTED, RAMP5, SERIES, binIndex, colorColumns} from '../palette';
import {Chapter, Choice, Legend, Stat} from '../ui';

type Metric = 'total' | 'change_pct' | 'land_pct';

// Fixed, round thresholds so the legend reads in plain numbers.
const METRICS: Record<Metric, {label: string; axis: string; thresholds: number[]; fmt: (n: number) => string}> = {
  total: {label: 'Assessed value', axis: 'Assessed value ($)', thresholds: [700e3, 800e3, 900e3, 1.1e6], fmt: money},
  change_pct: {label: 'Change since last year', axis: 'Change since last year (%)', thresholds: [1, 2, 3, 5], fmt: (n) => pct(n, 0)},
  land_pct: {label: 'Share that is land', axis: 'Land share of value (%)', thresholds: [35, 40, 45, 50], fmt: (n) => pct(n, 0)},
};

const bins = (t: number[], fmt: (n: number) => string) => [
  `under ${fmt(t[0])}`,
  ...t.slice(1).map((v, i) => `${fmt(t[i])} – ${fmt(v)}`),
  `${fmt(t[t.length - 1])} and up`,
];

export function Value() {
  const [metric, setMetric] = useState<Metric>('total');
  const m = METRICS[metric];
  const summary = useRows<{area: string; n: number; total: number; median: number; change: number; land: number}>(`
    SELECT area, count(*)::INT AS n, sum(total)::DOUBLE AS total, median(total)::DOUBLE AS median,
           median(change_pct)::DOUBLE AS change, median(land_pct)::DOUBLE AS land
    FROM home GROUP BY area`);
  const here = summary?.find((s) => s.area === 'Chanel Road');
  const there = summary?.find((s) => s.area === 'Surroundings');

  const layers = useMemo<MapLayer[]>(
    () => [
      {
        id: 'lots', type: 'fill',
        sql: `SELECT address, total, change_pct, land_pct,
                     ${colorColumns(`CASE WHEN is_home THEN ${binIndex(metric, m.thresholds)} END`, RAMP5, 'CASE WHEN in_neighborhood THEN 235 ELSE 150 END', CONTEXT)},
                     geom FROM lot`,
        tooltip: (r) =>
          `<b>${String(r.address || 'No address').toLowerCase()}</b><br>${money(r.total as number)} · ${
            r.change_pct == null ? '' : `${(r.change_pct as number) >= 0 ? '+' : ''}${pct(r.change_pct as number)} since last year`
          }<br>${pct(r.land_pct as number, 0)} land`,
      },
    ],
    [metric, m],
  );

  return (
    <Chapter
      title="The price tag"
      lede={
        <>
          <p>
            Every January the tax office puts a number on every lot, split into land and building. That
            number sets your tax bill, and it is how the county compares one neighborhood with the next.
          </p>
        </>
      }
      side={
        <>
          <div className="grid grid-cols-2 gap-4">
            <Stat value={money(here?.median)} label={`median home on Chanel Road (surroundings ${money(there?.median)})`} />
            <Stat
              value={here ? `+${pct(here.change)}` : '…'}
              label={`median change since last year (surroundings +${pct(there?.change)})`}
            />
            <Stat value={pct(here?.land, 0)} label={`of a typical home's value is the land under it (surroundings ${pct(there?.land, 0)})`} />
            <Stat value={money(here?.total)} label={`all ${here?.n ?? ''} Chanel Road homes together`} />
          </div>
          <Choice
            value={metric}
            onChange={setMetric}
            options={Object.entries(METRICS).map(([k, v]) => [k as Metric, v.label])}
          />
          <p className="text-[15px] text-muted-foreground">
            Each dot is one home. The top row is Chanel Road; the bottom row is everything around it.
          </p>
          <Chart
            label={`${m.label}: Chanel Road compared with surroundings`}
            deps={[metric]}
            build={(vg) =>
              vg.plot(
                // Each area gets a band; hash(pin) spreads dots within it so
                // they don't stack into one line (stable across reloads).
                vg.dot(vg.from('home'), {
                  x: metric, y: vg.sql`(area = 'Chanel Road')::INT + (hash(pin) % 1000) / 1000.0 * 0.6 - 0.3`,
                  fill: 'area', r: 2.5, fillOpacity: 0.6, tip: true, channels: {Address: 'address'},
                }),
                vg.ruleX(vg.from('home'), {x: vg.median(metric), y1: vg.sql`(area = 'Chanel Road')::INT - 0.4`, y2: vg.sql`(area = 'Chanel Road')::INT + 0.4`, stroke: INK, strokeWidth: 2.5}),
                vg.colorDomain(['Chanel Road', 'Surroundings']),
                vg.colorRange([SERIES[0], MUTED]),
                vg.xDomain(metric === 'total' ? [300e3, 2e6] : metric === 'change_pct' ? [-5, 15] : [20, 70]),
                vg.yDomain([-0.45, 1.45]), vg.yTicks([0, 1]), vg.yTickFormat((d: number) => (d ? 'Chanel Road' : 'Surroundings')),
                vg.xLabel(m.axis), vg.yLabel(null), vg.marginLeft(96), vg.width(390), vg.height(210),
                vg.xTickFormat(metric === 'total' ? '$~s' : ''), vg.style({fontSize: '13px'}),
              )
            }
          />
          <p className="text-sm text-muted-foreground">The tall line in each row marks the median. Houses only: condos, churches, schools and common land are left out.</p>
        </>
      }
      map={
        <>
          <AreaMap layers={layers} zoom={15.1} />
          <Legend title={m.label} items={bins(m.thresholds, m.fmt).map((b, i) => [RAMP5[i], b])} />
        </>
      }
    />
  );
}
