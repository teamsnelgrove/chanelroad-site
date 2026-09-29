import type {ReactNode} from 'react';

/** A chapter: the story on the left, the map on the right. On phones the map
 *  sits on top and the story scrolls below it. */
export function Chapter({title, lede, side, map}: {title: string; lede: ReactNode; side: ReactNode; map: ReactNode}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:grid md:grid-cols-[440px_1fr] md:overflow-hidden">
      <aside className="space-y-5 p-5 md:min-h-0 md:overflow-y-auto md:border-r">
        <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        <div className="space-y-3 text-[17px] leading-relaxed text-foreground/85">{lede}</div>
        {side}
      </aside>
      <div className="relative order-first h-[55vh] shrink-0 border-b md:order-none md:h-auto md:min-h-0 md:border-b-0">{map}</div>
    </div>
  );
}

export function Stat({value, label}: {value: ReactNode; label: ReactNode}) {
  return (
    <div>
      <div className="text-3xl font-semibold tabular-nums">{value}</div>
      <div className="text-sm text-muted-foreground">{label}</div>
    </div>
  );
}

export function Facts({title, rows, note}: {title: string; rows: [ReactNode, ReactNode][]; note?: ReactNode}) {
  return (
    <section>
      <h3 className="mb-1 text-sm font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      <dl className="divide-y rounded-md border">
        {rows.map(([k, v], i) => (
          <div key={i} className="grid grid-cols-[9.5rem_1fr] gap-3 px-3 py-2 text-[15px]">
            <dt className="text-muted-foreground">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="mt-1 text-sm text-muted-foreground">{note}</p>}
    </section>
  );
}

export function Swatch({color, outline}: {color: string; outline?: boolean}) {
  return (
    <span
      className="inline-block h-3.5 w-3.5 shrink-0 rounded-[3px] align-[-2px]"
      style={outline ? {border: `2.5px solid ${color}`} : {background: color}}
    />
  );
}

export function Legend({items, title}: {items: [string, ReactNode, boolean?][]; title?: string}) {
  return (
    <div className="pointer-events-none absolute bottom-8 left-3 z-10 max-w-64 rounded-md border bg-background/95 px-2.5 py-1.5 text-xs shadow-sm md:px-3 md:py-2 md:text-sm">
      {title && <div className="mb-1 font-semibold">{title}</div>}
      <ul className="space-y-1">
        {items.map(([c, label, outline], i) => (
          <li key={i} className="flex items-center gap-2">
            <Swatch color={c} outline={outline} /> {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Large, plain toggle buttons: easier to hit than a dropdown. */
export function Choice<T extends string>({options, value, onChange}: {options: [T, string][]; value: T; onChange: (v: T) => void}) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      {options.map(([v, label]) => (
        <button
          key={v}
          role="radio"
          aria-checked={v === value}
          onClick={() => onChange(v)}
          className={`rounded-full border px-3.5 py-1.5 text-[15px] ${v === value ? 'border-foreground bg-foreground text-background' : 'hover:bg-muted'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
