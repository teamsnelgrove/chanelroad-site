import {DeckJsonMap} from '@sqlrooms/deck';
import {useMemo} from 'react';
import {useTables} from './data';
import {INK, LINE, SURFACE, rgb} from './palette';

/** One map layer, fed by SQL. Every query selects a WKB `geom`; `fill`
 *  layers also select r, g, b, a (see colorColumns); `label` layers select
 *  point geoms and a `label`. */
export type MapLayer =
  | {id: string; type: 'fill'; sql: string; tooltip?: (row: Row) => string; pickable?: boolean}
  | {id: string; type: 'line'; sql: string; color: string; width: number; dash?: boolean; tooltip?: (row: Row) => string}
  | {id: string; type: 'label'; sql: string};

export type Row = Record<string, unknown>;

const NEIGHBORHOOD: MapLayer = {id: 'neighborhood', type: 'line', sql: 'SELECT geom FROM neighborhood', color: INK, width: 3};

const NO_OVERLAY: object[] = [];

function layerSpec(l: MapLayer) {
  const base = {'@@type': 'GeoJsonLayer', id: l.id, _sqlroomsBinding: {dataset: l.id}};
  switch (l.type) {
    case 'fill':
      return {
        ...base, filled: true, stroked: true, pickable: l.pickable ?? !!l.tooltip,
        getFillColor: '@@=[properties.r, properties.g, properties.b, properties.a]',
        getLineColor: [...rgb(SURFACE), 255], lineWidthMinPixels: 1, pointRadiusMinPixels: 6,
        autoHighlight: !!l.tooltip, highlightColor: [...rgb(INK), 60],
      };
    case 'line':
      return {
        ...base, filled: false, stroked: true,
        getLineColor: [...rgb(l.color), 255], lineWidthMinPixels: l.width, lineWidthUnits: 'pixels',
        pickable: !!l.tooltip, autoHighlight: !!l.tooltip, highlightColor: [...rgb(INK), 160],
      };
    case 'label':
      return {
        ...base, pointType: 'text', getText: '@@=properties.label',
        getTextSize: 15, getTextColor: [...rgb(INK), 255], textFontWeight: 600,
        textBackground: true, getTextBackgroundColor: [...rgb(SURFACE), 230],
        textBackgroundPadding: [6, 3], textFontFamily: 'system-ui, sans-serif',
      };
  }
}

/** `overlay` takes deck JSON layers with inline `data`, drawn on top without
 *  a trip through DuckDB. `onMapClick` gets the [longitude, latitude] of any
 *  click. */
export function AreaMap({layers, onPick, onMapClick, overlay = NO_OVERLAY, zoom = 15.6}: {
  layers: MapLayer[];
  onPick?: (layer: string, row: Row) => void;
  onMapClick?: (lngLat: [number, number]) => void;
  overlay?: object[];
  zoom?: number;
}) {
  const all = useMemo(() => [...layers, NEIGHBORHOOD], [layers]);
  const tables = useTables(Object.fromEntries(all.map((l) => [l.id, l.sql])));
  const byId = useMemo(() => Object.fromEntries(all.map((l) => [l.id, l])), [all]);

  const datasets = useMemo(
    () =>
      tables &&
      Object.fromEntries(
        Object.entries(tables).map(([id, t]) => [id, {arrowTable: t, geometryColumn: 'geom', geometryEncodingHint: 'wkb' as const}]),
      ),
    [tables],
  );
  const spec = useMemo(
    () => ({
      // A phone shows about half the width; step out so the neighborhood fits.
      initialViewState: {longitude: -77.1737, latitude: 38.8403, zoom: innerWidth < 768 ? zoom - 0.9 : zoom},
      layers: [...all.map(layerSpec), ...overlay],
    }),
    [all, overlay, zoom],
  );

  // sqlrooms feeds GeoJsonLayer binary data, so a pick carries the row index,
  // not the feature.
  const rowAt = (info: {layer?: {id: string}; index: number}): [MapLayer, Row] | undefined => {
    const l = info.layer && byId[info.layer.id];
    const t = l && tables?.[l.id];
    if (!l || !t || info.index < 0) return;
    const r = t.get(info.index);
    if (!r) return;
    const row = Object.fromEntries(Object.entries(r.toJSON()).map(([k, v]) => [k, typeof v === 'bigint' ? Number(v) : v]));
    return [l, row];
  };

  if (!datasets) return <div className="grid h-full place-items-center text-muted-foreground">Drawing the map…</div>;
  return (
    <DeckJsonMap
      spec={spec}
      datasets={datasets}
      showLegends={false}
      deckProps={{
        controller: true,
        ...(onMapClick && {getCursor: ({isDragging}: {isDragging: boolean}) => (isDragging ? 'grabbing' : 'crosshair')}),
        onClick: (info: any) => {
          if (onMapClick && info.coordinate) onMapClick(info.coordinate);
          const hit = rowAt(info);
          if (hit && onPick) onPick(hit[0].id, hit[1]);
        },
        getTooltip: (info: any) => {
          const hit = rowAt(info);
          const tip = hit && hit[0].type !== 'label' && hit[0].tooltip?.(hit[1]);
          return tip ? {html: tip, style: {fontFamily: 'system-ui', fontSize: '14px', padding: '6px 8px', background: SURFACE, color: INK, border: `1px solid ${LINE}`, borderRadius: '6px'}} : null;
        },
      }}
    />
  );
}
