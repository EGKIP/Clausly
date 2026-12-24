import { readFileSync } from "node:fs";
import { join } from "node:path";
import { darkColors, lightColors, type ColorTokens } from "../src/theme/tokens";

// Drift guard: re-derive each native color from the web's oklch tokens in
// src/app/globals.css and require an exact sRGB hex match.
const css = readFileSync(join(__dirname, "../../src/app/globals.css"), "utf8");

function oklchToHex(L: number, C: number, hDeg: number): string {
  const a = C * Math.cos((hDeg * Math.PI) / 180);
  const b = C * Math.sin((hDeg * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return (
    "#" +
    lin
      .map((v) => {
        const c = Math.min(1, Math.max(0, v));
        const g = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
        return Math.round(g * 255).toString(16).padStart(2, "0");
      })
      .join("")
  );
}

function block(start: RegExp): string {
  const m = start.exec(css);
  if (!m) throw new Error(`block not found: ${start}`);
  return css.slice(m.index, css.indexOf("\n}", m.index));
}

function parseVars(body: string): Map<string, string> {
  const vars = new Map<string, string>();
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) vars.set(m[1], m[2].trim());
  return vars;
}

function resolve(name: string, ...scopes: Map<string, string>[]): string {
  for (const scope of scopes) {
    const v = scope.get(name);
    if (v === undefined) continue;
    const ref = /^var\(--([\w-]+)\)$/.exec(v);
    return ref ? resolve(ref[1], ...scopes) : v;
  }
  throw new Error(`token not found: ${name}`);
}

function toHex(value: string): string {
  const m = /^oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)\)$/.exec(value);
  if (!m) throw new Error(`unsupported color: ${value}`);
  return oklchToHex(Number(m[1]) / 100, Number(m[2]), Number(m[3]));
}

const theme = parseVars(block(/@theme\s*\{/));
const light = parseVars(block(/:root\s*\{/));
const dark = parseVars(block(/\n\.dark\s*\{/));

// native token -> web variable
const MAP: Record<keyof ColorTokens, string> = {
  background: "background",
  foreground: "foreground",
  surface: "surface",
  surface2: "surface-2",
  surface3: "surface-3",
  border: "border",
  borderStrong: "border-strong",
  muted: "muted",
  faint: "faint",
  accent: "accent",
  accentSoft: "accent-soft",
  accentInk: "accent-ink",
  ember: "color-ember",
  emberSoft: "color-ember-soft",
  emberInk: "color-ember-ink",
  coral: "color-coral",
  coralSoft: "color-coral-soft",
  coralInk: "color-coral-ink",
  iris: "color-iris",
  irisSoft: "color-iris-soft",
};

describe.each([
  ["light", lightColors, [light, theme]],
  ["dark", darkColors, [dark, light, theme]],
] as const)("%s tokens match globals.css", (_name, colors, scopes) => {
  it.each(Object.entries(MAP))("%s", (token, cssVar) => {
    expect(colors[token as keyof ColorTokens]).toBe(toHex(resolve(cssVar, ...scopes)));
  });
});
