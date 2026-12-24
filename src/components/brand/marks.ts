/**
 * The Works Beyond symbol, as data (from Works_Beyond_Brand_Kit/01-SVG/logo-icon-*.svg).
 * 14 navy dots form the grid; index 14 is the orange dot — the one that went beyond.
 * Coordinates are in the icon's own 0–470 space.
 */
export const MARK_DOTS: readonly [x: number, y: number][] = [
  [117, 103], [223, 103], [328, 103],
  [117, 202], [223, 202], [326, 202], [427, 202],
  [42, 302], [139, 302], [326, 302],
  [117, 402], [223, 402], [326, 402], [427, 402],
  [424, 40], // orange
];
export const MARK_R = 41;
export const MARK_BOX = { x: 0, y: 0, w: 470, h: 445 } as const;
export const ORANGE_INDEX = 14;
