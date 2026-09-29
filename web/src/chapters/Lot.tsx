import {useMemo, useState} from 'react';
import {AreaMap, type MapLayer} from '../AreaMap';
import {money, num, pct, q, useRows} from '../data';
import {CONTEXT, SERIES, colorColumns} from '../palette';
import {Chapter, Facts, Legend} from '../ui';

type LotRow = {
  pin: string; address: string; zoning: string; zoning_label: string; zoning_min_lot_sqft: number | null;
  zoning_rule: string | null; zoning_rule_url: string | null;
  lot_sqft: number | null; land: number; building: number; total: number; prior_total: number;
  change_pct: number | null; exemption: string; year_built: number | null; style: string | null;
  living_sqft: number | null; bedrooms: number | null;
};
type GridRow = {label: string; agency: string; decides: string; name: string; detail: string};
type ContactRow = {role: string; kind_label: string; district: string; name: string; address: string | null; phone: string | null; url: string | null};

/** How the "Who answers for it" rows read, by role. */
const ROLE_LABEL: Record<string, (c: ContactRow) => string> = {
  Supervisor: () => 'Your supervisor',
  'School Board member': () => 'Your School Board member',
  'Polling place': () => 'You vote at',
  School: (c) => c.kind_label,
};

const title = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export function Lot() {
  const [pin, setPin] = useState<string>();
  const addresses = useRows<{pin: string; address: string}>(`
    SELECT pin, address FROM lot WHERE in_neighborhood AND address <> ''
    ORDER BY regexp_replace(address, '^\\d+\\s*', ''), try_cast(regexp_extract(address, '^\\d+') AS INT)`);

  const layers = useMemo<MapLayer[]>(
    () => [
      {
        id: 'lots', type: 'fill', pickable: true,
        sql: `SELECT pin, address, ${colorColumns(
          `CASE WHEN pin = ${q(pin ?? '')} THEN 1 WHEN in_neighborhood THEN 0 ELSE 2 END`,
          [SERIES[0], SERIES[1], CONTEXT],
          `CASE WHEN pin = ${q(pin ?? '')} THEN 235 WHEN in_neighborhood THEN 110 ELSE 150 END`,
        )}, geom FROM lot`,
        tooltip: (r) => (r.address ? title(String(r.address)) : 'No street address'),
      },
    ],
    [pin],
  );

  return (
    <Chapter
      title="One lot, many files"
      lede={
        <>
          <p>
            To the county, your home is not an address. It is a parcel number, a zoning code, a dollar
            figure, and a row in a dozen maps drawn by different offices.
          </p>
          <p>Pick an address, or click any lot on the map, to see everything the public records say about it.</p>
        </>
      }
      side={
        <>
          <label className="block">
            <span className="text-sm font-semibold text-muted-foreground uppercase">Address</span>
            <select
              className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-[17px]"
              value={pin ?? ''}
              onChange={(e) => setPin(e.target.value || undefined)}
            >
              <option value="">Choose an address…</option>
              {addresses?.map((a) => (
                <option key={a.pin} value={a.pin}>
                  {title(a.address)}
                </option>
              ))}
            </select>
          </label>
          {pin && <LotFile pin={pin} />}
        </>
      }
      map={
        <>
          <AreaMap layers={layers} onPick={(_, row) => setPin(String(row.pin))} />
          <Legend items={[[SERIES[1], 'Selected lot'], [SERIES[0], 'Chanel Road'], [CONTEXT, 'Surroundings']]} />
        </>
      }
    />
  );
}

function LotFile({pin}: {pin: string}) {
  const lot = useRows<LotRow>(`SELECT * EXCLUDE (geom) FROM lot WHERE pin = ${q(pin)}`)?.[0];
  const grids = useRows<GridRow>(`
    SELECT k.label, k.agency, k.decides, d.name, d.detail
    FROM parcel_district pd
    JOIN district d ON d.kind = pd.kind AND d.id = pd.district_id
    JOIN district_kind k ON k.kind = pd.kind
    WHERE pd.pin = ${q(pin)}
    ORDER BY k.agency, k.label`);
  const contacts = useRows<ContactRow>(`
    SELECT c.role, k.label AS kind_label, d.name AS district, c.name, c.address, c.phone, c.url
    FROM parcel_district pd
    JOIN district_contact c ON c.kind = pd.kind AND c.district_id = pd.district_id
    JOIN district d ON d.kind = pd.kind AND d.id = pd.district_id
    JOIN district_kind k ON k.kind = pd.kind
    WHERE pd.pin = ${q(pin)}
    ORDER BY list_position(['supervisor', 'precinct', 'es', 'ms', 'hs'], pd.kind), c.role DESC`);
  const water = useRows<{kind: string; pct_of_lot: number}>(`SELECT kind, pct_of_lot::INT AS pct_of_lot FROM lot_water WHERE pin = ${q(pin)}`);
  const filings = useRows<{n: number; first: string; last: string}>(`
    SELECT count(DISTINCT id)::INT AS n, min(year(submitted))::VARCHAR AS first, max(year(submitted))::VARCHAR AS last
    FROM lot_filing JOIN filing USING (source, id) WHERE pin = ${q(pin)}`)?.[0];
  if (!lot) return null;

  const under = lot.zoning_min_lot_sqft && lot.lot_sqft && lot.lot_sqft < lot.zoning_min_lot_sqft;
  return (
    <div className="space-y-5">
      <Facts
        title="Who it is"
        rows={[
          ['Address', lot.address ? title(lot.address) : '—'],
          ['Parcel number', <code className="text-[14px]">{lot.pin}</code>],
          ['Lot size', lot.lot_sqft ? `${num(lot.lot_sqft)} sq ft` : '—'],
        ]}
      />
      {!!contacts?.length && (
        <Facts
          title="Who answers for it"
          rows={contacts.map((c) => [
            ROLE_LABEL[c.role]?.(c) ?? c.role,
            <>
              {c.url ? <a className="underline" href={c.url} target="_blank" rel="noreferrer">{c.name}</a> : c.name}
              <div className="text-sm text-muted-foreground">
                {[c.role === 'School' ? null : c.district, c.address].filter(Boolean).join(' · ')}
              </div>
              {c.phone && <a className="text-[15px] tabular-nums" href={`tel:${c.phone}`}>{c.phone}</a>}
            </>,
          ])}
          note={<>Other numbers are under <a className="underline" href="#call">Who to call</a>.</>}
        />
      )}
      <Facts
        title="What may be built"
        rows={[
          ['Zoning', <><b>{lot.zoning}</b> · {lot.zoning_label}</>],
          ['Smallest new lot', lot.zoning_min_lot_sqft ? (
            <>
              {num(lot.zoning_min_lot_sqft)} sq ft
              {lot.zoning_rule_url && (
                <a className="block text-sm text-muted-foreground underline" href={lot.zoning_rule_url} target="_blank" rel="noreferrer">
                  Zoning Ordinance, {lot.zoning_rule}
                </a>
              )}
            </>
          ) : '—'],
        ]}
        note={
          under
            ? "This lot is smaller than that, which is common for older lots. A lot that met the rules when it was recorded, or was recorded before March 1, 1941, doesn't have to meet today's minimum (Zoning Ordinance, Sect. 5100.2.J). Lots in a cluster subdivision can also be smaller."
            : undefined
        }
      />
      <Facts
        title="What it's worth, to the tax office"
        rows={[
          ['Assessed total', <b>{money(lot.total)}</b>],
          ['Land / building', `${money(lot.land)} / ${money(lot.building)}`],
          ['Last year', `${money(lot.prior_total)} (${lot.change_pct == null ? '—' : (lot.change_pct >= 0 ? '+' : '') + pct(lot.change_pct)})`],
          ['Exemption', lot.exemption ?? '—'],
        ]}
      />
      {lot.year_built && (
        <Facts
          title="The house on file"
          rows={[
            ['Built', lot.year_built],
            ['Style', lot.style ?? '—'],
            ['Living area', lot.living_sqft ? `${num(lot.living_sqft)} sq ft · ${lot.bedrooms} bedrooms` : '—'],
          ]}
        />
      )}
      <Facts
        title="Which map it falls in"
        rows={(grids ?? []).map((g) => [
          <>
            {g.label}
            <div className="text-[13px] leading-snug text-muted-foreground">{g.decides}</div>
          </>,
          <>
            {g.name}
            <div className="text-sm text-muted-foreground">{g.detail}</div>
          </>,
        ])}
      />
      <Facts
        title="Water and records"
        rows={[
          ['Resource Protection Area', water?.find((w) => w.kind === 'rpa') ? `${water.find((w) => w.kind === 'rpa')!.pct_of_lot}% of lot` : 'None'],
          ['100-year floodplain', water?.find((w) => w.kind === 'floodplain') ? `${water.find((w) => w.kind === 'floodplain')!.pct_of_lot}% of lot` : 'None'],
          ['Plans and permits', filings?.n ? `${filings.n} filings, ${filings.first}–${filings.last}` : 'None on file'],
        ]}
      />
    </div>
  );
}
