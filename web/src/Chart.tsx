import {VgPlotChart, vg} from '@sqlrooms/mosaic';
import {useMemo} from 'react';
import {useRoomStore} from './store';

/** A vgplot chart, built once Mosaic is connected. `build` returns a
 *  vg.plot(...) element; `deps` rebuild it. */
export function Chart({build, deps, label}: {build: (v: typeof vg) => HTMLElement | SVGSVGElement; deps: unknown[]; label: string}) {
  const ready = useRoomStore((s) => s.catalogReady && s.mosaic.connection.status === 'ready');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plot = useMemo(() => (ready ? build(vg) : null), [ready, ...deps]);
  return (
    <figure aria-label={label} className="chart text-[13px]">
      {plot ? <VgPlotChart plot={plot} /> : <div className="h-40" />}
    </figure>
  );
}
