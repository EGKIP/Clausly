// Mirrors src/components/brand/mark-geometry.ts (512 x 512 grid).
// __tests__/brand.test.ts fails if the web geometry changes without this file.
export const MARK_VIEWBOX = 512;
export const MARK_COLORS = { gold: "#C8A65A", coral: "#D46B5D" } as const;
export const MARK = {
  ring: { d: "M398.5 136.4A186 186 0 1 0 398.5 375.6", width: 30 },
  page: "M178 154H288L334 200V358H178Z",
  fold: "M288 154V200H334Z",
  line1: { d: "M207 214H284", width: 22 },
  line2: { d: "M207 304H264", width: 22 },
  highlight: { d: "M207 259H305", width: 32 },
  dot: { cx: 322, cy: 338, r: 32, ring: 14 },
} as const;
