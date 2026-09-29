import {useMemo, useState} from 'react';
import {AreaMap, type MapLayer} from '../AreaMap';
import {num, q, useRows} from '../data';
import {CONTEXT, INK, LINE, SERIES, colorColumns} from '../palette';
import {Chapter, Choice, Facts, Legend} from '../ui';

type Level = 'es' | 'ms' | 'hs';
type Plan = 'before' | 'scenario_4' | 'scenario_5' | 'adopted';
type PlanRow = {plan: Plan; label: string; status: string; dated: string; here: number; nearby: number};
type Move = {before: string; school: string; here: number; nearby: number};
type LotSchools = {address: string; level: Level} & Record<Plan, string>;

const LEVELS: [Level, string][] = [['es', 'Elementary'], ['ms', 'Middle'], ['hs', 'High']];
const SUFFIX: Record<Level, string> = {es: 'Elementary', ms: 'Middle', hs: 'High'};
const PLANS: Plan[] = ['before', 'scenario_4', 'scenario_5', 'adopted'];

const title = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const homes = (n: number) => `${num(n)} ${n === 1 ? 'home' : 'homes'}`;

// Each school keeps its color at every stage: schools are ranked by the homes
// they served before the review.
const rankSql = (level: Level) => `
  SELECT before AS school, (row_number() OVER (ORDER BY count(*) DESC, before) - 1)::INT AS rank
  FROM lot_school JOIN lot USING (pin) WHERE level = ${q(level)} AND is_home GROUP BY before`;

export function Schools() {
  const [level, setLevel] = useState<Level>('ms');
  const [plan, setPlan] = useState<Plan>('adopted');
  const [pin, setPin] = useState<string>();

  // Chanel Road's homes: their school before the review and now, per level.
  const ours = useRows<{level: Level; before: string; adopted: string; n: number}>(`
    SELECT level, before, adopted, count(*)::INT AS n
    FROM lot_school JOIN lot USING (pin) WHERE in_neighborhood AND is_home
    GROUP BY level, before, adopted ORDER BY list_position(['es', 'ms', 'hs'], level), n DESC`);
  const total = ours?.filter((r) => r.level === 'es').reduce((a, r) => a + r.n, 0);
  const moved = ours?.filter((r) => r.before !== r.adopted).reduce((a, r) => a + r.n, 0);

  // How many homes each stage moves at this level, compared with before.
  const plans = useRows<PlanRow>(`
    WITH s AS (
      UNPIVOT (SELECT pin, before AS was, ${PLANS.join(', ')} FROM lot_school WHERE level = ${q(level)})
      ON ${PLANS.join(', ')} INTO NAME plan VALUE school)
    SELECT p.ord, p.plan, p.label, p.status, p.dated,
           count(*) FILTER (l.is_home AND l.in_neighborhood AND s.school <> s.was)::INT AS here,
           count(*) FILTER (l.is_home AND NOT l.in_neighborhood AND s.school <> s.was)::INT AS nearby
    FROM school_plan p JOIN s USING (plan) JOIN lot l USING (pin)
    GROUP BY ALL ORDER BY p.ord`);
  const moves = useRows<Move>(`
    SELECT before, ${plan} AS school,
           count(*) FILTER (in_neighborhood)::INT AS here, count(*) FILTER (NOT in_neighborhood)::INT AS nearby
    FROM lot_school JOIN lot USING (pin)
    WHERE level = ${q(level)} AND is_home AND ${plan} <> before
    GROUP BY ALL ORDER BY nearby + here DESC`);
  const ranks = useRows<{school: string; rank: number}>(rankSql(level));
  const current = plans?.find((p) => p.plan === plan);

  const layers = useMemo<MapLayer[]>(
    () => [
      {
        id: 'lots', type: 'fill', pickable: true,
        sql: `SELECT l.pin, l.address, l.is_home, s.before, s.${plan} AS school,
                     (SELECT label FROM school_plan WHERE plan = ${q(plan)}) AS stage,
                     ${colorColumns('CASE WHEN l.is_home THEN r.rank END', SERIES, 170, CONTEXT)}, l.geom
              FROM lot l JOIN lot_school s USING (pin) LEFT JOIN (${rankSql(level)}) r ON r.school = s.${plan}
              WHERE s.level = ${q(level)}`,
        tooltip: (r) =>
          `<b>${r.address ? title(String(r.address)) : 'No street address'}</b><br>` +
          (r.is_home
            ? r.school === r.before
              ? `${r.school} ${SUFFIX[level]}, no change`
              : `Before the review: ${r.before} ${SUFFIX[level]}<br>${r.stage}: ${r.school} ${SUFFIX[level]}`
            : 'Not a home'),
      },
      {
        id: 'moved', type: 'line', color: INK, width: 2,
        sql: `SELECT l.geom FROM lot l JOIN lot_school s USING (pin)
              WHERE s.level = ${q(level)} AND l.is_home AND s.${plan} <> s.before`,
      },
      {id: 'areas', type: 'line', color: LINE, width: 2, sql: `SELECT geom FROM school_area WHERE plan = ${q(plan)} AND level = ${q(level)}`},
      {id: 'labels', type: 'label', sql: `SELECT geom, school || ' ${SUFFIX[level]}' AS label FROM school_label WHERE plan = ${q(plan)} AND level = ${q(level)}`},
    ],
    [level, plan],
  );

  return (
    <Chapter
      title="Where the school lines moved"
      lede={
        <>
          <p>
            On <b>January 22, 2026</b>, the Fairfax County School Board adopted new school boundaries, 8 votes to
            3. It was FCPS's first full boundary review in over 40 years. The new lines took effect when school
            opened on August 24, 2026.
          </p>
          <p>
            <b>
              {moved === 0 ? 'None' : moved ?? '…'} of Chanel Road's {total ?? '…'} homes changed schools.
            </b>{' '}
            They still go to {ours?.filter((r) => r.level === 'es')[0]?.adopted ?? '…'} Elementary,{' '}
            {ours?.filter((r) => r.level === 'ms')[0]?.adopted ?? '…'} Middle and{' '}
            {ours?.filter((r) => r.level === 'hs')[0]?.adopted ?? '…'} High. But the line moved right next door, to
            the west.
          </p>
        </>
      }
      side={
        <>
          <div className="space-y-2">
            <Choice options={LEVELS} value={level} onChange={setLevel} />
          </div>
          <section>
            <h3 className="mb-1 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
              {SUFFIX[level]} school, stage by stage
            </h3>
            <div className="divide-y rounded-md border">
              {plans?.map((p) => (
                <button
                  key={p.plan}
                  onClick={() => setPlan(p.plan)}
                  aria-pressed={p.plan === plan}
                  className={`block w-full px-3 py-2 text-left text-[15px] ${p.plan === plan ? 'bg-muted' : 'hover:bg-muted/50'}`}
                >
                  <span className="flex justify-between gap-3">
                    <span className={p.plan === plan ? 'font-semibold' : ''}>{p.label}</span>
                    <span className="shrink-0 text-muted-foreground">{p.dated}</span>
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {p.status}.{' '}
                    {p.plan === 'before'
                      ? 'The starting point.'
                      : p.here + p.nearby === 0
                        ? 'No home on this map changes school.'
                        : `${homes(p.nearby)} nearby change school; ${p.here ? homes(p.here) : 'none'} on Chanel Road.`}
                  </span>
                </button>
              ))}
            </div>
          </section>
          {current && current.plan !== 'before' && (
            <section className="space-y-2 text-[15px]">
              <h3 className="text-lg font-semibold">{current.label}</h3>
              {moves?.length ? (
                <ul className="space-y-1">
                  {moves.map((m) => (
                    <li key={m.before + m.school}>
                      <b>{homes(m.here + m.nearby)}</b> move from {m.before} {SUFFIX[level]} to {m.school} {SUFFIX[level]}
                      {m.here ? `, ${m.here} of them on Chanel Road.` : ', none of them on Chanel Road.'}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No home on this map changes {SUFFIX[level].toLowerCase()} school.</p>
              )}
            </section>
          )}
          {pin ? <LotSchoolsFile pin={pin} /> : <p className="text-[15px] text-muted-foreground">Click a lot on the map to see its schools at every stage.</p>}
          <section className="space-y-2 text-sm text-muted-foreground">
            <p>
              Students already enrolled could choose to stay at their old school: rising 10th to 12th graders,
              current middle schoolers, and older elementary students. New 6th and 9th graders go to the new
              school.
            </p>
            <p>
              FCPS is still studying a few other areas, around Rolling Valley, Keene Mill and Bren Mar Park
              elementary schools, with recommendations due in January 2027. None of those schools serve this map.
            </p>
            <p>
              Sources: FCPS's{' '}
              <a className="underline" href="https://www.fcps.edu/about-fcps/maps/boundary-adjustments-information/adopted-2024-2026-boundary-review" target="_blank" rel="noreferrer">adopted boundary review</a>{' '}
              page and its street-by-street lists of changed addresses; the{' '}
              <a className="underline" href="https://www.fcpsboundaryreview.org/" target="_blank" rel="noreferrer">Boundary Explorer</a>{' '}
              for the drafts; Fairfax County's school attendance maps for the adopted lines. FCPS published the
              spring 2025 drafts (Scenarios 1 to 3) only as PDFs, so they aren't shown.
            </p>
          </section>
        </>
      }
      map={
        <>
          <AreaMap layers={layers} zoom={15} onPick={(_, row) => setPin(String(row.pin))} />
          <Legend
            title={`${current?.label ?? ''}: ${SUFFIX[level].toLowerCase()} school`}
            items={[
              ...(ranks ?? []).map((r): [string, string] => [SERIES[r.rank] ?? CONTEXT, `${r.school} ${SUFFIX[level]}`]),
              [INK, 'Home that changes school (outlined)', true],
              [LINE, 'School boundary at this stage', true],
              [INK, 'Chanel Road, as residents draw it (thick line)', true],
            ]}
          />
        </>
      }
    />
  );
}

function LotSchoolsFile({pin}: {pin: string}) {
  const rows = useRows<LotSchools>(`
    SELECT l.address, s.* EXCLUDE (pin) FROM lot_school s JOIN lot l USING (pin)
    WHERE pin = ${q(pin)} ORDER BY list_position(['es', 'ms', 'hs'], level)`);
  const labels = useRows<{plan: Plan; label: string}>(`SELECT plan, label FROM school_plan ORDER BY ord`);
  if (!rows?.length || !labels) return null;
  return (
    <Facts
      title={rows[0].address ? title(rows[0].address) : 'No street address'}
      rows={rows.map((r) => [
        SUFFIX[r.level],
        <>
          {labels.map((p) => (
            <div key={p.plan} className={r[p.plan] !== r.before ? 'font-semibold' : ''}>
              {r[p.plan]} <span className="text-sm font-normal text-muted-foreground">· {p.label}</span>
            </div>
          ))}
        </>,
      ])}
    />
  );
}
