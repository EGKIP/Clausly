// Native design tokens, mapped from the web design system in
// src/app/globals.css. The web authors colors in oklch; React Native needs sRGB,
// so values here are the converted hex. __tests__/tokens.test.ts re-derives each
// one from globals.css and fails if the web palette drifts.

export type ColorTokens = {
  background: string;
  foreground: string;
  surface: string;
  surface2: string;
  surface3: string;
  border: string;
  borderStrong: string;
  muted: string;
  faint: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  ember: string;
  emberSoft: string;
  emberInk: string;
  coral: string;
  coralSoft: string;
  coralInk: string;
  iris: string;
  irisSoft: string;
};

export const lightColors: ColorTokens = {
  background: "#fdf9f0",
  foreground: "#0c121b",
  surface: "#fffdfa",
  surface2: "#f8f3e9",
  surface3: "#ede7db",
  border: "#e0ded8",
  borderStrong: "#c7c4bd",
  muted: "#595e66",
  faint: "#95989f",
  accent: "#00836b",
  accentSoft: "#d1f5ea",
  accentInk: "#003327",
  ember: "#e7963d",
  emberSoft: "#ffeaca",
  emberInk: "#713500",
  coral: "#da534f",
  coralSoft: "#ffe5e1",
  coralInk: "#79191b",
  iris: "#6b6cd0",
  irisSoft: "#e9ecff",
};

export const darkColors: ColorTokens = {
  background: "#060b14",
  foreground: "#f5f1e9",
  surface: "#0d141f",
  surface2: "#141b26",
  surface3: "#1d2431",
  border: "#232934",
  borderStrong: "#363e4a",
  muted: "#a29e95",
  faint: "#716e68",
  accent: "#21bfa0",
  accentSoft: "#003227",
  accentInk: "#9ee9d4",
  ember: "#e7963d",
  emberSoft: "#3e2503",
  emberInk: "#ffcc8e",
  coral: "#da534f",
  coralSoft: "#481b19",
  coralInk: "#ffb8b0",
  iris: "#a9b0fd",
  irisSoft: "#262748",
};

// Mirrors --radius-* in globals.css (px == pt here).
export const radii = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 20,
  xl: 28,
} as const;

// 4pt grid.
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

// System font (SF Pro on iOS) for now; web's Inter / Instrument Serif are not
// bundled yet. Sizes keep Dynamic Type scaling on (RN default).
export const typography = {
  title: { fontSize: 28, fontWeight: "600" as const },
  heading: { fontSize: 20, fontWeight: "600" as const },
  body: { fontSize: 16, fontWeight: "400" as const },
  caption: { fontSize: 12, fontWeight: "400" as const },
};
