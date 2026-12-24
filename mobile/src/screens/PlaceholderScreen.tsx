import type { ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LegalNotice } from "../components/LegalNotice";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";

type Props = { title: string; message: string; children?: ReactNode };

// Shared empty-state shell for the S08 tabs. Real content lands in S11 (Documents),
// S15 (Reminders) and S16 (Settings); sign-in and live data are out of scope here.
export function PlaceholderScreen({ title, message, children }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{
        flexGrow: 1,
        padding: spacing.lg,
        paddingTop: insets.top + spacing.lg,
      }}
    >
      <Text
        accessibilityRole="header"
        style={{ ...typography.title, color: colors.foreground }}
      >
        {title}
      </Text>
      <View
        style={{
          marginTop: spacing.lg,
          padding: spacing.lg,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: radii.md,
        }}
      >
        <Text style={{ ...typography.body, color: colors.muted }}>{message}</Text>
      </View>
      {children}
      <LegalNotice />
    </ScrollView>
  );
}
