import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";
import type { ClauseItem } from "./detail";
import { RISK_LABELS } from "./format";
import { StatusBadge } from "./StatusBadge";

// Collapsed to title, category, page and risk; expands to the source quote and explanation.
export function ClauseCard({ clause }: { clause: ClauseItem }) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const meta = [clause.category, clause.page ? `Page ${clause.page}` : null].filter(Boolean).join(" · ");
  const label = (text: string) => (
    <Text style={{ ...typography.caption, fontWeight: "600", color: colors.muted }}>{text}</Text>
  );

  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: 1,
        borderRadius: radii.md,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[clause.title, meta, RISK_LABELS[clause.riskLevel]].join(", ")}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((value) => !value)}
        style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg }}
      >
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text style={{ ...typography.body, fontWeight: "600", color: colors.foreground }}>
            {clause.title}
          </Text>
          <Text style={{ ...typography.caption, color: colors.muted }}>{meta}</Text>
          <StatusBadge risk={clause.riskLevel} />
        </View>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={colors.muted} />
      </Pressable>
      {expanded ? (
        <View style={{ gap: spacing.lg, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }}>
          {clause.sourceQuote ? (
            <View
              style={{
                gap: spacing.xs,
                padding: spacing.md,
                backgroundColor: colors.accentSoft,
                borderLeftColor: colors.accent,
                borderLeftWidth: 2,
                borderRadius: radii.xs,
              }}
            >
              <Text style={{ ...typography.caption, fontWeight: "600", color: colors.accentInk }}>
                {clause.page ? `Source quote, page ${clause.page}` : "Source quote"}
              </Text>
              <Text selectable style={{ ...typography.body, fontStyle: "italic", color: colors.accentInk }}>
                “{clause.sourceQuote}”
              </Text>
            </View>
          ) : null}
          {clause.plainEnglish ? (
            <View style={{ gap: spacing.xs }}>
              {label("In plain English")}
              <Text style={{ ...typography.body, color: colors.foreground }}>{clause.plainEnglish}</Text>
            </View>
          ) : null}
          <View style={{ gap: spacing.xs }}>
            {label("Why it matters")}
            <Text style={{ ...typography.body, color: colors.muted }}>{clause.whyItMatters}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
