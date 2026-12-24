import { readFileSync } from "fs";
import { join } from "path";
import { MARK, MARK_COLORS } from "../src/brand/markGeometry";
import { TRUST_QUOTES } from "../src/brand/TrustQuotes";

const read = (rel: string) => readFileSync(join(__dirname, "../..", rel), "utf8");

describe("brand parity with the web", () => {
  const geometry = read("src/components/brand/mark-geometry.ts");
  it("uses the web logomark geometry and colors", () => {
    for (const d of [MARK.ring.d, MARK.page, MARK.fold, MARK.line1.d, MARK.line2.d, MARK.highlight.d]) {
      expect(geometry).toContain(`"${d}"`);
    }
    expect(geometry).toContain(MARK_COLORS.gold);
    expect(geometry).toContain(MARK_COLORS.coral);
  });
  it("shows the same trust quotes as the web auth panel", () => {
    const panel = read("src/components/auth/auth-trust-panel.tsx");
    for (const { quote, label } of TRUST_QUOTES) {
      expect(panel).toContain(quote);
      expect(panel).toContain(label);
    }
  });
});
