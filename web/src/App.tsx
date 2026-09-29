import {useEffect, useState} from 'react';
import {Built} from './chapters/Built';
import {Call} from './chapters/Call';
import {Draw} from './chapters/Draw';
import {Grids} from './chapters/Grids';
import {Lot} from './chapters/Lot';
import {Record} from './chapters/Record';
import {Sources} from './chapters/Sources';
import {Value} from './chapters/Value';
import {useRoomStore} from './store';

const CHAPTERS = [
  ['lot', 'Your lot', Lot],
  ['maps', 'Ten maps', Grids],
  ['draw', 'Draw your own', Draw],
  ['value', 'Price tag', Value],
  ['built', 'Built', Built],
  ['record', 'Paper trail', Record],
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
      {ready ? <Current /> : <div className="grid flex-1 place-items-center text-lg text-muted-foreground">Loading the county's maps…</div>}
    </div>
  );
}
