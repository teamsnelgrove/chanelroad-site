// Reference palette from the dataviz method (light mode). Maps put adjacent
// areas side by side, so categorical use is capped at the first three slots,
// which validate all-pairs; past three, areas go gray and carry labels.
export const SERIES = ['#2a78d6', '#eb6834', '#1baf7a'];
export const OTHER = '#c9c8c2';
export const CONTEXT = '#dcdbd6';
export const INK = '#0b0b0b';
// Blue ramp steps 250 → 700: an ordinal ramp that clears 2:1 on the surface.
export const RAMP5 = ['#86b6ef', '#5598e7', '#2a78d6', '#1c5cab', '#0d366b'];

type RGB = [number, number, number];
export function rgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** SQL select-list items `r, g, b, a` picking colors[index]; a NULL or
 *  out-of-range index falls back to `fallback`. deck reads them as
 *  getFillColor: [r, g, b, a]. */
export function colorColumns(index: string, colors: string[], alpha: number | string = 200, fallback = OTHER) {
  const all = [...colors, fallback].map(rgb);
  const i = `(coalesce(least(${index}, ${colors.length}), ${colors.length}) + 1)`;
  const ch = (k: number) => `[${all.map((c) => c[k]).join(',')}][${i}]::INT`;
  return `${ch(0)} AS r, ${ch(1)} AS g, ${ch(2)} AS b, (${alpha})::INT AS a`;
}

/** Index of the bin `value` falls into, given ascending thresholds. */
export function binIndex(value: string, thresholds: number[]) {
  return `(${thresholds.map((t) => `(CASE WHEN ${value} >= ${t} THEN 1 ELSE 0 END)`).join(' + ')})`;
}
