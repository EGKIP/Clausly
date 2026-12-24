import { ActivityIndicator, View } from "react-native";
import { useTheme } from "../theme/ThemeProvider";

// Shown while the stored session is restored, so the signed-in tabs (and the
// sign-in form) never flash before we know which one applies.
export function RestoringScreen() {
  const { colors } = useTheme();
  return (
    <View
      accessibilityLabel="Loading"
      style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}
    >
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}
