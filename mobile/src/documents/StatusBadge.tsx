import { Text, View } from "react-native";
import { radii, spacing, typography, type ColorTokens } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";
import { RISK_LABELS, STATUS_LABELS } from "./format";
import type { DocumentStatus, RiskLevel } from "./types";

function riskTone(risk: RiskLevel | null, colors: ColorTokens) {
  switch (risk) {
    case "low":
      return { background: colors.accentSoft, color: colors.accentInk };
    case "medium":
      return { background: colors.emberSoft, color: colors.emberInk };
    case "high":
      return { background: colors.coralSoft, color: colors.coralInk };
    default:
      return { background: colors.irisSoft, color: colors.iris };
  }
}

// Mirrors the web card: a ready document shows its risk; one that is not ready
// shows its real state rather than a misleading risk verdict.
export function badgeLabel(status: DocumentStatus, risk: RiskLevel | null): string {
  if (status !== "ready") return STATUS_LABELS[status] ?? "Analyzing";
  return RISK_LABELS[risk ?? "needs_review"];
}

export function StatusBadge({ status = "ready", risk }: { status?: DocumentStatus; risk: RiskLevel | null }) {
  const { colors } = useTheme();
  const tone =
    status === "ready"
      ? riskTone(risk, colors)
      : status === "failed"
        ? { background: colors.coralSoft, color: colors.coralInk }
        : { background: colors.surface2, color: colors.muted };
  return (
    <View
      style={{
        alignSelf: "flex-start",
        backgroundColor: tone.background,
        borderRadius: radii.xl,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.xs,
      }}
    >
      <Text style={{ ...typography.caption, fontWeight: "600", color: tone.color }}>
        {badgeLabel(status, risk)}
      </Text>
    </View>
  );
}
