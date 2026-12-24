import { useEffect, useState } from "react";
import { Animated, Easing, Keyboard, Text, View } from "react-native";
import { spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";
import { useReducedMotion } from "./useReducedMotion";

// Same copy as the web's auth panel (src/components/auth/auth-trust-panel.tsx).
export const TRUST_QUOTES = [
  { quote: "The calm way to keep contracts, clauses, and reminders in one place.", label: "Organized workspace" },
  { quote: "Important dates stay visible before they become expensive surprises.", label: "Deadline clarity" },
  { quote: "Ask questions against the document itself, with citations you can inspect.", label: "Grounded answers" },
  { quote: "Nothing becomes a reminder until you approve it.", label: "User control" },
  { quote: "Auto-renewal clauses love hiding on page 37. We read page 37.", label: "Fine print, found" },
] as const;

export const ROTATE_MS = 6000;

// Rotates one quote at a time with a cross-fade. Still when Reduce Motion is on
// and while the keyboard is up (nothing moves while someone is typing).
export function TrustQuotes({ serif }: { serif: string }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [typing, setTyping] = useState(false);
  const [opacity] = useState(() => new Animated.Value(1));
  // 0 = resting, -1 = lifted out (exit), +1 = waiting below (enter).
  const [lift] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const show = Keyboard.addListener("keyboardWillShow", () => setTyping(true));
    const hide = Keyboard.addListener("keyboardWillHide", () => setTyping(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    // Paused (Reduce Motion, or typing): show the current quote at rest.
    if (reduced || typing) {
      opacity.setValue(1);
      lift.setValue(0);
      return undefined;
    }
    let cancelled = false;
    let running: Animated.CompositeAnimation | null = null;
    const timer = setInterval(() => {
      // Roll upward: the current quote floats up and fades, the next rises into place.
      running = Animated.parallel([
        Animated.timing(opacity, { toValue: 0, duration: 380, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.timing(lift, { toValue: -1, duration: 380, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]);
      running.start(({ finished }) => {
        // A stopped exit (paused mid-roll) must not swap the quote or start the enter.
        if (cancelled || !finished) return;
        setIndex((value) => (value + 1) % TRUST_QUOTES.length);
        lift.setValue(1);
        running = Animated.parallel([
          Animated.timing(opacity, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(lift, { toValue: 0, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        ]);
        running.start();
      });
    }, ROTATE_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
      running?.stop();
      opacity.setValue(1);
      lift.setValue(0);
    };
  }, [reduced, typing, opacity, lift]);

  const item = TRUST_QUOTES[index];
  return (
    <View
      accessible
      accessibilityLabel={`${item.label}. ${item.quote}`}
      style={{ borderLeftWidth: 2, borderLeftColor: colors.accent, paddingLeft: spacing.lg, minHeight: 136 }}
    >
      <Animated.View style={{ opacity, transform: [{ translateY: lift.interpolate({ inputRange: [-1, 1], outputRange: [-22, 22] }) }] }}>
        <Text maxFontSizeMultiplier={1.2} style={{ ...typography.caption, letterSpacing: 1.6, textTransform: "uppercase", color: colors.faint }}>
          {item.label}
        </Text>
        <Text maxFontSizeMultiplier={1.15} style={{ fontFamily: serif, fontSize: 30, lineHeight: 36, color: colors.foreground, marginTop: spacing.sm }}>
          {item.quote}
        </Text>
      </Animated.View>
    </View>
  );
}
