import {useMemo, type ReactNode} from 'react';
import {AreaMap, type MapLayer, type Row} from '../AreaMap';
import {num, useRows} from '../data';
import {CONTEXT, LINE, SERIES, colorColumns} from '../palette';
import {Chapter, Facts, Legend, Stat} from '../ui';

type Permit = {
  permit: string; kind: string; stage: string; address: string | null; main_ft: number | null;
  services_replaced: number | null; approved: string | null; starts: string | null; ends: string | null;
  meters_away: number;
};
type Project = {streets: string; county: string; status: string; starts: string; ends: string; meters_away: number};

// A permit's stage, in the order the work happens. Index = color slot.
const STAGES = ['closed', 'approved', 'applied'] as const;
const STAGE_LABEL: Record<string, string> = {
  closed: 'Finished (permit closed)',
  approved: 'Approved, not closed out yet',
  applied: 'Applied for: coming up',
};
const STAGE_INDEX = `CASE stage ${STAGES.map((s, i) => `WHEN '${s}' THEN ${i}`).join(' ')} END`;

const PERMIT_COLUMNS = `permit, kind, stage, address, main_ft, services_replaced,
  strftime(approved, '%B %-d, %Y') AS approved, strftime(starts, '%B %Y') AS starts,
  strftime(ends, '%B %Y') AS ends, meters_away`;

// Other gas permits are mostly short cuts across a road; the palette's OTHER
// gray vanishes on the basemap at that size, so they take the boundary gray.
const OTHER = LINE;

const SAVE_WORK = `is_save AND kind IN ('main', 'services')`;

const feet = (m: number) => `${num(Math.round((m * 3.28084) / 50) * 50)} ft`;
const distance = (m: number) => (m < 50 ? 'on our streets' : m < 1600 ? `${feet(m)} away` : `${(m / 1609).toFixed(1)} miles away`);

function scope(p: {main_ft: number | null; services_replaced: number | null}) {
  const parts = [
    p.main_ft && `${num(p.main_ft)} ft of new gas main`,
    p.services_replaced && `${p.services_replaced} service line${p.services_replaced === 1 ? '' : 's'} replaced`,
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : 'Service lines replaced';
}

const titleCase = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

function permitTip(r: Row) {
  const save = r.kind === 'main' || r.kind === 'services' || r.kind === 'restoration';
  const what = r.kind === 'restoration' ? 'Repaving after pipe work' : save ? scope(r as Permit) : 'Other gas work (a new hookup or repair)';
  const at = r.address ? ` at ${titleCase(String(r.address))}` : '';
  return `<b>${save ? 'Pipe replacement (SAVE)' : 'Gas permit'}${at}</b><br>${what}<br>${STAGE_LABEL[String(r.stage)]}${
    r.starts ? `<br>Planned ${r.starts}${r.ends ? ` to ${r.ends}` : ''}` : ''
  }<br><span style="color:${LINE}">VDOT permit ${r.permit}</span>`;
}

function Cite({href, children}: {href: string; children: ReactNode}) {
  return (
    <a className="underline decoration-muted-foreground/50 underline-offset-2" href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

const SRC = {
  code: 'https://law.lis.virginia.gov/vacode/title56/chapter26/',
  tariff: 'https://www.washingtongas.com/billing-and-payment/billing-tariff-rates-schedules/virginia-tariff-info',
  rider: 'https://cdn.prod.website-files.com/68c82ad46f5fe4c05f17bdf0/6a901c182391e59750a5a76a_VA%20Rider%20Component%20Cost_Sep_2026.pdf',
  notice: 'https://files-activitymaps.washingtongas.com/service-replacement-notice-2017.pdf',
  restoration: 'https://files-activitymaps.washingtongas.com/restoration-notice-2017.pdf',
  process: 'https://www.washingtongas.com/safety-education/education/construction-processes',
  save: 'https://www.washingtongas.com/safety-education/safety/pipe-replacement-projects/va-save',
  map: 'https://activitymaps.washingtongas.com/',
  lups: 'https://vdotgisportal.vdot.virginia.gov/portalx/apps/webappviewer/index.html?id=0beffbbe69f443d187d123814e815395',
  scc: 'https://www.scc.virginia.gov/about-the-scc/contact-us/',
  abandon: 'https://www.washingtongas.com/services/current-customers/service-abandonments',
  save4: 'https://www.scc.virginia.gov/docketsearch/DOCS/89g101%21.PDF',
};

export function Gas() {
  const ours = useRows<Permit>(`SELECT ${PERMIT_COLUMNS} FROM gas_permit WHERE in_neighborhood AND ${SAVE_WORK} ORDER BY gas_permit.approved`);
  const street = ours?.[0]?.address?.replace(/^\d+ /, '');
  const streetHomes = useRows<{n: number}>(
    street ? `SELECT count(*)::INT AS n FROM lot WHERE in_neighborhood AND is_home AND address LIKE '% ${street.replaceAll("'", "''")}'` : `SELECT NULL AS n`,
  )?.[0]?.n;
  const nearby = useRows<Permit>(`
    SELECT ${PERMIT_COLUMNS} FROM gas_permit
    WHERE ${SAVE_WORK} AND stage IN ('approved', 'applied') AND NOT in_neighborhood AND meters_away <= 1600
    ORDER BY meters_away`);
  const projects = useRows<Project>(`
    SELECT lower(streets) AS streets, county, status, strftime(starts, '%B %Y') AS starts, strftime(ends, '%B %Y') AS ends, meters_away
    FROM gas_project WHERE state = 'VA' ORDER BY meters_away LIMIT 3`);
  const counts = useRows<{open_va: number; projects_va: number; homes_near: number}>(`
    SELECT
      (SELECT count(*) FROM gas_permit WHERE ${SAVE_WORK} AND stage IN ('approved', 'applied'))::INT AS open_va,
      (SELECT count(*) FROM gas_project WHERE state = 'VA')::INT AS projects_va,
      (SELECT count(DISTINCT lot_gas_permit.pin) FROM lot_gas_permit JOIN gas_permit USING (permit) WHERE stage IN ('approved', 'applied'))::INT AS homes_near`)?.[0];
  const main = ours?.[0];

  const layers = useMemo<MapLayer[]>(
    () => [
      {id: 'lots', type: 'fill', sql: `SELECT ${colorColumns('0', [CONTEXT], 110)}, geom FROM parcel`},
      {
        id: 'projects', type: 'fill',
        sql: `SELECT streets, status, strftime(starts, '%B %Y') AS starts, strftime(ends, '%B %Y') AS ends,
                     ${colorColumns('1', SERIES, 110)}, geom FROM gas_project`,
        tooltip: (r) => `<b>On Washington Gas's project map</b><br>${titleCase(String(r.streets))}<br>${r.status}, ${r.starts} to ${r.ends}`,
      },
      {
        id: 'other', type: 'line', color: OTHER, width: 2.5,
        sql: `SELECT ${PERMIT_COLUMNS}, geom FROM gas_permit WHERE NOT is_save AND stage <> 'dropped' AND shape = 'line'`,
        tooltip: permitTip,
      },
      ...STAGES.map(
        (s, i): MapLayer => ({
          id: `save-${s}`, type: 'line', color: SERIES[i], width: 4,
          sql: `SELECT ${PERMIT_COLUMNS}, geom FROM gas_permit WHERE is_save AND stage = '${s}' AND shape = 'line'`,
          tooltip: permitTip,
        }),
      ),
      {
        id: 'save-shapes', type: 'fill',
        sql: `SELECT ${PERMIT_COLUMNS}, ${colorColumns(STAGE_INDEX, SERIES, 190)}, geom
              FROM gas_permit WHERE is_save AND stage <> 'dropped' AND shape IN ('point', 'area')`,
        tooltip: permitTip,
      },
    ],
    [],
  );

  return (
    <Chapter
      title="Gas lines"
      lede={
        <>
          <p>
            Washington Gas is replacing old gas pipe street by street across Northern Virginia, under a state
            program called <b>SAVE</b>. In 2025 it was Chanel Road's turn. Crews tore up the road, laid a new
            gas main, and replaced the lines running to houses.
          </p>
          <p>
            When the gas came back on, some houses had leaks in their own pipes. Their owners had to hire a
            licensed gas fitter before service could be restored, on short notice. One neighbor paid about
            $6,000, money that with warning could have gone toward replacing a gas furnace and water heater.
          </p>
          <p>
            None of this is secret. Every job needs a VDOT permit to dig in the road, and the permits are
            public. This map shows them.
          </p>
        </>
      }
      side={
        <>
          {main && (
            <Facts
              title="Chanel Road's job"
              rows={[
                ['Work', `${scope(main)}; the old main was abandoned in place`],
                ['Starting point', titleCase(main.address)],
                ['Houses on the street', streetHomes != null ? `${streetHomes} homes on ${titleCase(street)}. The permit doesn't list which ones got new lines.` : '…'],
                ['VDOT approved', main.approved ?? '—'],
                ['Planned window', main.starts ? `${main.starts} to ${main.ends}` : '—'],
                ['Status', STAGE_LABEL[main.stage]],
              ]}
              note={
                <>
                  VDOT land use permit {main.permit}. Washington Gas's own project map lists only current work,
                  so this job no longer appears there.
                </>
              }
            />
          )}

          <div className="grid grid-cols-2 gap-4">
            <Stat value={nearby?.length ?? '…'} label="open SAVE permits within a mile of us" />
            <Stat value={counts ? num(counts.open_va) : '…'} label="open SAVE permits across Virginia" />
          </div>

          <section>
            <h3 className="mb-1 text-sm font-semibold tracking-wide text-muted-foreground uppercase">Coming up nearby</h3>
            <ul className="divide-y rounded-md border text-[15px]">
              {nearby?.map((p) => (
                <li key={p.permit} className="px-3 py-2">
                  <div className="flex justify-between gap-2">
                    <b>{titleCase(p.address) || 'Address not given'}</b>
                    <span className="shrink-0 text-muted-foreground">{distance(p.meters_away)}</span>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {scope(p)} · {STAGE_LABEL[p.stage].toLowerCase()}
                    {p.starts && ` · planned ${p.starts} to ${p.ends}`}
                  </div>
                </li>
              ))}
              {nearby?.length === 0 && <li className="px-3 py-2 text-muted-foreground">No open SAVE permits within a mile.</li>}
            </ul>
            <p className="mt-1 text-sm text-muted-foreground">
              {counts && `About ${num(counts.homes_near)} homes on our map sit within 100 feet of open SAVE work. `}
              Hover a line on the map for details. Zoom out to see the rest of Northern Virginia.
            </p>
          </section>

          {projects && projects.length > 0 && (
            <section>
              <h3 className="mb-1 text-sm font-semibold tracking-wide text-muted-foreground uppercase">On Washington Gas's map now</h3>
              <p className="mb-2 text-[15px]">
                The company's <Cite href={SRC.map}>project map</Cite> lists {counts?.projects_va ?? '…'} Virginia projects
                today. The closest:
              </p>
              <ul className="divide-y rounded-md border text-[15px]">
                {projects.map((p, i) => (
                  <li key={i} className="px-3 py-2">
                    <div className="flex justify-between gap-2">
                      <b className="capitalize">{p.streets}</b>
                      <span className="shrink-0 text-muted-foreground">{distance(p.meters_away)}</span>
                    </div>
                    <div className="text-sm text-muted-foreground">{p.status}, {p.starts} to {p.ends}</div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="space-y-3 text-[16px] leading-relaxed">
            <h3 className="text-xl font-semibold">If your street is next</h3>
            <p>
              <b>What SAVE is.</b> A 2010 Virginia law, the <Cite href={SRC.code}>SAVE Act</Cite> (Va. Code
              §§ 56-603 and 56-604), lets gas companies replace aging pipe on a faster schedule than usual. The
              State Corporation Commission approves each company's plan. A project qualifies if it makes the
              system safer or more reliable and reduces, or could reduce, greenhouse gas emissions.
            </p>
            <p>
              Washington Gas's first plan was approved in 2011. The current one, "SAVE 4," was approved on
              November 25, 2025 (<Cite href={SRC.save4}>SCC case PUR-2025-00124</Cite>). It allows up to $700
              million of pipe replacement from 2026 through 2028.
            </p>
            <p>
              <b>Who pays.</b> Every Washington Gas customer, through a <Cite href={SRC.tariff}>SAVE Rider</Cite>{' '}
              (tariff section 34) that the company recalculates each year. It sits inside "All Applicable Riders"
              on your bill. In <Cite href={SRC.rider}>September 2026</Cite> it was 3.09 cents per therm for homes.
              When it approved SAVE 4, the Commission put the 2026 cost for a typical Northern Virginia household at
              about $1.74 a month (<Cite href={SRC.save4}>final order</Cite>).
            </p>
            <p>
              <b>What the company does.</b> It says it will <Cite href={SRC.process}>mail the account holder</Cite> before
              work starts in the neighborhood. Gas is usually off for about a day. Meters inside the house are moved
              outside, and an adult has to be home to let crews in and to relight appliances afterward. Temporary
              patches are replaced with permanent paving within 8 to 12 weeks, weather permitting (
              <Cite href={SRC.notice}>service replacement notice</Cite>).
            </p>
            <p>
              <b>What's yours to fix.</b> Under Washington Gas's Virginia <Cite href={SRC.tariff}>tariff</Cite>, all
              piping and gas appliances on your side of the meter are installed and maintained "under the
              responsibility and at the expense of the Customer" (section 9). If crews find a leak on your side, they
              shut off gas to that pipe or appliance, and arranging the repair is up to you (section 10). The company
              repairs leaks on its own side, from the main to the meter, at no charge.
            </p>
            <div>
              <b>How to get ready.</b>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>
                  Find out early. Search the <Cite href={SRC.lups}>VDOT permit map</Cite> for your street, or watch
                  this page. Permits are often filed months before crews arrive.
                </li>
                <li>
                  Have a licensed gas fitter check your house piping for leaks before the crews come, when a repair
                  can be scheduled and priced instead of rushed.
                </li>
                <li>
                  If a furnace, water heater or stove is near the end of its life, decide ahead of time whether to
                  repair it or replace it with electric equipment. A house giving up gas entirely can ask Washington
                  Gas to <Cite href={SRC.abandon}>disconnect its line</Cite> at the property line; the company says
                  that takes 6 to 14 weeks.
                </li>
                <li>
                  Talk to your neighbors. Compare fitters and quotes together, and ask Washington Gas for the job's
                  schedule and which houses are on its list.
                </li>
              </ul>
            </div>
            <div>
              <b>New pipe or electric?</b> A rough comparison for Chanel Road's job. These are estimates:
              Washington Gas keeps the cost of each job confidential, so they come from its program-wide averages.
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>
                  The new main and 10 service lines probably cost <b>$300,000 to $500,000</b> to build, or $31,000 to
                  $49,000 for each home served.
                </li>
                <li>
                  Customers pay back about 2.5 times the building cost over some 40 years (not adjusted for inflation), because the rate includes
                  the company's profit, interest and taxes (<Cite href={SRC.save4}>SAVE 4 order</Cite>, staff
                  figures). For this job that is roughly <b>$0.8 to $1.2 million</b>, shared by every Washington Gas
                  customer in Virginia.
                </li>
                <li>
                  Switching those 10 homes to a heat pump, heat pump water heater and electric stove would cost about{' '}
                  <b>$230,000 to $360,000</b>, or $23,000 to $36,000 a home, more if the electrical panel needs an
                  upgrade. Heating bills come out about the same as gas.
                </li>
                <li>
                  So electrifying would have cost about the same as the new pipe, or less. But nothing in Virginia
                  lets a street choose that together and share the savings. The federal tax credits for heat pumps{' '}
                  <Cite href="https://www.irs.gov/newsroom/faqs-for-modification-of-sections-25c-25d-25e-30c-30d-45l-45w-and-179d-under-public-law-119-21-139-stat-72-july-4-2025-commonly-known-as-the-one-big-beautiful-bill-obbb">
                    ended on December 31, 2025
                  </Cite>
                  , and neighbor group buys are the main discount left.
                </li>
              </ul>
            </div>
            <Facts
              title="Whom to call"
              rows={[
                ['Gas leak', <>See the emergency numbers under <a className="underline" href="#call">Who to call</a></>],
                ['Construction questions', <>Washington Gas, 703-750-5100, Construction@washgas.com (<Cite href={SRC.notice}>notice</Cite>)</>],
                ['Relighting appliances', <>703-750-1000 (<Cite href={SRC.notice}>notice</Cite>)</>],
                ['Repaving', <>wgpaving@washgas.com, 703-750-4524 (<Cite href={SRC.restoration}>notice</Cite>)</>],
                ['Road permits', <>VDOT Northern Virginia land use permits, 703-259-1773 (printed on the permits)</>],
                ['Complaints', <>State Corporation Commission, Division of Public Utility Regulation, 804-371-9611, UtilityReg@scc.virginia.gov (<Cite href={SRC.scc}>SCC</Cite>)</>],
              ]}
            />
          </section>
        </>
      }
      map={
        <>
          <AreaMap layers={layers} zoom={14.3} />
          <Legend
            title="Gas pipe replacement (SAVE)"
            items={[
              ...STAGES.map((s, i): [string, string, boolean] => [SERIES[i], STAGE_LABEL[s], true]),
              [OTHER, 'Other gas permits: hookups, repairs', true],
            ]}
          />
        </>
      }
    />
  );
}
