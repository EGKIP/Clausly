import { useState } from "react";
import { Pressable, Text } from "react-native";
import { useAuth } from "../auth/AuthProvider";
import { PlaceholderScreen } from "./PlaceholderScreen";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";

export function SettingsScreen() {
  const { colors } = useTheme();
  const { session, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    await signOut();
  }

  return (
    <PlaceholderScreen
      title="Settings"
      message={
        session?.user.email
          ? `Signed in as ${session.user.email}.`
          : "Account and notification settings will appear here."
      }
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Sign out"
        accessibilityState={{ disabled: signingOut, busy: signingOut }}
        disabled={signingOut}
        onPress={handleSignOut}
        style={{
          marginTop: spacing.lg,
          minHeight: 48,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: radii.md,
          borderWidth: 1,
          borderColor: colors.borderStrong,
          backgroundColor: colors.surface,
          opacity: signingOut ? 0.5 : 1,
        }}
      >
        <Text style={{ ...typography.heading, color: colors.foreground }}>Sign out</Text>
      </Pressable>
    </PlaceholderScreen>
  );
}
