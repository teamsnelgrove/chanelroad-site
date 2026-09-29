// Reference palette from the dataviz method, light and dark sets. Maps put
// adjacent areas side by side, so categorical use is capped at the first three
// slots, which validate all-pairs in both modes; past three, areas go gray and
// carry labels.
//
// The set is picked once, from prefers-color-scheme at page load, and main.tsx
// pins the UI theme to the same answer. Colors are baked into SQL and deck
// specs, so switching live would mean re-running every query; a reload picks
// up an OS change.
//
// Validated with the dataviz validator against the surfaces each color sits on:
// the page (light #ffffff, dark #1a1a19) and the basemap (openfreemap positron
// #f2f3f0, dark #0c0c0c).
// - SERIES: all-pairs CVD ΔE >= 9.2 light / 9.4 dark, normal vision >= 24.0 /
//   20.9. Dark clears 3:1 on both surfaces. Light aqua (2.5–2.8:1) and orange
//   on the basemap (2.9:1) sit below 3:1, so maps label their areas.
// - RAMP5: ordinal, one hue, monotone. Light steps 250 → 700 read light→dark;
//   step 250 clears 2:1 on white (2.06), the color of the lot outlines around
//   it. Dark runs 600 → 150 so the step nearest the surface is still 2.15:1 on
//   #1a1a19 and 2.41:1 on #0c0c0c; low values recede, high values glow.
const LIGHT = {
  SERIES: ['#2a78d6', '#eb6834', '#1baf7a'],
  OTHER: '#c9c8c2', // gray fill for a fourth-or-later area
  CONTEXT: '#dcdbd6', // fill for lots outside Chanel Road
  MUTED: '#b0afa9', // "Surroundings" in charts
  LINE: '#6f6e69', // district boundaries (4.6:1 on the basemap)
  STREAM: '#1c5cab', // blue 550
  INK: '#0b0b0b',
  SURFACE: '#ffffff', // lot outlines, label backgrounds, tooltips
  DRAWN: '#7b3fbf', // a resident's own line (6.4:1 on the page, 5.7:1 on the basemap)
  RAMP5: ['#86b6ef', '#5598e7', '#2a78d6', '#1c5cab', '#0d366b'],
};

const DARK: typeof LIGHT = {
  SERIES: ['#3987e5', '#d95926', '#199e70'],
  OTHER: '#52514e',
  CONTEXT: '#383835',
  MUTED: '#6f6e69', // 3.4:1 on #1a1a19
  LINE: '#9c9a92', // 6.9:1 on the basemap
  STREAM: '#6da7ec', // blue 300
  INK: '#ffffff',
  SURFACE: '#1a1a19',
  DRAWN: '#b48ce8', // 6.5:1 on the page, 7.3:1 on the basemap
  RAMP5: ['#184f95', '#256abf', '#3987e5', '#6da7ec', '#b7d3f6'],
};

export const THEME: 'light' | 'dark' = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
export const {SERIES, OTHER, CONTEXT, MUTED, LINE, STREAM, INK, SURFACE, DRAWN, RAMP5} = THEME === 'dark' ? DARK : LIGHT;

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
