import { Pressable, Text, View } from "react-native";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";
import { formatEndDate, RISK_LABELS, STATUS_LABELS, TYPE_LABELS } from "./format";
import type { DocumentListItem } from "./types";

// Mirrors the web card: a ready document shows its risk; one that is not ready
// shows its real state rather than a misleading risk verdict.
export function useBadge(item: Pick<DocumentListItem, "status" | "riskLevel">) {
  const { colors } = useTheme();
  if (item.status !== "ready") {
    const failed = item.status === "failed";
    return {
      label: STATUS_LABELS[item.status] ?? "Analyzing",
      background: failed ? colors.coralSoft : colors.surface2,
      color: failed ? colors.coralInk : colors.muted,
    };
  }
  switch (item.riskLevel) {
    case "low":
      return { label: RISK_LABELS.low, background: colors.accentSoft, color: colors.accentInk };
    case "medium":
      return { label: RISK_LABELS.medium, background: colors.emberSoft, color: colors.emberInk };
    case "high":
      return { label: RISK_LABELS.high, background: colors.coralSoft, color: colors.coralInk };
    default:
      return { label: RISK_LABELS.needs_review, background: colors.irisSoft, color: colors.iris };
  }
}

export function DocumentRow({ item, onPress }: { item: DocumentListItem; onPress?: () => void }) {
  const { colors } = useTheme();
  const badge = useBadge(item);
  const end = formatEndDate(item.endDate);
  const meta = [item.party, TYPE_LABELS[item.documentType]].filter(Boolean).join(" · ");

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      accessibilityLabel={[item.title, meta, badge.label, end ? `Ends ${end}` : null]
        .filter(Boolean)
        .join(", ")}
      style={{
        padding: spacing.lg,
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: 1,
        borderRadius: radii.md,
        gap: spacing.xs,
      }}
    >
      <Text numberOfLines={2} style={{ ...typography.heading, color: colors.foreground }}>
        {item.title}
      </Text>
      <Text numberOfLines={1} style={{ ...typography.body, color: colors.muted }}>
        {meta}
      </Text>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginTop: spacing.sm,
          gap: spacing.sm,
        }}
      >
        <View
          style={{
            backgroundColor: badge.background,
            borderRadius: radii.xl,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.xs,
          }}
        >
          <Text style={{ ...typography.caption, fontWeight: "600", color: badge.color }}>
            {badge.label}
          </Text>
        </View>
        {end ? (
          <Text style={{ ...typography.caption, color: colors.muted }}>Ends {end}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}
