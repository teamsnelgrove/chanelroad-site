import {num, useRows} from '../data';

type Source = {name: string; url: string; fetched_on: string; count: number};

export function Sources() {
  const sources = useRows<Source>(`SELECT name, url, strftime(fetched_on, '%b %-d, %Y') AS fetched_on, count::INT AS count FROM source ORDER BY name`);
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 space-y-4 overflow-y-auto p-5 text-[17px] leading-relaxed">
      <h2 className="text-2xl font-semibold">Where this comes from</h2>
      <p>
        Everything here is public. It comes from Fairfax County's GIS servers and FCPS's school planning
        layers, downloaded as-is and combined by matching locations on the map. Nothing was hand-edited. Three
        things are our reading, not the county's: the plain-English meaning of the zoning codes and district
        types, and which parcels count as houses (a residential land-use code with a dwelling on file).
      </p>
      <p className="text-muted-foreground">
        Records can be wrong or out of date. For anything official, check with the office that keeps them.
      </p>
      <table className="w-full text-[15px]">
        <thead className="text-left text-sm text-muted-foreground">
          <tr><th className="py-1">Layer</th><th>Records</th><th>Downloaded</th></tr>
        </thead>
        <tbody className="divide-y">
          {sources?.map((s) => (
            <tr key={s.name}>
              <td className="py-1.5"><a className="underline" href={s.url} target="_blank" rel="noreferrer">{s.name.replaceAll('_', ' ')}</a></td>
              <td className="tabular-nums">{num(s.count)}</td>
              <td>{s.fetched_on}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
