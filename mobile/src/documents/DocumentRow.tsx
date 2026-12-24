import { Pressable, Text, View } from "react-native";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";
import { formatEndDate, TYPE_LABELS } from "./format";
import { badgeLabel, StatusBadge } from "./StatusBadge";
import type { DocumentListItem } from "./types";

export function DocumentRow({ item, onPress }: { item: DocumentListItem; onPress: () => void }) {
  const { colors } = useTheme();
  const end = formatEndDate(item.endDate);
  const meta = [item.party, TYPE_LABELS[item.documentType]].filter(Boolean).join(" · ");

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      accessibilityLabel={[item.title, meta, badgeLabel(item.status, item.riskLevel), end ? `Ends ${end}` : null]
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
        <StatusBadge status={item.status} risk={item.riskLevel} />
        {end ? (
          <Text style={{ ...typography.caption, color: colors.muted }}>Ends {end}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}
