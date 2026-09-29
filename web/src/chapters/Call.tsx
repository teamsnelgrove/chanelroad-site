import {useRows} from '../data';

type Contact = {heading: string; name: string; phone: string; hours: string | null; for_what: string; url: string | null; checked_on: string};

export function Call() {
  const contacts = useRows<Contact>(`
    SELECT heading, name, phone, hours, for_what, url, strftime(checked_on, '%b %-d, %Y') AS checked_on
    FROM county_contact ORDER BY seq`);
  const headings = [...new Set(contacts?.map((c) => c.heading))];
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 space-y-6 overflow-y-auto p-5 text-[17px] leading-relaxed">
      <h2 className="text-2xl font-semibold">Who to call</h2>
      <p>
        Numbers for the whole county. For your own supervisor, School Board member, schools and polling
        place, pick your address under <a className="underline" href="#lot">Your lot</a>.
      </p>
      {headings.map((h) => (
        <section key={h}>
          <h3 className="mb-1 text-sm font-semibold tracking-wide text-muted-foreground uppercase">{h}</h3>
          <ul className="divide-y rounded-md border">
            {contacts!
              .filter((c) => c.heading === h)
              .map((c) => (
                <li key={c.name} className="grid gap-x-4 px-3 py-2.5 sm:grid-cols-[13rem_1fr]">
                  <div>
                    <div className="font-semibold">
                      {c.url ? <a className="underline" href={c.url} target="_blank" rel="noreferrer">{c.name}</a> : c.name}
                    </div>
                    <a className="text-xl font-semibold tabular-nums" href={`tel:${c.phone}`}>{c.phone}</a>
                  </div>
                  <div className="text-[15px]">
                    {c.for_what}
                    {c.hours && <div className="text-muted-foreground">{c.hours}</div>}
                  </div>
                </li>
              ))}
          </ul>
        </section>
      ))}
      {contacts?.[0] && (
        <p className="text-sm text-muted-foreground">
          Each number was checked against the office's own website on {contacts[0].checked_on}. Numbers change;
          if one is wrong, the office's website has the current one.
        </p>
      )}
    </div>
  );
}
