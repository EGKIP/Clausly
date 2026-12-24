import { Text } from "react-native";
import { spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";

export const LEGAL_NOTICE =
  "Clausly provides document organization and general contract information. Clausly is not a law firm and does not provide legal advice.";

export function LegalNotice() {
  const { colors } = useTheme();
  return (
    <Text
      style={{
        ...typography.caption,
        color: colors.muted,
        textAlign: "center",
        marginTop: spacing.xl,
      }}
    >
      {LEGAL_NOTICE}
    </Text>
  );
}
