import { useEffect, useState } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";
import { useReducedMotion } from "./useReducedMotion";

// A small echo of the web hero: what Clausly pulls out of a contract. Four
// colored chips in two columns that drift upward in a seamless loop. Purely
// decorative (hidden from VoiceOver). Under Reduce Motion they sit still.
type Tone = "ember" | "coral" | "iris" | "accent";
type ChipSpec = { text: string; tone: Tone };

export const CHIP_COLUMNS: readonly [readonly ChipSpec[], readonly ChipSpec[]] = [
  [
    { text: "Auto-renewal · page 37", tone: "ember" },
    { text: "Late fee after day 5", tone: "iris" },
  ],
  [
    { text: "Notice due Apr 30", tone: "coral" },
    { text: "Reminder · you approve", tone: "accent" },
  ],
];

const VIEW_HEIGHT = 120;

function Chip({ text, tone }: ChipSpec) {
  const { colors } = useTheme();
  const palette = {
    ember: [colors.emberSoft, colors.emberInk],
    coral: [colors.coralSoft, colors.coralInk],
    iris: [colors.irisSoft, colors.iris],
    accent: [colors.accentSoft, colors.accentInk],
  }[tone];
  return (
    <View
      style={{
        alignSelf: "flex-start",
        backgroundColor: palette[0],
        borderRadius: radii.xl,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
      }}
    >
      <Text numberOfLines={1} style={{ ...typography.caption, fontWeight: "600", color: palette[1] }}>
        {text}
      </Text>
    </View>
  );
}

// One column: the chips twice, translated by exactly one set's height, so the
// loop restarts invisibly.
function Column({ chips, duration, reduced }: { chips: readonly ChipSpec[]; duration: number; reduced: boolean }) {
  const [y] = useState(() => new Animated.Value(0));
  const [setHeight, setSetHeight] = useState(0);

  useEffect(() => {
    if (reduced || setHeight === 0) return undefined;
    y.setValue(0);
    const loop = Animated.loop(
      Animated.timing(y, { toValue: -setHeight, duration, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, setHeight, duration, y]);

  const set = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.md }} onLayout={(e) => setSetHeight(e.nativeEvent.layout.height)}>
      {chips.map((chip) => (
        <Chip key={chip.text} {...chip} />
      ))}
    </View>
  );
  if (reduced) return <View style={{ flex: 1, gap: spacing.md }}>{chips.map((chip) => <Chip key={chip.text} {...chip} />)}</View>;
  return (
    <View style={{ flex: 1, height: VIEW_HEIGHT, overflow: "hidden" }}>
      <Animated.View style={{ transform: [{ translateY: y }] }}>
        {set}
        <View style={{ gap: spacing.md }}>
          {chips.map((chip) => (
            <Chip key={`copy-${chip.text}`} {...chip} />
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

export function FloatingChips() {
  const reduced = useReducedMotion();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row", gap: spacing.md }}
    >
      <Column chips={CHIP_COLUMNS[0]} duration={9000} reduced={reduced} />
      <Column chips={CHIP_COLUMNS[1]} duration={12000} reduced={reduced} />
    </View>
  );
}
