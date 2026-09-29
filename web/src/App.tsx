import {useEffect, useState} from 'react';
import {Built} from './chapters/Built';
import {Call} from './chapters/Call';
import {Draw} from './chapters/Draw';
import {Gas} from './chapters/Gas';
import {Grids} from './chapters/Grids';
import {Lot} from './chapters/Lot';
import {Record} from './chapters/Record';
import {Schools} from './chapters/Schools';
import {Sources} from './chapters/Sources';
import {Value} from './chapters/Value';
import {dbName, useRoomStore} from './store';

const CHAPTERS = [
  ['lot', 'Your lot', Lot],
  ['maps', 'Ten maps', Grids],
  ['schools', 'School lines', Schools],
  ['draw', 'Draw your own', Draw],
  ['value', 'Price tag', Value],
  ['built', 'Built', Built],
  ['record', 'Paper trail', Record],
  ['gas', 'Gas lines', Gas],
  ['call', 'Who to call', Call],
  ['sources', 'Sources', Sources],
] as const;
type Id = (typeof CHAPTERS)[number][0];

function useHash(): [Id, (id: Id) => void] {
  const read = () => (CHAPTERS.find(([id]) => `#${id}` === location.hash)?.[0] ?? 'lot') as Id;
  const [id, setId] = useState<Id>(read);
  useEffect(() => {
    const on = () => setId(read());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return [id, (next) => (location.hash = next)];
}

export function App() {
  const [id, go] = useHash();
  const ready = useRoomStore((s) => s.catalogReady);
  const error = useRoomStore((s) => s.catalogError);
  const Current = CHAPTERS.find(([c]) => c === id)![2];
  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <header className="flex flex-wrap items-baseline gap-x-6 gap-y-2 border-b px-5 py-3">
        <h1 className="text-xl font-semibold">
          Chanel Road <span className="font-normal text-muted-foreground">as the county sees it</span>
        </h1>
        <nav className="flex flex-wrap gap-1" aria-label="Chapters">
          {CHAPTERS.map(([c, label], i) => (
            <a
              key={c}
              href={`#${c}`}
              onClick={(e) => (e.preventDefault(), go(c))}
              aria-current={c === id ? 'page' : undefined}
              className={`rounded-md px-3 py-1.5 text-[15px] ${c === id ? 'bg-muted font-semibold' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {c === 'sources' || c === 'call' ? label : `${i + 1}. ${label}`}
            </a>
          ))}
        </nav>
      </header>
      {error ? <LoadError detail={error} /> : ready ? <Current /> : <div className="grid flex-1 place-items-center text-lg text-muted-foreground">Loading the county's maps…</div>}
    </div>
  );
}

function LoadError({detail}: {detail: string}) {
  const custom = new URLSearchParams(location.search).has('db');
  return (
    <div className="grid flex-1 place-items-center p-5">
      <div className="max-w-lg space-y-3 text-[17px] leading-relaxed" role="alert">
        <h2 className="text-2xl font-semibold">The maps didn't load</h2>
        {custom ? (
          <p>
            This link asks for a saved copy of the data called <b>{dbName}</b>, and the site couldn't open it.
            The link may be mistyped, or that copy may have been removed.{' '}
            <a className="underline" href={location.pathname + location.hash}>Open the current maps instead.</a>
          </p>
        ) : (
          <p>
            The page couldn't download the county data it needs. Check that you're connected to the internet,
            then <a className="underline" href="">reload the page</a>.
          </p>
        )}
        <details className="text-sm text-muted-foreground">
          <summary className="cursor-pointer">Technical details</summary>
          <p className="mt-1 font-mono break-words">{detail}</p>
        </details>
      </div>
    </div>
  );
}
