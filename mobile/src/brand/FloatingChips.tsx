import { useEffect, useState } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";
import { useReducedMotion } from "./useReducedMotion";

// A small echo of the web hero: what Clausly pulls out of a contract. Purely
// decorative (hidden from VoiceOver); drifts slowly, still under Reduce Motion.
const CHIPS = [
  { text: "Auto-renewal · page 37", tone: "ember" },
  { text: "Notice due Apr 30", tone: "coral" },
  { text: "Reminder · you approve", tone: "accent" },
] as const;

function Chip({ text, tone, delay, reduced }: { text: string; tone: "ember" | "coral" | "accent"; delay: number; reduced: boolean }) {
  const { colors } = useTheme();
  const [y] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(y, { toValue: -5, duration: 3000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(y, { toValue: 0, duration: 3000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, delay, y]);
  const bg = tone === "ember" ? colors.emberSoft : tone === "coral" ? colors.coralSoft : colors.accentSoft;
  const fg = tone === "ember" ? colors.emberInk : tone === "coral" ? colors.coralInk : colors.accentInk;
  return (
    <Animated.View
      style={{
        transform: [{ translateY: y }],
        backgroundColor: bg,
        borderRadius: radii.xl,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.xs,
      }}
    >
      <Text style={{ ...typography.caption, fontWeight: "600", color: fg }}>{text}</Text>
    </Animated.View>
  );
}

export function FloatingChips() {
  const reduced = useReducedMotion();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}
    >
      {CHIPS.map((chip, i) => (
        <Chip key={chip.text} text={chip.text} tone={chip.tone} delay={i * 700} reduced={reduced} />
      ))}
    </View>
  );
}
