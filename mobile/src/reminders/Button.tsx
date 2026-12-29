import { Pressable, Text } from "react-native";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";

type Props = {
  label: string;
  /** Spoken name when the visible label needs context, e.g. which reminder it acts on. */
  accessibilityLabel?: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
};

export function Button({ label, accessibilityLabel = label, onPress, primary = false, disabled = false }: Props) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 44,
        paddingHorizontal: spacing.lg,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: radii.sm,
        borderWidth: 1,
        borderColor: primary ? colors.accent : colors.borderStrong,
        backgroundColor: primary ? colors.accent : colors.surface,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ ...typography.body, fontWeight: "600", color: primary ? colors.background : colors.foreground }}>
        {label}
      </Text>
    </Pressable>
  );
}
