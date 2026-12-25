import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useTheme } from "../theme/ThemeProvider";
import { MARK, MARK_COLORS, MARK_VIEWBOX } from "./markGeometry";

// The Clausly mark: C-ring around a contract page, a highlighted clause and a
// reminder dot. "Adaptive" like the web: the page follows foreground/background.
export function Logomark({ size = 40 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${MARK_VIEWBOX} ${MARK_VIEWBOX}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Defs>
        <LinearGradient id="ring" x1="110" y1="96" x2="404" y2="420" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={MARK_COLORS.gold} />
          <Stop offset="1" stopColor={MARK_COLORS.coral} />
        </LinearGradient>
      </Defs>
      <Path d={MARK.ring.d} stroke="url(#ring)" strokeWidth={MARK.ring.width} strokeLinecap="round" fill="none" />
      <Path d={MARK.page} fill={colors.foreground} />
      <Path d={MARK.fold} fill={colors.background} fillOpacity={0.28} />
      <Path d={MARK.line1.d} stroke={colors.background} strokeWidth={MARK.line1.width} strokeLinecap="round" />
      <Path d={MARK.line2.d} stroke={colors.background} strokeWidth={MARK.line2.width} strokeLinecap="round" />
      <Path d={MARK.highlight.d} stroke={MARK_COLORS.gold} strokeWidth={MARK.highlight.width} strokeLinecap="round" />
      <Circle
        cx={MARK.dot.cx}
        cy={MARK.dot.cy}
        r={MARK.dot.r}
        fill={MARK_COLORS.coral}
        stroke={colors.background}
        strokeWidth={MARK.dot.ring}
      />
    </Svg>
  );
}
